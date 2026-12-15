import '../modsOff.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { FEATURES, checkFeature } from '../../src/systems/features.js';
import { whereIs } from '../../src/ui/settings/settingsMap.js';
import { setPref } from '../../src/systems/uiPrefs.js';
import { SKILLS } from '../../src/systems/skills.js';
import { enemyLanguageSkill } from '../../src/combat/formulas.js';
import { activateMobileEnemy } from '../../src/player/mobileEnemyActivate.js';
import { bestiaryRecord } from '../../src/systems/bestiary/bestiaryStore.js';
import {
  parleyEnabled,
  parleyMaxAttempts,
  parleyBeastsEnabled,
  PARLEY_COOLDOWN_MS,
} from '../../src/systems/parley/parleyConfig.js';
import {
  parleyLanguageSkill,
  parleyArchetype,
  canParleyInteract,
  canActivePacify,
  ensureParleyState,
  attemptActivePacify,
  tryPassiveBeastPacify,
  parleyActionChance,
  adjustParleyRapport,
} from '../../src/systems/parley/parleyCore.js';
import {
  parleyConverse,
  getParleyGiftOptions,
  executeParleyGift,
  parleySafePassage,
  formatDirectionHint,
  parleyGuidance,
} from '../../src/systems/parley/parleyServices.js';
import { buildParleyMainSpec } from '../../src/systems/parley/parleyDialog.js';

function makePlayer({ skill = 60, personality = 60, gold = 200, items = [] } = {}) {
  const skills = new Array(35).fill(skill);
  const skillUses = new Array(35).fill(0);
  return {
    isPlayer: true,
    level: 5,
    health: 100,
    maxHealth: 100,
    goldPieces: gold,
    items: [...items],
    skills,
    skillUses,
    stats: {
      strength: 50,
      intelligence: 50,
      willpower: 50,
      agility: 50,
      endurance: 50,
      personality,
      speed: 50,
      luck: 50,
    },
    activeEffects: [],
    career: {},
  };
}

function makeFoe({
  careerIndex = 7, // Orc
  mobileType = 7,
  isClass = false,
  isHostile = true,
  team = 'Orcs',
  feet = [0, 0, 0],
  hp = 50,
  maxHp = 50,
  extra = {},
  entityExtra = {},
} = {}) {
  return {
    dead: false,
    mobileType,
    ai: {
      isHostile,
      feet: new Float32Array(feet),
      target: { isPlayer: true },
      secondaryTarget: null,
      inSight: true,
      detected: true,
      giveUpTimer: 50,
      makeEnemyHostileToAttacker() {
        this.isHostile = true;
      },
    },
    entity: {
      isClass,
      careerIndex,
      mobileType,
      health: hp,
      maxHealth: maxHp,
      team,
      mobileTeam: team,
      activeEffects: [],
      ...entityExtra,
    },
    ...extra,
  };
}

test('Stage 1 settings contract: features, settingsMap, and live prefs toggling', () => {
  const ids = ['dff-parley', 'dff-parley-active', 'dff-parley-beasts'];
  for (const id of ids) {
    const entry = FEATURES.find((f) => f.id === id);
    assert.ok(entry, `Feature ${id} exists`);
    assert.deepEqual(checkFeature(entry), [], `checkFeature(${id}) has no errors`);
    const loc = whereIs(`feat:${id}`);
    assert.equal(loc?.tab?.id, 'dff', `${id} lives in DFF tab`);
    assert.equal(loc?.section?.id, 'parley', `${id} lives in parley section`);
  }

  try {
    setPref('dffParley', false);
    assert.equal(parleyEnabled(), false);
    setPref('dffParley', true);
    assert.equal(parleyEnabled(), true);

    setPref('dffParleyActive', '1');
    assert.equal(parleyMaxAttempts(), 1);
    setPref('dffParleyActive', 'off');
    assert.equal(parleyMaxAttempts(), 0);
    setPref('dffParleyActive', '3');
    assert.equal(parleyMaxAttempts(), 3);

    setPref('dffParleyBeasts', false);
    assert.equal(parleyBeastsEnabled(), false);
    setPref('dffParleyBeasts', true);
    assert.equal(parleyBeastsEnabled(), true);
  } finally {
    setPref('dffParley', true);
    setPref('dffParleyActive', '3');
    setPref('dffParleyBeasts', true);
  }
});

test('Language & beast resolution leaves vanilla enemyLanguageSkill untouched', () => {
  const rat = { isClass: false, careerIndex: 0 };
  const fish = { isClass: false, careerIndex: 39, basics: { team: 'Aquatic' } };

  assert.equal(enemyLanguageSkill(rat), -1, 'vanilla Rat stays -1');
  setPref('dffParleyBeasts', true);
  assert.equal(parleyLanguageSkill(rat), SKILLS.Spriggan);
  assert.equal(parleyLanguageSkill(fish), -1, 'aquatic Slaughterfish stays -1');

  setPref('dffParleyBeasts', false);
  assert.equal(parleyLanguageSkill(rat), -1);
  setPref('dffParleyBeasts', true);

  assert.equal(parleyArchetype({ isClass: false, careerIndex: 7 }, SKILLS.Orcish), 'orc');
  assert.equal(parleyArchetype({ isClass: false, careerIndex: 25 }, SKILLS.Daedric), 'daedra');
  assert.equal(parleyArchetype({ isClass: false, careerIndex: 2 }, SKILLS.Spriggan), 'sylvan');
  assert.equal(parleyArchetype({ isClass: false, careerIndex: 16 }, SKILLS.Giantish), 'giant');
  assert.equal(parleyArchetype({ isClass: false, careerIndex: 33 }, SKILLS.Etiquette), 'undead');
  assert.equal(parleyArchetype({ isClass: false, careerIndex: 0 }, SKILLS.Spriggan), 'beast');
  assert.equal(parleyArchetype({ isClass: true, careerIndex: 0 }, SKILLS.Etiquette), 'humanoid');
});

test('Strict exclusion gates reject quest foes, bosses, elites, guards, companions, and arena', () => {
  assert.equal(canParleyInteract(makeFoe()), true);
  assert.equal(canParleyInteract(makeFoe({ extra: { questBehaviour: {} } })), false);
  assert.equal(canParleyInteract(makeFoe({ extra: { isQuestFoe: true } })), false);
  assert.equal(canParleyInteract(makeFoe({ entityExtra: { pacifyImmune: true } })), false);
  assert.equal(canParleyInteract(makeFoe({ entityExtra: { bossTraits: ['wrath'] } })), false);
  assert.equal(canParleyInteract(makeFoe({ extra: { elite: true } })), false);
  assert.equal(canParleyInteract(makeFoe({ entityExtra: { revenant: { id: 'r1' } } })), false);
  assert.equal(canParleyInteract(makeFoe({ entityExtra: { apotheosisAvatar: true } })), false);
  assert.equal(canParleyInteract(makeFoe({ entityExtra: { bout: { id: 'b1', side: 0 } } })), false);
  assert.equal(canParleyInteract(makeFoe({ extra: { _isSparring: true } })), false);
  assert.equal(canParleyInteract(makeFoe({ extra: { companion: 'crew:1' } })), false);
  assert.equal(canParleyInteract(makeFoe({ extra: { shipmate: true } })), false);
  assert.equal(canParleyInteract(makeFoe({ extra: { livingRole: 'traveler' } })), false);
  assert.equal(canParleyInteract(makeFoe({ team: 'CityWatch' })), false);
  // Already pacified skeleton (from Pacify Undead spell) CAN be interacted with:
  assert.equal(
    canParleyInteract(makeFoe({ careerIndex: 15, mobileType: 15, isHostile: false, team: 'Undead' })),
    true,
  );
  // Hostile skeleton with no language cannot be active-pacified:
  assert.equal(
    canActivePacify(makeFoe({ careerIndex: 15, mobileType: 15, isHostile: true, team: 'Undead' })),
    false,
  );
});

test('Active pacify enforces reach, cooldown, attempt cap, tallies, and Bestiary', () => {
  const p = makePlayer({ skill: 80, personality: 80 });
  const orc = makeFoe();

  // Out of 10m range -> not handled (falls back to vanilla)
  const far = attemptActivePacify(orc, p, { distance: 12, sheathed: true, nowMs: 1000, roll01: 0 });
  assert.equal(far.handled, false);

  // Fail once at t=1000 -> tallies 1 for Orcish
  const f1 = attemptActivePacify(orc, p, { distance: 4, sheathed: true, nowMs: 1000, roll01: 0.999 });
  assert.equal(f1.handled, true);
  assert.equal(f1.pacified, false);
  assert.equal(f1.reason, 'failed');
  assert.equal(p.skillUses[SKILLS.Orcish], 1);

  // Double-tap within cooldown -> does not consume attempt
  const cd = attemptActivePacify(orc, p, { distance: 4, sheathed: true, nowMs: 1000 + PARLEY_COOLDOWN_MS - 100, roll01: 0 });
  assert.equal(cd.handled, true);
  assert.equal(cd.reason, 'cooldown');
  assert.equal(orc._parley.attemptsUsed, 1);

  // Succeed at t=6000 -> isHostile=false, target=null, tallies +3, records Bestiary
  const ok = attemptActivePacify(orc, p, { distance: 4, sheathed: true, nowMs: 6000, roll01: 0 });
  assert.equal(ok.handled, true);
  assert.equal(ok.pacified, true);
  assert.equal(orc.ai.isHostile, false);
  assert.equal(orc.ai.target, null);
  assert.equal(p.skillUses[SKILLS.Orcish], 4);
  assert.ok((bestiaryRecord(p, orc.mobileType)?.p ?? 0) >= 1);

  // Exhaustion cap test (mode '1')
  setPref('dffParleyActive', '1');
  const p2 = makePlayer({ skill: 10, personality: 10 });
  const mage = makeFoe({ isClass: true, careerIndex: 0, mobileType: 128 });
  const failClass = attemptActivePacify(mage, p2, { distance: 3, sheathed: false, nowMs: 1000, roll01: 0.999 });
  assert.equal(failClass.pacified, false);
  assert.equal(p2.skillUses[SKILLS.Etiquette], 0, 'Etiquette gets 0 on fail');
  const exhausted = attemptActivePacify(mage, p2, { distance: 3, sheathed: false, nowMs: 10000, roll01: 0 });
  assert.equal(exhausted.reason, 'exhausted');
  setPref('dffParleyActive', '3');
});

test('Passive Spriggan beast pacify works when dffParleyBeasts is on', () => {
  const p = makePlayer({ skill: 90, personality: 80 });
  const wolf = makeFoe({ careerIndex: 5, mobileType: 5, team: 'Bears' });
  const res = tryPassiveBeastPacify(wolf.ai, wolf.entity, wolf.mobileType, p, {
    sheathed: true,
    roll01: 0,
  });
  assert.equal(res?.pacified, true);
  assert.equal(res?.lang, SKILLS.Spriggan);
  assert.equal(wolf.ai.isHostile, false);
  assert.equal(p.skillUses[SKILLS.Spriggan], 3);
});

test('Rapport, gifts, Safe Passage (12m kin), truce break, and dialog spec', () => {
  const p = makePlayer({ skill: 85, personality: 80, gold: 100 });
  const lead = makeFoe({ isHostile: false, feet: [0, 0, 0] });
  const kinNear = makeFoe({ isHostile: true, feet: [5, 0, 0] });
  const kinFar = makeFoe({ isHostile: true, feet: [20, 0, 0] });
  const bossKin = makeFoe({ isHostile: true, feet: [3, 0, 0], entityExtra: { bossTraits: ['wrath'] } });

  const conv = parleyConverse(lead, p);
  assert.equal(conv.studiedNow, true);
  assert.equal(parleyConverse(lead, p).studiedNow, false);

  const gifts = getParleyGiftOptions(lead, p);
  assert.ok(gifts.some((g) => g.id === 'gold50'));
  const gRes = executeParleyGift(lead, p, 'gold50');
  assert.equal(gRes.ok, true);
  assert.equal(p.goldPieces, 50);

  assert.equal(parleyActionChance(p, lead, 35), 100);
  const sp = parleySafePassage(lead, p, { foes: [lead, kinNear, kinFar, bossKin], roll01: 0 });
  assert.equal(sp.ok, true);
  assert.equal(sp.calmedCount, 1);
  assert.equal(kinNear.ai.isHostile, false);
  assert.equal(kinFar.ai.isHostile, true);
  assert.equal(bossKin.ai.isHostile, true);

  // Breaking truce on 0 Rapport
  const angry = makeFoe({ isHostile: false });
  ensureParleyState(angry, p).rapport = 10;
  const brk = adjustParleyRapport(angry, p, -20);
  assert.equal(brk.broken, true);
  assert.equal(angry.ai.isHostile, true);

  // Dialog spec has <= 6 options
  const spec = buildParleyMainSpec({ foe: lead, playerEntity: p, inDungeon: true });
  assert.ok(spec.options.length > 0 && spec.options.length <= 6);
});

test('Dungeon guidance handles Float32Array positions and 8-point bearings', () => {
  const p = makePlayer({ skill: 80, personality: 70 });
  const foe = makeFoe({ isHostile: false });
  const playerFeet = new Float32Array([10, 0, 10]);

  const hint = formatDirectionHint(playerFeet, [10, 6, 30]); // +Z = north, +Y = above
  assert.equal(hint.dir, 'north');
  assert.equal(hint.elev, 'above you');
  assert.ok(hint.dist >= 20);

  const g = parleyGuidance(foe, p, {
    inDungeon: true,
    playerFeet,
    dungeonInfo: {
      exitPositions: [[25, 0, 10]], // +X = east
      lootPiles: [{ pos: [10, -5, 0] }], // -Z = south, below
      questTargets: [],
    },
    targetKind: 'exit',
    roll01: 0,
  });
  assert.equal(g.ok, true);
  assert.ok(g.message.includes('east'));
});

test('activateMobileEnemy preserves vanilla behavior when openParley is absent and skips info/steal', () => {
  const p = makePlayer();
  const foe = makeFoe({ isHostile: false });
  const lines = [];
  assert.equal(activateMobileEnemy(foe, 3, 'dialogue', p, { hud: (m) => lines.push(m) }), true);
  assert.ok(lines[0].includes('Orc'));

  let called = 0;
  const openParley = () => {
    called += 1;
    return true;
  };
  activateMobileEnemy(foe, 3, 'info', p, { hud: () => {}, openParley });
  assert.equal(called, 0, 'info mode skips openParley');
  activateMobileEnemy(foe, 3, 'steal', p, { hud: () => {}, openParley });
  assert.equal(called, 0, 'steal mode skips openParley');
  activateMobileEnemy(foe, 3, 'dialogue', p, { hud: () => {}, openParley });
  assert.equal(called, 1, 'dialogue mode invokes openParley');
});
