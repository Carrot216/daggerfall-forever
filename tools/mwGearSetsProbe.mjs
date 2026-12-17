import { createReadStream, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { isMain } from './lib/isMain.mjs';
import {
  captureFailureDiag,
  createCheckLedger,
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
  throw new Error(`Could not find Morrowind.esm + Morrowind.bsa. Set MORROWIND_PATH (checked: ${candidates.join(', ')})`);
}

function attachMorrowindServeMiddleware(server, mwDir) {
  if (!server?.middlewares) {
    throw new Error('mwGearSetsProbe requires Vite dev server middleware.');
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

export async function runMwGearSetsProbe() {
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
      prefs: { mwGearSets: 'regional', mwItemIcons: '3d-equip' },
    });
    const { page } = probe;
    activePage = page;

    // Phase 1: Ingest retail Morrowind/Tribunal/Bloodmoon ESM+BSA & wait for live fpArm catalog
    const ingestInfo = await page.evaluate(async (fileNames) => {
      const { storeMorrowindFiles, registerMorrowindData } = await import('/src/scenes/dataSource.js');
      const files = [];
      for (const name of fileNames) {
        const res = await fetch(`/__mw_probe_files/${encodeURIComponent(name)}`);
        if (!res.ok) throw new Error(`Failed to fetch ${name}: ${res.status}`);
        const buf = await res.arrayBuffer();
        files.push(new File([buf], name, { type: 'application/octet-stream' }));
      }
      await storeMorrowindFiles(files);
      const count = await registerMorrowindData();
      return { count, fileCount: files.length };
    }, availableFiles);

    await ledger.checkOrDiag(
      page,
      'Phase 1: Retail Morrowind ESM/BSA files ingested into IndexedDB',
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
    await ledger.checkOrDiag(page, 'Phase 1: buildArmsFor(playerEntity) succeeded', Boolean(buildRes?.ok), JSON.stringify(buildRes?.ok), { session });

    await page.waitForFunction(async () => {
      try {
        const [{ fpArm }, { hasMwGearCatalog }] = await Promise.all([
          import('/src/combat/fpArm.js'),
          import('/src/systems/mwGearSets.js'),
        ]);
        const built = fpArm.built?.();
        return Boolean(fpArm.ready?.() && built?.ok && built?.catalog?.armors?.length > 0 && hasMwGearCatalog());
      } catch {
        return false;
      }
    }, null, { timeout: 60000 });

    const catInfo = await page.evaluate(async () => {
      const [{ MW_ARMOR_STYLES, MW_WEAPON_STYLES }, { isMwArmorStyleAvailable, isMwWeaponStyleAvailable }] = await Promise.all([
        import('/src/formats/morrowind/mwGearStyles.js'),
        import('/src/systems/mwGearSets.js'),
      ]);
      const armorAvail = Object.keys(MW_ARMOR_STYLES).filter((id) => isMwArmorStyleAvailable(id));
      const weaponAvail = Object.keys(MW_WEAPON_STYLES).filter((id) => isMwWeaponStyleAvailable(id));
      return {
        armorTotal: Object.keys(MW_ARMOR_STYLES).length,
        armorAvail: armorAvail.length,
        weaponTotal: Object.keys(MW_WEAPON_STYLES).length,
        weaponAvail: weaponAvail.length,
      };
    });
    await ledger.checkOrDiag(
      page,
      'Phase 1: All 16 armor styles & 6 weapon styles available in live catalog',
      catInfo.armorAvail === 16 && catInfo.weaponAvail === 6,
      JSON.stringify(catInfo),
      { session },
    );

    // Phase 2: Peaceful Guards & Standing NPCs 3D Body Composition
    const npcReport = await page.evaluate(async () => {
      const [
        { playerEntity },
        { folkLookOf },
        { personLook },
        { GUARD_TEXTURE },
        { peerBuildOpts },
        { composeWornArmor },
        { fpArm },
        { FACTION_TYPES, GUILD_GROUPS },
        { setPref },
      ] = await Promise.all([
        import('/src/characters/playerEntity.js'),
        import('/src/characters/folkBodies.js'),
        import('/src/characters/peopleBodies.js'),
        import('/src/characters/mobile/mobilePerson.js'),
        import('/src/net/peer/peerBodies.js'),
        import('/src/formats/morrowind/mwItemMap.js'),
        import('/src/combat/fpArm.js'),
        import('/src/formats/factionFile.js'),
        import('/src/systems/uiPrefs.js'),
      ]);

      setPref('mwGearSets', 'regional');
      const cat = fpArm.built()?.catalog;
      const prevRegion = playerEntity.regionIndex;
      const prevLevel = playerEntity.level;

      const checks = [];
      const guardCases = [
        { label: 'MW Lv3 Guard', region: 65, race: 'Dark Elf', level: 3, wantStyle: 'bonemold' },
        { label: 'MW Lv9 Guard', region: 65, race: 'Dark Elf', level: 9, wantStyle: 'indoril' },
        { label: 'MW Lv12 Guard', region: 65, race: 'Dark Elf', level: 12, wantStyle: 'royal_guard' },
        { label: 'Cyrodiil Lv3 Guard', region: 70, race: 'Imperial', level: 3, wantStyle: 'imperial_steel' },
        { label: 'Cyrodiil Lv9 Guard', region: 70, race: 'Imperial', level: 9, wantStyle: 'imperial_templar' },
        { label: 'Skyrim Lv3 Guard', region: 64, race: 'Nord', level: 3, wantStyle: 'nordic_fur' },
        { label: 'Skyrim Lv10 Guard', region: 64, race: 'Nord', level: 10, wantStyle: 'nordic_mail' },
        { label: 'Skyrim Lv13 Guard', region: 64, race: 'Nord', level: 13, wantStyle: 'stalhrim' },
        { label: 'Daggerfall Lv5 Guard', region: 17, race: 'Breton', level: 5, wantStyle: null },
      ];

      for (const tc of guardCases) {
        playerEntity.regionIndex = tc.region;
        playerEntity.level = tc.level;
        const look = folkLookOf({ guard: true, archive: GUARD_TEXTURE, gender: 0 }, tc.race, 12345);
        const gotStyles = [...new Set((look.items ?? []).filter((it) => it.group === 'Armor').map((it) => it.mwStyle ?? null))];
        const opts = peerBuildOpts(look);
        const comp = composeWornArmor({
          pieces: opts.armor,
          armors: cat.armors,
          clothes: cat.clothes,
          bodyPool: cat.parts,
          female: opts.female,
        });
        const armorAdds = comp.adds.filter((a) => a.piece?.mwStyle === tc.wantStyle);
        const okStyle = tc.wantStyle === null ? gotStyles.every((s) => s === null) : gotStyles.includes(tc.wantStyle);
        const okMesh = tc.wantStyle === null ? comp.adds.length > 0 : armorAdds.length > 0;
        checks.push({ label: tc.label, ok: okStyle && okMesh, gotStyles, addsCount: armorAdds.length });
      }

      // Standing NPC Knight in Morrowind
      playerEntity.regionIndex = 65;
      playerEntity.level = 9;
      const knightLook = personLook(
        {},
        { billboardArchiveIndex: 180, billboardRecordIndex: 0, questPerson: true, gender: 0, race: 4, nameSeed: 777, hash: 888 },
        { sgroup: -1, ggroup: GUILD_GROUPS.KnightlyOrder, type: FACTION_TYPES.KnightlyGuard, region: 65 },
      );
      const kStyles = [...new Set((knightLook?.items ?? []).filter((it) => it.group === 'Armor').map((it) => it.mwStyle ?? null))];
      const kOpts = peerBuildOpts(knightLook);
      const kComp = composeWornArmor({
        pieces: kOpts.armor,
        armors: cat.armors,
        clothes: cat.clothes,
        bodyPool: cat.parts,
        female: kOpts.female,
      });
      checks.push({
        label: 'Standing Knight NPC (MW Lv9)',
        ok: kStyles.some(Boolean) && kComp.adds.some((a) => a.piece?.mwStyle),
        gotStyles: kStyles,
        addsCount: kComp.adds.filter((a) => a.piece?.mwStyle).length,
      });

      playerEntity.regionIndex = prevRegion;
      playerEntity.level = prevLevel;
      return checks;
    });

    const npcFailed = npcReport.filter((c) => !c.ok);
    await ledger.checkOrDiag(
      page,
      `Phase 2: Guards & Standing NPCs resolve regional styles + 3D NIF meshes (${npcReport.length - npcFailed.length}/${npcReport.length})`,
      npcFailed.length === 0,
      JSON.stringify(npcFailed.length ? npcFailed : npcReport.map((c) => `${c.label}:${c.addsCount}`)),
      { session },
    );

    // Phase 3: Combat Mobs, 3D foeLook & Corpse Loot (both RRI OFF and RRI ON)
    const mobReport = await page.evaluate(async () => {
      const [
        { playerEntity },
        { ENEMY_BASICS },
        { makeEnemyEntity },
        { equipEnemy },
        { foeLook },
        { peerBuildOpts },
        { composeWornArmor },
        { fpArm },
        { modelIconUrl },
        { itemArmorValue },
        { itemLongName },
        { unitWeightInKg },
        { setPref },
        { setModSetting },
        { installRoleplayRealismModules },
      ] = await Promise.all([
        import('/src/characters/playerEntity.js'),
        import('/src/characters/enemy/enemyBasics.js'),
        import('/src/characters/enemy/enemyEntity.js'),
        import('/src/scenes/hostCombat.js'),
        import('/src/characters/foeBodies.js'),
        import('/src/net/peer/peerBodies.js'),
        import('/src/formats/morrowind/mwItemMap.js'),
        import('/src/combat/fpArm.js'),
        import('/src/ui/item/itemIconUrl.js'),
        import('/src/systems/armorMaterials.js'),
        import('/src/systems/item/itemInfo.js'),
        import('/src/systems/inventory.js'),
        import('/src/systems/uiPrefs.js'),
        import('/src/systems/modSettings.js'),
        import('/src/systems/roleplayRealismItems/rriInstall.js'),
      ]);

      setPref('mwGearSets', 'regional');
      installRoleplayRealismModules();
      const cat = fpArm.built()?.catalog;
      const prevRegion = playerEntity.regionIndex;
      const prevLevel = playerEntity.level;

      const cases = [
        { label: 'MW Watch Lv3 (Vanilla)', region: 65, level: 3, mobileType: 146, rri: false, wantStyle: 'bonemold' },
        { label: 'MW Watch Lv9 (Vanilla)', region: 65, level: 9, mobileType: 146, rri: false, wantStyle: 'indoril' },
        { label: 'Cyrodiil Watch Lv3 (Vanilla)', region: 70, level: 3, mobileType: 146, rri: false, wantStyle: 'imperial_steel' },
        { label: 'Skyrim Watch Lv10 (Vanilla)', region: 64, level: 10, mobileType: 146, rri: false, wantStyle: 'nordic_mail' },
        { label: 'Assassin Lv5 (Vanilla)', region: 17, level: 5, mobileType: 136, rri: false, wantStyle: 'dark_brotherhood' },
        { label: 'MW Watch Lv9 (RRI ON)', region: 65, level: 9, mobileType: 146, rri: true, wantStyle: 'indoril' },
        { label: 'Assassin Lv5 (RRI ON)', region: 17, level: 5, mobileType: 136, rri: true, wantStyle: 'dark_brotherhood' },
      ];

      const waitForIcons = async (items, mode) => {
        setPref('mwItemIcons', mode);
        const deadline = Date.now() + 12000;
        const out = [];
        for (const it of items) {
          let url = null;
          while (Date.now() < deadline) {
            url = modelIconUrl(it, 64, fpArm);
            if (url && url.startsWith('data:image/png')) break;
            await new Promise((r) => setTimeout(r, 100));
          }
          out.push({ name: itemLongName(it), ok: Boolean(url && url.startsWith('data:image/png')) });
        }
        return out;
      };

      const results = [];
      try {
        for (const tc of cases) {
          setModSetting('roleplay-realism-items', 'Enabled', tc.rri);
          setModSetting('roleplay-realism-items', 'realisticEnemyEquipment', tc.rri);
          playerEntity.regionIndex = tc.region;
          playerEntity.level = tc.level;

          const basics = ENEMY_BASICS[tc.mobileType];
          const entity = makeEnemyEntity(tc.mobileType, basics, {
            name: basics.name || 'Class',
            strength: 55, intelligence: 50, willpower: 50, agility: 55, endurance: 55, personality: 50, speed: 55, luck: 50,
            hitPointsPerLevel: 10, attackModifierFlags: 0,
          }, tc.level, () => 0.1, { exactLevel: true });

          equipEnemy(entity, tc.mobileType, tc.level, () => 0.1, { player: playerEntity });
          const foeObj = { entity, mobileType: tc.mobileType, gender: 'male', isGuard: tc.mobileType === 146 };
          const look = foeLook(foeObj);
          const opts = peerBuildOpts(look);
          const comp = composeWornArmor({
            pieces: opts.armor,
            armors: cat.armors,
            clothes: cat.clothes,
            bodyPool: cat.parts,
            female: opts.female,
          });

          const styledLoot = (entity.items ?? []).filter((it) => it?.mwStyle === tc.wantStyle);
          const validLoot = styledLoot.every((it) =>
            Number.isFinite(it.value) && it.value > 0
            && Number.isFinite(unitWeightInKg(it)) && unitWeightInKg(it) > 0
            && Number.isFinite(it.currentCondition) && it.currentCondition > 0
            && itemArmorValue(it) > 0
            && itemLongName(it).length > 3,
          );
          const icons3d = await waitForIcons(styledLoot.slice(0, 2), '3d-equip');
          const icons2d = await waitForIcons(styledLoot.slice(0, 2), '2d');

          const ok = Boolean(look)
            && look.items.some((it) => it.mwStyle === tc.wantStyle)
            && comp.adds.some((a) => a.piece?.mwStyle === tc.wantStyle)
            && styledLoot.length > 0
            && validLoot
            && icons3d.every((x) => x.ok)
            && icons2d.every((x) => x.ok);

          results.push({
            label: tc.label,
            ok,
            adds: comp.adds.filter((a) => a.piece?.mwStyle === tc.wantStyle).length,
            lootCount: styledLoot.length,
            sampleLoot: styledLoot[0] ? `${itemLongName(styledLoot[0])} (AC ${itemArmorValue(styledLoot[0])}, ${styledLoot[0].value}g)` : 'none',
            icons3d: icons3d.every((x) => x.ok),
            icons2d: icons2d.every((x) => x.ok),
          });
        }
      } finally {
        setModSetting('roleplay-realism-items', 'Enabled', false);
        setModSetting('roleplay-realism-items', 'realisticEnemyEquipment', false);
        setPref('mwItemIcons', '3d-equip');
        playerEntity.regionIndex = prevRegion;
        playerEntity.level = prevLevel;
      }
      return results;
    });

    const mobFailed = mobReport.filter((r) => !r.ok);
    await ledger.checkOrDiag(
      page,
      `Phase 3: Combat mobs 3D foeLook & corpse loot (Vanilla + RRI) (${mobReport.length - mobFailed.length}/${mobReport.length})`,
      mobFailed.length === 0,
      JSON.stringify(mobFailed.length ? mobFailed : mobReport),
      { session },
    );

    // Phase 4: Merchant Shop Stock (Armorer & WeaponSmith across provinces & levels)
    const shopReport = await page.evaluate(async () => {
      const [
        { playerEntity },
        { stockShopShelf, calculateCost },
        { BUILDING_TYPES },
        { itemLongName },
        { itemArmorValue },
        { modelIconUrl },
        { fpArm },
        { setPref },
      ] = await Promise.all([
        import('/src/characters/playerEntity.js'),
        import('/src/systems/shopStock.js'),
        import('/src/world/buildingNames.js'),
        import('/src/systems/item/itemInfo.js'),
        import('/src/systems/armorMaterials.js'),
        import('/src/ui/item/itemIconUrl.js'),
        import('/src/combat/fpArm.js'),
        import('/src/systems/uiPrefs.js'),
      ]);

      setPref('mwGearSets', 'regional');
      setPref('mwItemIcons', '3d-equip');
      const prevRegion = playerEntity.regionIndex;
      const prevLevel = playerEntity.level;

      const makeRng = (seed) => {
        let s = seed >>> 0 || 1;
        return () => {
          s = (s + 0x6d2b79f5) | 0;
          let t = Math.imul(s ^ (s >>> 15), 1 | s);
          t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
          return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
      };

      const scenarios = [
        { label: 'MW Lv3 Armorer', region: 65, level: 3, bt: BUILDING_TYPES.Armorer, forbid: ['glass', 'royal_guard', 'stalhrim'] },
        { label: 'MW Lv12 Armorer', region: 65, level: 12, bt: BUILDING_TYPES.Armorer, forbid: ['stalhrim', 'nordic_mail'] },
        { label: 'Cyrodiil Lv10 Armorer', region: 70, level: 10, bt: BUILDING_TYPES.Armorer, forbid: ['bonemold', 'chitin', 'stalhrim'] },
        { label: 'Skyrim Lv13 WeaponSmith', region: 64, level: 13, bt: BUILDING_TYPES.WeaponSmith, forbid: ['bonemold', 'chitin'] },
      ];

      const out = [];
      for (const sc of scenarios) {
        playerEntity.regionIndex = sc.region;
        playerEntity.level = sc.level;
        const styled = [];
        for (let i = 0; i < 6; i++) {
          const items = stockShopShelf({ buildingType: sc.bt, quality: 16 }, playerEntity, { rolls: makeRng(900 + i * 17), shelfIndex: i });
          for (const it of items) if (it?.mwStyle) styled.push(it);
        }
        const forbidden = styled.filter((it) => sc.forbid.includes(it.mwStyle));
        // Warm & check PNG icons for up to 3 stocked styled items
        const deadline = Date.now() + 8000;
        let iconsOk = true;
        for (const it of styled.slice(0, 3)) {
          let u = null;
          while (Date.now() < deadline) {
            u = modelIconUrl(it, 64, fpArm);
            if (u && u.startsWith('data:image/png')) break;
            await new Promise((r) => setTimeout(r, 80));
          }
          if (!u) iconsOk = false;
        }
        const pricesOk = styled.every((it) => calculateCost(it.value, 16) > 0 && (it.group !== 'Armor' || itemArmorValue(it) > 0));
        out.push({
          label: sc.label,
          ok: styled.length >= 2 && forbidden.length === 0 && pricesOk && iconsOk,
          count: styled.length,
          styles: [...new Set(styled.map((it) => it.mwStyle))],
          sample: styled[0] ? `${itemLongName(styled[0])} (${calculateCost(styled[0].value, 16)}g)` : 'none',
          forbidden: forbidden.map((it) => it.mwStyle),
        });
      }

      playerEntity.regionIndex = prevRegion;
      playerEntity.level = prevLevel;
      return out;
    });

    const shopFailed = shopReport.filter((s) => !s.ok);
    await ledger.checkOrDiag(
      page,
      `Phase 4: Merchant shops stock regional gear with level gates & valid icons (${shopReport.length - shopFailed.length}/${shopReport.length})`,
      shopFailed.length === 0,
      JSON.stringify(shopFailed.length ? shopFailed : shopReport),
      { session },
    );

    // Phase 5: Live Console mwgear command
    await probe.execConsole('mwgear status; mwgear set imperial_steel; mwgear set glass; mwgear weapon glass longsword', { waitFrameCount: 3 });
    const consoleAudit = await page.evaluate(async () => {
      const { playerEntity } = await import('/src/characters/playerEntity.js');
      const imp = (playerEntity.items ?? []).filter((it) => it?.mwStyle === 'imperial_steel');
      const gls = (playerEntity.items ?? []).filter((it) => it?.mwStyle === 'glass');
      return { imperialCount: imp.length, glassCount: gls.length };
    });
    await ledger.checkOrDiag(
      page,
      'Phase 5: Console mwgear grants full Imperial Steel & Glass sets + Glass Longsword',
      consoleAudit.imperialCount >= 8 && consoleAudit.glassCount >= 9,
      JSON.stringify(consoleAudit),
      { session },
    );

    await ledger.checkOrDiag(
      page,
      'Phase 5: Zero uncaught page errors',
      session.pageErrors.length === 0,
      JSON.stringify(session.pageErrors),
      { session },
    );

    const summary = ledger.summary();
    console.log('\n--- NPC / GUARD 3D REPORT ---', JSON.stringify(npcReport, null, 2));
    console.log('\n--- COMBAT MOB / LOOT REPORT ---', JSON.stringify(mobReport, null, 2));
    console.log('\n--- MERCHANT SHOP REPORT ---', JSON.stringify(shopReport, null, 2));
    console.log(`\nPROBE SUMMARY: ${summary.passed}/${summary.total} passed, ${summary.failed} failed`);
    if (summary.failed > 0) process.exitCode = 1;
    return summary;
  } catch (err) {
    if (activePage) {
      await captureFailureDiag(activePage, 'mwGearSetsProbe_error', { session }).catch(() => {});
    }
    throw err;
  } finally {
    await session.close();
  }
}

if (isMain(import.meta.url)) {
  runMwGearSetsProbe().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}
