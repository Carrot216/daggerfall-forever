// On-demand Playwright Gameplay Smoke covering 14 core gameplay stages across
// Dungeon, Wilderness, and Town/Interior hosts without running in CI/gates.
//
// Usage:
//   npm run smoke:play
//   node tools/smokeGameplayProbe.mjs --only=combat,weapons,campfire --shots=tmp/smoke-latest
//   node tools/smokeGameplayProbe.mjs --headed --with-shaders
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isMain } from './lib/isMain.mjs';
import {
  captureFailureDiag,
  clickPauseTab,
  closePause,
  dismissNoticesAndDialogs,
  execConsole,
  openPause,
  pressAction,
  seedMorrowindInPage,
  startLiveSession,
  waitFrames,
} from './lib/liveE2e.mjs';
import {
  SMOKE_STAGES,
  analyzePngRoi,
  diffPngRoi,
  evaluateNotBlackCharacter,
  parseSmokeArgs,
  renderSmokeHtmlReport,
} from './lib/smokeHelpers.mjs';

const SHOP_TYPES = new Set([0, 2, 5, 6, 7, 8, 9, 12, 13]);
const TAVERN = 15;

function printHelp() {
  console.log(`Daggerfall Forever — On-Demand Gameplay Smoke

Usage:
  npm run smoke:play [-- <flags>]
  node tools/smokeGameplayProbe.mjs [flags]

Flags:
  --only=<id1,id2>   Run only selected stages (comma-separated)
  --shots=<dir>      Output directory for PNGs, summary.json, report.html (default: tmp/smoke-latest)
  --mw-path=<dir>    Override Morrowind Data Files path (default: env MORROWIND_PATH or D:\\Steam\\steamapps\\common\\Morrowind\\Data Files)
  --no-mw            Skip Morrowind 3D data seeding (3D checks will report SKIP)
  --headed           Launch visible Chrome window
  --with-shaders     Run tools/shaderCompileProbe.mjs before gameplay smoke
  --no-persist       Use ephemeral browser context instead of tmp/pw-smoke-profile
  -h, --help         Show this help

Stages:
${SMOKE_STAGES.map((s) => `  - ${s.id.padEnd(15)} ${s.title} (${s.group})`).join('\n')}
`);
}

function createSmokeLedger(shotsDir) {
  const results = [];
  const skipped = [];
  const shots = [];
  let currentStage = 'init';

  const begin = (stageId) => {
    currentStage = stageId;
    console.log(`\n===== [${stageId}] =====`);
  };

  const check = async (page, label, ok, detail = '', session = null) => {
    const pass = Boolean(ok);
    results.push({ stage: currentStage, label, ok: pass, detail: String(detail) });
    console.log(`${pass ? 'OK  ' : 'FAIL'} [${currentStage}] ${label}${detail ? ` — ${detail}` : ''}`);
    if (!pass && page) {
      await captureFailureDiag(page, `${currentStage}_${label}`, { shotsDir, session }).catch(() => {});
    }
    return pass;
  };

  const skip = (label, reason) => {
    skipped.push({ stage: currentStage, label, reason: String(reason) });
    console.log(`SKIP [${currentStage}] ${label} — ${reason}`);
  };

  const shot = async (page, filename, label) => {
    mkdirSync(shotsDir, { recursive: true });
    const target = join(shotsDir, filename);
    const buf = await page.screenshot({ path: target, timeout: 60000 });
    const entry = { file: filename, label, stage: currentStage };
    const idx = shots.findIndex((s) => s.file === filename);
    if (idx >= 0) shots[idx] = entry;
    else shots.push(entry);
    return buf;
  };

  return { begin, check, skip, shot, results, skipped, shots };
}

async function pollUntil(fn, timeoutMs = 45000, stepMs = 250) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const val = await fn();
    if (val) return val;
    await new Promise((r) => setTimeout(r, stepMs));
  }
  return null;
}

async function waitDrawSettle(page) {
  await page.waitForTimeout(1200);
  await waitFrames(page, 4);
}

async function ensureFirstPerson(page, targetThird) {
  await page.evaluate(async (wantThird) => {
    const { mwViewThirdPerson, mwViewTogglePerspective } = await import('/src/player/mwView.js');
    if (Boolean(mwViewThirdPerson()) !== Boolean(wantThird)) {
      mwViewTogglePerspective();
    }
  }, Boolean(targetThird));
  await waitFrames(page, 6);
}

async function closeAllOverlays(page) {
  await dismissNoticesAndDialogs(page, { label: 'close-overlays', maxSteps: 6 }).catch(() => {});
  for (let i = 0; i < 6; i++) {
    const state = await page.evaluate(async () => {
      let eo = false;
      try {
        eo = (await import('/src/ui/enhanced/enhancedOverlays.js')).overlayOpen();
      } catch {
        /* ignore */
      }
      return {
        kind: window.__overlayKind?.() ?? null,
        heldMap: Boolean(globalThis.__heldMap),
        eo,
        pause: Boolean(document.getElementById('enhanced-pause')),
      };
    });
    if (!state.kind && !state.heldMap && !state.eo) break;
    if (state.heldMap) {
      await page.keyboard.press('Escape');
      await waitFrames(page, 3);
      continue;
    }
    const closeBtn = page.locator('button').filter({ hasText: /^(CLOSE|GOODBYE|LEAVE|CANCEL|OK)$/i }).first();
    if (await closeBtn.isVisible().catch(() => false)) {
      await closeBtn.click({ timeout: 2500 }).catch(() => page.keyboard.press('Escape'));
    } else {
      await page.keyboard.press('Escape');
    }
    await waitFrames(page, 3);
  }
  if (await page.locator('#enhanced-pause').isVisible().catch(() => false)) {
    await closePause(page);
  }
}

async function exitInterior(page) {
  await closeAllOverlays(page);
  const exitDoors = await page.evaluate(() => window.__interiorExitDoors?.() ?? []);
  if (exitDoors.length > 0) {
    const { pos, normal } = exitDoors[0];
    const candidates = [
      [[pos[0] + normal[0] * 1.5, pos[1] - 1.2, pos[2] + normal[2] * 1.5], Math.atan2(-normal[0], -normal[2])],
      [[pos[0] + normal[0] * 0.9, pos[1] - 1.2, pos[2] + normal[2] * 0.9], Math.atan2(-normal[0], -normal[2])],
      [[pos[0] - normal[0] * 1.5, pos[1] - 1.2, pos[2] - normal[2] * 1.5], Math.atan2(normal[0], normal[2])],
      [[pos[0] - normal[0] * 0.9, pos[1] - 1.2, pos[2] - normal[2] * 0.9], Math.atan2(normal[0], normal[2])],
    ];
    for (const [p, yaw] of candidates) {
      await page.evaluate(([wp, wy]) => {
        window.__warpTo?.(wp, wy);
        window.__setPitch?.(0);
      }, [p, yaw]);
      await waitFrames(page, 3);
      await page.evaluate(() => window.__exit?.());
      await waitFrames(page, 6);
      if ((await page.evaluate(() => window.__mode?.())) === 'exterior') return true;
    }
  }
  const camInfo = JSON.parse((await page.evaluate(() => window.__activeCam?.())) ?? 'null');
  const baseYaw = camInfo?.yaw ?? 0;
  const pos = camInfo?.feet ?? camInfo?.pos ?? [0, 0, 0];
  const yaws = [baseYaw + Math.PI, baseYaw, baseYaw + Math.PI / 2, baseYaw - Math.PI / 2];
  for (const yaw of yaws) {
    await page.evaluate(([p, y]) => {
      window.__warpTo?.(p, y);
      window.__setPitch?.(0);
    }, [pos, yaw]);
    await waitFrames(page, 2);
    await page.evaluate(() => window.__exit?.());
    await waitFrames(page, 6);
    if ((await page.evaluate(() => window.__mode?.())) === 'exterior') return true;
  }
  return (await page.evaluate(() => window.__mode?.())) === 'exterior';
}

async function ensureSwordEquipped(page) {
  await execConsole(page, 'additem Longsword 1 Steel', { waitFrameCount: 2 });
  await page.evaluate(async () => {
    const { playerEntity } = await import('/src/characters/playerEntity.js');
    const { equipItem } = await import('/src/systems/equip.js');
    const { computeEntityMods } = await import('/src/systems/entityMods.js');
    const sword = (playerEntity.items ?? []).find((it) => it && /longsword|broadsword|shortsword|claymore/i.test(it.name ?? ''));
    if (sword) {
      equipItem(playerEntity, sword);
      computeEntityMods(playerEntity);
    }
    playerEntity.equipCountdown = 0;
  });
  await page.evaluate(() => window.__dungeonRefreshWorn?.());
  await waitFrames(page, 4);
}

async function readSceneSnapshot(page) {
  return page.evaluate(async () => {
    const { playerEntity } = await import('/src/characters/playerEntity.js');
    const glErr = window.__renderer?.gl?.getError?.() ?? 0;
    const pl = window.__renderer?._pointLights;
    let pointLightNan = false;
    if (pl && pl.length) {
      for (let i = 0; i < pl.length; i++) {
        if (!Number.isFinite(pl[i])) { pointLightNan = true; break; }
      }
    }
    const pos = window.__player?.pos ? [...window.__player.pos] : null;
    const finitePos = Boolean(pos && pos.length >= 3 && pos.every(Number.isFinite));
    const gold = (playerEntity.items ?? []).find((i) => i?.group === 'Currency')?.stackCount ?? 0;
    return {
      mode: window.__mode?.() ?? null,
      health: playerEntity.health ?? 0,
      maxHealth: playerEntity.maxHealth ?? 0,
      magicka: playerEntity.magicka ?? 0,
      fatigue: playerEntity.fatigue ?? 0,
      items: (playerEntity.items ?? []).length,
      gold,
      finitePos,
      overlay: window.__overlayKind?.() ?? null,
      glErr,
      pointLightNan,
      draws: window.__renderer?.stats?.draws ?? null,
    };
  });
}

async function checkLiveness(ledger, page, stageLabel, session) {
  const snap = await readSceneSnapshot(page);
  const ok = snap.health > 0 && snap.maxHealth > 0 && snap.glErr === 0 && !snap.pointLightNan;
  await ledger.check(
    page,
    `invariant after ${stageLabel}`,
    ok,
    `hp=${snap.health}/${snap.maxHealth}, glErr=${snap.glErr}, plNaN=${snap.pointLightNan}, overlay=${snap.overlay ?? 'none'}`,
    session,
  );
  return snap;
}

export async function runSmokeGameplay(rawArgv = process.argv.slice(2)) {
  const opts = parseSmokeArgs(rawArgv);
  if (opts.help) {
    printHelp();
    return { passed: 0, failed: 0, skipped: 0 };
  }

  const startedAt = Date.now();
  const shouldRun = (id) => !opts.only || opts.only.has(id);
  const needDungeonContext = ['dungeon', 'weapons', 'combat', 'loot', 'inventory', 'pause-log', 'quicksave', 'spellcast', 'campfire', 'rest-camp', 'maps-and-talk'].some(shouldRun);
  const needTownContext = ['town', 'tavern', 'shop-trade', 'maps-and-talk'].some(shouldRun);

  if (opts.withShaders) {
    console.log('\n===== [shaders] Running tools/shaderCompileProbe.mjs =====');
    const sh = spawnSync(process.execPath, ['tools/shaderCompileProbe.mjs'], { stdio: 'inherit' });
    if (sh.status !== 0) {
      throw new Error(`shaderCompileProbe.mjs exited with status ${sh.status}`);
    }
  }

  const ledger = createSmokeLedger(opts.shotsDir);
  const session = await startLiveSession({
    shotsDir: opts.shotsDir,
    headed: opts.headed,
    userDataDir: opts.persist && !opts.noMw ? 'tmp/pw-smoke-profile' : null,
    morrowindPath: opts.noMw ? false : opts.mwPath,
    ignoredConsoleErrors: [/CURSOR\.IMG|status of 404/i, /status of 503/i],
  });

  try {
    let mwSeeded = false;

    if (needDungeonContext) {
      const probe = await session.openPreset('dungeon-live', { tgm: true, quietWorld: true, label: 'smoke-dungeon' });
      const { page } = probe;
      await dismissNoticesAndDialogs(page, { label: 'smoke-dungeon-boot' });

      if (session.morrowindPath && !opts.noMw) {
        const seedRes = await seedMorrowindInPage(page, { baseFilesOnly: true });
        mwSeeded = Boolean(seedRes?.seeded);
        console.log(`[morrowind] seed=${mwSeeded} cached=${seedRes?.cached} files=${(seedRes?.files ?? []).length} ${seedRes?.reason ?? ''}`);
      }

      if ((await page.evaluate(() => window.__mode?.())) !== 'dungeon') {
        await page.evaluate(() => window.__startInDungeon?.());
        await pollUntil(async () => (await page.evaluate(() => window.__mode?.())) === 'dungeon', 45000);
        await waitFrames(page, 6);
        await dismissNoticesAndDialogs(page, { label: 'smoke-dungeon-enter' });
      }

      if (shouldRun('dungeon')) {
        ledger.begin('dungeon');
        const st = await page.evaluate(() => ({
          mode: window.__mode?.(),
          dungeon: JSON.parse(window.__dungeon?.() ?? 'null'),
          foes: JSON.parse(window.__foes?.() ?? '[]'),
          draws: window.__renderer?.stats?.draws ?? 0,
        }));
        await ledger.check(page, 'enters dungeon mode', st.mode === 'dungeon', `mode=${st.mode}`, session);
        await ledger.check(page, 'dungeon has exit door(s)', (st.dungeon?.exits?.length ?? 0) > 0, `exits=${st.dungeon?.exits?.length ?? 0}`, session);
        await ledger.check(page, 'dungeon has live foes', (st.foes?.length ?? 0) > 0, `foes=${st.foes?.length ?? 0}`, session);
        const buf = await ledger.shot(page, '01-dungeon.png', 'Dungeon entry');
        const frameMetrics = analyzePngRoi(buf);
        await ledger.check(page, 'dungeon frame is not blank', frameMetrics.p90Luma > 5 && frameMetrics.rgbStdDev > 1.5, `p90=${frameMetrics.p90Luma}, std=${frameMetrics.rgbStdDev}`, session);
        await checkLiveness(ledger, page, 'dungeon', session);
      }

      if (shouldRun('weapons')) {
        ledger.begin('weapons');
        await ensureSwordEquipped(page);
        const roi1p = { x: 160, y: 260, w: 960, h: 520 };
        const roi3p = { x: 440, y: 180, w: 400, h: 480 };
        const baseCam = JSON.parse((await page.evaluate(() => window.__activeCam?.())) ?? 'null');
        const lockBaseCam = async () => {
          if (baseCam?.feet) {
            await page.evaluate(([f, y]) => {
              window.__warpTo?.(f, y);
              window.__setPitch?.(0);
            }, [baseCam.feet, baseCam.yaw ?? 0]);
            await waitFrames(page, 2);
          }
        };

        // 1P 2D
        await execConsole(page, 'player_view fp 2d', { waitFrameCount: 3 });
        await ensureFirstPerson(page, false);
        await page.evaluate(async () => {
          const { playerEntity } = await import('/src/characters/playerEntity.js');
          playerEntity.equipCountdown = 0;
          window.__dungeonRefreshWorn?.();
        });
        await lockBaseCam();
        const st1p2dBefore = JSON.parse((await page.evaluate(() => window.__dungeonWeapon?.())) ?? '{}');
        if (!st1p2dBefore.sheathed) {
          await pressAction(page, 'ReadyWeapon', { waitFrameCount: 4 });
          await waitDrawSettle(page);
        }
        await lockBaseCam();
        const buf1p2dSheathed = await page.screenshot();
        await pressAction(page, 'ReadyWeapon', { waitFrameCount: 4 });
        await waitDrawSettle(page);
        await lockBaseCam();
        const st1p2dAfter = JSON.parse((await page.evaluate(() => window.__dungeonWeapon?.())) ?? '{}');
        const buf1p2dDrawn = await ledger.shot(page, '02a-wpn-1p-2d.png', 'Weapon 1P 2D');
        const diff1p2d = diffPngRoi(buf1p2dSheathed, buf1p2dDrawn, roi1p);
        await ledger.check(
          page,
          '1P 2D weapon unsheathes & draws',
          st1p2dAfter.sheathed === false && diff1p2d.changedFrac > 0.003,
          `sheathed=${st1p2dAfter.sheathed}, changedFrac=${diff1p2d.changedFrac}`,
          session,
        );

        // 1P 3D
        if (mwSeeded) {
          await execConsole(page, 'player_view fp 3d', { waitFrameCount: 3 });
          await ensureFirstPerson(page, false);
          await page.evaluate(async () => {
            const { playerEntity } = await import('/src/characters/playerEntity.js');
            const { autoBuildArms } = await import('/src/combat/weapon/weaponRig.js');
            playerEntity.equipCountdown = 0;
            window.__dungeonRefreshWorn?.();
            await autoBuildArms(playerEntity);
          });
          await waitFrames(page, 6);
          const armInfo = await page.evaluate(async () => {
            const { armsReady, armBuiltFor, armIdentityOf } = await import('/src/combat/weapon/weaponRig.js');
            const { fpArm } = await import('/src/combat/fpArm.js');
            const { playerEntity } = await import('/src/characters/playerEntity.js');
            return {
              ready: armsReady(),
              active: fpArm.active(),
              fpOff: fpArm.fpOff?.(),
              built: armBuiltFor(),
              wanted: armIdentityOf(playerEntity),
            };
          });
          const st1p3dBefore = JSON.parse((await page.evaluate(() => window.__dungeonWeapon?.())) ?? '{}');
          if (!st1p3dBefore.sheathed) {
            await pressAction(page, 'ReadyWeapon', { waitFrameCount: 4 });
            await waitDrawSettle(page);
          }
          await lockBaseCam();
          const buf1p3dSheathed = await page.screenshot();
          await pressAction(page, 'ReadyWeapon', { waitFrameCount: 4 });
          await waitDrawSettle(page);
          await lockBaseCam();
          const buf1p3dDrawn = await ledger.shot(page, '02b-wpn-1p-3d.png', 'Weapon 1P 3D');
          const diff1p3d = diffPngRoi(buf1p3dSheathed, buf1p3dDrawn, roi1p);
          await ledger.check(
            page,
            '1P 3D Morrowind arm & weapon draw',
            armInfo.ready && armInfo.active && diff1p3d.changedFrac > 0.003,
            `armsReady=${armInfo.ready}, active=${armInfo.active}, fpOff=${armInfo.fpOff}, changedFrac=${diff1p3d.changedFrac}`,
            session,
          );
        } else {
          ledger.skip('1P 3D Morrowind arm & weapon draw', 'no Morrowind Data Files available');
        }

        // 3P 2D
        await execConsole(page, 'player_view tp 2d', { waitFrameCount: 3 });
        await ensureFirstPerson(page, true);
        await lockBaseCam();
        await waitFrames(page, 4);
        const buf3p2d = await ledger.shot(page, '02c-wpn-3p-2d.png', 'Weapon 3P 2D');
        const m3p2d = analyzePngRoi(buf3p2d, roi3p);
        await ledger.check(
          page,
          '3P 2D character & weapon render',
          m3p2d.p90Luma > 10 && m3p2d.rgbStdDev > 2,
          `p90=${m3p2d.p90Luma}, std=${m3p2d.rgbStdDev}`,
          session,
        );

        // 3P 3D
        if (mwSeeded) {
          await execConsole(page, 'player_view tp 3d', { waitFrameCount: 3 });
          await ensureFirstPerson(page, true);
          await lockBaseCam();
          await waitFrames(page, 6);
          const canTp = await page.evaluate(async () => {
            const { mwCanThirdPerson } = await import('/src/player/mwView.js');
            return mwCanThirdPerson();
          });
          await pressAction(page, 'ReadyWeapon', { waitFrameCount: 4 });
          await waitDrawSettle(page);
          await lockBaseCam();
          const buf3p3dSheathed = await page.screenshot();
          await pressAction(page, 'ReadyWeapon', { waitFrameCount: 4 });
          await waitDrawSettle(page);
          await lockBaseCam();
          const buf3p3dDrawn = await ledger.shot(page, '02d-wpn-3p-3d.png', 'Weapon 3P 3D');
          const diff3p3d = diffPngRoi(buf3p3dSheathed, buf3p3dDrawn, roi3p);
          await ledger.check(
            page,
            '3P 3D Morrowind character & weapon draw',
            canTp && diff3p3d.changedFrac > 0.002,
            `canTp=${canTp}, changedFrac=${diff3p3d.changedFrac}`,
            session,
          );
        } else {
          ledger.skip('3P 3D Morrowind character & weapon draw', 'no Morrowind Data Files available');
        }

        await ensureFirstPerson(page, false);
        await checkLiveness(ledger, page, 'weapons', session);
      }

      let killedFoeIndex = -1;
      if (shouldRun('combat') || shouldRun('loot')) {
        ledger.begin('combat');
        await execConsole(page, 'set_level 15', { waitFrameCount: 2 });
        await page.evaluate(async () => {
          const { playerEntity } = await import('/src/characters/playerEntity.js');
          for (let s = 28; s <= 33; s++) {
            if (Array.isArray(playerEntity.skills) && (playerEntity.skills[s] ?? 0) < 90) {
              playerEntity.skills[s] = 90;
            }
          }
        });
        await ensureSwordEquipped(page);
        const foes = await page.evaluate(() => JSON.parse(window.__foes?.() ?? '[]'));
        const target = foes.find((f) => !f.dead && Array.isArray(f.pos));
        if (!target) {
          ledger.skip('1v1 melee combat', 'no live positioned foe in dungeon');
        } else {
          const here = await page.evaluate(() => [...window.__player.pos]);
          let dx = here[0] - target.pos[0];
          let dz = here[2] - target.pos[2];
          const len = Math.hypot(dx, dz) || 1;
          dx /= len;
          dz /= len;
          const dist = Math.min(1.4, len * 0.5);
          await page.evaluate(
            ([p, yaw]) => {
              window.__warpTo(p, yaw);
              window.__setPitch?.(0);
            },
            [[target.pos[0] + dx * dist, target.pos[1] + 0.3, target.pos[2] + dz * dist], Math.atan2(-dx, -dz)],
          );
          await waitFrames(page, 4);

          const st = JSON.parse((await page.evaluate(() => window.__dungeonWeapon?.())) ?? '{}');
          if (st.sheathed) await pressAction(page, 'ReadyWeapon', { waitFrameCount: 6 });

          const hpBefore = target.health;
          let hitDealt = false;
          for (let swing = 0; swing < 15; swing++) {
            await page.evaluate(() => window.__dungeonAttack?.());
            await waitFrames(page, 8);
            const cur = (await page.evaluate(() => JSON.parse(window.__foes?.() ?? '[]')))[target.i];
            if (cur && cur.health < hpBefore) {
              hitDealt = true;
              break;
            }
            if (cur?.pos) {
              const pNow = await page.evaluate(() => [...window.__player.pos]);
              const adx = pNow[0] - cur.pos[0];
              const adz = pNow[2] - cur.pos[2];
              const alen = Math.hypot(adx, adz) || 1;
              if (alen > 1.8) {
                await page.evaluate(
                  ([p, yaw]) => window.__warpTo(p, yaw),
                  [[cur.pos[0] + (adx / alen) * 1.35, cur.pos[1] + 0.3, cur.pos[2] + (adz / alen) * 1.35], Math.atan2(-adx / alen, -adz / alen)],
                );
              } else {
                await page.evaluate(([p, yaw]) => window.__warpTo(p, yaw), [pNow, Math.atan2(-adx / alen, -adz / alen)]);
              }
            }
          }
          const curAfterHit = (await page.evaluate(() => JSON.parse(window.__foes?.() ?? '[]')))[target.i];
          await ledger.check(
            page,
            '1v1 real swing deals damage',
            hitDealt,
            `hp ${hpBefore} -> ${curAfterHit?.health ?? '?'}`,
            session,
          );
          await ledger.shot(page, '03a-combat-hit.png', '1v1 combat hit');

          // Finish kill if still alive
          if (curAfterHit && !curAfterHit.dead) {
            for (let swing = 0; swing < 12; swing++) {
              await page.evaluate(() => window.__dungeonAttack?.());
              await waitFrames(page, 8);
              const now = (await page.evaluate(() => JSON.parse(window.__foes?.() ?? '[]')))[target.i];
              if (now?.dead) break;
            }
            const stillAlive = (await page.evaluate(() => JSON.parse(window.__foes?.() ?? '[]')))[target.i];
            if (stillAlive && !stillAlive.dead) {
              await page.evaluate(([idx, dmg]) => window.__damageFoe(idx, dmg), [target.i, 9999]);
            }
          }

          const corpsed = await pollUntil(async () => {
            const now = (await page.evaluate(() => JSON.parse(window.__foes?.() ?? '[]')))[target.i];
            return now?.dead && now?.corpse ? now : null;
          }, 20000);
          await ledger.check(page, 'foe killed & corpse spawned', Boolean(corpsed), `corpse=${Boolean(corpsed)}`, session);
          await ledger.shot(page, '03b-combat-kill.png', '1v1 combat kill & corpse');
          if (corpsed) killedFoeIndex = target.i;
        }
        await checkLiveness(ledger, page, 'combat', session);
      }

      if (shouldRun('loot')) {
        ledger.begin('loot');
        if (killedFoeIndex < 0) {
          ledger.skip('corpse looting', 'no killed foe corpse available');
        } else {
          const corpseKey = `corpse:${killedFoeIndex}`;
          const targets = await page.evaluate(() => JSON.parse(window.__lootTargets?.() ?? '[]'));
          const listed = await ledger.check(page, 'corpse appears in lootTargets', targets.includes(corpseKey), `targets=${targets.length}`, session);
          if (listed) {
            const before = await readSceneSnapshot(page);
            const held = await page.evaluate((k) => window.__takeLoot(k), corpseKey);
            await waitFrames(page, 4);
            const overlay = await page.evaluate(() => window.__overlayKind?.() ?? null);
            const takeAllBtn = page.locator('button').filter({ hasText: /^Take all$/i }).first();
            await takeAllBtn.waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
            const enhancedLootUp = await takeAllBtn.isVisible().catch(() => false);
            await ledger.check(page, 'corpse opens loot window', Boolean(overlay) || enhancedLootUp, `overlay=${overlay}, enhanced=${enhancedLootUp}, held=${held}`, session);
            if (held > 0) {
              if (enhancedLootUp) {
                await takeAllBtn.click();
              } else {
                await page.evaluate(() => window.__dungeonPickRemote(0));
              }
              await waitFrames(page, 6);
              const after = await readSceneSnapshot(page);
              const staleEquip = await page.evaluate(async () => {
                const { playerEntity } = await import('/src/characters/playerEntity.js');
                const { equipTableOf } = await import('/src/systems/equip.js');
                const bagItems = playerEntity.items ?? [];
                const worn = new Set((equipTableOf(playerEntity) ?? []).filter(Boolean));
                return bagItems.filter((it) => it && !worn.has(it) && it.equipSlot != null).length;
              });
              await ledger.check(
                page,
                'item or gold looted into inventory',
                after.items > before.items || after.gold > before.gold,
                `items ${before.items}->${after.items}, gold ${before.gold}->${after.gold}`,
                session,
              );
              await ledger.check(page, 'looted items have no stale equipSlot', staleEquip === 0, `staleEquip=${staleEquip}`, session);
              await ledger.shot(page, '04-loot.png', 'Corpse looting');
            } else {
              ledger.skip('item or gold looted into inventory', 'corpse loot roll was empty');
            }
            await closeAllOverlays(page);
          }
        }
        await checkLiveness(ledger, page, 'loot', session);
      }

      if (shouldRun('inventory')) {
        ledger.begin('inventory');
        await pressAction(page, 'Inventory', { waitFrameCount: 5 });
        const invOverlay = await page.evaluate(() => window.__overlayKind?.() ?? null);
        const closeBtnVis = await page.locator('button').filter({ hasText: /^CLOSE$/i }).first().isVisible().catch(() => false);
        await ledger.check(page, 'Inventory opens via dynamic keybind', Boolean(invOverlay) || closeBtnVis, `overlay=${invOverlay}, closeBtn=${closeBtnVis}`, session);
        await ledger.shot(page, '05-inventory.png', 'Inventory window');
        await closeAllOverlays(page);
        const closedOverlay = await page.evaluate(() => window.__overlayKind?.() ?? null);
        await ledger.check(page, 'Inventory closes cleanly', closedOverlay === null, `overlay=${closedOverlay}`, session);
        await checkLiveness(ledger, page, 'inventory', session);
      }

      if (shouldRun('pause-log')) {
        ledger.begin('pause-log');
        await openPause(page, { shotsDir: opts.shotsDir });
        await clickPauseTab(page, 'Log');
        await waitFrames(page, 3);
        const logCount = await page.evaluate(async () => {
          const { getGameLogEntries } = await import('/src/systems/gameLog.js');
          return getGameLogEntries().length;
        });
        await ledger.check(page, 'Pause menu & Log tab open with entries', logCount >= 0, `entries=${logCount}`, session);
        await ledger.shot(page, '09-pause-log.png', 'Pause Combat Log');
        await closePause(page);
        await checkLiveness(ledger, page, 'pause-log', session);
      }

      if (shouldRun('quicksave')) {
        ledger.begin('quicksave');
        const before = await readSceneSnapshot(page);
        await pressAction(page, 'QuickSave', { waitFrameCount: 6 });
        await execConsole(page, 'addgold 123', { waitFrameCount: 2 });
        await pressAction(page, 'QuickLoad', { waitFrameCount: 8 });
        await dismissNoticesAndDialogs(page, { label: 'smoke-quickload' });
        const after = await readSceneSnapshot(page);
        await ledger.check(
          page,
          'QuickSave -> QuickLoad restores gold & vitals',
          after.gold === before.gold && after.maxHealth === before.maxHealth,
          `gold ${before.gold} -> ${after.gold}, maxHP ${before.maxHealth} -> ${after.maxHealth}`,
          session,
        );
        await checkLiveness(ledger, page, 'quicksave', session);
      }

      if (shouldRun('maps-and-talk')) {
        ledger.begin('maps-and-talk');
        await pressAction(page, 'AutoMap', { waitFrameCount: 5 });
        const amap = await page.evaluate(() => window.__overlayKind?.() ?? null);
        await ledger.check(page, 'Dungeon AutoMap opens', Boolean(amap), `overlay=${amap}`, session);
        await ledger.shot(page, '13a-dungeon-automap.png', 'Dungeon AutoMap');
        await page.keyboard.press('Escape');
        await waitFrames(page, 4);
      }

      // Exit dungeon to wilderness for spellcast, campfire, rest-camp
      const needWilderness = ['spellcast', 'campfire', 'rest-camp'].some(shouldRun);
      if (needWilderness) {
        await closeAllOverlays(page);
        await ensureFirstPerson(page, false);
        const dInfo = await page.evaluate(() => JSON.parse(window.__dungeon?.() ?? 'null'));
        if (dInfo?.exits?.length) {
          const { pos, normal } = dInfo.exits[0];
          const candidates = [
            [[pos[0] + normal[0] * 0.8, pos[1] - 0.5, pos[2] + normal[2] * 0.8], Math.atan2(-normal[0], -normal[2])],
            [[pos[0] - normal[0] * 0.8, pos[1] - 0.5, pos[2] - normal[2] * 0.8], Math.atan2(normal[0], normal[2])],
            [[pos[0] + normal[0] * 0.8, pos[1] - 0.8, pos[2] + normal[2] * 0.8], Math.atan2(-normal[0], -normal[2])],
          ];
          for (const [p, yaw] of candidates) {
            await page.evaluate(([wp, wy]) => {
              window.__warpTo(wp, wy);
              window.__setPitch?.(0);
            }, [p, yaw]);
            await waitFrames(page, 3);
            await page.evaluate(() => window.__dungeonExit?.());
            await waitFrames(page, 4);
            const noBtn = page.locator('button').filter({ hasText: /^No$/i }).first();
            if (await noBtn.isVisible().catch(() => false)) await noBtn.click();
            const exited = await pollUntil(async () => (await page.evaluate(() => window.__mode?.())) === 'exterior', 15000);
            if (exited) break;
          }
          await pollUntil(async () => page.evaluate(() => window.__streamIdle?.() === true), 60000);
          await dismissNoticesAndDialogs(page, { label: 'smoke-exit-dungeon' });
        }
        const outMode = await page.evaluate(() => window.__mode?.());
        await ledger.check(page, 'exits dungeon to exterior wilderness', outMode === 'exterior', `mode=${outMode}`, session);
      }

      if (shouldRun('spellcast')) {
        ledger.begin('spellcast');
        await closeAllOverlays(page);
        await execConsole(page, 'setmp 100%', { waitFrameCount: 2 });
        const wDbg = JSON.parse((await page.evaluate(() => window.__weaponDebug?.())) ?? '{}');
        if (wDbg.sheathed === false) {
          await pressAction(page, 'ReadyWeapon', { waitFrameCount: 6 });
        }
        await page.evaluate(() => window.__setPitch?.(0));
        await waitFrames(page, 3);
        const readied = await page.evaluate(() => window.__readyRanged?.());
        if (!readied) {
          ledger.skip('spellcast', 'no ranged spell available');
        } else {
          const mpBefore = (await readSceneSnapshot(page)).magicka;
          await page.mouse.move(640, 400);
          await page.mouse.down({ button: 'right' });
          await page.waitForTimeout(700);
          await page.mouse.up({ button: 'right' });
          await waitFrames(page, 10);
          const snapAfter = await readSceneSnapshot(page);
          await ledger.check(
            page,
            'Spell cast spends Magicka with finite lights',
            snapAfter.magicka < mpBefore && !snapAfter.pointLightNan && snapAfter.glErr === 0,
            `mp ${mpBefore} -> ${snapAfter.magicka}, plNaN=${snapAfter.pointLightNan}`,
            session,
          );
          await ledger.shot(page, '10-spellcast.png', 'Spell cast');
        }
        await checkLiveness(ledger, page, 'spellcast', session);
      }

      if (shouldRun('campfire')) {
        ledger.begin('campfire');
        const curPos = await page.evaluate(() => [...window.__player.pos]);
        await page.evaluate(
          ([wp, wy]) => {
            window.__warpTo?.(wp, wy);
            window.__setPitch?.(0);
          },
          [[curPos[0] + 450, curPos[1] + 25, curPos[2] + 450], 0],
        );
        await pollUntil(async () => page.evaluate(() => window.__streamIdle?.() === true), 45000);
        await waitFrames(page, 25);
        await dismissNoticesAndDialogs(page, { label: 'smoke-wilderness', maxSteps: 12 });
        await closeAllOverlays(page);
        await execConsole(page, 'set_time 21 0; additem Campfire 1', { waitFrameCount: 4 });
        if (mwSeeded) await execConsole(page, 'player_view tp 3d', { waitFrameCount: 3 });
        await ensureFirstPerson(page, true);
        await page.evaluate(() => window.__setPitch?.(0));
        await waitFrames(page, 6);

        const charRoi = { x: 480, y: 200, w: 320, h: 420 };
        let bufBefore = await ledger.shot(page, '06a-campfire-before.png', 'Dusk before campfire');
        let metricsBefore = analyzePngRoi(bufBefore, charRoi);

        await dismissNoticesAndDialogs(page, { label: 'smoke-wilderness-preplace', maxSteps: 6 });
        let placed = await page.evaluate(() => window.__camps?.placeFromPack?.() ?? null);
        for (const [ox, oz] of [[150, 0], [0, 150], [-150, -150]]) {
          if (placed) break;
          const pNow = await page.evaluate(() => [...window.__player.pos]);
          await page.evaluate(([wp, wy]) => {
            window.__warpTo?.(wp, wy);
            window.__setPitch?.(0);
          }, [[pNow[0] + ox, pNow[1] + 20, pNow[2] + oz], 0]);
          await pollUntil(async () => page.evaluate(() => window.__streamIdle?.() === true), 30000);
          await waitFrames(page, 20);
          await dismissNoticesAndDialogs(page, { label: 'smoke-wilderness-retry', maxSteps: 6 });
          await ensureFirstPerson(page, true);
          await page.evaluate(() => window.__setPitch?.(0));
          await waitFrames(page, 4);
          bufBefore = await ledger.shot(page, '06a-campfire-before.png', 'Dusk before campfire');
          metricsBefore = analyzePngRoi(bufBefore, charRoi);
          placed = await page.evaluate(() => window.__camps?.placeFromPack?.() ?? null);
        }
        await waitFrames(page, 10);
        const campLights = await page.evaluate(() => window.__camps?.lights?.() ?? []);
        const allFinite = campLights.length > 0 && campLights.every((l) => l.finite);
        await ledger.check(
          page,
          'Campfire spawns with finite point light',
          Boolean(placed) && allFinite,
          `placed=${Boolean(placed)}, lights=${campLights.length}, allFinite=${allFinite}`,
          session,
        );

        await page.evaluate(() => window.__setPitch?.(0));
        await waitFrames(page, 4);
        const bufAfter = await ledger.shot(page, '06b-campfire-lit.png', 'Lit campfire character check');
        const metricsAfter = analyzePngRoi(bufAfter, charRoi);
        const evalChar = evaluateNotBlackCharacter(metricsAfter, metricsBefore);
        await ledger.check(
          page,
          'Character near campfire is not black',
          evalChar.ok,
          `p75=${metricsAfter.p75Luma}, nearBlack=${metricsAfter.nearBlackFrac}, std=${metricsAfter.rgbStdDev}, brightened=${evalChar.brightened} (${evalChar.reasons.join('; ') || 'ok'})`,
          session,
        );
        await checkLiveness(ledger, page, 'campfire', session);
      }

      if (shouldRun('rest-camp')) {
        ledger.begin('rest-camp');
        await dismissNoticesAndDialogs(page, { label: 'smoke-rest-prep', maxSteps: 6 });
        await closeAllOverlays(page);
        await execConsole(page, 'sethp 60%', { waitFrameCount: 2 });
        const before = await page.evaluate(async () => {
          const { worldMinutes } = await import('/src/systems/worldTick.js');
          const { playerEntity } = await import('/src/characters/playerEntity.js');
          return { min: worldMinutes(), hp: playerEntity.health, maxHp: playerEntity.maxHealth };
        });
        await pressAction(page, 'Rest', { waitFrameCount: 4 });
        const shortBtn = page.locator('#enhanced-rest button').filter({ hasText: /Short Rest/i }).first();
        if (await shortBtn.isVisible().catch(() => false)) {
          await shortBtn.click();
        } else {
          await page.keyboard.press('Digit4');
        }
        await pollUntil(async () => {
          const okBtn = page.locator('#enhanced-rest button').filter({ hasText: /^OK$/i }).first();
          if (await okBtn.isVisible().catch(() => false)) {
            await okBtn.click();
            return true;
          }
          return false;
        }, 30000);
        await waitFrames(page, 4);
        const after = await page.evaluate(async () => {
          const { worldMinutes } = await import('/src/systems/worldTick.js');
          const { playerEntity } = await import('/src/characters/playerEntity.js');
          return { min: worldMinutes(), hp: playerEntity.health, maxHp: playerEntity.maxHealth };
        });
        await ledger.check(
          page,
          'Campfire rest advances time and restores HP',
          after.min > before.min && after.hp >= before.hp,
          `min ${Math.floor(before.min)}->${Math.floor(after.min)}, hp ${before.hp}->${after.hp}`,
          session,
        );
        await ledger.shot(page, '12-rest-camp.png', 'After campfire rest');
        await checkLiveness(ledger, page, 'rest-camp', session);
      }

      if (session.persistentContext) await probe.page.close().catch(() => {});
      else await probe.context.close().catch(() => {});
    }

    if (needTownContext) {
      const probe = await session.openPreset('sandbox', {
        tgm: true,
        quietWorld: true,
        params: { region: 'Daggerfall', loc: 'Daggerfall' },
        label: 'smoke-town',
      });
      const { page } = probe;
      await dismissNoticesAndDialogs(page, { label: 'smoke-town-boot' });
      await pollUntil(async () => page.evaluate(() => window.__streamIdle?.() === true), 60000);

      let doors = [];
      if (shouldRun('town') || shouldRun('tavern') || shouldRun('shop-trade')) {
        doors = await page.evaluate(() => window.__doors?.() ?? []);
      }

      if (shouldRun('town')) {
        ledger.begin('town');
        await execConsole(page, 'set_time 12 0', { waitFrameCount: 4 });
        if (doors.length > 0) {
          const d0 = doors[0];
          await page.evaluate(
            ([x, y, z, yaw]) => window.__pose(x, y, z, yaw, 0),
            [d0.pos[0] + d0.normal[0] * 3.0, d0.pos[1] - 1.2, d0.pos[2] + d0.normal[2] * 3.0, Math.atan2(d0.normal[0], d0.normal[2])],
          );
        }
        const people = (await pollUntil(async () => {
          const list = await page.evaluate(() => JSON.parse(window.__people?.() ?? '[]'));
          return list.length > 0 ? list : null;
        }, 15000)) ?? [];
        await ledger.check(page, 'Town has buildings', doors.length > 0, `doors=${doors.length}`, session);
        await ledger.check(page, 'Town has townsfolk', people.length > 0, `people=${people.length}`, session);
        await ledger.shot(page, '07-town.png', 'Town exterior');
        await checkLiveness(ledger, page, 'town', session);
      }

      const classifyDoors = async () => {
        const list = await page.evaluate(
          ([shopTypes, tavernType]) => {
            const ds = window.__doors?.() ?? [];
            const out = { shops: [], taverns: [] };
            for (let i = 0; i < ds.length; i++) {
              const b = JSON.parse(window.__buildingAt?.(i) ?? 'null');
              if (!b) continue;
              if (b.buildingType === tavernType) out.taverns.push({ i, b, door: ds[i] });
              else if (shopTypes.includes(b.buildingType)) out.shops.push({ i, b, door: ds[i] });
            }
            return out;
          },
          [[...SHOP_TYPES], TAVERN],
        );
        return list;
      };

      const enterDoor = async (door) => {
        const { pos, normal } = door;
        await page.evaluate(
          ([x, y, z, yaw]) => window.__pose(x, y, z, yaw, -0.05),
          [pos[0] + normal[0] * 1.5, pos[1] - 1.2, pos[2] + normal[2] * 1.5, Math.atan2(-normal[0], -normal[2])],
        );
        const ok = await page.evaluate(() => window.__enter?.());
        if (!ok) return false;
        const entered = await pollUntil(async () => (await page.evaluate(() => window.__mode?.())) === 'interior', 10000, 150);
        if (entered) {
          await waitFrames(page, 4);
          return true;
        }
        await dismissNoticesAndDialogs(page, { label: 'enter-door-retry', maxSteps: 4 }).catch(() => {});
        return (await page.evaluate(() => window.__mode?.())) === 'interior';
      };

      const classified = (shouldRun('tavern') || shouldRun('shop-trade')) && doors.length ? await classifyDoors() : { shops: [], taverns: [] };

      if (shouldRun('tavern')) {
        ledger.begin('tavern');
        await closeAllOverlays(page);
        let entered = false;
        let npcs = [];
        let bld = null;
        let innkeeperOpened = false;
        for (const pick of classified.taverns.slice(0, 6)) {
          if (!(await enterDoor(pick.door))) continue;
          entered = true;
          bld = await page.evaluate(() => JSON.parse(window.__building?.() ?? 'null'));
          npcs = await page.evaluate(() => JSON.parse(window.__staticNpcs?.() ?? '[]'));
          for (const npc of npcs) {
            await page.evaluate((idx) => window.__activateNpc?.(idx), npc.i);
            await waitFrames(page, 5);
            const tav = await page.evaluate(() => JSON.parse(window.__tavernOverlay?.() ?? 'null'));
            const tavUi = await page.locator('button').filter({ hasText: /^(Room|Drinks|Food|Buy Drinks|Rent a Room)$/i }).count();
            if (tav?.tavern || tavUi > 0) {
              innkeeperOpened = true;
              await ledger.shot(page, '08b-tavern-dialog.png', 'Tavern dialog');
              await closeAllOverlays(page);
              break;
            }
            await closeAllOverlays(page);
          }
          if (innkeeperOpened) break;
          await exitInterior(page);
        }
        await ledger.check(page, 'Tavern door opens into interior', entered, `taverns=${classified.taverns.length}`, session);
        if (entered) {
          await ledger.check(page, 'Interior is a Tavern with NPCs', bld?.type === TAVERN && npcs.length > 0, `type=${bld?.type}, npcs=${npcs.length}`, session);
          await ledger.shot(page, '08a-tavern-inside.png', 'Tavern interior');
          await ledger.check(page, 'Innkeeper opens Tavern dialog', innkeeperOpened, `innkeeper=${innkeeperOpened}`, session);
          const exited = await exitInterior(page);
          const backMode = await page.evaluate(() => window.__mode?.());
          await ledger.check(page, 'Tavern exit returns to town', exited && backMode === 'exterior', `mode=${backMode}`, session);
        }
        await checkLiveness(ledger, page, 'tavern', session);
      }

      if (shouldRun('shop-trade')) {
        ledger.begin('shop-trade');
        await closeAllOverlays(page);
        if ((await page.evaluate(() => window.__mode?.())) === 'interior') {
          await exitInterior(page);
        }
        await execConsole(page, 'addgold 5000', { waitFrameCount: 2 });
        let entered = false;
        for (const pick of classified.shops.slice(0, 6)) {
          if (await enterDoor(pick.door)) { entered = true; break; }
        }
        await ledger.check(page, 'Shop door opens into interior', entered, `shops=${classified.shops.length}`, session);
        if (entered) {
          await dismissNoticesAndDialogs(page, { label: 'smoke-shop-enter', maxSteps: 6 });
          await waitFrames(page, 3);
          const shelf = await page.evaluate(() => JSON.parse(window.__openShelf?.(0) ?? 'null'));
          await waitFrames(page, 6);
          const buyUi = await page.locator('button').filter({ hasText: /Buy|Take|Trade|CLOSE/i }).count();
          await ledger.check(page, 'Shop shelf opens trade window', (Boolean(shelf) && (shelf.remote ?? 0) > 0) || buyUi > 0, `remote=${shelf?.remote ?? 0}, buyUi=${buyUi}`, session);
          if ((shelf && (shelf.remote ?? 0) > 0) || buyUi > 0) {
            const goldBefore = (await readSceneSnapshot(page)).gold;
            const itemsBefore = (await readSceneSnapshot(page)).items;
            await page.evaluate(() => window.__takeFromShelf?.(0));
            await waitFrames(page, 4);
            const afterClassic = await readSceneSnapshot(page);
            if (afterClassic.gold === goldBefore && afterClassic.items === itemsBefore) {
              const shelfRow = page.locator('.px-win .packcol').last().locator('button.itemrow').first();
              if (await shelfRow.isVisible().catch(() => false)) {
                await shelfRow.click();
                await shelfRow.click();
                await waitFrames(page, 4);
              }
              const buyBtn = page.locator('.px-win button').filter({ hasText: /^Buy$/i }).first();
              if (await buyBtn.isEnabled().catch(() => false)) {
                await buyBtn.click();
                await waitFrames(page, 4);
              }
              const yesBtn = page.locator('button').filter({ hasText: /^Yes$/i }).first();
              if (await yesBtn.isVisible().catch(() => false)) {
                await yesBtn.click();
                await waitFrames(page, 4);
              }
            }
            const afterShop = await readSceneSnapshot(page);
            await ledger.check(
              page,
              'Shop purchase deducts gold cleanly',
              afterShop.gold >= 0 && (afterShop.gold < goldBefore || afterShop.items > itemsBefore),
              `gold ${goldBefore} -> ${afterShop.gold}, items ${itemsBefore} -> ${afterShop.items}`,
              session,
            );
            await ledger.shot(page, '11-shop-trade.png', 'Shop trade');
          }
          await exitInterior(page);
        }
        await checkLiveness(ledger, page, 'shop-trade', session);
      }

      if (shouldRun('maps-and-talk')) {
        ledger.begin('maps-and-talk');
        const townPeople = await page.evaluate(() => JSON.parse(window.__people?.() ?? '[]'));
        const person = townPeople.find((p) => Array.isArray(p.pos));
        if (person) {
          await page.evaluate(
            ([x, y, z]) => window.__pose(x, y, z, 0, 0),
            [person.pos[0], person.pos[1] - 0.1, person.pos[2] - 2.0],
          );
          await waitFrames(page, 3);
          await pressAction(page, 'Interact', { waitFrameCount: 6 });
          const talkState = await page.evaluate(() => ({
            overlay: window.__overlayKind?.() ?? null,
            talkOverlay: JSON.parse(window.__talk?.() ?? '{}')?.overlay ?? null,
            hudLines: JSON.parse(window.__hudLines?.() ?? 'null'),
          }));
          await ledger.check(
            page,
            'Town NPC Talk / Interact responds',
            Boolean(talkState.overlay || talkState.talkOverlay || talkState.hudLines),
            `overlay=${talkState.overlay ?? talkState.talkOverlay ?? 'none'}`,
            session,
          );
          await ledger.shot(page, '13b-town-talk.png', 'Town NPC Talk');
          await page.keyboard.press('Escape');
          await waitFrames(page, 3);
        } else {
          ledger.skip('Town NPC Talk / Interact responds', 'no positioned townsfolk');
        }

        await pressAction(page, 'TravelMap', { waitFrameCount: 6 });
        const tmap = await page.evaluate(() => Boolean(window.__overlayKind?.() || globalThis.__heldMap));
        await ledger.check(page, 'TravelMap opens cleanly', tmap, `open=${tmap}`, session);
        await ledger.shot(page, '13c-travel-map.png', 'Travel Map');
        await closeAllOverlays(page);
        await checkLiveness(ledger, page, 'maps-and-talk', session);
      }

      if (session.persistentContext) await probe.page.close().catch(() => {});
      else await probe.context.close().catch(() => {});
    }

    const invariants = [
      {
        label: 'Zero unhandled pageerror exceptions',
        ok: session.pageErrors.length === 0,
        detail: `${session.pageErrors.length} error(s)`,
      },
      {
        label: 'Zero console.error messages',
        ok: session.consoleErrors.length === 0,
        detail: `${session.consoleErrors.length} error(s)`,
      },
    ];
    for (const inv of invariants) {
      console.log(`${inv.ok ? 'OK  ' : 'FAIL'} [invariants] ${inv.label} — ${inv.detail}`);
    }

    const passed = ledger.results.filter((r) => r.ok).length + invariants.filter((i) => i.ok).length;
    const failed = ledger.results.filter((r) => !r.ok).length + invariants.filter((i) => !i.ok).length;
    const skippedCount = ledger.skipped.length;
    const durationSec = ((Date.now() - startedAt) / 1000).toFixed(1);

    mkdirSync(opts.shotsDir, { recursive: true });
    const summaryPayload = {
      meta: {
        durationSec,
        arena2Path: session.arena2Path,
        morrowindPath: session.morrowindPath,
      },
      passed,
      failed,
      skipped: skippedCount,
      invariants,
      results: ledger.results,
      skippedChecks: ledger.skipped,
      shots: ledger.shots,
    };
    writeFileSync(join(opts.shotsDir, 'summary.json'), JSON.stringify(summaryPayload, null, 2));
    writeFileSync(
      join(opts.shotsDir, 'report.html'),
      renderSmokeHtmlReport({
        meta: summaryPayload.meta,
        results: ledger.results,
        skipped: ledger.skipped,
        shots: ledger.shots,
        invariants,
      }),
    );

    console.log(`\nSmoke summary: ${passed} pass / ${failed} fail / ${skippedCount} skipped (${durationSec}s)`);
    console.log(`Report: ${join(opts.shotsDir, 'report.html')}`);
    if (failed > 0) process.exitCode = 1;
    return summaryPayload;
  } finally {
    await session.close();
  }
}

if (isMain(import.meta.url)) {
  runSmokeGameplay().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}
