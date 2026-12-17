import { createReadStream, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { isMain } from './lib/isMain.mjs';
import {
  captureFailureDiag,
  createCheckLedger,
  maybeShot,
  startLiveSession,
  waitFrames,
} from './lib/liveE2e.mjs';

const MW_ALLOW_FILES = new Set([
  'Morrowind.esm',
  'Morrowind.bsa',
  'Tribunal.esm',
  'Tribunal.bsa',
  'Bloodmoon.esm',
  'Bloodmoon.bsa',
]);

function resolveMorrowindDir() {
  const candidates = [
    process.env.MORROWIND_PATH?.trim(),
    'D:/Steam/steamapps/common/Morrowind/Data Files',
  ].filter(Boolean);
  for (const dir of candidates) {
    if (existsSync(join(dir, 'Morrowind.esm')) && existsSync(join(dir, 'Morrowind.bsa'))) {
      return dir;
    }
  }
  throw new Error(
    `Could not find Morrowind.esm + Morrowind.bsa. Set MORROWIND_PATH (checked: ${candidates.join(', ')})`,
  );
}

function attachMorrowindServeMiddleware(server, mwDir) {
  if (!server?.middlewares) {
    throw new Error('mwArtifactsProbe requires Vite dev server middleware (do not use PLAY_URL without middleware).');
  }
  const handle = (req, res, next) => {
    const rawName = decodeURIComponent(String(req.url ?? '').replace(/^\/+/, '').split('?')[0]);
    if (!MW_ALLOW_FILES.has(rawName)) {
      res.statusCode = 404;
      res.end('Not allowed');
      return;
    }
    const full = join(mwDir, rawName);
    if (!existsSync(full)) {
      res.statusCode = 404;
      res.end('Missing');
      return;
    }
    const st = statSync(full);
    res.setHeader('Content-Length', String(st.size));
    res.setHeader('Content-Type', 'application/octet-stream');
    createReadStream(full).on('error', next).pipe(res);
  };
  if (Array.isArray(server.middlewares.stack)) {
    server.middlewares.stack.unshift({ route: '/__mw_probe_files', handle });
  } else {
    server.middlewares.use('/__mw_probe_files', handle);
  }
}

export async function runMwArtifactsProbe() {
  const mwDir = resolveMorrowindDir();
  const availableFiles = [...MW_ALLOW_FILES].filter((f) => existsSync(join(mwDir, f)));
  console.log(`Morrowind Data Files: ${mwDir} (${availableFiles.join(', ')})`);

  const ledger = createCheckLedger();
  const session = await startLiveSession({
    ignoredConsoleErrors: [/CURSOR\.IMG|status of 404/i, /status of 503/i],
  });
  let activePage = null;
  try {
    attachMorrowindServeMiddleware(session.server, mwDir);

    const probe = await session.openPreset('sandbox', {
      tgm: true,
      prefs: { mwArtifactModels: true, mwItemIcons: true },
    });
    const { page } = probe;
    activePage = page;

    // 1. Feed retail Morrowind/Tribunal/Bloodmoon files into IndexedDB & wait for fpArm catalog
    const ingestInfo = await page.evaluate(async (fileNames) => {
      const { storeMorrowindFiles, registerMorrowindData } = await import('/src/scenes/dataSource.js');
      const files = [];
      for (const name of fileNames) {
        const res = await fetch(`/__mw_probe_files/${encodeURIComponent(name)}`);
        const ct = res.headers.get('content-type') || '';
        if (!res.ok || !ct.includes('octet-stream')) {
          throw new Error(`Failed to fetch ${name}: status=${res.status}, content-type=${ct}`);
        }
        const buf = await res.arrayBuffer();
        files.push(new File([buf], name, { type: 'application/octet-stream' }));
      }
      await storeMorrowindFiles(files);
      const count = await registerMorrowindData();
      return { count, fileCount: files.length };
    }, availableFiles);

    await ledger.checkOrDiag(
      page,
      'Morrowind ESM/BSA files ingested into live session',
      ingestInfo.count >= 1 && ingestInfo.fileCount === availableFiles.length,
      JSON.stringify(ingestInfo),
      { session },
    );

    await waitFrames(page, 3);
    const buildRes = await page.evaluate(async () => {
      const [{ buildArmsFor }, { playerEntity }] = await Promise.all([
        import('/src/combat/weapon/weaponRig.js'),
        import('/src/characters/playerEntity.js'),
      ]);
      return buildArmsFor(playerEntity);
    });
    await ledger.checkOrDiag(
      page,
      'buildArmsFor(playerEntity) succeeded with Morrowind data',
      Boolean(buildRes?.ok),
      JSON.stringify({ ok: buildRes?.ok, stage: buildRes?.stage, error: buildRes?.error }),
      { session },
    );

    await page.waitForFunction(
      async () => {
        try {
          const { fpArm } = await import('/src/combat/fpArm.js');
          const built = fpArm.built?.();
          return Boolean(
            fpArm.ready?.()
            && !fpArm.buildingFor?.()
            && built?.ok
            && built?.catalog?.clothes?.length > 0
            && built?.catalog?.armors?.length > 0
            && built?.catalog?.weapons?.length > 0,
          );
        } catch {
          return false;
        }
      },
      null,
      { timeout: 60000 },
    );

    const catCounts = await page.evaluate(async () => {
      const { fpArm } = await import('/src/combat/fpArm.js');
      const cat = fpArm.built()?.catalog;
      if (!cat) return { weapons: 0, armors: 0, clothes: 0, status: fpArm.status?.() ?? null };
      return {
        weapons: cat.weapons.length,
        armors: cat.armors.length,
        clothes: cat.clothes.length,
      };
    });
    await ledger.checkOrDiag(
      page,
      'fpArm built live Morrowind catalog (WEAP/ARMO/CLOT)',
      catCounts.weapons > 0 && catCounts.armors > 0 && catCounts.clothes > 0,
      JSON.stringify(catCounts),
      { session },
    );

    // 2. Grant all 23 vanilla artifacts + all 67 ES Relics via console
    await probe.execConsole('apo artifacts 23; esrelic give all', { waitFrameCount: 3 });

    // 3. Render & verify icons + equip slots for ALL 90 artifacts in playerEntity.items
    const audit = await page.evaluate(async () => {
      const [
        { playerEntity },
        { fpArm },
        { modelIconUrl },
        { MW_VANILLA_ARTIFACT_MAP, MW_ES_RELIC_MAP, mwArtifactKeyOf },
        { getEquipSlot },
        { EQUIP_SLOTS },
        { ES_RELIC_RECORDS },
      ] = await Promise.all([
        import('/src/characters/playerEntity.js'),
        import('/src/combat/fpArm.js'),
        import('/src/ui/item/itemIconUrl.js'),
        import('/src/formats/morrowind/mwArtifactMap.js'),
        import('/src/systems/equip.js'),
        import('/src/characters/paperdoll/paperdoll.js'),
        import('/src/systems/esRelics/esRelicsData.js'),
      ]);

      const items = playerEntity.items ?? [];
      const vanillaItems = items.filter((it) => it && it.artifact === true);
      const esItems = items.filter((it) => it && typeof it.esArtifact === 'string');

      // Kick & wait for lazy BSA icon rendering for all mapped items
      const mappedItems = items.filter((it) => mwArtifactKeyOf(it) !== null);
      const deadline = Date.now() + 25000;
      const urls = new Map();
      while (Date.now() < deadline) {
        let pending = 0;
        for (const it of mappedItems) {
          if (urls.has(it)) continue;
          const u = modelIconUrl(it, 96, fpArm);
          if (typeof u === 'string' && u.startsWith('data:image/png')) {
            urls.set(it, u);
          } else {
            pending++;
          }
        }
        if (pending === 0) break;
        await new Promise((r) => setTimeout(r, 150));
      }

      const measureNonZeroPixels = (dataUrl) =>
        new Promise((resolve) => {
          const img = new Image();
          img.onload = () => {
            const cv = document.createElement('canvas');
            cv.width = img.width || 96;
            cv.height = img.height || 96;
            const ctx = cv.getContext('2d');
            ctx.drawImage(img, 0, 0);
            const px = ctx.getImageData(0, 0, cv.width, cv.height).data;
            let nonZero = 0;
            for (let i = 3; i < px.length; i += 4) {
              if (px[i] > 20) nonZero++;
            }
            resolve({ w: img.width, h: img.height, nonZero });
          };
          img.onerror = () => resolve({ w: 0, h: 0, nonZero: 0 });
          img.src = dataUrl;
        });

      const mappedFailures = [];
      const mappedOk = [];
      for (const it of mappedItems) {
        const key = mwArtifactKeyOf(it);
        const url = urls.get(it) ?? modelIconUrl(it, 96, fpArm);
        if (!url || !url.startsWith('data:image/png')) {
          mappedFailures.push(`${key} (${it.shortName ?? it.name}): no PNG data URL`);
          continue;
        }
        const px = await measureNonZeroPixels(url);
        if (px.nonZero <= 20) {
          mappedFailures.push(`${key} (${it.shortName ?? it.name}): blank icon (${px.nonZero} px)`);
          continue;
        }
        mappedOk.push({ key, name: it.shortName ?? it.name, nonZero: px.nonZero });
      }

      // Unmapped vanilla (8) & unmapped esRelics (38) must return null for mwArtifactKeyOf and modelIconUrl
      const unmappedItems = items.filter(
        (it) => it && (it.artifact === true || typeof it.esArtifact === 'string') && mwArtifactKeyOf(it) === null,
      );
      const unmappedLeaks = [];
      for (const it of unmappedItems) {
        const u = modelIconUrl(it, 96, fpArm);
        if (u !== null) {
          unmappedLeaks.push(`${it.shortName ?? it.esArtifact ?? it.name}: leaked ${String(u).slice(0, 32)}`);
        }
      }

      // Canonical slot checks
      const expectedVanillaSlots = {
        0: [EQUIP_SLOTS.Ring0, EQUIP_SLOTS.Ring1], // Masque of Clavicus
        1: [EQUIP_SLOTS.RightHand], // Mehrunes' Razor
        2: [EQUIP_SLOTS.RightHand], // Mace of Molag Bal
        3: [EQUIP_SLOTS.Ring0, EQUIP_SLOTS.Ring1], // Hircine Ring
        10: [EQUIP_SLOTS.RightHand], // Volendrung
        11: [EQUIP_SLOTS.Ring0, EQUIP_SLOTS.Ring1], // Warlock's Ring
        12: [EQUIP_SLOTS.RightHand], // Auriel's Bow
        13: [EQUIP_SLOTS.Amulet0, EQUIP_SLOTS.Amulet1], // Necromancer's Amulet
        14: [EQUIP_SLOTS.RightHand], // Chrysamere
        15: [EQUIP_SLOTS.ChestArmor], // Lord's Mail
        16: [EQUIP_SLOTS.RightHand], // Staff of Magnus
        17: [EQUIP_SLOTS.Ring0, EQUIP_SLOTS.Ring1], // Ring of Khajiit
        18: [EQUIP_SLOTS.ChestArmor], // Ebony Mail
        19: [EQUIP_SLOTS.LeftHand, EQUIP_SLOTS.RightHand], // Auriel's Shield
        20: [EQUIP_SLOTS.LeftHand, EQUIP_SLOTS.RightHand], // Spell Breaker
      };

      const expectedEsSlots = {
        'ring-of-phynaster': [EQUIP_SLOTS.Ring0, EQUIP_SLOTS.Ring1],
        'mentors-ring': [EQUIP_SLOTS.Ring0, EQUIP_SLOTS.Ring1],
        'denstagmers-ring': [EQUIP_SLOTS.Ring0, EQUIP_SLOTS.Ring1],
        'vampiric-ring': [EQUIP_SLOTS.Ring0, EQUIP_SLOTS.Ring1],
        'barilzars-mazed-band': [EQUIP_SLOTS.Ring0, EQUIP_SLOTS.Ring1],
        'amulet-of-shadows': [EQUIP_SLOTS.Amulet0, EQUIP_SLOTS.Amulet1],
        'boots-of-blinding-speed': [EQUIP_SLOTS.Feet],
        'boots-of-the-apostle': [EQUIP_SLOTS.Feet],
        'fists-of-randagulf': [EQUIP_SLOTS.Gloves],
        'helm-of-oreyn-bearclaw': [EQUIP_SLOTS.Head],
        'bloodworm-helm': [EQUIP_SLOTS.Head],
        'mantle-of-woe': [EQUIP_SLOTS.ChestClothes],
        'eleidons-ward': [EQUIP_SLOTS.LeftHand, EQUIP_SLOTS.RightHand],
        'dragonbone-cuirass': [EQUIP_SLOTS.ChestArmor],
        'saviors-hide': [EQUIP_SLOTS.ChestArmor],
      };

      const slotFailures = [];
      for (const [subStr, allowed] of Object.entries(expectedVanillaSlots)) {
        const sub = Number(subStr);
        const it = vanillaItems.find((x) => x.artifactSubType === sub);
        if (!it) {
          slotFailures.push(`missing vanilla subType ${sub}`);
          continue;
        }
        const slot = getEquipSlot(playerEntity, it);
        if (!allowed.includes(slot)) {
          slotFailures.push(`df:${sub} (${it.shortName}) got slot ${slot}, expected [${allowed.join(',')}]`);
        }
      }
      for (const [esId, allowed] of Object.entries(expectedEsSlots)) {
        const it = esItems.find((x) => x.esArtifact === esId);
        if (!it) {
          slotFailures.push(`missing esRelic ${esId}`);
          continue;
        }
        const slot = getEquipSlot(playerEntity, it);
        if (!allowed.includes(slot)) {
          slotFailures.push(`es:${esId} got slot ${slot}, expected [${allowed.join(',')}]`);
        }
      }

      return {
        vanillaCount: vanillaItems.length,
        esCount: esItems.length,
        esTotalDefined: ES_RELIC_RECORDS.length,
        mappedExpected: Object.keys(MW_VANILLA_ARTIFACT_MAP).length + Object.keys(MW_ES_RELIC_MAP).length,
        mappedCount: mappedItems.length,
        mappedOkCount: mappedOk.length,
        mappedFailures,
        unmappedCount: unmappedItems.length,
        unmappedLeaks,
        slotFailures,
      };
    });

    await ledger.checkOrDiag(
      page,
      'All 23 vanilla artifacts and 67 ES Relics granted',
      audit.vanillaCount === 23 && audit.esCount === audit.esTotalDefined && audit.mappedCount === 44,
      `vanilla=${audit.vanillaCount}, es=${audit.esCount}/${audit.esTotalDefined}, mapped=${audit.mappedCount}`,
      { session },
    );
    await ledger.checkOrDiag(
      page,
      'All 44 mapped artifacts render non-blank Morrowind 3D PNG icons',
      audit.mappedOkCount === 44 && audit.mappedFailures.length === 0,
      `ok=${audit.mappedOkCount}/44 failures=${JSON.stringify(audit.mappedFailures)}`,
      { session },
    );
    await ledger.checkOrDiag(
      page,
      'Unmapped vanilla & ES artifacts preserve classic/custom icons (modelIconUrl === null)',
      audit.unmappedCount === 46 && audit.unmappedLeaks.length === 0,
      `unmapped=${audit.unmappedCount} leaks=${JSON.stringify(audit.unmappedLeaks)}`,
      { session },
    );
    await ledger.checkOrDiag(
      page,
      'All mapped artifacts resolve to canonical Daggerfall equip slots',
      audit.slotFailures.length === 0,
      `slotFailures=${JSON.stringify(audit.slotFailures)}`,
      { session },
    );

    // 4. Live Enhanced Inventory DOM verification + screenshot of Necromancer's Amulet
    // Dismiss any ambient modal dialog (e.g. regional war skirmish) if one popped up
    for (let attempt = 0; attempt < 3; attempt++) {
      const dlgVisible = await page.locator('.dlg, #enhanced-choice, .choice-win').first().isVisible().catch(() => false);
      if (!dlgVisible) break;
      await probe.pressAction('Escape', { waitFrameCount: 2 });
    }
    await probe.pressAction('Inventory', { waitFrameCount: 4 });
    if (!(await page.locator('#enhanced-inventory').isVisible())) {
      await probe.pressAction('Escape', { waitFrameCount: 2 });
      await probe.pressAction('Inventory', { waitFrameCount: 4 });
    }
    const invOpen = await page.locator('#enhanced-inventory').isVisible();
    await ledger.checkOrDiag(page, 'Enhanced Inventory opened via dynamic Inventory hotkey', invOpen, '', { session });

    const domChecks = [
      { query: "Necromancer's Amulet", expectMwPng: true, shot: 'necromancers_amulet.png' },
      { query: 'The Hircine Ring', expectMwPng: true },
      { query: 'The Masque of Clavicus', expectMwPng: true },
      { query: 'Volendrung', expectMwPng: true },
      { query: "Lord's Mail", expectMwPng: true },
      { query: 'Boots of Blinding Speed', expectMwPng: true },
      { query: 'Wabbajack', expectMwPng: false },
    ];

    const searchSel = '#enhanced-inventory [data-focus="pack-filter"], #enhanced-inventory .packsearch';
    for (const checkItem of domChecks) {
      await page.locator(searchSel).first().fill(checkItem.query);
      await page.waitForFunction(
        () => {
          const img = document.querySelector('#enhanced-inventory .itemrow img');
          return Boolean(img && img.complete && img.naturalWidth > 0);
        },
        null,
        { timeout: 5000 },
      ).catch(() => {});
      await waitFrames(page, 2);
      const rowInfo = await page.evaluate((q) => {
        const rows = [...document.querySelectorAll('#enhanced-inventory .itemrow')];
        for (const r of rows) {
          const img = r.querySelector('img');
          const src = img?.getAttribute('src') ?? '';
          return {
            found: rows.length,
            srcPrefix: src.slice(0, 30),
            isDataPng: src.startsWith('data:image/png'),
            complete: Boolean(img?.complete),
            naturalWidth: img?.naturalWidth ?? 0,
            query: q,
          };
        }
        return { found: 0, query: q };
      }, checkItem.query);

      const ok = checkItem.expectMwPng
        ? rowInfo.found >= 1 && rowInfo.isDataPng && rowInfo.complete && rowInfo.naturalWidth > 0
        : rowInfo.found >= 1 && rowInfo.complete && rowInfo.naturalWidth > 0;
      await ledger.checkOrDiag(
        page,
        `Inventory DOM renders "${checkItem.query}" (${checkItem.expectMwPng ? 'MW 3D PNG' : 'Classic 2D'})`,
        ok,
        JSON.stringify(rowInfo),
        { session },
      );

      if (checkItem.shot && rowInfo.found >= 1) {
        await page.locator('#enhanced-inventory .itemrow').first().click();
        await waitFrames(page, 2);
        await maybeShot(page, session.shotsDir, checkItem.shot);
      }
    }

    await page.locator(searchSel).first().fill('');
    await waitFrames(page, 2);
    await probe.pressAction('Escape', { waitFrameCount: 2 });

    // 5. Masque of Clavicus Ring-slot + 3D Head Wear + Pref Toggle Check
    const masqueAudit = await page.evaluate(async () => {
      const [
        { playerEntity },
        { fpArm },
        { modelIconUrl },
        { equipItem, equipTableOf },
        { drawnEquipTable },
        { EQUIP_SLOTS },
        { ARMOR_ENUM },
        { dfWornEquipment, composeWornArmor },
        { setPref },
      ] = await Promise.all([
        import('/src/characters/playerEntity.js'),
        import('/src/combat/fpArm.js'),
        import('/src/ui/item/itemIconUrl.js'),
        import('/src/systems/equip.js'),
        import('/src/systems/capeShown.js'),
        import('/src/characters/paperdoll/paperdoll.js'),
        import('/src/combat/enemyEquipment.js'),
        import('/src/formats/morrowind/mwItemMap.js'),
        import('/src/systems/uiPrefs.js'),
      ]);

      const masque = (playerEntity.items ?? []).find((x) => x.artifact === true && x.artifactSubType === 0);
      const helm = (playerEntity.items ?? []).find((x) => x.esArtifact === 'helm-of-oreyn-bearclaw');
      const necro = (playerEntity.items ?? []).find((x) => x.artifact === true && x.artifactSubType === 13);
      const hircine = (playerEntity.items ?? []).find((x) => x.artifact === true && x.artifactSubType === 3);

      // Clear Head and Rings first
      const eq = equipTableOf(playerEntity);
      eq[EQUIP_SLOTS.Head] = null;
      eq[EQUIP_SLOTS.Ring0] = null;
      eq[EQUIP_SLOTS.Ring1] = null;

      equipItem(playerEntity, masque);
      const inRing = eq[EQUIP_SLOTS.Ring0] === masque || eq[EQUIP_SLOTS.Ring1] === masque;
      const headStillEmpty = !eq[EQUIP_SLOTS.Head];

      const cat = fpArm.built().catalog;
      const piecesNoHelm = dfWornEquipment(drawnEquipTable(playerEntity), EQUIP_SLOTS, ARMOR_ENUM);
      const hasSyntheticMasque = piecesNoHelm.some((p) => p.artifactKey === 'df:0' && p.artifactOnly === true);

      const composedOn = composeWornArmor({
        pieces: piecesNoHelm,
        armors: cat.armors,
        clothes: cat.clothes,
        bodyPool: cat.parts,
        artifactModels: true,
      });
      const composedOff = composeWornArmor({
        pieces: piecesNoHelm,
        armors: cat.armors,
        clothes: cat.clothes,
        bodyPool: cat.parts,
        artifactModels: false,
      });

      const masqueHeadOn = composedOn.adds.some((a) => /clavicus/i.test(a.recordId) || /clavicus/i.test(a.slot));
      const masqueHeadOffCount = composedOff.adds.filter((a) => a.partName === 'head' || a.partName === 'hair').length;

      // Equip real helmet on Head -> real helmet takes priority, synthetic Masque omitted
      equipItem(playerEntity, helm);
      const piecesWithHelm = dfWornEquipment(drawnEquipTable(playerEntity), EQUIP_SLOTS, ARMOR_ENUM);
      const syntheticSuppressed = !piecesWithHelm.some((p) => p.artifactKey === 'df:0');
      const helmActive = piecesWithHelm.some((p) => p.artifactKey === 'es:helm-of-oreyn-bearclaw');

      // Live toggle OFF/ON check
      setPref('mwArtifactModels', false);
      const necroOff = modelIconUrl(necro, 96, fpArm);
      const hircineOff = modelIconUrl(hircine, 96, fpArm);
      setPref('mwArtifactModels', true);
      const necroOn = modelIconUrl(necro, 96, fpArm);
      const hircineOn = modelIconUrl(hircine, 96, fpArm);

      return {
        inRing,
        headStillEmpty,
        hasSyntheticMasque,
        masqueHeadOn,
        masqueHeadOffCount,
        syntheticSuppressed,
        helmActive,
        necroOffIsNull: necroOff === null,
        hircineOffIsNull: hircineOff === null,
        necroOnIsPng: typeof necroOn === 'string' && necroOn.startsWith('data:image/png'),
        hircineOnIsPng: typeof hircineOn === 'string' && hircineOn.startsWith('data:image/png'),
      };
    });

    await ledger.checkOrDiag(
      page,
      'Masque of Clavicus equips in Ring slot & renders 3D head mesh only when Head empty & toggle ON',
      masqueAudit.inRing
        && masqueAudit.headStillEmpty
        && masqueAudit.hasSyntheticMasque
        && masqueAudit.masqueHeadOn
        && masqueAudit.masqueHeadOffCount === 0
        && masqueAudit.syntheticSuppressed
        && masqueAudit.helmActive,
      JSON.stringify(masqueAudit),
      { session },
    );

    await ledger.checkOrDiag(
      page,
      'Live toggle mwArtifactModels OFF -> classic 2D null, ON -> Morrowind 3D PNG',
      masqueAudit.necroOffIsNull
        && masqueAudit.hircineOffIsNull
        && masqueAudit.necroOnIsPng
        && masqueAudit.hircineOnIsPng,
      JSON.stringify(masqueAudit),
      { session },
    );

    await ledger.checkOrDiag(
      page,
      'Zero uncaught page or console errors during probe',
      session.pageErrors.length === 0 && session.consoleErrors.length === 0,
      `pageErrors=${session.pageErrors.length}, consoleErrors=${session.consoleErrors.length}`,
      { session },
    );

    const res = ledger.summary();
    console.log(`PROBE SUMMARY: passed=${res.passed} failed=${res.failed} total=${res.total}`);
    if (res.failed > 0) process.exitCode = 1;
    return res;
  } catch (err) {
    console.error('mwArtifactsProbe failed:', err);
    await captureFailureDiag(activePage, 'mw_artifacts_probe_fatal', { session }).catch(() => {});
    process.exitCode = 1;
    throw err;
  } finally {
    await session.close();
  }
}

if (isMain(import.meta.url)) {
  runMwArtifactsProbe().catch(() => {
    process.exitCode = 1;
  });
}
