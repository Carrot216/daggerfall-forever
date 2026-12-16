import '../modsOff.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { FEATURES, checkFeature } from '../../src/systems/features.js';
import { whereIs } from '../../src/ui/settings/settingsMap.js';
import { setPref } from '../../src/systems/uiPrefs.js';
import { SKILLS } from '../../src/systems/skills.js';
import { RACES } from '../../src/systems/races.js';
import { createWeapon } from '../../src/combat/enemyEquipment.js';
import { WEAPONS, WEAPON_MATERIALS } from '../../src/characters/weapons.js';
import { COMPANION_SLOTS, companionsWithYou } from '../../src/systems/companionSlots.js';
import { snapshotPlayer, restorePlayer, savedItemLists, repairItemLists } from '../../src/systems/save/save.js';
import { modSaveRecords, restoreModSaveRecords } from '../../src/systems/modSaveData.js';
import {
  parleyRecruitingEnabled,
  parleyTownMonstersMode,
  PARLEY_REST_MINUTES,
  PARLEY_SAVE_VENDOR,
} from '../../src/systems/parley/parleyConfig.js';
import { ensureParleyState } from '../../src/systems/parley/parleyCore.js';
import {
  parleyPersonalityCap,
  parleyLanguageCap,
  parleySlotStatus,
  canRecruitParleyFoe,
  recruitParleyCompanion,
  setParleyCompanionStance,
  cycleParleyCompanionEpithet,
  sendParleyCompanionAway,
  callParleyCompanion,
  dismissParleyCompanion,
  rescueAllParleyCompanionItems,
  awardParleyCompanionXp,
  createParleyPartyAdapter,
  getParleyCompanions,
  getParleyCompanion,
  isPackCapable,
  isMonsterCompanion,
  parleyDisplayName,
  parleyWaitingReason,
  setParleyStandReasonProvider,
  sanitizeParleySaveData,
  _resetParleyPartyForTests,
} from '../../src/systems/parley/parleyParty.js';
import { createCrewAshore } from '../../src/scenes/crewAshore.js';
import { companionSlot } from '../../src/systems/naval/crewCompanions.js';
import {
  buildParleyDealsSpec,
  buildParleyCompanionSpec,
  buildParleyStanceSpec,
  buildParleyDismissSpec,
} from '../../src/systems/parley/parleyDialog.js';

function makePlayer({
  level = 8,
  skill = 70,
  personality = 70,
  gold = 500,
  items = [],
} = {}) {
  const skills = new Array(35).fill(skill);
  const skillUses = new Array(35).fill(0);
  return {
    isPlayer: true,
    name: 'Tester',
    raceId: RACES.Breton,
    level,
    gender: 'male',
    health: 100,
    maxHealth: 100,
    magicka: 50,
    maxMagicka: 50,
    fatigue: 100,
    maxFatigue: 100,
    goldPieces: gold,
    items: [...items],
    spells: [],
    skills,
    skillUses,
    stats: {
      strength: 60,
      intelligence: 60,
      willpower: 60,
      agility: 60,
      endurance: 60,
      personality,
      speed: 50,
      luck: 50,
    },
    career: {
      primarySkills: [],
      majorSkills: [],
      hitPointsPerLevel: 10,
      resistances: {},
      immunities: {},
      lowTolerances: {},
      criticalWeaknesses: {},
      specialAdvantages: {},
      forbiddenMaterials: 0,
      forbiddenArmor: 0,
      forbiddenShields: 0,
      weaponExpertise: 0,
      luck: 50,
    },
    spellbook: [],
    activeEffects: [],
    regionConditions: [],
    armorValues: [100, 100, 100, 100, 100, 100, 100],
    equipped: {},
    equip: () => {},
    unequip: () => {},
  };
}

function makeFoe({
  monsterType = 7, // Orc
  isClass = false,
  level = 5,
  rapport = 65,
  isQuestTarget = false,
  isBoss = false,
  pacified = true,
  isHostile = false,
  health = 40,
  maxHealth = 40,
  items = [],
  equipTable = {},
  player = null,
} = {}) {
  const foe = {
    dead: false,
    mobileType: monsterType,
    name: monsterType === 7 ? 'Orc' : 'Foe',
    isQuestFoe: isQuestTarget,
    ai: {
      isHostile,
      isGuard: false,
      feet: new Float32Array([0, 0, 0]),
      makeEnemyHostileToAttacker() {
        this.isHostile = true;
      },
    },
    pacified,
    entity: {
      name: monsterType === 7 ? 'Orc' : 'Foe',
      careerIndex: monsterType,
      mobileType: monsterType,
      isClass: Boolean(isClass),
      level,
      health,
      maxHealth,
      bossTraits: isBoss ? ['mighty'] : [],
      activeEffects: [],
      items: [...items],
      equipTable: { ...equipTable },
    },
  };
  if (pacified) {
    const st = ensureParleyState(foe, player ?? { skills: new Array(35).fill(60), stats: { personality: 60 } });
    st.rapport = rapport;
  }
  return foe;
}

test('Stage 3 settings contract: recruiting & town monsters registered and live-toggled', () => {
  for (const id of ['dff-parley-recruiting', 'dff-parley-town-monsters']) {
    const entry = FEATURES.find((f) => f.id === id);
    assert.ok(entry, `${id} should exist in FEATURES`);
    assert.deepEqual(checkFeature(entry), [], `checkFeature(${id}) should have no errors`);
    const loc = whereIs(`feat:${id}`);
    assert.equal(loc?.tab?.id, 'dff', `feat:${id} should be in dff tab`);
    assert.equal(loc?.section?.id, 'parley', `feat:${id} should be in parley section`);
  }
  assert.equal(parleyRecruitingEnabled(), true);
  assert.equal(parleyTownMonstersMode(), 'wait');

  setPref('dffParleyRecruiting', false);
  assert.equal(parleyRecruitingEnabled(), false);
  setPref('dffParleyRecruiting', true);

  setPref('dffParleyTownMonsters', 'follow');
  assert.equal(parleyTownMonstersMode(), 'follow');
  setPref('dffParleyTownMonsters', 'wait');
  assert.equal(parleyTownMonstersMode(), 'wait');
});

test('Stage 3 slot formulas: Personality 1-4 and Language 0-3 caps, independent of COMPANION_SLOTS', () => {
  _resetParleyPartyForTests();
  assert.equal(parleyPersonalityCap(makePlayer({ personality: 30 })), 1);
  assert.equal(parleyPersonalityCap(makePlayer({ personality: 40 })), 2);
  assert.equal(parleyPersonalityCap(makePlayer({ personality: 70 })), 3);
  assert.equal(parleyPersonalityCap(makePlayer({ personality: 100 })), 4);
  assert.equal(parleyPersonalityCap(makePlayer({ personality: 150 })), 4);

  assert.equal(parleyLanguageCap(makePlayer({ skill: 34 }), SKILLS.Orcish), 0);
  assert.equal(parleyLanguageCap(makePlayer({ skill: 35 }), SKILLS.Orcish), 1);
  assert.equal(parleyLanguageCap(makePlayer({ skill: 65 }), SKILLS.Orcish), 2);
  assert.equal(parleyLanguageCap(makePlayer({ skill: 95 }), SKILLS.Orcish), 3);

  const player = makePlayer({ personality: 70, skill: 65, level: 10 });
  const r1 = recruitParleyCompanion(makeFoe({ monsterType: 7, level: 5, rapport: 90, player }), player, { roll01: 0.01 });
  assert.equal(r1.ok, true);
  assert.equal(companionsWithYou(), 0, 'Parley companion must not consume COMPANION_SLOTS');
  assert.equal(COMPANION_SLOTS, 3);

  // Stat drain below cap must never delete already recruited companions
  player.stats.personality = 10;
  player.skills[SKILLS.Orcish] = 10;
  const list = getParleyCompanions();
  assert.equal(list.length, 1);
  const status = parleySlotStatus(player, SKILLS.Orcish);
  assert.equal(status.totalActive, 1);
  assert.equal(status.totalCap, 1);
  assert.equal(status.canRecruitSlot, false);
});

test('Stage 3 recruitment gates: level, boss/quest, Daedra Lord / Ancient Lich, rapport, OFF toggle', () => {
  _resetParleyPartyForTests();
  const player = makePlayer({ level: 5, skill: 70, personality: 100 });

  // Too high level (> player.level + 3)
  const hiLvl = canRecruitParleyFoe(makeFoe({ monsterType: 7, level: 9, rapport: 80, player }), player);
  assert.equal(hiLvl.ok, false);
  assert.equal(hiLvl.reason, 'levelTooHigh');

  // Daedra Lord (31) and Ancient Lich (33) require language >= 75
  const daedra = canRecruitParleyFoe(makeFoe({ monsterType: 31, level: 5, rapport: 80, player }), player);
  assert.equal(daedra.ok, false);
  assert.equal(daedra.reason, 'tooPowerful');

  const lich = canRecruitParleyFoe(makeFoe({ monsterType: 33, level: 5, rapport: 80, player }), player);
  assert.equal(lich.ok, false);
  assert.equal(lich.reason, 'tooPowerful');

  player.skills[SKILLS.Daedric] = 75;
  assert.equal(canRecruitParleyFoe(makeFoe({ monsterType: 31, level: 5, rapport: 80, player }), player).ok, true);

  // Low rapport (< 50)
  const lowRep = canRecruitParleyFoe(makeFoe({ monsterType: 7, level: 5, rapport: 49, player }), player);
  assert.equal(lowRep.ok, false);
  assert.equal(lowRep.reason, 'lowRapport');

  // Quest / boss foes
  const questFoe = canRecruitParleyFoe(makeFoe({ monsterType: 7, level: 5, rapport: 80, isQuestTarget: true, player }), player);
  assert.equal(questFoe.ok, false);
  assert.equal(questFoe.reason, 'ineligible');

  const bossFoe = canRecruitParleyFoe(makeFoe({ monsterType: 7, level: 5, rapport: 80, isBoss: true, player }), player);
  assert.equal(bossFoe.ok, false);
  assert.equal(bossFoe.reason, 'ineligible');

  // Recruiting toggle OFF
  setPref('dffParleyRecruiting', false);
  const offGate = canRecruitParleyFoe(makeFoe({ monsterType: 7, level: 5, rapport: 80, player }), player);
  assert.equal(offGate.ok, false);
  assert.equal(offGate.reason, 'disabled');
  setPref('dffParleyRecruiting', true);
});

test('Stage 3 save-safety & ITEM-WALK: snapshot/restore round-trip, repairItemLists, sanitize, dismiss & rescue', () => {
  _resetParleyPartyForTests();
  const player = makePlayer({ level: 10, skill: 70, personality: 70 });
  const sword = createWeapon(WEAPONS.Longsword, WEAPON_MATERIALS.Steel);
  sword.currentCondition = 1;
  sword.equipSlot = 19; // stale equipSlot to test sanitization

  const foe = makeFoe({ monsterType: 7, level: 6, rapport: 90, player });
  const res = recruitParleyCompanion(foe, player, { roll01: 0.01 });
  assert.equal(res.ok, true);
  assert.deepEqual(res.companion.items, [], 'newly recruited companion pack starts empty');
  res.companion.items.push(sword);

  // Snapshot & restore round-trip
  const snap = JSON.parse(JSON.stringify(snapshotPlayer(player, { classicMinutes: 100, modData: modSaveRecords() })));
  assert.ok(snap.modData && snap.modData[PARLEY_SAVE_VENDOR], 'modData["dff.parley"] must be in snapshot');

  const lists = savedItemLists(snap);
  assert.ok(lists.some((arr) => arr.some((it) => it.shortName === sword.shortName || it.name === sword.name)), 'savedItemLists must include companion pack');
  repairItemLists(lists);

  _resetParleyPartyForTests();
  assert.equal(getParleyCompanions().length, 0);
  const loaded = { isPlayer: true };
  const extras = restorePlayer(loaded, snap, new Map());
  restoreModSaveRecords(extras.modData);
  const restored = getParleyCompanions();
  assert.equal(restored.length, 1);
  assert.equal(restored[0].items.length, 1);
  assert.equal('equipSlot' in restored[0].items[0], false, 'equipSlot must be stripped on restore');

  // Corrupt save data sanitization must not throw
  const sanitized = sanitizeParleySaveData({
    v: 1,
    companions: [
      null,
      { mobile: 'bad' },
      { id: 'c1', mobile: 7, items: [{ shortName: 'Dagger', equipSlot: 18 }] },
    ],
  });
  assert.equal(sanitized.companions.length, 1);
  assert.equal('equipSlot' in sanitized.companions[0].items[0], false);

  // Dismiss returns pack items to playerEntity.items
  const beforeCount = player.items.length;
  const dis = dismissParleyCompanion(restored[0].id, player);
  assert.equal(dis.ok, true);
  assert.equal(dis.returnedCount, 1);
  assert.equal(player.items.length, beforeCount + 1);
  assert.equal('equipSlot' in player.items[player.items.length - 1], false);
  assert.equal(getParleyCompanions().length, 0);

  // rescueAllParleyCompanionItems returns all items when toggled OFF
  const res2 = recruitParleyCompanion(makeFoe({ monsterType: 7, level: 6, rapport: 90, player }), player, { roll01: 0.01 });
  assert.equal(res2.ok, true);
  res2.companion.items.push(createWeapon(WEAPONS.Dagger, WEAPON_MATERIALS.Iron));
  const rescued = rescueAllParleyCompanionItems(player);
  assert.equal(rescued.returnedCount, 1);
  assert.equal(getParleyCompanions()[0].items.length, 0);
});

test('Stage 3 lifecycle, XP leveling, adapter knock/wake, and UI specs <= 6 options', () => {
  _resetParleyPartyForTests();
  const player = makePlayer({ level: 10, skill: 70, personality: 70 });
  const r = recruitParleyCompanion(makeFoe({ monsterType: 7, level: 8, rapport: 85, player }), player, { roll01: 0.01 });
  assert.equal(r.ok, true);
  const comp = r.companion;

  // Pack & monster helpers
  assert.equal(isPackCapable(comp), true);
  assert.equal(isPackCapable({ careerIndex: 0 }), false); // Rat cannot carry packs
  assert.equal(isMonsterCompanion({ isClass: false }), true);
  assert.equal(isMonsterCompanion({ isClass: true }), false);

  // Stance & epithet & away/call
  assert.equal(setParleyCompanionStance(comp.id, 'defensive'), true);
  assert.equal(getParleyCompanion(comp.id).stance, 'defensive');
  const nameBefore = parleyDisplayName(comp);
  cycleParleyCompanionEpithet(comp.id);
  assert.notEqual(parleyDisplayName(comp), nameBefore);

  assert.equal(sendParleyCompanionAway(comp.id), true);
  assert.equal(getParleyCompanion(comp.id).state, 'away');
  assert.equal(callParleyCompanion(comp.id, 1000).ok, true);
  assert.equal(getParleyCompanion(comp.id).state, 'with');

  // Knock & wake lifecycle
  let woke = 0;
  const adapter = createParleyPartyAdapter({ onWake: () => { woke++; } });
  adapter.knock({}, comp.id, 5000);
  const knocked = getParleyCompanion(comp.id);
  assert.equal(knocked.state, 'resting');
  assert.equal(knocked.until, 5000 + PARLEY_REST_MINUTES);
  assert.equal(knocked.loyalty, 75);

  // Calling while resting fails until until
  assert.equal(callParleyCompanion(comp.id, 5100).ok, false);
  adapter.wake(5000 + PARLEY_REST_MINUTES);
  assert.equal(woke, 1);
  assert.equal(getParleyCompanion(comp.id).state, 'with');

  // XP leveling capped at player.level
  const leveled = awardParleyCompanionXp(comp.id, 5000, player);
  assert.equal(leveled, true);
  assert.ok(comp.level <= player.level);

  // Dialog specs stay <= 6 options
  const deals = buildParleyDealsSpec({ foe: makeFoe({ monsterType: 7, level: 8, rapport: 85, player }), playerEntity: player });
  assert.ok(deals.options.length <= 6);
  const compSpec = buildParleyCompanionSpec({ comp, playerEntity: player });
  assert.ok(compSpec.options.length <= 6);
  const stanceSpec = buildParleyStanceSpec({ comp });
  assert.ok(stanceSpec.options.length <= 6);
  const dismissSpec = buildParleyDismissSpec({ comp, playerEntity: player });
  assert.ok(dismissSpec.options.length <= 6);
});

test('Stage 3 regression guards: stable adapter member identity & female foe gender preservation', () => {
  _resetParleyPartyForTests();
  const player = makePlayer({ level: 10, skill: 70, personality: 70 });

  // Female foe via string gender and numeric GENDERS.Female (1)
  const f1 = makeFoe({ monsterType: 7, level: 6, rapport: 90, player });
  f1.gender = 'female';
  const r1 = recruitParleyCompanion(f1, player, { roll01: 0.01 });
  assert.equal(r1.ok, true);
  assert.equal(r1.companion.gender, 'female');

  const f2 = makeFoe({ monsterType: 7, level: 6, rapport: 90, player });
  f2.entity.gender = 1; // GENDERS.Female
  const r2 = recruitParleyCompanion(f2, player, { roll01: 0.01 });
  assert.equal(r2.ok, true);
  assert.equal(r2.companion.gender, 'female');

  // Adapter must return identical object references across consecutive reads (crewAshore list.indexOf invariant)
  const adapter = createParleyPartyAdapter();
  const firstRead = adapter.party;
  const secondRead = adapter.party;
  assert.equal(firstRead[0], secondRead[0]);
  assert.equal(firstRead[1], secondRead[1]);

  // Mutating epithet/HP updates the memoized object in place without changing identity
  const prevTitle = firstRead[0].title;
  cycleParleyCompanionEpithet(r1.companion.id);
  const thirdRead = adapter.party;
  assert.equal(thirdRead[0], firstRead[0]);
  assert.notEqual(thirdRead[0].title, prevTitle);

  // Dismissing removes from party cleanly
  dismissParleyCompanion(r1.companion.id, player);
  assert.equal(adapter.party.length, 1);
  assert.equal(adapter.party[0], firstRead[1]);
});

test('Stage 3 regression: parleyWaitingReason honors state & provider for town/interior', () => {
  _resetParleyPartyForTests();
  setParleyStandReasonProvider((c) => (isMonsterCompanion(c) ? 'town' : null));
  assert.equal(parleyWaitingReason({ state: 'with', isClass: false }), 'town');
  assert.equal(parleyWaitingReason({ state: 'with', isClass: true }), null);
  assert.equal(parleyWaitingReason({ state: 'away', isClass: false }), null);
  assert.equal(parleyWaitingReason({ state: 'resting', isClass: false }), null);
  assert.equal(parleyWaitingReason({ state: 'away', isClass: false }, { ignoreState: true }), 'town');

  setParleyStandReasonProvider((c) => (isMonsterCompanion(c) ? 'interior' : null));
  assert.equal(parleyWaitingReason({ state: 'with', isClass: false }), 'interior');
  _resetParleyPartyForTests();
  assert.equal(parleyWaitingReason({ state: 'with', isClass: false }), null);
});

test('Stage 3 regression: 2+ companions stand via createCrewAshore and Send Away -> Call respawns', async () => {
  _resetParleyPartyForTests();
  const player = makePlayer({ level: 12, skill: 95, personality: 80 });
  const r1 = recruitParleyCompanion(makeFoe({ monsterType: 128, isClass: true, level: 8, rapport: 90, player }), player, { roll01: 0.01 });
  const r2 = recruitParleyCompanion(makeFoe({ monsterType: 7, level: 6, rapport: 90, player }), player, { roll01: 0.01 });
  assert.equal(r1.ok, true);
  assert.equal(r2.ok, true);

  const adapter = createParleyPartyAdapter();
  const live = [];
  const place = {
    key: 'world:test',
    spawn: async (mobile, feet, o) => {
      const rec = {
        mobileType: mobile,
        dead: false,
        entity: { health: 50, maxHealth: 50, team: 'PlayerAlly', mobileTeam: 'PlayerAlly' },
        ai: { feet: [...feet], yaw: o.yaw, isHostile: false },
      };
      live.push(rec);
      return rec;
    },
    remove: (rec) => {
      const idx = live.indexOf(rec);
      if (idx >= 0) live.splice(idx, 1);
    },
    has: (rec) => live.includes(rec),
  };

  const ashore = createCrewAshore({
    party: () => adapter,
    place: () => place,
    leader: () => ({ feet: [10, 0, 10], yaw: 0, grounded: true }),
    now: () => 1000,
  });

  ashore.frame();
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(ashore.bodies().length, 2);
  assert.equal(live.length, 2);

  // Send Away removes body cleanly
  assert.equal(sendParleyCompanionAway(r2.companion.id), true);
  ashore.frame();
  assert.equal(ashore.bodies().length, 1);
  assert.equal(live.length, 1);

  // Call brings companion back into the world
  assert.equal(callParleyCompanion(r2.companion.id, 1005).ok, true);
  ashore.frame();
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(ashore.bodies().length, 2);
  assert.equal(live.length, 2);
});

test('Stage 3 regression: companionSlot preserves i=0,1 and fans out i=2,3', () => {
  const s0 = companionSlot(0, 0, 2);
  const s1 = companionSlot(0, 1, 2);
  assert.deepEqual(s0, [-1.1, -1.8]);
  assert.deepEqual(s1, [1.1, -1.8]);

  const s2 = companionSlot(0, 2, 4);
  const s3 = companionSlot(0, 3, 4);
  assert.deepEqual(s2, [-1.1, -3.3]);
  assert.deepEqual(s3, [1.1, -3.3]);
  assert.notDeepEqual(s2, s0);
  assert.notDeepEqual(s3, s1);
});

test('Stage 3 regression: world.js guards fast-travel, teleport race, and Aggressive target persistence', () => {
  const worldSrc = fs.readFileSync(path.resolve('src/scenes/world.js'), 'utf8');

  // 1. Travel Options roadside encounter loop skips companions/summons
  const travelStart = worldSrc.indexOf('// Peaceful roadside Living Tamriel encounters & War Skirmishes');
  assert.ok(travelStart > 0);
  const travelSlice = worldSrc.slice(travelStart, travelStart + 700);
  assert.match(travelSlice, /f\.companion\s*!=\s*null/);
  assert.match(travelSlice, /parley_companion/);

  // 2. companionPlace guards against mid-teleport/mid-load with worldMoveBusy()
  const cpStart = worldSrc.indexOf('function companionPlace(');
  assert.ok(cpStart > 0);
  const cpSlice = worldSrc.slice(cpStart, cpStart + 350);
  assert.match(cpSlice, /worldMoveBusy\(\)/);

  // 3. parleyAshore onFrame must not wipe rec.ai.target via resumeLive() right after acquiring nearest
  const paStart = worldSrc.indexOf('rec._parleyLastTgt = nearest;');
  assert.ok(paStart > 0);
  const paSlice = worldSrc.slice(paStart, paStart + 120);
  assert.doesNotMatch(paSlice, /resumeLive\s*\(/);
});
