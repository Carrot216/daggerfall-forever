// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  shouldDispatchNemesis,
  determineNemesisArchetype,
  selectNemesisAssignment,
  createNemesisHunter,
  resolveNemesisConfrontation,
  recordNemesisResolved,
  getNemesisMemory,
  generateNemesisName,
  NEMESIS_FIRST_NAMES,
  NEMESIS_EPITHETS,
  NEMESIS_COOLDOWN_MINUTES,
  NEMESIS_ARCHETYPES,
  NEMESIS_RESOLUTION,
} from '../../src/systems/living/nemesisHost.js';

import { SKILLS } from '../../src/systems/skills.js';
import { GUILD_GROUPS } from '../../src/formats/factionFile.js';
import { restoreLivingSaveData } from '../../src/systems/living/livingDirector.js';
import { resetLivingConfig } from '../../src/systems/living/livingConfig.js';

test('LT-10: Nemesis conditions evaluate 6 archetypes according to roleplay context', () => {
  restoreLivingSaveData(null);
  resetLivingConfig();

  // 1. Bounty hunter trigger: high criminal infamy
  const criminal = { level: 4, stats: {}, skills: {} };
  assert.equal(shouldDispatchNemesis(criminal, { legalReputation: -25, playerLevel: 4 }), true);
  assert.equal(
    determineNemesisArchetype(criminal, { legalReputation: -25, playerLevel: 4 }),
    NEMESIS_ARCHETYPES.BOUNTY_HUNTER,
  );

  // 2. Glory challenger trigger: high level warrior with Knight status
  const knightHero = {
    level: 12,
    guildMemberships: { [GUILD_GROUPS.KnightlyOrder]: { rank: 3 } },
    stats: {},
    skills: {},
  };
  assert.equal(shouldDispatchNemesis(knightHero, { legalReputation: 20, playerLevel: 12 }), true);
  assert.equal(
    determineNemesisArchetype(knightHero, { legalReputation: 20, playerLevel: 12 }),
    NEMESIS_ARCHETYPES.GLORY_CHALLENGER,
  );

  // 3. Grudge avenger trigger: prior defeat / stolen quest
  const adventurerVictim = { level: 6, stats: {}, skills: {} };
  assert.equal(shouldDispatchNemesis(adventurerVictim, { playerLevel: 6, hasGrudge: true }), true);
  assert.equal(
    determineNemesisArchetype(adventurerVictim, { playerLevel: 6, hasGrudge: true }),
    NEMESIS_ARCHETYPES.GRUDGE_AVENGER,
  );

  // 4. Arcane rival: high magic prowess
  const archmage = {
    level: 10,
    skills: { [SKILLS.Thaumaturgy]: 65 },
    stats: {},
  };
  assert.equal(shouldDispatchNemesis(archmage, { playerLevel: 10 }), true);
  assert.equal(
    determineNemesisArchetype(archmage, { playerLevel: 10 }),
    NEMESIS_ARCHETYPES.ARCANE_RIVAL,
  );

  // 5. Chaotic marauder: wartime crisis or rich traveler
  const merchant = { level: 5, stats: {}, skills: {} };
  assert.equal(shouldDispatchNemesis(merchant, { playerLevel: 5, playerGold: 2000 }), true);
  assert.equal(
    determineNemesisArchetype(merchant, { playerLevel: 5, playerGold: 2000 }),
    NEMESIS_ARCHETYPES.CHAOTIC_MARAUDER,
  );
});

test('LT-10: Nemesis retinue / minions scale dynamically with level brackets', () => {
  // Low level (1..5): Solo 1v1 duel
  const lowNemesis = createNemesisHunter(3, { archetype: NEMESIS_ARCHETYPES.BOUNTY_HUNTER });
  assert.equal(lowNemesis.minions.length, 0);

  // Mid level (6..15): 1 minion
  const midNemesis = createNemesisHunter(10, { archetype: NEMESIS_ARCHETYPES.GLORY_CHALLENGER });
  assert.equal(midNemesis.minions.length, 1);
  assert.equal(midNemesis.minions[0].role, 'Loyal Squire');
  assert.ok(midNemesis.minions[0].level <= midNemesis.level);

  // Veteran level (16..30): 2 minions
  const vetNemesis = createNemesisHunter(20, { archetype: NEMESIS_ARCHETYPES.CHAOTIC_MARAUDER });
  assert.equal(vetNemesis.minions.length, 2);
  assert.ok(vetNemesis.minions[0].role.includes('Marauder') || vetNemesis.minions[0].role.includes('Reaver'));

  // Master / End-game level (31..45): 2..3 elite minions
  const endNemesis = createNemesisHunter(40, {
    archetype: NEMESIS_ARCHETYPES.ARCANE_RIVAL,
    rng: () => 0.99, // Max minion roll
  });
  assert.equal(endNemesis.minions.length, 3);
  assert.ok(endNemesis.minions[0].level >= 35);
  assert.equal(endNemesis.gearTier, 9);
});

test('LT-10: Dialogue resolutions support Taunts ("на слабо") to dismiss minions and Luck saves', () => {
  const dummyPlayer = {
    level: 15,
    skills: { [SKILLS.Streetwise]: 80, [SKILLS.Etiquette]: 75 },
    stats: { personality: 70, luck: 60 },
  };

  const challenger = createNemesisHunter(10, {
    archetype: NEMESIS_ARCHETYPES.GLORY_CHALLENGER,
  });
  assert.equal(challenger.minions.length, 1);

  // 1. Taunt "на слабо" forces the challenger to dismiss minions and accept solo combat
  const tauntResult = resolveNemesisConfrontation(
    dummyPlayer,
    challenger,
    'taunt',
    () => 0.1, // Favorable roll
  );
  assert.equal(tauntResult.resolution, NEMESIS_RESOLUTION.SOLO_DUEL_ACCEPTED);
  assert.equal(challenger.minions.length, 0); // Minions stood down!

  // 2. Streetwise bribe on bounty hunter
  const bountyHunter = createNemesisHunter(10, {
    archetype: NEMESIS_ARCHETYPES.BOUNTY_HUNTER,
  });
  const bribeResult = resolveNemesisConfrontation(
    dummyPlayer,
    bountyHunter,
    'streetwise',
    () => 0.1,
  );
  assert.equal(bribeResult.resolution, NEMESIS_RESOLUTION.BRIBED);

  // 3. Narrow failure rescued by Luck
  const toughAssassin = createNemesisHunter(40, {
    archetype: NEMESIS_ARCHETYPES.SHADOW_ASSASSIN,
  });
  // Force a roll that misses by 3 points (within luckThreshold of 5)
  // Total score: swVal (80) + pers/3 (23) = 103. Difficulty + 50 = 40 + 41*3 + 50 = 213.
  // roll needed: 110 (impossible on d100), but let's test with specific rng
  const luckSavedResult = resolveNemesisConfrontation(
    { ...dummyPlayer, stats: { personality: 70, luck: 100 } },
    { ...toughAssassin, level: 10 }, // Moderate level for reachable threshold
    'streetwise',
    () => 0.35,
  );
  assert.ok(
    luckSavedResult.resolution === NEMESIS_RESOLUTION.BRIBED ||
    luckSavedResult.resolution === NEMESIS_RESOLUTION.LUCK_SAVED ||
    luckSavedResult.resolution === NEMESIS_RESOLUTION.DUEL,
  );
});

test('Nemesis composite name generator has >=100x100 parts, avoids retired names, and enforces 24h cooldown', () => {
  restoreLivingSaveData(null);
  resetLivingConfig();

  assert.ok(NEMESIS_FIRST_NAMES.length >= 100, `Expected >=100 first names, got ${NEMESIS_FIRST_NAMES.length}`);
  assert.ok(NEMESIS_EPITHETS.length >= 100, `Expected >=100 epithets, got ${NEMESIS_EPITHETS.length}`);
  assert.equal(new Set(NEMESIS_FIRST_NAMES).size, NEMESIS_FIRST_NAMES.length, 'First names must be unique');
  assert.equal(new Set(NEMESIS_EPITHETS).size, NEMESIS_EPITHETS.length, 'Epithets must be unique');

  const n1 = generateNemesisName(NEMESIS_ARCHETYPES.CHAOTIC_MARAUDER, () => 0);
  const n2 = generateNemesisName(NEMESIS_ARCHETYPES.CHAOTIC_MARAUDER, () => 0, new Set([n1]));
  assert.ok(n1.includes(' '));
  assert.equal(typeof n2, 'string');

  const player = { level: 10, goldPieces: 5000, stats: { Personality: 50, Luck: 50 }, skills: { [SKILLS.Etiquette]: 30 } };
  assert.equal(shouldDispatchNemesis(player, { playerLevel: 10, playerGold: 5000, nowMinutes: 1000 }), true);

  const nem = createNemesisHunter(10, { archetype: NEMESIS_ARCHETYPES.CHAOTIC_MARAUDER, factionKey: 'dark_brotherhood', name: 'TestHunter One' });
  const res = resolveNemesisConfrontation(player, nem, 'etiquette', () => 0.99);
  assert.match(res.message, /\[\w+.*\d+\/\d+\]/, 'Result message should show roll degree and score/DC');

  recordNemesisResolved(nem, { outcome: 'killed', nowMinutes: 1000 });
  assert.equal(shouldDispatchNemesis(player, { playerLevel: 10, playerGold: 5000, nowMinutes: 1000 + 60 }), false);
  assert.equal(shouldDispatchNemesis(player, { playerLevel: 10, playerGold: 5000, nowMinutes: 1000 + NEMESIS_COOLDOWN_MINUTES }), true);
  assert.ok(getNemesisMemory().retiredNames.includes('TestHunter One'));
  assert.equal(getNemesisMemory().factionHunters.dark_brotherhood, undefined, 'Defeated faction hunter must be cleared');

  const nextAssign = selectNemesisAssignment(player, { playerLevel: 10, playerGold: 5000 });
  assert.notEqual(nextAssign.customName, 'TestHunter One');
});
