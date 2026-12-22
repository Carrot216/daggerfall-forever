// @ts-check
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { MOBILE_TYPES } from '../../src/characters/mobile/mobileTypes.js';
import { LOCATION_TYPES } from '../../src/formats/mapsFile.js';
import { SKILLS } from '../../src/systems/skills.js';
import { equipTableOf, EQUIP_SLOTS } from '../../src/systems/equip.js';
import { setItemFields } from '../../src/systems/item/itemTemplates.js';
import {
  LivingTamrielConfig,
  LIVING_ENCOUNTER_SCALE,
  resetLivingConfig,
} from '../../src/systems/living/livingConfig.js';
import { restoreLivingSaveData } from '../../src/systems/living/livingDirector.js';
import { UNDEAD_HORDE_EVENT_ID } from '../../src/systems/living/undeadHorde.js';
import {
  LIVING_SITE_KINDS,
  LIVING_SITE_SAVE_VERSION,
  SITE_KEEP_DISTANCE_M,
  buildLivingSiteBlueprint,
  createLivingSceneHost,
} from '../../src/systems/living/livingWorldSpawner.js';

function makePlayer(level = 14) {
  return {
    level,
    goldPieces: 500,
    fatigue: 100,
    stats: { Personality: 60, Luck: 60, Intelligence: 70, Willpower: 70 },
    skills: {
      [SKILLS.Restoration]: 80,
      [SKILLS.Mysticism]: 80,
      [SKILLS.Etiquette]: 60,
    },
    legalRep: { 17: 0 },
    regionalReputations: { 17: 0 },
    sGroupReputations: new Array(11).fill(0),
    items: [],
  };
}

function makeHost({
  player = makePlayer(),
  feet = [0, 0, 0],
  inLocationRect = true,
  nowMin = 10000,
  spawnDelayMs = 0,
} = {}) {
  const pool = [];
  const messages = [];
  const notices = [];
  const openedChoices = [];
  let hostFeet = feet;
  const host = createLivingSceneHost({
    feet: () => hostFeet,
    ready: () => true,
    clock: () => nowMin,
    regionIndex: () => 17,
    locationRecord: () => ({ mapTableData: { mapId: 1700, locationType: LOCATION_TYPES.TownCity }, name: 'TestCity' }),
    inLocationRect: () => inLocationRect,
    onRoad: () => true,
    afloat: () => false,
    heightAt: () => 0,
    playerEntity: () => player,
    noticeDelayS: 0,
    noticeGuardMs: 0,
    showNotice: (rows) => notices.push(rows),
    spawn: async (mobileType, pos, opts) => {
      if (spawnDelayMs > 0) {
        await new Promise((r) => setTimeout(r, spawnDelayMs));
      }
      const rec = {
        mobileType,
        gender: opts?.gender ?? 'male',
        feet: [...pos],
        dead: false,
        entity: {
          health: 100,
          currentHealth: 100,
          maxHealth: 100,
          magicka: 50,
          fatigue: 100,
          items: [],
          activeEffects: [],
          eliteFoe: Boolean(opts?.eliteFoe),
        },
        ai: {
          feet: [...pos],
          yaw: opts?.yaw ?? 0,
          isHostile: false,
          detected: false,
          hasEncounteredPlayer: false,
          target: null,
          targetSenses: null,
        },
        opts,
      };
      pool.push(rec);
      return rec;
    },
    remove: (f) => {
      const idx = pool.indexOf(f);
      if (idx >= 0) pool.splice(idx, 1);
    },
    inPool: (f) => pool.includes(f),
    say: (msg) => messages.push(msg),
    openChoice: (spec) => openedChoices.push(spec),
  });
  return {
    host,
    pool,
    messages,
    notices,
    openedChoices,
    setFeet: (next) => { hostFeet = next; },
  };
}

const flushMicrotasks = () => new Promise((r) => setTimeout(r, 15));

test('LT site persistence: pre-choice Undead Horde round-trip preserves boss loot, reserve, and choice dialog', async () => {
  restoreLivingSaveData(null);
  resetLivingConfig();
  LivingTamrielConfig.encounterScale = LIVING_ENCOUNTER_SCALE.MID; // 30 undead -> 20 vanguard + 10 reserve

  const player = makePlayer(14);
  const src = makeHost({ player, feet: [10, 0, 10] });
  const bp = buildLivingSiteBlueprint({
    kind: LIVING_SITE_KINDS.URBAN_SKIRMISH,
    centerX: 18,
    centerZ: 18,
    heightAt: () => 0,
    regionIndex: 17,
    playerEntity: player,
    nowMinutes: 10000,
    forcedEventId: UNDEAD_HORDE_EVENT_ID,
  });
  const stood = src.host.standBlueprint(bp);
  await flushMicrotasks();

  assert.ok(stood.necromancerFoe, 'necromancer boss spawned');
  const sentinelLoot = setItemFields({
    group: 'MiscItems',
    templateIndex: 585,
    name: 'Sentinel Grimoire',
    currentCondition: 10,
    maxCondition: 10,
  });
  stood.necromancerFoe.entity.items = [sentinelLoot];
  const expectedReserve = [...stood.hordeReserve];
  assert.equal(expectedReserve.length, 10);

  const rawSnap = src.host.snapshotActiveSite({
    toNative: (p) => ({ x: p[0] + 1000, z: p[2] + 2000 }),
    groundFrameY: (_nx, _nz, y) => y - 5,
    pixel: { x: 42, y: 84 },
  });
  assert.ok(rawSnap);
  assert.equal(rawSnap.version, LIVING_SITE_SAVE_VERSION);
  assert.equal(rawSnap.state.interacted, false);

  // Must survive JSON serialization cleanly (no functions, no cycles)
  const snap = JSON.parse(JSON.stringify(rawSnap));

  // Restore into a fresh host with shifted local origin
  const dst = makeHost({ player, feet: [50, 10, 50] });
  const restored = dst.host.restoreActiveSite(snap, {
    fromNative: (nx, nz) => [nx - 1000 + 40, nz - 2000 + 40],
    restandY: (_nx, _nz, y) => y + 5 + 10,
    pixel: { x: 42, y: 84 },
  });
  assert.ok(restored);
  await flushMicrotasks();

  assert.equal(restored.interacted, false);
  assert.deepEqual(restored.hordeReserve, expectedReserve);
  assert.ok(restored.necromancerFoe, 'necromancer boss re-linked');
  assert.equal(restored.necromancerFoe.entity.items.length, 1);
  assert.equal(restored.necromancerFoe.entity.items[0].name, 'Sentinel Grimoire');
  assert.ok(Math.abs(restored.blueprint.center[0] - 58) < 1e-6);
  assert.ok(Math.abs(restored.blueprint.center[1] - 10) < 1e-6);

  // Approaching within interact distance still opens ChoiceWindow because interacted === false
  dst.setFeet([58, 10, 58]);
  dst.host.frame(1.1);
  assert.equal(dst.openedChoices.length, 1);
  assert.equal(restored.interacted, true);
});

test('LT site persistence: mid-combat Undead Horde preserves injured boss, dead minions, destroyed obelisk, reserve waves, and pendingOutcome victory', async () => {
  restoreLivingSaveData(null);
  resetLivingConfig();
  LivingTamrielConfig.encounterScale = LIVING_ENCOUNTER_SCALE.MID;

  const player = makePlayer(14);
  const src = makeHost({ player, feet: [0, 0, 0] });
  const bp = buildLivingSiteBlueprint({
    kind: LIVING_SITE_KINDS.URBAN_SKIRMISH,
    centerX: 8,
    centerZ: 8,
    heightAt: () => 0,
    regionIndex: 17,
    playerEntity: player,
    nowMinutes: 10000,
    forcedEventId: UNDEAD_HORDE_EVENT_ID,
  });
  const stood = src.host.standBlueprint(bp);
  await flushMicrotasks();

  stood.interacted = true;
  stood.pendingOutcome = {
    kind: LIVING_SITE_KINDS.URBAN_SKIRMISH,
    eventId: UNDEAD_HORDE_EVENT_ID,
    eventName: 'Undead Horde',
    targetSide: 'rebels',
    allySide: 'guards',
    allyLabel: 'City Watch',
    goldReward: 400,
    repF1Delta: 5,
    regionIndex: 17,
    destroyPropsOnWin: true,
  };
  // Injure boss and kill 3 minions + shatter destructibles before saving
  stood.necromancerFoe.entity.maxHealth = 240;
  stood.necromancerFoe.entity.health = 75;
  stood.necromancerFoe.entity.currentHealth = 75;
  const minions = stood.foes.filter((f) => f.isHordeMinion);
  for (let i = 0; i < 3; i++) {
    minions[i].dead = true;
    src.pool.splice(src.pool.indexOf(minions[i]), 1);
  }
  src.host.destroyDestructibles();
  const expectedMeshCount = stood.blueprint.meshes.length;
  const expectedLivingCount = stood.foes.filter((f) => !f.dead && src.pool.includes(f)).length;

  const snap = JSON.parse(JSON.stringify(src.host.snapshotActiveSite({ pixel: { x: 10, y: 20 } })));

  const dst = makeHost({ player, feet: [0, 0, 0] });
  const restored = dst.host.restoreActiveSite(snap, { pixel: { x: 10, y: 20 } });
  await flushMicrotasks();

  assert.equal(restored.blueprint.meshes.length, expectedMeshCount);
  assert.equal(restored.foes.length, expectedLivingCount);
  assert.equal(restored.necromancerFoe.entity.health, 75);
  assert.equal(restored.necromancerFoe.entity.maxHealth, 240);
  assert.equal(restored.interacted, true);
  assert.equal(typeof restored._spawnActor, 'function');

  // Tick frame: reserve waves should spawn via restored _spawnActor when living undead drop below threshold
  const postMinions = restored.foes.filter((f) => f.isHordeMinion);
  for (let i = 0; i < postMinions.length - 2; i++) {
    postMinions[i].dead = true;
  }
  restored.hordeWaveTimerS = 0;
  dst.host.frame(1.1);
  await flushMicrotasks();
  assert.ok(restored.hordeReserve.length < 10, 'reserve wave spawned after reload');

  // Finish the fight: kill all remaining rebels/boss and drain reserve -> pendingOutcome pays out
  restored.hordeReserve = [];
  for (const f of restored.foes) {
    if (f.livingRole === 'skirmish_rebel' || f.isHordeMinion || f.isHordeNecromancer) {
      f.dead = true;
    }
  }
  const goldBefore = player.goldPieces;
  dst.host.frame(1.1);
  assert.equal(restored.orderRestored, true);
  assert.equal(player.goldPieces, goldBefore + 400);
  assert.equal(dst.notices.length, 1);
  assert.equal(dst.host.snapshotActiveSite({ pixel: { x: 10, y: 20 } }), null, 'completed site returns null');
});

test('LT site persistence: async spawn race guard prevents premature victory while _pendingSpawns > 0', async () => {
  restoreLivingSaveData(null);
  resetLivingConfig();

  const player = makePlayer(10);
  const src = makeHost({ player });
  const bp = buildLivingSiteBlueprint({
    kind: LIVING_SITE_KINDS.URBAN_SKIRMISH,
    centerX: 6,
    centerZ: 6,
    heightAt: () => 0,
    regionIndex: 17,
    playerEntity: player,
    nowMinutes: 10000,
    forcedEventId: UNDEAD_HORDE_EVENT_ID,
  });
  const stood = src.host.standBlueprint(bp);
  await flushMicrotasks();
  stood.interacted = true;
  stood.pendingOutcome = {
    kind: LIVING_SITE_KINDS.URBAN_SKIRMISH,
    eventId: UNDEAD_HORDE_EVENT_ID,
    eventName: 'Undead Horde',
    targetSide: 'rebels',
    allySide: 'guards',
    goldReward: 250,
    repF1Delta: 5,
    regionIndex: 17,
  };
  const snap = JSON.parse(JSON.stringify(src.host.snapshotActiveSite({ pixel: { x: 5, y: 5 } })));

  // Slow spawner simulates async art loading
  const dst = makeHost({ player, spawnDelayMs: 35 });
  const restored = dst.host.restoreActiveSite(snap, { pixel: { x: 5, y: 5 } });
  assert.ok(restored._pendingSpawns > 0);

  // Frame ticks while spawns are still in flight must NOT trigger victory
  dst.host.frame(1.1);
  assert.equal(restored.orderRestored, undefined);
  assert.ok(restored.pendingOutcome, 'pendingOutcome preserved while _pendingSpawns > 0');

  await new Promise((r) => setTimeout(r, 55));
  assert.equal(restored._pendingSpawns, 0);
  assert.ok(restored.foes.length > 0);
});

test('LT site persistence: BANDIT_HOLDUP leaderCenter, WANDERING_ADVENTURER advDialog + equipTable, and failsafe rejections', async () => {
  restoreLivingSaveData(null);
  resetLivingConfig();

  const player = makePlayer(10);
  const src = makeHost({ player, inLocationRect: false });
  const holdupBp = buildLivingSiteBlueprint({
    kind: LIVING_SITE_KINDS.BANDIT_HOLDUP,
    centerX: 2,
    centerZ: 2,
    heightAt: () => 0,
    regionIndex: 17,
    playerEntity: player,
    nowMinutes: 10000,
    inTown: false,
  });
  const holdupSite = src.host.standBlueprint(holdupBp);
  await flushMicrotasks();

  // Give leader an equipped weapon and verify equipTableOf sync on restore
  const leader = holdupSite.foes.find((f) => f.livingRole === 'holdup_leader');
  assert.ok(leader);
  const sword = setItemFields({
    group: 'Weapons',
    templateIndex: 116,
    name: 'Test Longsword',
    currentCondition: 100,
    maxCondition: 100,
  });
  sword.equipSlot = EQUIP_SLOTS.RightHand;
  leader.entity.items = [sword];
  leader._advDialog = { kind: 'WANDERING_ADVENTURER', used: { duel: true }, extorted: false };

  const snap = JSON.parse(JSON.stringify(
    src.host.snapshotActiveSite({
      toNative: (p) => ({ x: p[0] + 500, z: p[2] + 500 }),
      pixel: { x: 11, y: 22 },
    }),
  ));
  assert.ok(snap.meta.leaderCenterNative);
  assert.equal(snap.meta.leaderCenter, undefined);

  // Failsafe rejections
  const dst = makeHost({ player, inLocationRect: false });
  assert.equal(dst.host.restoreActiveSite(null), null);
  assert.equal(dst.host.restoreActiveSite({ ...snap, version: 999 }), null);
  assert.equal(dst.host.restoreActiveSite({ ...snap, kind: LIVING_SITE_KINDS.NAVAL_SQUADRON }), null);
  assert.equal(dst.host.restoreActiveSite(snap, { pixel: { x: 99, y: 99 } }), null);

  dst.setFeet([SITE_KEEP_DISTANCE_M + 50, 0, 0]);
  assert.equal(dst.host.restoreActiveSite(snap, { pixel: { x: 11, y: 22 } }), null);

  // Valid restore
  dst.setFeet([0, 0, 0]);
  const restoredHoldup = dst.host.restoreActiveSite(snap, {
    fromNative: (nx, nz) => [nx - 500, nz - 500],
    pixel: { x: 11, y: 22 },
  });
  await flushMicrotasks();
  assert.ok(restoredHoldup);
  assert.ok(Array.isArray(restoredHoldup.blueprint.meta.leaderCenter));
  const restoredLeader = restoredHoldup.foes.find((f) => f.livingRole === 'holdup_leader');
  assert.ok(restoredLeader);
  assert.equal(restoredLeader._advDialog?.used?.duel, true);
  assert.equal(equipTableOf(restoredLeader.entity)[EQUIP_SLOTS.RightHand]?.name, 'Test Longsword');
  assert.equal(restoredLeader.entity.weapon?.name, 'Test Longsword');

  // Restoring an actor whose saved items lack equipSlot (e.g. equipEnemy() loadout) must NOT wipe spawn's equipTable
  const presetBlade = setItemFields({ group: 'Weapons', templateIndex: 113, name: 'Preset Blade', currentCondition: 100, maxCondition: 100 });
  const keepEquipHost = createLivingSceneHost({
    player: () => player,
    inPool: () => true,
    remove: () => {},
    spawn: async (mobileType, pos) => {
      const entity = { name: 'Spawned Knight', health: 40, maxHealth: 40, items: [], activeEffects: [] };
      equipTableOf(entity)[EQUIP_SLOTS.RightHand] = presetBlade;
      return { mobileType, entity, ai: { feet: [...pos], yaw: 0, isHostile: true } };
    },
    heightAt: () => 0,
    regionIndex: () => 17,
    inLocationRect: () => false,
    playerTravelPixel: () => ({ x: 11, y: 22 }),
    playerFeet: () => [0, 0, 0],
    clock: () => 10000,
    say: () => {},
    addBatches: () => {},
    removeBatches: () => {},
    refreshLights: () => {},
    openChoice: () => {},
  });
  const noSlotSnap = JSON.parse(JSON.stringify(snap));
  for (const a of noSlotSnap.actors) {
    a.items = [{ group: 'Weapons', templateIndex: 113, name: 'Loot Dagger', currentCondition: 100, maxCondition: 100 }];
  }
  const restoredNoSlot = keepEquipHost.restoreActiveSite(noSlotSnap, {
    fromNative: (nx, nz) => [nx - 500, nz - 500],
    pixel: { x: 11, y: 22 },
  });
  await flushMicrotasks();
  const keptActor = restoredNoSlot.foes.find((f) => f.livingRole === 'holdup_leader');
  assert.ok(keptActor);
  assert.equal(equipTableOf(keptActor.entity)[EQUIP_SLOTS.RightHand]?.name, 'Preset Blade');

  // NAVAL_SQUADRON never snapshots
  const navalBp = buildLivingSiteBlueprint({
    kind: LIVING_SITE_KINDS.NAVAL_SQUADRON,
    centerX: 0,
    centerZ: 0,
    heightAt: () => 0,
    regionIndex: 17,
    playerEntity: player,
    nowMinutes: 10000,
  });
  dst.host.standBlueprint(navalBp);
  assert.equal(dst.host.snapshotActiveSite({ pixel: { x: 11, y: 22 } }), null);
});

test('LT site persistence: source wiring in world.js, worldQuickSave.js, and save.js', () => {
  const worldSrc = fs.readFileSync(path.resolve('src/scenes/world.js'), 'utf8');
  const quickSaveSrc = fs.readFileSync(path.resolve('src/scenes/worldQuickSave.js'), 'utf8');
  const saveSrc = fs.readFileSync(path.resolve('src/systems/save/save.js'), 'utf8');

  assert.match(worldSrc, /get livingSceneHost\(\)\s*\{\s*return _livingSceneHost;\s*\}/);
  assert.match(worldSrc, /if\s*\(!inside && w\.livingSite\)\s*\{\s*livingSceneHostOf\(\)\.restoreActiveSite\(w\.livingSite,/);
  assert.match(worldSrc, /else if \(_mode\(\) !== 'exterior'\) _livingSceneHost\?\.clear\(\);/);

  assert.match(quickSaveSrc, /livingSite:\s*interior\s*\?\s*null\s*:\s*\(host\.livingSceneHost\?\.snapshotActiveSite\?\./);
  assert.match(saveSrc, /snap\?\.world\?\.livingSite\?\.actors/);
});
