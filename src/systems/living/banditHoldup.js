// @ts-check
// ═══════════════════════════════════════════════════════════════════════════════
// BANDIT HOLDUP & NIGHTTIME MUGGING ENGINE (Living Tamriel)
//
// Ephemeral highway & nighttime urban bandit robbery encounter:
//  - Roads (day & night, much higher risk at night) + off-road wilds at night
//    + settlements strictly at night (18:00-06:00).
//  - Base gang size of 5 (1 elite leader/miniboss + 4 subordinates), scaled by
//    LivingTamrielConfig.encounterScale (5/10/20 outdoors, 5/10/14 in towns).
//  - 7-branch interactive ChoiceWindow resolution using canonical Living Tamriel
//    rolls (5 degrees: TRIUMPH, SUCCESS, PARTIAL, FAILURE, CRITICAL_FAILURE).
//  - Zero shadow state: mutates canonical playerEntity stores and factory items.
// ═══════════════════════════════════════════════════════════════════════════════

import { MOBILE_TYPES } from '../../characters/mobile/mobileTypes.js';
import { SKILLS, tallySkill } from '../skills.js';
import { SOCIAL_GROUPS, GUILD_GROUPS } from '../../formats/factionFile.js';
import {
  THE_THIEVES_GUILD,
  THE_DARK_BROTHERHOOD,
  MAX_REPUTATION,
  changeReputation,
} from '../faction/factionRep.js';
import { getFactionStanding, getSocialRep } from './reputationConsequences.js';
import { changeLegalRep } from '../court.js';
import {
  PRESENCE,
  LIVING_ENCOUNTER_SCALE,
  getLivingEncounterScale,
} from './livingConfig.js';
import { getRegionState, CRISIS_TYPE } from './regionState.js';
import { getActiveRoadIntelBuff, grantRoadIntelBuff } from './travelDirector.js';
import {
  LIVING_ROLL_DEGREE,
  resolveLivingRoll,
  computeRoleplayBribeMultiplier,
  readPlayerSkill,
} from './livingRolls.js';
import { composeBanditCampSubordinates, isTacticalPacksOn } from './tacticalPacks.js';
import { rollBossTraits } from '../bossTraits.js';
import { equipTableOf, unequipSlot } from '../equip.js';
import { addItem, goldStack } from '../inventory.js';
import { makePotion, potionRecipeKey, POTION_RECIPES } from '../potions.js';
import { setLightSource } from '../lightSource.js';
import { isBagItem } from '../../net/bagLaw.js';
import { isAnyLich } from '../necromancy/lichdomStatus.js';
import { isAscendedGod } from '../apotheosis/apotheosisLive.js';
import { checkCampFootprintSlope, snapPropToGround } from './campInjector.js';
import {
  bodyFits,
  lodgedIn as defaultLodgedIn,
  freeLodgedFeet as defaultFreeLodgedFeet,
  FOE_SPACING_GAP,
} from '../../characters/foeSpacing.js';

export const BANDIT_HOLDUP_BASE_COUNT = 5;
export const BANDIT_HOLDUP_TOWN_CAP = 14;
export const BANDIT_HOLDUP_COOLDOWN_MINUTES = 360;
export const BANDIT_HOLDUP_MAGIC_SKILL_MIN = 35;
export const BANDIT_HOLDUP_MAGIC_COST = 30;
export const BANDIT_HOLDUP_KIN_REP_MIN = 20;
export const BANDIT_HOLDUP_KINGPIN_REP_MIN = MAX_REPUTATION - 5;
export const BANDIT_HOLDUP_BETRAYAL_REP_PENALTY = -20;

export const HOLDUP_MIN_PLAYER_DIST_M = 3.5;
export const HOLDUP_MIN_ACTOR_SPACING_M = Math.max(1.4, FOE_SPACING_GAP);
export const HOLDUP_MAX_HEIGHT_DELTA_M = 3.5;

export const HOLDUP_CONTEXT = Object.freeze({
  ROAD_DAY: 'ROAD_DAY',
  ROAD_NIGHT: 'ROAD_NIGHT',
  WILD_NIGHT: 'WILD_NIGHT',
  TOWN_NIGHT: 'TOWN_NIGHT',
});

export const HOLDUP_OUTCOME = Object.freeze({
  SURRENDERED_STRIPPED: 'SURRENDERED_STRIPPED',
  SURRENDERED_PAUPER_BEATEN: 'SURRENDERED_PAUPER_BEATEN',
  FIGHT_FULL: 'FIGHT_FULL',
  FIGHT_REDUCED: 'FIGHT_REDUCED',
  FIGHT_DUEL_1V1: 'FIGHT_DUEL_1V1',
  FIGHT_DUEL_BODYGUARDS: 'FIGHT_DUEL_BODYGUARDS',
  FIGHT_ENRAGED: 'FIGHT_ENRAGED',
  PEACE_REWARDED: 'PEACE_REWARDED',
  PEACE_RELEASED: 'PEACE_RELEASED',
  PEACE_TOLL_PAID: 'PEACE_TOLL_PAID',
  INTIMIDATED_LOOT: 'INTIMIDATED_LOOT',
  INTIMIDATED_FLED: 'INTIMIDATED_FLED',
  BRIBE_TRIUMPH: 'BRIBE_TRIUMPH',
  BRIBE_PAID: 'BRIBE_PAID',
  BRIBE_HEAVY: 'BRIBE_HEAVY',
  ESCAPED_PICKPOCKET: 'ESCAPED_PICKPOCKET',
  ESCAPED: 'ESCAPED',
  ESCAPED_SCRAPED: 'ESCAPED_SCRAPED',
  MAGIC_FLED_LOOT: 'MAGIC_FLED_LOOT',
  MAGIC_FLED: 'MAGIC_FLED',
  MAGIC_HALF_SCORCHED: 'MAGIC_HALF_SCORCHED',
  KIN_PARTED: 'KIN_PARTED',
  KINGPIN_TRIBUTE: 'KINGPIN_TRIBUTE',
  KIN_BETRAYED_FIGHT: 'KIN_BETRAYED_FIGHT',
});

const BANDIT_LEADER_NAMES = Object.freeze([
  'Vorn',
  'Garrick',
  'Marek',
  'Draven',
  'Kael',
  'Torvald',
  'Rurik',
  'Sable',
  'Corvus',
  'Bram',
  'Harken',
  'Zaric',
]);

const LEADER_BOSS_TRAITS_POOL = Object.freeze([
  'wrathful',
  'bladeturning',
  'stoneskin',
  'warded',
  'curbing',
  'thorned',
]);

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function syncPlayerRegionRep(playerEntity, regionIndex, delta) {
  if (!playerEntity || typeof playerEntity !== 'object' || !delta) return;
  const cur = Number(
    playerEntity.legalRep?.[regionIndex] ?? playerEntity.regionalReputations?.[regionIndex] ?? 0,
  );
  const next = clamp(cur + delta, -100, 100);
  if (!playerEntity.legalRep || typeof playerEntity.legalRep !== 'object') {
    playerEntity.legalRep = {};
  }
  if (playerEntity.legalRep[regionIndex] == null) playerEntity.legalRep[regionIndex] = cur;
  changeLegalRep(playerEntity, regionIndex, next - cur);
  if (!playerEntity.regionalReputations || typeof playerEntity.regionalReputations !== 'object') {
    playerEntity.regionalReputations = {};
  }
  playerEntity.regionalReputations[regionIndex] = next;
}

function adjustUnderworldRep(playerEntity, delta) {
  if (!playerEntity || !delta) return;
  if (!Array.isArray(playerEntity.sGroupReputations)) {
    playerEntity.sGroupReputations = new Array(11).fill(0);
  }
  const cur = Number(playerEntity.sGroupReputations[SOCIAL_GROUPS.Underworld] ?? 0);
  playerEntity.sGroupReputations[SOCIAL_GROUPS.Underworld] = clamp(cur + delta, -100, 100);
}

function applyHealthRatioLoss(playerEntity, lossRatio) {
  if (!playerEntity || lossRatio <= 0) return 0;
  const maxHp = Math.max(10, Number(playerEntity.maxHealth ?? playerEntity.health ?? 50));
  const curHp = Math.max(1, Number(playerEntity.health ?? playerEntity.currentHealth ?? maxHp));
  const nextHp = Math.max(1, curHp - Math.max(1, Math.round(maxHp * lossRatio)));
  const lost = Math.max(0, curHp - nextHp);
  if (typeof playerEntity.health === 'number') playerEntity.health = nextHp;
  if (typeof playerEntity.currentHealth === 'number') playerEntity.currentHealth = nextHp;
  return lost;
}

function applyFatigueRatioLoss(playerEntity, lossRatio) {
  if (!playerEntity || lossRatio <= 0) return 0;
  const maxFat = Math.max(10, Number(playerEntity.maxFatigue ?? playerEntity.fatigue ?? 100));
  const curFat = Math.max(1, Number(playerEntity.fatigue ?? maxFat));
  const nextFat = Math.max(1, curFat - Math.max(1, Math.round(maxFat * lossRatio)));
  const lost = Math.max(0, curFat - nextFat);
  if (typeof playerEntity.fatigue === 'number') playerEntity.fatigue = nextFat;
  return lost;
}

function takePlayerGold(playerEntity, amount) {
  if (!playerEntity || amount <= 0) return 0;
  const cur = Math.max(0, Number(playerEntity.goldPieces ?? 0));
  const taken = Math.min(cur, Math.max(0, Math.trunc(amount)));
  playerEntity.goldPieces = Math.max(0, cur - taken);
  return taken;
}

function givePlayerGold(playerEntity, amount) {
  if (!playerEntity || amount <= 0) return 0;
  const cur = Math.max(0, Number(playerEntity.goldPieces ?? 0));
  const gain = Math.max(0, Math.trunc(amount));
  playerEntity.goldPieces = cur + gain;
  return gain;
}

function makeHealingPotion() {
  const recipe = POTION_RECIPES.find((r) => r.name === 'healing') ?? POTION_RECIPES[0];
  return recipe ? makePotion(potionRecipeKey(recipe.ingredients)) : null;
}

function makeResolution(patch = {}) {
  return {
    outcome: HOLDUP_OUTCOME.FIGHT_FULL,
    degree: null,
    rollResult: null,
    goldDelta: 0,
    hpLost: 0,
    fatigueLost: 0,
    magickaSpent: 0,
    lootItemName: null,
    repDelta: 0,
    underworldRepDelta: 0,
    roadIntelHours: 0,
    removeSubordinateRatio: 0,
    keepSubordinates: null,
    leaderHpRatio: 1,
    foeHpRatio: 1,
    scorchedCount: 0,
    startHostile: false,
    releaseSite: false,
    ...patch,
  };
}

/**
 * Computes total bandit gang size (1 elite leader + subordinates) from LT encounter scale.
 * Outdoors: 5 / 10 / 20. Towns: soft-capped at 5 / 10 / 14.
 * @param {{ scale?: number, inTown?: boolean }} [opts]
 * @returns {{ scale: number, total: number, leaderCount: number, subordinateCount: number }}
 */
export function computeBanditHoldupCounts({
  scale = getLivingEncounterScale(),
  inTown = false,
} = {}) {
  const s = scale >= LIVING_ENCOUNTER_SCALE.HIGH ? 4 : scale >= LIVING_ENCOUNTER_SCALE.MID ? 2 : 1;
  const rawTotal = BANDIT_HOLDUP_BASE_COUNT * s;
  const total = inTown ? Math.min(BANDIT_HOLDUP_TOWN_CAP, rawTotal) : rawTotal;
  return {
    scale: s,
    total,
    leaderCount: 1,
    subordinateCount: Math.max(1, total - 1),
  };
}

/**
 * Evaluates whether a Bandit Holdup should trigger in the current context.
 * @param {Object} [params]
 * @param {number} [params.nowMinutes=0]
 * @param {number} [params.lastHoldupMinute=-999999]
 * @param {boolean} [params.inTown=false]
 * @param {boolean} [params.onRoad=false]
 * @param {boolean} [params.isNight=false]
 * @param {boolean} [params.isAfloat=false]
 * @param {number} [params.presenceTier=PRESENCE.MID]
 * @param {number} [params.regionIndex=0]
 * @param {() => number} [params.rng=Math.random]
 * @returns {{ trigger: boolean, context: string|null, chance: number }}
 */
export function shouldTriggerBanditHoldup({
  nowMinutes = 0,
  lastHoldupMinute = -999999,
  inTown = false,
  onRoad = false,
  isNight = false,
  isAfloat = false,
  presenceTier = PRESENCE.MID,
  regionIndex = 0,
  rng = Math.random,
} = {}) {
  if (isAfloat || Number(presenceTier) <= PRESENCE.OFF) {
    return { trigger: false, context: null, chance: 0 };
  }
  if (inTown && !isNight) {
    return { trigger: false, context: null, chance: 0 };
  }
  if (!inTown && !onRoad && !isNight) {
    return { trigger: false, context: null, chance: 0 };
  }
  if (nowMinutes - lastHoldupMinute < BANDIT_HOLDUP_COOLDOWN_MINUTES) {
    return { trigger: false, context: null, chance: 0 };
  }

  const context = inTown
    ? HOLDUP_CONTEXT.TOWN_NIGHT
    : onRoad
      ? (isNight ? HOLDUP_CONTEXT.ROAD_NIGHT : HOLDUP_CONTEXT.ROAD_DAY)
      : HOLDUP_CONTEXT.WILD_NIGHT;

  const baseChance =
    context === HOLDUP_CONTEXT.ROAD_NIGHT
      ? 0.42
      : context === HOLDUP_CONTEXT.TOWN_NIGHT
        ? 0.32
        : context === HOLDUP_CONTEXT.ROAD_DAY
          ? 0.16
          : 0.10;

  const tierMult =
    presenceTier === PRESENCE.LIGHT ? 0.6 : presenceTier === PRESENCE.HIGH ? 1.5 : 1.0;

  const regState = getRegionState(regionIndex);
  const crisisBonus =
    regState?.crisis === CRISIS_TYPE.FAMINE ||
    regState?.crisis === CRISIS_TYPE.WAR ||
    regState?.crisis === CRISIS_TYPE.CIVIL_STRIFE
      ? 0.08
      : 0;
  const tensionBonus = Math.min(0.10, Math.max(0, Number(regState?.tension ?? 10)) / 250);

  let chance = baseChance * tierMult + crisisBonus + tensionBonus;
  if (!inTown && getActiveRoadIntelBuff(nowMinutes).active) {
    chance *= 0.5;
  }
  chance = clamp(chance, 0.03, 0.75);

  return {
    trigger: rng() < chance,
    context,
    chance,
  };
}

/**
 * Builds the elite bandit leader / miniboss specification.
 * @param {{ playerLevel?: number, inTown?: boolean, rng?: () => number }} [opts]
 */
export function buildBanditHoldupLeaderSpec({
  playerLevel = 1,
  inTown = false,
  rng = Math.random,
} = {}) {
  const lvl = Math.max(1, Math.floor(Number(playerLevel) || 1));
  const name = BANDIT_LEADER_NAMES[Math.floor(rng() * BANDIT_LEADER_NAMES.length)];

  const candidates = inTown
    ? [
        { className: 'Nightblade', mobileType: MOBILE_TYPES.Nightblade },
        { className: 'Assassin', mobileType: MOBILE_TYPES.Assassin },
        { className: 'Rogue', mobileType: MOBILE_TYPES.Rogue },
      ]
    : [
        { className: 'Warrior', mobileType: MOBILE_TYPES.Warrior },
        { className: 'Barbarian', mobileType: MOBILE_TYPES.Barbarian },
        { className: 'Spellsword', mobileType: MOBILE_TYPES.Spellsword },
        { className: 'Rogue', mobileType: MOBILE_TYPES.Rogue },
        ...(lvl >= 8
          ? [
              { className: 'Battlemage', mobileType: MOBILE_TYPES.Battlemage },
              { className: 'Knight', mobileType: MOBILE_TYPES.Knight },
            ]
          : []),
      ];

  const picked = candidates[Math.floor(rng() * candidates.length)];
  const traitCount = lvl >= 10 ? 2 : 1;
  const forcedBossTraits = rollBossTraits(traitCount, rng, LEADER_BOSS_TRAITS_POOL);

  return {
    name,
    titleKind: inTown ? 'alleyBoss' : 'highwayCaptain',
    className: picked.className,
    mobileType: picked.mobileType,
    level: Math.max(3, lvl + 2),
    hpMult: lvl >= 10 ? 2.1 : 1.75,
    damageMult: 1.2,
    eliteFoe: true,
    forcedBossTraits,
  };
}

/**
 * Builds the tactical subordinate roster for the bandit gang.
 * @param {{ subordinateCount: number, playerLevel?: number, inTown?: boolean }} opts
 * @returns {Array<{ mobileType: number, name: string, tacticalRole: string }>}
 */
export function buildBanditHoldupRoster({
  subordinateCount,
  playerLevel = 1,
  inTown = false,
}) {
  const n = Math.max(1, Math.floor(subordinateCount));
  if (!inTown) {
    return composeBanditCampSubordinates(n, playerLevel);
  }
  const lvl = Math.max(1, Math.floor(Number(playerLevel) || 1));
  if (!isTacticalPacksOn()) {
    return Array.from({ length: n }, (_, i) => ({
      mobileType: i % 2 === 0 ? MOBILE_TYPES.Rogue : MOBILE_TYPES.Thief,
      name: 'Night Cutthroat',
      tacticalRole: 'skirmisher',
    }));
  }
  const pool = [
    { mobileType: MOBILE_TYPES.Rogue, name: 'Alley Cutthroat', tacticalRole: 'skirmisher' },
    { mobileType: MOBILE_TYPES.Thief, name: 'Night Footpad', tacticalRole: 'skirmisher' },
    { mobileType: MOBILE_TYPES.Archer, name: 'Rooftop Marksman', tacticalRole: 'archer' },
    { mobileType: MOBILE_TYPES.Nightblade, name: 'Shadow Hexblade', tacticalRole: 'caster' },
    { mobileType: MOBILE_TYPES.Warrior, name: 'Syndicate Enforcer', tacticalRole: 'tank' },
    {
      mobileType: lvl >= 6 ? MOBILE_TYPES.Assassin : MOBILE_TYPES.Burglar,
      name: lvl >= 6 ? 'Black-Alley Assassin' : 'Night Prowler',
      tacticalRole: 'skirmisher',
    },
  ];
  return Array.from({ length: n }, (_, i) => pool[i % pool.length]);
}

/**
 * Generates guaranteed canonical miniboss loot for the bandit leader corpse.
 * @param {{ playerLevel?: number, scale?: number, rng?: () => number }} [opts]
 * @returns {any[]}
 */
export function buildBanditLeaderLoot({
  playerLevel = 1,
  scale = 1,
  rng = Math.random,
} = {}) {
  const lvl = Math.max(1, Math.floor(Number(playerLevel) || 1));
  const scaleMult = scale >= 4 ? 1.5 : scale >= 2 ? 1.25 : 1.0;
  const goldAmt = Math.max(30, Math.round((45 + lvl * 12 + rng() * 25) * scaleMult));
  /** @type {any[]} */
  const items = [goldStack(goldAmt)];
  const pot = makeHealingPotion();
  if (pot) items.push(pot);
  return items;
}

/**
 * Returns true if an item must never be confiscated during a holdup surrender.
 * @param {any} item
 * @returns {boolean}
 */
export function isProtectedHoldupItem(item) {
  if (!item) return true;
  return Boolean(item.isQuestItem || item.questItem || item.questId != null || isBagItem(item));
}

/**
 * Strips all carried gold and all worn/equipped non-protected items from the player.
 * Preserves quest items, Materials Bag, and unequipped backpack items.
 * @param {any} playerEntity
 */
export function stripPlayerForHoldupSurrender(playerEntity) {
  if (!playerEntity) {
    return {
      outcome: HOLDUP_OUTCOME.SURRENDERED_PAUPER_BEATEN,
      goldTaken: 0,
      itemsStripped: 0,
      isPauper: true,
      hpLost: 0,
      fatigueLost: 0,
    };
  }

  const goldTaken = takePlayerGold(playerEntity, Number(playerEntity.goldPieces ?? 0));
  const slots = equipTableOf(playerEntity);
  const stripped = new Set();

  for (let slot = 0; slot < slots.length; slot++) {
    const item = slots[slot];
    if (!item || stripped.has(item) || isProtectedHoldupItem(item)) continue;
    stripped.add(item);
    unequipSlot(playerEntity, slot);
    if (playerEntity.lightSource === item) {
      setLightSource(playerEntity, null);
    }
    if (Array.isArray(playerEntity.items)) {
      const idx = playerEntity.items.indexOf(item);
      if (idx >= 0) playerEntity.items.splice(idx, 1);
    }
  }

  const itemsStripped = stripped.size;
  if (goldTaken === 0 && itemsStripped === 0) {
    const hpLost = applyHealthRatioLoss(playerEntity, 0.2);
    const fatigueLost = applyFatigueRatioLoss(playerEntity, 0.5);
    return {
      outcome: HOLDUP_OUTCOME.SURRENDERED_PAUPER_BEATEN,
      goldTaken: 0,
      itemsStripped: 0,
      isPauper: true,
      hpLost,
      fatigueLost,
    };
  }

  return {
    outcome: HOLDUP_OUTCOME.SURRENDERED_STRIPPED,
    goldTaken,
    itemsStripped,
    isPauper: false,
    hpLost: 0,
    fatigueLost: 0,
  };
}

/**
 * Computes the partial bribe gold demanded by the bandit leader.
 * @param {any} playerEntity
 * @param {number} [leaderLevel=1]
 * @returns {number}
 */
export function computeHoldupBribeGold(playerEntity, leaderLevel = 1) {
  const currentGold = Math.max(0, Number(playerEntity?.goldPieces ?? 0));
  const minFloor = Math.max(40, Math.max(1, Math.floor(leaderLevel)) * 30);
  const raw = Math.max(minFloor, Math.trunc(currentGold * 0.3));
  const mult = computeRoleplayBribeMultiplier(playerEntity, SKILLS.Mercantile);
  return Math.max(25, Math.trunc(raw * mult));
}

/**
 * Chooses the 7th dynamic build option: Magic Flash (if skilled & enough magicka) or Escape.
 * @param {any} playerEntity
 * @returns {{ kind: 'magic'|'escape', skillId: number, magickaCost: number }}
 */
export function pickHoldupDynamicOption(playerEntity) {
  const dest = readPlayerSkill(playerEntity, SKILLS.Destruction, 0);
  const illu = readPlayerSkill(playerEntity, SKILLS.Illusion, 0);
  const maxMagicSkill = Math.max(dest, illu);
  const magicka = Math.max(0, Number(playerEntity?.magicka ?? 0));
  if (maxMagicSkill >= BANDIT_HOLDUP_MAGIC_SKILL_MIN && magicka >= BANDIT_HOLDUP_MAGIC_COST) {
    return {
      kind: 'magic',
      skillId: dest >= illu ? SKILLS.Destruction : SKILLS.Illusion,
      magickaCost: BANDIT_HOLDUP_MAGIC_COST,
    };
  }
  const stealth = readPlayerSkill(playerEntity, SKILLS.Stealth, 0);
  const running = readPlayerSkill(playerEntity, SKILLS.Running, 0);
  return {
    kind: 'escape',
    skillId: stealth >= running ? SKILLS.Stealth : SKILLS.Running,
    magickaCost: 0,
  };
}

/** Option 1: Surrender completely (all gold + all worn gear). */
export function resolveHoldupSurrender({ playerEntity }) {
  const res = stripPlayerForHoldupSurrender(playerEntity);
  return makeResolution({
    outcome: res.outcome,
    goldDelta: -res.goldTaken,
    hpLost: res.hpLost,
    fatigueLost: res.fatigueLost,
    itemsStripped: res.itemsStripped,
    releaseSite: true,
  });
}

/** Option 2: Immediate combat against the entire gang. */
export function resolveHoldupFight() {
  return makeResolution({
    outcome: HOLDUP_OUTCOME.FIGHT_FULL,
    startHostile: true,
  });
}

/** Option 3: Streetwise underworld parley. */
export function resolveHoldupStreetwise({ playerEntity, leader, regionIndex = 0, rng = Math.random }) {
  const tgRep = getFactionStanding(playerEntity, THE_THIEVES_GUILD);
  const dbRep = getFactionStanding(playerEntity, THE_DARK_BROTHERHOOD);
  const uwRep = getSocialRep(playerEntity, SOCIAL_GROUPS.Underworld);
  const contextBonus =
    (tgRep >= 10 || dbRep >= 10 ? 15 : 0) +
    clamp(Math.trunc(uwRep / 4), -10, 15);

  const rollRes = resolveLivingRoll({
    formulaId: 'STREETWISE_LEVERAGE',
    playerEntity,
    skillId: SKILLS.Streetwise,
    statName: 'personality',
    difficulty: 52 + Math.min(18, Math.max(0, Number(leader?.level ?? 3) - 2)),
    regionIndex,
    contextBonus,
    rng,
  });

  if (rollRes.degree === LIVING_ROLL_DEGREE.TRIUMPH) {
    const giftGold = 35 + Math.max(1, Number(leader?.level ?? 3)) * 12;
    givePlayerGold(playerEntity, giftGold);
    const pot = makeHealingPotion();
    if (pot && Array.isArray(playerEntity?.items)) {
      addItem(playerEntity.items, pot, 'back');
    }
    adjustUnderworldRep(playerEntity, 2);
    if (playerEntity) tallySkill(playerEntity, SKILLS.Streetwise, 2);
    return makeResolution({
      outcome: HOLDUP_OUTCOME.PEACE_REWARDED,
      degree: rollRes.degree,
      rollResult: rollRes,
      goldDelta: giftGold,
      lootItemName: pot?.name ?? null,
      underworldRepDelta: 2,
      releaseSite: true,
    });
  }

  if (rollRes.degree === LIVING_ROLL_DEGREE.SUCCESS) {
    if (playerEntity) tallySkill(playerEntity, SKILLS.Streetwise, 1);
    return makeResolution({
      outcome: HOLDUP_OUTCOME.PEACE_RELEASED,
      degree: rollRes.degree,
      rollResult: rollRes,
      releaseSite: true,
    });
  }

  if (rollRes.degree === LIVING_ROLL_DEGREE.PARTIAL) {
    const curGold = Math.max(0, Number(playerEntity?.goldPieces ?? 0));
    const toll = Math.min(curGold, Math.max(15, Math.trunc(curGold * 0.15)));
    if (toll > 0) {
      takePlayerGold(playerEntity, toll);
      return makeResolution({
        outcome: HOLDUP_OUTCOME.PEACE_TOLL_PAID,
        degree: rollRes.degree,
        rollResult: rollRes,
        goldDelta: -toll,
        releaseSite: true,
      });
    }
    const fatigueLost = applyFatigueRatioLoss(playerEntity, 0.15);
    return makeResolution({
      outcome: HOLDUP_OUTCOME.PEACE_TOLL_PAID,
      degree: rollRes.degree,
      rollResult: rollRes,
      fatigueLost,
      releaseSite: true,
    });
  }

  if (rollRes.degree === LIVING_ROLL_DEGREE.CRITICAL_FAILURE) {
    const fatigueLost = applyFatigueRatioLoss(playerEntity, 0.2);
    return makeResolution({
      outcome: HOLDUP_OUTCOME.FIGHT_ENRAGED,
      degree: rollRes.degree,
      rollResult: rollRes,
      fatigueLost,
      startHostile: true,
    });
  }

  return makeResolution({
    outcome: HOLDUP_OUTCOME.FIGHT_FULL,
    degree: rollRes.degree,
    rollResult: rollRes,
    startHostile: true,
  });
}

/** Option 4: Intimidation / Threaten (Strength + Martial/Streetwise + Level/Status). */
export function resolveHoldupIntimidate({ playerEntity, leader, regionIndex = 0, rng = Math.random }) {
  const bestSkillId = [
    SKILLS.LongBlade,
    SKILLS.Axe,
    SKILLS.BluntWeapon,
    SKILLS.ShortBlade,
    SKILLS.CriticalStrike,
    SKILLS.Streetwise,
  ].reduce((best, id) =>
    readPlayerSkill(playerEntity, id, 0) > readPlayerSkill(playerEntity, best, 0) ? id : best,
  SKILLS.Streetwise);

  const playerLevel = Math.max(1, Number(playerEntity?.level ?? 1));
  const leaderLevel = Math.max(1, Number(leader?.level ?? 3));
  const levelDelta = clamp((playerLevel - leaderLevel) * 4, -16, 24);
  const isKnight = Boolean(
    playerEntity?.guildMemberships?.[GUILD_GROUPS.KnightlyOrder]?.rank > 0 ||
      playerEntity?.guilds?.[GUILD_GROUPS.KnightlyOrder]?.rank > 0 ||
      playerEntity?.guilds?.KnightlyOrder?.rank > 0,
  );
  const rep = Number(
    playerEntity?.legalRep?.[regionIndex] ?? playerEntity?.regionalReputations?.[regionIndex] ?? 0,
  );
  const statusBonus =
    (isAscendedGod(playerEntity) ? 35 : 0) +
    (isAnyLich(playerEntity) ? 18 : 0) +
    (playerEntity?.racialOverride ? 12 : 0) +
    (isKnight ? 10 : 0) +
    (Math.abs(rep) >= 25 ? 8 : 0);

  const rollRes = resolveLivingRoll({
    formulaId: 'STREETWISE_LEVERAGE',
    playerEntity,
    skillId: bestSkillId,
    statName: 'strength',
    difficulty: 55 + Math.min(15, Math.max(0, leaderLevel - 2)),
    regionIndex,
    contextBonus: levelDelta + statusBonus,
    rng,
  });

  if (rollRes.degree === LIVING_ROLL_DEGREE.TRIUMPH) {
    const droppedGold = 45 + leaderLevel * 15;
    givePlayerGold(playerEntity, droppedGold);
    syncPlayerRegionRep(playerEntity, regionIndex, 2);
    return makeResolution({
      outcome: HOLDUP_OUTCOME.INTIMIDATED_LOOT,
      degree: rollRes.degree,
      rollResult: rollRes,
      goldDelta: droppedGold,
      repDelta: 2,
      releaseSite: true,
    });
  }

  if (rollRes.degree === LIVING_ROLL_DEGREE.SUCCESS) {
    return makeResolution({
      outcome: HOLDUP_OUTCOME.INTIMIDATED_FLED,
      degree: rollRes.degree,
      rollResult: rollRes,
      releaseSite: true,
    });
  }

  if (rollRes.degree === LIVING_ROLL_DEGREE.PARTIAL) {
    return makeResolution({
      outcome: HOLDUP_OUTCOME.FIGHT_REDUCED,
      degree: rollRes.degree,
      rollResult: rollRes,
      removeSubordinateRatio: 0.5,
      startHostile: true,
    });
  }

  if (rollRes.degree === LIVING_ROLL_DEGREE.CRITICAL_FAILURE) {
    const fatigueLost = applyFatigueRatioLoss(playerEntity, 0.25);
    return makeResolution({
      outcome: HOLDUP_OUTCOME.FIGHT_ENRAGED,
      degree: rollRes.degree,
      rollResult: rollRes,
      fatigueLost,
      startHostile: true,
    });
  }

  return makeResolution({
    outcome: HOLDUP_OUTCOME.FIGHT_FULL,
    degree: rollRes.degree,
    rollResult: rollRes,
    startHostile: true,
  });
}

/** Option 5: Bribe / Buy off with part of gold (Mercantile + Personality). */
export function resolveHoldupBribe({
  playerEntity,
  leader,
  regionIndex = 0,
  nowMinutes = 0,
  rng = Math.random,
}) {
  const demanded = computeHoldupBribeGold(playerEntity, Number(leader?.level ?? 3));
  const curGold = Math.max(0, Number(playerEntity?.goldPieces ?? 0));
  if (curGold < Math.min(25, demanded)) {
    return makeResolution({
      outcome: HOLDUP_OUTCOME.FIGHT_FULL,
      startHostile: true,
    });
  }

  const rollRes = resolveLivingRoll({
    formulaId: 'SOCIAL_DIPLOMACY',
    playerEntity,
    skillId: SKILLS.Mercantile,
    statName: 'personality',
    difficulty: 48 + Math.min(15, Math.max(0, Number(leader?.level ?? 3) - 2)),
    regionIndex,
    rng,
  });

  if (rollRes.degree === LIVING_ROLL_DEGREE.TRIUMPH) {
    const halfCost = Math.min(curGold, Math.max(15, Math.trunc(demanded * 0.5)));
    const taken = takePlayerGold(playerEntity, halfCost);
    grantRoadIntelBuff(regionIndex, nowMinutes, 720);
    if (playerEntity) tallySkill(playerEntity, SKILLS.Mercantile, 2);
    return makeResolution({
      outcome: HOLDUP_OUTCOME.BRIBE_TRIUMPH,
      degree: rollRes.degree,
      rollResult: rollRes,
      goldDelta: -taken,
      roadIntelHours: 12,
      releaseSite: true,
    });
  }

  if (rollRes.degree === LIVING_ROLL_DEGREE.SUCCESS) {
    if (curGold < demanded) {
      return makeResolution({
        outcome: HOLDUP_OUTCOME.FIGHT_FULL,
        degree: rollRes.degree,
        rollResult: rollRes,
        startHostile: true,
      });
    }
    const taken = takePlayerGold(playerEntity, demanded);
    if (playerEntity) tallySkill(playerEntity, SKILLS.Mercantile, 1);
    return makeResolution({
      outcome: HOLDUP_OUTCOME.BRIBE_PAID,
      degree: rollRes.degree,
      rollResult: rollRes,
      goldDelta: -taken,
      releaseSite: true,
    });
  }

  if (rollRes.degree === LIVING_ROLL_DEGREE.PARTIAL) {
    const heavyDemand = Math.max(demanded, Math.trunc(curGold * 0.55));
    if (curGold < heavyDemand) {
      return makeResolution({
        outcome: HOLDUP_OUTCOME.FIGHT_FULL,
        degree: rollRes.degree,
        rollResult: rollRes,
        startHostile: true,
      });
    }
    const taken = takePlayerGold(playerEntity, heavyDemand);
    return makeResolution({
      outcome: HOLDUP_OUTCOME.BRIBE_HEAVY,
      degree: rollRes.degree,
      rollResult: rollRes,
      goldDelta: -taken,
      releaseSite: true,
    });
  }

  return makeResolution({
    outcome: HOLDUP_OUTCOME.FIGHT_FULL,
    degree: rollRes.degree,
    rollResult: rollRes,
    startHostile: true,
  });
}

/** Option 6: Challenge leader to a 1-on-1 duel (Etiquette / Martial honor). */
export function resolveHoldupDuel({ playerEntity, leader, regionIndex = 0, rng = Math.random }) {
  const etiq = readPlayerSkill(playerEntity, SKILLS.Etiquette, 0);
  const longBlade = readPlayerSkill(playerEntity, SKILLS.LongBlade, 0);
  const skillId = longBlade > etiq ? SKILLS.LongBlade : SKILLS.Etiquette;

  const rollRes = resolveLivingRoll({
    formulaId: 'SOCIAL_DIPLOMACY',
    playerEntity,
    skillId,
    statName: 'personality',
    difficulty: 54 + Math.min(14, Math.max(0, Number(leader?.level ?? 3) - 2)),
    regionIndex,
    rng,
  });

  if (rollRes.degree === LIVING_ROLL_DEGREE.TRIUMPH) {
    if (playerEntity) tallySkill(playerEntity, SKILLS.Etiquette, 1);
    return makeResolution({
      outcome: HOLDUP_OUTCOME.FIGHT_DUEL_1V1,
      degree: rollRes.degree,
      rollResult: rollRes,
      keepSubordinates: 0,
      leaderHpRatio: 0.85,
      startHostile: true,
    });
  }

  if (rollRes.degree === LIVING_ROLL_DEGREE.SUCCESS) {
    return makeResolution({
      outcome: HOLDUP_OUTCOME.FIGHT_DUEL_1V1,
      degree: rollRes.degree,
      rollResult: rollRes,
      keepSubordinates: 0,
      startHostile: true,
    });
  }

  if (rollRes.degree === LIVING_ROLL_DEGREE.PARTIAL) {
    return makeResolution({
      outcome: HOLDUP_OUTCOME.FIGHT_DUEL_BODYGUARDS,
      degree: rollRes.degree,
      rollResult: rollRes,
      keepSubordinates: 2,
      startHostile: true,
    });
  }

  if (rollRes.degree === LIVING_ROLL_DEGREE.CRITICAL_FAILURE) {
    const fatigueLost = applyFatigueRatioLoss(playerEntity, 0.2);
    return makeResolution({
      outcome: HOLDUP_OUTCOME.FIGHT_ENRAGED,
      degree: rollRes.degree,
      rollResult: rollRes,
      fatigueLost,
      startHostile: true,
    });
  }

  return makeResolution({
    outcome: HOLDUP_OUTCOME.FIGHT_FULL,
    degree: rollRes.degree,
    rollResult: rollRes,
    startHostile: true,
  });
}

/** Option 7A: Arcane intimidation flash (Destruction / Illusion). */
export function resolveHoldupMagic({ playerEntity, leader, regionIndex = 0, rng = Math.random }) {
  const opt = pickHoldupDynamicOption(playerEntity);
  const magickaCost = BANDIT_HOLDUP_MAGIC_COST;
  const curMagicka = Math.max(0, Number(playerEntity?.magicka ?? 0));
  if (curMagicka < magickaCost) {
    return makeResolution({
      outcome: HOLDUP_OUTCOME.FIGHT_FULL,
      startHostile: true,
    });
  }
  if (playerEntity) {
    playerEntity.magicka = Math.max(0, curMagicka - magickaCost);
  }

  const skillId = opt.kind === 'magic' ? opt.skillId : SKILLS.Destruction;
  const rollRes = resolveLivingRoll({
    formulaId: 'BANDIT_HOLDUP_DYNAMIC',
    playerEntity,
    skillId,
    statName: 'willpower',
    targetLevel: Math.max(1, Number(leader?.level ?? 3)),
    allowLuckReroll: false,
    regionIndex,
    rng,
  });

  if (rollRes.degree === LIVING_ROLL_DEGREE.TRIUMPH) {
    const droppedGold = 35 + Math.max(1, Number(leader?.level ?? 3)) * 10;
    givePlayerGold(playerEntity, droppedGold);
    if (playerEntity) tallySkill(playerEntity, skillId, 2);
    return makeResolution({
      outcome: HOLDUP_OUTCOME.MAGIC_FLED_LOOT,
      degree: rollRes.degree,
      rollResult: rollRes,
      goldDelta: droppedGold,
      magickaSpent: magickaCost,
      releaseSite: true,
    });
  }

  if (rollRes.degree === LIVING_ROLL_DEGREE.SUCCESS) {
    if (playerEntity) tallySkill(playerEntity, skillId, 1);
    return makeResolution({
      outcome: HOLDUP_OUTCOME.MAGIC_FLED,
      degree: rollRes.degree,
      rollResult: rollRes,
      magickaSpent: magickaCost,
      releaseSite: true,
    });
  }

  if (rollRes.degree === LIVING_ROLL_DEGREE.PARTIAL) {
    return makeResolution({
      outcome: HOLDUP_OUTCOME.MAGIC_HALF_SCORCHED,
      degree: rollRes.degree,
      rollResult: rollRes,
      magickaSpent: magickaCost,
      removeSubordinateRatio: 0.5,
      foeHpRatio: 0.75,
      startHostile: true,
    });
  }

  if (rollRes.degree === LIVING_ROLL_DEGREE.CRITICAL_FAILURE) {
    const fatigueLost = applyFatigueRatioLoss(playerEntity, 0.15);
    return makeResolution({
      outcome: HOLDUP_OUTCOME.FIGHT_ENRAGED,
      degree: rollRes.degree,
      rollResult: rollRes,
      magickaSpent: magickaCost,
      fatigueLost,
      startHostile: true,
    });
  }

  return makeResolution({
    outcome: HOLDUP_OUTCOME.FIGHT_FULL,
    degree: rollRes.degree,
    rollResult: rollRes,
    magickaSpent: magickaCost,
    scorchedCount: 2,
    foeHpRatio: 0.75,
    startHostile: true,
  });
}

/** Option 7B: Dash / Slip into shadows (Stealth / Running). */
export function resolveHoldupEscape({ playerEntity, leader, regionIndex = 0, rng = Math.random }) {
  const opt = pickHoldupDynamicOption(playerEntity);
  const skillId = opt.kind === 'escape' ? opt.skillId : SKILLS.Stealth;

  const rollRes = resolveLivingRoll({
    formulaId: 'BANDIT_HOLDUP_DYNAMIC',
    playerEntity,
    skillId,
    statName: 'agility',
    targetLevel: Math.max(1, Number(leader?.level ?? 3)),
    contextBonus: -8,
    allowLuckReroll: false,
    regionIndex,
    rng,
  });

  if (rollRes.degree === LIVING_ROLL_DEGREE.TRIUMPH) {
    const snaggedGold = 25 + Math.max(1, Number(leader?.level ?? 3)) * 8;
    givePlayerGold(playerEntity, snaggedGold);
    if (playerEntity) tallySkill(playerEntity, skillId, 2);
    return makeResolution({
      outcome: HOLDUP_OUTCOME.ESCAPED_PICKPOCKET,
      degree: rollRes.degree,
      rollResult: rollRes,
      goldDelta: snaggedGold,
      releaseSite: true,
    });
  }

  if (rollRes.degree === LIVING_ROLL_DEGREE.SUCCESS) {
    const fatigueLost = applyFatigueRatioLoss(playerEntity, 0.2);
    if (playerEntity) tallySkill(playerEntity, skillId, 1);
    return makeResolution({
      outcome: HOLDUP_OUTCOME.ESCAPED,
      degree: rollRes.degree,
      rollResult: rollRes,
      fatigueLost,
      releaseSite: true,
    });
  }

  if (rollRes.degree === LIVING_ROLL_DEGREE.PARTIAL) {
    const hpLost = applyHealthRatioLoss(playerEntity, 0.15);
    const fatigueLost = applyFatigueRatioLoss(playerEntity, 0.35);
    return makeResolution({
      outcome: HOLDUP_OUTCOME.ESCAPED_SCRAPED,
      degree: rollRes.degree,
      rollResult: rollRes,
      hpLost,
      fatigueLost,
      releaseSite: true,
    });
  }

  const fatigueLost = applyFatigueRatioLoss(playerEntity, 0.25);
  return makeResolution({
    outcome: HOLDUP_OUTCOME.FIGHT_ENRAGED,
    degree: rollRes.degree,
    rollResult: rollRes,
    fatigueLost,
    startHostile: true,
  });
}

/**
 * Evaluates whether bandits recognize the player as Underworld / Thieves Guild kin (20+)
 * or an Underworld legend (MAX_REPUTATION - 5 = 95+). Dark Brotherhood is excluded.
 * @param {any} playerEntity
 * @param {{ leaderLevel?: number, scale?: number }} [opts]
 * @returns {{ tier: 'none'|'kin'|'kingpin', effectiveRep: number, underworldRep: number, thievesRep: number, tributeGold: number }}
 */
export function evaluateHoldupUnderworldRecognition(
  playerEntity,
  { leaderLevel = 3, scale = getLivingEncounterScale() } = {},
) {
  const underworldRep = getSocialRep(playerEntity, SOCIAL_GROUPS.Underworld);
  const thievesRep = getFactionStanding(playerEntity, THE_THIEVES_GUILD);
  const effectiveRep = Math.max(underworldRep, thievesRep);

  if (effectiveRep >= BANDIT_HOLDUP_KINGPIN_REP_MIN) {
    const scaleMult =
      scale >= LIVING_ENCOUNTER_SCALE.HIGH ? 1.5 : scale >= LIVING_ENCOUNTER_SCALE.MID ? 1.25 : 1.0;
    const tributeGold = Math.round((60 + Math.max(1, Number(leaderLevel) || 3) * 20) * scaleMult);
    return { tier: 'kingpin', effectiveRep, underworldRep, thievesRep, tributeGold };
  }
  if (effectiveRep >= BANDIT_HOLDUP_KIN_REP_MIN) {
    return { tier: 'kin', effectiveRep, underworldRep, thievesRep, tributeGold: 0 };
  }
  return { tier: 'none', effectiveRep, underworldRep, thievesRep, tributeGold: 0 };
}

/** Peaceful parting when recognized as kin or kingpin (kingpin receives gold tribute). */
export function resolveHoldupKinPeace({ playerEntity, recognition }) {
  if (recognition?.tier === 'kingpin' && recognition.tributeGold > 0) {
    const gained = givePlayerGold(playerEntity, recognition.tributeGold);
    return makeResolution({
      outcome: HOLDUP_OUTCOME.KINGPIN_TRIBUTE,
      goldDelta: gained,
      releaseSite: true,
    });
  }
  return makeResolution({
    outcome: HOLDUP_OUTCOME.KIN_PARTED,
    releaseSite: true,
  });
}

/** Betraying kin/kingpin: -20 Underworld & Thieves Guild rep, full hostile fight. */
export function resolveHoldupKinBetray({ playerEntity }) {
  adjustUnderworldRep(playerEntity, BANDIT_HOLDUP_BETRAYAL_REP_PENALTY);
  if (playerEntity?.factionRep) {
    try {
      changeReputation(
        playerEntity.factionRep,
        THE_THIEVES_GUILD,
        BANDIT_HOLDUP_BETRAYAL_REP_PENALTY,
        false,
      );
    } catch {
      // Minimal test stubs without full faction dictionary
    }
  }
  return makeResolution({
    outcome: HOLDUP_OUTCOME.KIN_BETRAYED_FIGHT,
    underworldRepDelta: BANDIT_HOLDUP_BETRAYAL_REP_PENALTY,
    startHostile: true,
  });
}

function isSpotBlocked(spot, { lodgedIn, collider, freeLodgedFeet, heightAt, px, py, pz }) {
  const checkBlocked = (pt) =>
    Boolean(
      (lodgedIn && lodgedIn(pt)) ||
        (collider && (defaultLodgedIn(collider, pt) || !bodyFits(collider, pt))),
    );
  if (!checkBlocked(spot)) return false;

  const nudged = [...spot];
  const freed =
    (typeof freeLodgedFeet === 'function' && freeLodgedFeet(nudged)) ||
    (collider && defaultFreeLodgedFeet(collider, nudged));
  if (!freed) return true;

  nudged[1] = snapPropToGround(heightAt, nudged[0], nudged[2], 0, nudged[1]);
  if (!Number.isFinite(nudged[1])) return true;
  if (Math.hypot(nudged[0] - px, nudged[2] - pz) < HOLDUP_MIN_PLAYER_DIST_M) return true;
  if (Math.abs(nudged[1] - py) > HOLDUP_MAX_HEIGHT_DELTA_M) return true;
  if (checkBlocked(nudged)) return true;

  spot[0] = nudged[0];
  spot[1] = nudged[1];
  spot[2] = nudged[2];
  return false;
}

/**
 * Plans a safe 360-degree ambush encirclement around the player:
 *  - Leader stands in front of `facingYaw` (6-8m) so the player faces them on dialog open.
 *  - Subordinates surround 360° (melee 5.5-8.5m, archers/casters 9.5-13.5m), pulling inside
 *    walls/alleys ("pincer ambush") and rejecting roofs, cliffs, and overlapping capsules.
 *
 * @param {Object} params
 * @param {number[]} params.playerFeet
 * @param {number} [params.facingYaw=0]
 * @param {Array<{ mobileType: number, name: string, tacticalRole?: string }>} [params.subordinates=[]]
 * @param {boolean} [params.inTown=false]
 * @param {((x: number, z: number) => number)|null} [params.heightAt=null]
 * @param {((origin: number[], dir: number[], maxDist: number) => ({ dist: number, back?: boolean }|null))|null} [params.raycastHit=null]
 * @param {any} [params.collider=null]
 * @param {((feet: number[]) => boolean)|null} [params.lodgedIn=null]
 * @param {((feet: number[]) => boolean)|null} [params.freeLodgedFeet=null]
 * @param {() => number} [params.rng=Math.random]
 */
export function planBanditAmbushRing({
  playerFeet,
  facingYaw = 0,
  subordinates = [],
  inTown = false,
  heightAt = null,
  raycastHit = null,
  collider = null,
  lodgedIn = null,
  freeLodgedFeet = null,
  rng = Math.random,
}) {
  const px = Number.isFinite(playerFeet?.[0]) ? Number(playerFeet[0]) : 0;
  const pz = Number.isFinite(playerFeet?.[2]) ? Number(playerFeet[2]) : 0;
  const baseH = typeof heightAt === 'function' ? heightAt(px, pz) : Number(playerFeet?.[1] ?? 0);
  const py = Number.isFinite(playerFeet?.[1])
    ? Number(playerFeet[1])
    : (Number.isFinite(baseH) ? baseH : 0);
  const yaw0 = Number.isFinite(facingYaw) ? facingYaw : 0;

  /** @type {number[][]} */
  const placedFeet = [];

  const validateRingSpot = (angle, targetDist) => {
    if (!Number.isFinite(angle) || !Number.isFinite(targetDist)) return null;
    const dx = Math.sin(angle);
    const dz = Math.cos(angle);
    let dist = targetDist;

    if (typeof raycastHit === 'function') {
      const hit = raycastHit([px, py + 1.2, pz], [dx, 0, dz], targetDist + 1.0);
      if (hit && Number.isFinite(hit.dist) && hit.back !== true && hit.dist < targetDist + 1.0) {
        dist = hit.dist - 1.2;
        if (dist < HOLDUP_MIN_PLAYER_DIST_M) return null;
      }
    }

    const bx = px + dx * dist;
    const bz = pz + dz * dist;
    const rawY = typeof heightAt === 'function' ? heightAt(bx, bz) : py;
    if (!Number.isFinite(rawY) || Math.abs(rawY - py) > HOLDUP_MAX_HEIGHT_DELTA_M) {
      return null;
    }

    const slope = checkCampFootprintSlope(heightAt, bx, bz, 1.0, 1.35);
    if (!slope.suitable) return null;

    const spot = [bx, snapPropToGround(heightAt, bx, bz, 0, rawY), bz];
    if (!Number.isFinite(spot[1])) return null;

    if (typeof raycastHit === 'function') {
      const topHit = raycastHit([bx, spot[1] + 15, bz], [0, -1, 0], 25);
      if (topHit && Number.isFinite(topHit.dist)) {
        const surfaceY = spot[1] + 15 - topHit.dist;
        if (surfaceY - spot[1] > 0.85) return null;
      }
      const skyHit = raycastHit([bx, spot[1] + 1.8, bz], [0, 1, 0], 2.5);
      if (skyHit && Number.isFinite(skyHit.dist) && skyHit.back !== true) {
        return null;
      }
    }

    if (isSpotBlocked(spot, { lodgedIn, collider, freeLodgedFeet, heightAt, px, py, pz })) {
      return null;
    }

    for (const other of placedFeet) {
      if (Math.hypot(spot[0] - other[0], spot[2] - other[2]) < HOLDUP_MIN_ACTOR_SPACING_M) {
        return null;
      }
    }

    const rawYaw = Math.atan2(px - spot[0], pz - spot[2]);
    return {
      feet: spot,
      yaw: Number.isFinite(rawYaw) ? rawYaw : 0,
      dist: Math.hypot(spot[0] - px, spot[2] - pz),
    };
  };

  // 1. Place leader in front of player's gaze
  const leaderFansDeg = [0, 25, -25, 45, -45, 75, -75, 110, -110, 150, -150, 180];
  const leaderDists = inTown ? [6.5, 5.0, 4.0] : [7.0, 5.5, 4.2];
  const leaderJitter = (rng() - 0.5) * 0.45;
  let leaderSpot = null;

  for (const deg of leaderFansDeg) {
    const ang = yaw0 + (deg * Math.PI) / 180 + (deg === 0 ? leaderJitter : 0);
    for (const d of leaderDists) {
      leaderSpot = validateRingSpot(ang, d);
      if (leaderSpot) break;
    }
    if (leaderSpot) break;
  }

  if (!leaderSpot) {
    const fx = px + Math.sin(yaw0) * 5.0;
    const fz = pz + Math.cos(yaw0) * 5.0;
    const fy = snapPropToGround(heightAt, fx, fz, 0, py);
    const fYaw = Math.atan2(px - fx, pz - fz);
    leaderSpot = {
      feet: [fx, Number.isFinite(fy) ? fy : py, fz],
      yaw: Number.isFinite(fYaw) ? fYaw : 0,
      dist: 5.0,
    };
  }
  placedFeet.push(leaderSpot.feet);

  // 2. Place subordinates across 360° around the player
  const sectorCount = 24;
  const allSectors = Array.from({ length: sectorCount }, (_, k) => {
    const step = (k / sectorCount) * Math.PI * 2;
    return yaw0 + Math.PI / 6 + step;
  });

  const subPlacements = [];
  const totalSubs = subordinates.length;
  for (let i = 0; i < totalSubs; i++) {
    const sub = subordinates[i];
    const isRanged = sub?.tacticalRole === 'archer' || sub?.tacticalRole === 'caster';
    const echelonExtra = i >= 8 ? 2.5 : 0;
    const minR = (isRanged ? (inTown ? 8.5 : 9.5) : (inTown ? 5.0 : 5.5)) + echelonExtra;
    const maxR = (isRanged ? (inTown ? 11.5 : 13.5) : (inTown ? 8.0 : 8.5)) + echelonExtra;
    const baseDist = minR + rng() * (maxR - minR);

    // Spread evenly across [35° .. 325°] around facingYaw so even 4 subs surround left/right/rear
    const arcSpan = (290 * Math.PI) / 180;
    const frac = totalSubs > 1 ? i / (totalSubs - 1) : 0.5;
    const baseRel = (35 * Math.PI) / 180 + frac * arcSpan;
    const jitterAng = (rng() - 0.5) * 0.4;
    const primaryAng = yaw0 + baseRel + jitterAng;

    const tryDists = [baseDist, baseDist * 0.8, baseDist * 1.15, 4.5, 3.8];
    let spot = null;
    for (const d of tryDists) {
      spot = validateRingSpot(primaryAng, d);
      if (spot) break;
    }

    if (!spot) {
      const startIdx = i % sectorCount;
      for (let s = 0; s < sectorCount && !spot; s++) {
        const ang = allSectors[(startIdx + s) % sectorCount];
        for (const d of tryDists) {
          spot = validateRingSpot(ang, d);
          if (spot) break;
        }
      }
    }

    if (spot) {
      placedFeet.push(spot.feet);
      subPlacements.push({ ...sub, ...spot });
    }
  }

  // 3. Optional prop spots near leader (never on player)
  const sideDx = Math.cos(yaw0);
  const sideDz = -Math.sin(yaw0);
  const makePropSpot = (sign, offsetM) => {
    const x = leaderSpot.feet[0] + sideDx * sign * offsetM;
    const z = leaderSpot.feet[2] + sideDz * sign * offsetM;
    if (Math.hypot(x - px, z - pz) < 4.0) return null;
    const y = snapPropToGround(heightAt, x, z, 0, leaderSpot.feet[1]);
    if (!Number.isFinite(y) || Math.abs(y - py) > HOLDUP_MAX_HEIGHT_DELTA_M) return null;
    const pt = [x, y, z];
    if (lodgedIn?.(pt) || (collider && defaultLodgedIn(collider, pt))) return null;
    return pt;
  };

  return {
    center: [px, py, pz],
    leader: leaderSpot,
    subordinates: subPlacements,
    cratesSpot: makePropSpot(-1, 2.2),
    lanternSpot: makePropSpot(1, 1.8),
  };
}
