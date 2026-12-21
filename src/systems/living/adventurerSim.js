// ═══════════════════════════════════════════════════════════════════════════════
// ADVENTURER SIMULATION ENGINE 2.0 (Living Tamriel)
//
// Background simulation of virtual adventurers exploring Tamriel, clearing
// dungeons, leveling up to level cap (45), upgrading gear tiers (1..9), and
// leaving fallen remains in boss chests upon demise.
//
// Features 2.0:
//  - Immediate newcomer generation on demise (constant regional population).
//  - Personality traits (Honorable, Arrogant, Envious, Cutthroat, Duelist, etc.).
//  - Rivalry, tension, honor duels & dares ("на слабо") with gold wagers.
//  - Quest competition toggle: non-main quests can be intercepted, with
//    duels, buyouts, or etiquette appeals to reclaim the spoils.
//  - Full parity with level 45 and canonical skill/luck checks.
// ═══════════════════════════════════════════════════════════════════════════════

import { REGION_NAMES } from '../../formats/mapsTables.js';
import { LivingTamrielConfig, PRESENCE } from './livingConfig.js';
import { getLivingDirectorState } from './livingDirector.js';
import { getRegionState } from './regionState.js';
import { getRegionNeighbors } from './tamrielNeighbors.js';
import { LEVEL_CAP } from '../levelCap.js';
import { isMainStoryDungeon } from '../../world/dungeon/dungeonTextures.js';
import { SKILLS, skillValue, tallySkill } from '../skills.js';
import { dice100 } from '../../combat/formulas.js';
import { mintCondition, setItemFields } from '../item/itemTemplates.js';
import { addItem } from '../inventory.js';
import { GEM_IDS } from '../loot/gemGrades.js';
import { calculateTradePrice, ONLINE_HAGGLE_MAX } from '../shopStock.js';
import { totalGoldAmount, deductGold, changeLegalRep } from '../court.js';
import { getHolidayId, HOLIDAYS } from '../holidays.js';
import { getRegionEconomyMultipliers } from './regionEconomy.js';
import { FORK_FLAGS } from '../../config/forkFlags.js';
import { getEffectiveTradeTaint, applyTaintDisposition } from '../necromancy/necroTaint.js';
import { isPlayerDisguised } from '../necromancy/lichdomStatus.js';
import { getReputationPriceModifier } from './reputationConsequences.js';
import { maxFatigue, FATIGUE_MULTIPLIER } from '../statMods.js';
import { getRegionCrisisRumor, getRegionCrisisEconomyLine } from './crisisPresenter.js';
import { grantRoadIntelBuff } from './travelDirector.js';
import {
  resolveLivingRoll,
  computeRoleplayBribeMultiplier,
  readPlayerSkill,
  readPlayerStat,
} from './livingRolls.js';

export const TOTAL_REGION_COUNT = REGION_NAMES.length;
export const ILIAC_BAY_DUNGEON_SLOTS = 60;
export const MAX_FALLEN_REMAINS_PER_SLOT = 2;
export const FALLEN_REMAINS_TTL_DAYS = 14;
export const REGIONAL_ELITE_LEVEL = 25;
export const REGIONAL_ELITE_SOFT_CAP = 2;
export const CAP_RETIREMENT_CHANCE = 0.08;

/** @param {number|string} locationId */
export function getDungeonSlotIndex(locationId) {
  return Math.abs(Math.trunc(Number(locationId))) % ILIAC_BAY_DUNGEON_SLOTS;
}

/**
 * @param {number} regionIndex
 * @param {number|string} locationId
 */
export function getDungeonSlotKey(regionIndex, locationId) {
  return `dungeon_${regionIndex}_${getDungeonSlotIndex(locationId)}`;
}

/** @param {number} level */
export function getDelvesRequiredForLevel(level) {
  return 2 + Math.floor(Math.max(0, Math.trunc(Number(level) || 1)) / 10);
}

export const ADVENTURER_CLASSES = Object.freeze([
  'Warrior', 'Knight', 'Barbarian', 'Rogue', 'Thief', 'Assassin',
  'Mage', 'Sorcerer', 'Battlemage', 'Spellsword', 'Nightblade', 'Healer',
]);

export const ADVENTURER_TRAITS = Object.freeze([
  'HONORABLE',  // Chivalrous, values fair combat, respects player if rep >= 0
  'ARROGANT',   // Condescending, challenges player to wagers / dares ("на слабо")
  'ENVIOUS',    // Bitter rival, mocks player, easily provoked into hostility
  'CUTTHROAT',  // Ruthless opportunist, demands extortion or ambush
  'DUELIST',    // Seeks constant martial contests of honor
  'MERCENARY',  // Pragmatic, driven by gold, easily bought out
  'CAUTIOUS',   // Prudent survivor, backs down when outmatched
]);

export const ADVENTURER_STATUS = Object.freeze({
  IDLE: 'IDLE',
  TRAVELING: 'TRAVELING',
  DELVING: 'DELVING',
  DEAD: 'DEAD',
});

export const RIVALRY_ATTITUDES = Object.freeze({
  AMICABLE: 'AMICABLE',
  HONORABLE: 'HONORABLE',
  TENSE: 'TENSE',
  RIVAL: 'RIVAL',
  HOSTILE: 'HOSTILE',
});

export const CHALLENGE_TYPE = Object.freeze({
  HONOR_DUEL: 'HONOR_DUEL',
  DARE: 'DARE',
  ENVY_PROVOCATION: 'ENVY_PROVOCATION',
  EXTORTION: 'EXTORTION',
  MUTUAL_RESPECT: 'MUTUAL_RESPECT',
});

export const DUEL_OUTCOME = Object.freeze({
  PLAYER_WON: 'PLAYER_WON',
  PLAYER_LOST: 'PLAYER_LOST',
  LUCK_REVERSAL: 'LUCK_REVERSAL',
  DECLINED: 'DECLINED',
  HOSTILE_DRAW: 'HOSTILE_DRAW',
  DIPLOMACY_PEACE: 'DIPLOMACY_PEACE',
});

export const RECLAIM_OUTCOME = Object.freeze({
  DUEL_WON: 'DUEL_WON',
  DUEL_LOST: 'DUEL_LOST',
  BOUGHT_BACK: 'BOUGHT_BACK',
  INSUFFICIENT_GOLD: 'INSUFFICIENT_GOLD',
  CONVINCED_ETIQUETTE: 'CONVINCED_ETIQUETTE',
  FORFEITED: 'FORFEITED',
});

/**
 * Checks whether a dungeon is immune to adventurer simulation clearing.
 *
 * If allowCompetition is false:
 *   All active quest sites are completely immune.
 * If allowCompetition is true:
 *   Main story quests are strictly immune, but side/guild quests allow competition!
 *
 * @param {number|string} locationId MapId or location identifier
 * @param {Array<{ mapId: number|string, isMainQuest?: boolean, isMainStory?: boolean, type?: string }>} [activeQuestSites]
 * @param {boolean} [allowCompetition]
 * @returns {boolean} True if the location is immune to adventurer clearing
 */
export function matchesQuestSite(site, locationId) {
  if (!site || !locationId) return false;
  const siteId = site.mapId ?? site.locationId;
  if (siteId == null) return false;
  const target = String(locationId);
  if (String(siteId) === target) return true;
  if (site.regionIndex != null && Number.isFinite(Number(siteId))) {
    const slotKey = getDungeonSlotKey(site.regionIndex, siteId);
    if (slotKey === target) return true;
  }
  return false;
}

export function isQuestImmuneLocation(
  locationId,
  activeQuestSites = [],
  allowCompetition = LivingTamrielConfig.allowQuestCompetition
) {
  if (!activeQuestSites || !Array.isArray(activeQuestSites) || !locationId) return false;
  const site = activeQuestSites.find((s) => matchesQuestSite(s, locationId));
  if (!site) return false;

  // If competition is turned OFF, all active quest locations are strictly shielded
  if (!allowCompetition) return true;

  // When competition is active, main storyline quests REMAIN strictly shielded!
  const isMain = Boolean(
    site.isMainQuest ||
    site.isMainStory ||
    site.type === 'MAIN' ||
    (typeof locationId === 'number' && isMainStoryDungeon(locationId))
  );
  if (isMain) return true;

  // Non-main quest sites allow healthy adventurer competition
  return false;
}

/**
 * Creates a randomized virtual adventurer record.
 * @param {number} id Unique identifier
 * @param {number} regionIndex Region of origin (0..70)
 * @param {() => number} [rng]
 * @param {number|null} [initialLevel]
 */
export function createVirtualAdventurer(id, regionIndex, rng = Math.random, initialLevel = null) {
  const classIndex = Math.floor(rng() * ADVENTURER_CLASSES.length);
  const className = ADVENTURER_CLASSES[classIndex];
  const trait = ADVENTURER_TRAITS[Math.floor(rng() * ADVENTURER_TRAITS.length)];
  const level = initialLevel != null
    ? Math.max(1, Math.min(LEVEL_CAP, Math.trunc(initialLevel)))
    : 1 + Math.floor(rng() * 4);
  const gearTier = Math.min(9, Math.floor(level / 5) + 1);
  const idNum = Math.abs(Number(id) || Math.floor(rng() * ADVENTURER_FORENAMES.length));
  const forename = ADVENTURER_FORENAMES[idNum % ADVENTURER_FORENAMES.length];
  const name = `${forename} the ${className}`;

  return {
    id,
    name,
    className,
    trait,
    level,
    gearTier,
    currentRegion: regionIndex,
    targetLocationId: null,
    status: ADVENTURER_STATUS.IDLE,
    daysRemainingInAction: 0,
    delveSuccessCount: 0,
    delveLevelProgress: 0,
    duelsWon: 0,
    duelsLost: 0,
  };
}

function rollSeededPyramidLevel(slotInRegion, poolPerRegion, rng) {
  if (poolPerRegion < 10) return null;
  if (slotInRegion < Math.floor(poolPerRegion * 0.67)) return 1 + Math.floor(rng() * 4);
  if (slotInRegion < Math.floor(poolPerRegion * 0.87)) return 5 + Math.floor(rng() * 10);
  if (slotInRegion < poolPerRegion - 1) return 15 + Math.floor(rng() * 9);
  return 24 + Math.floor(rng() * 9);
}

/**
 * Returns the adventurer registry from the director state.
 * @returns {Record<string, any>}
 */
export function getAdventurerSimRegistry() {
  const root = getLivingDirectorState();
  if (!root.subsystems.adventurers || typeof root.subsystems.adventurers !== 'object') {
    root.subsystems.adventurers = {};
  }
  const adv = root.subsystems.adventurers;
  if (!Array.isArray(adv.pool)) {
    adv.pool = [];
  }
  if (!adv.dungeonCooldowns || typeof adv.dungeonCooldowns !== 'object') {
    adv.dungeonCooldowns = {};
  }
  if (!adv.fallenRemains || typeof adv.fallenRemains !== 'object') {
    adv.fallenRemains = {};
  }
  if (!adv.interceptedQuests || typeof adv.interceptedQuests !== 'object') {
    adv.interceptedQuests = {};
  }
  if (!Number.isFinite(adv.simDay)) adv.simDay = 0;
  if (!Number.isFinite(adv.retiredCount)) adv.retiredCount = 0;
  return adv;
}

/**
 * Ensures the virtual adventurer pool is initialized for active regions.
 * Defaults to full Tamriel (TOTAL_REGION_COUNT = 71: 62 Iliac Bay + 9 provinces).
 *
 * @param {(() => number)|{ rng?: () => number, regionCount?: number }} [rngOrOptions]
 * @param {number} [regionCount]
 */
export function ensureAdventurerPool(rngOrOptions = Math.random, regionCount = TOTAL_REGION_COUNT) {
  let rng = Math.random;
  let count = regionCount;

  if (typeof rngOrOptions === 'function') {
    rng = rngOrOptions;
  } else if (typeof rngOrOptions === 'object' && rngOrOptions !== null) {
    if (typeof rngOrOptions.rng === 'function') rng = rngOrOptions.rng;
    if (typeof rngOrOptions.regionCount === 'number') count = rngOrOptions.regionCount;
  }

  const reg = getAdventurerSimRegistry();
  if (!Array.isArray(reg.pool)) {
    reg.pool = [];
  }

  const poolPerRegion = LivingTamrielConfig.adventurerPoolPerRegion || 30;
  const targetTotal = poolPerRegion * count;

  if (reg.pool.length < targetTotal) {
    let nextId = (reg.nextId || reg.pool.length) + 1;
    for (let r = 0; r < count; r++) {
      const currentInRegion = reg.pool.filter(
        (a) => a.currentRegion === r && a.status !== ADVENTURER_STATUS.DEAD
      ).length;
      for (let i = currentInRegion; i < poolPerRegion; i++) {
        const seededLvl = rollSeededPyramidLevel(i, poolPerRegion, rng);
        reg.pool.push(createVirtualAdventurer(nextId++, r, rng, seededLvl));
      }
    }
    reg.nextId = nextId;
  }
  upgradeSyntheticProvinceDelves(reg.pool);
  return reg.pool;
}

export const REGIONAL_DUNGEON_NAMES = Object.freeze([
  { suffix: 'Hold', type: 'Keep' },
  { suffix: 'Crypt', type: 'Crypt' },
  { suffix: 'Labyrinth', type: 'Labyrinth' },
  { suffix: 'Ruins', type: 'Ruin' },
  { suffix: 'Mine', type: 'Mine' },
  { suffix: 'Den', type: 'Den' },
  { suffix: 'Coven', type: 'Coven' },
  { suffix: 'Catacombs', type: 'Crypt' },
  { suffix: 'Tower', type: 'Keep' },
  { suffix: 'Vault', type: 'Ruin' },
]);

let _regionalDungeonProvider = null;

/**
 * Registers a callback returning real on-map dungeons for outer provinces (62..70).
 * @param {((regionIndex: number) => Array<{ id?: number|string, mapId?: number, name: string, type: string, px?: number, py?: number }>|null) | null} fn
 */
export function setRegionalDungeonProvider(fn) {
  _regionalDungeonProvider = typeof fn === 'function' ? fn : null;
}

/**
 * Returns the provider's real on-map dungeon list for `regionIndex`, or null if unavailable.
 * @param {number} regionIndex
 */
export function getRegionalDungeonPool(regionIndex) {
  if (!_regionalDungeonProvider) return null;
  try {
    const list = _regionalDungeonProvider(regionIndex);
    return Array.isArray(list) && list.length > 0 ? list : null;
  } catch {
    return null;
  }
}

/**
 * Upgrades any legacy or pre-load synthetic province delves (`dungeon_64_x` without map coords)
 * to real on-map dungeons once `setRegionalDungeonProvider` is active.
 * @param {any[]} pool
 */
export function upgradeSyntheticProvinceDelves(pool) {
  if (!Array.isArray(pool) || !_regionalDungeonProvider) return 0;
  let upgraded = 0;
  for (const adv of pool) {
    if (!adv || adv.status !== ADVENTURER_STATUS.DELVING) continue;
    const isSyntheticId = typeof adv.targetLocationId === 'string' && adv.targetLocationId.startsWith('dungeon_');
    if (!isSyntheticId && adv.targetPixel != null) continue;
    const realList = getRegionalDungeonPool(adv.currentRegion);
    if (!realList) continue;
    const match = isSyntheticId ? /_(\d+)$/.exec(adv.targetLocationId) : null;
    const slot = match ? Number.parseInt(match[1], 10) : (Math.abs(Number(adv.id) || 0) % realList.length);
    const desc = getRegionalDungeonDescriptor(adv.currentRegion, slot);
    if (!desc.isRealMapDungeon) continue;
    adv.targetLocationId = desc.id;
    adv.targetLocationName = desc.name;
    adv.targetDungeonType = desc.type;
    adv.targetPixel = desc.px != null && desc.py != null ? { x: desc.px, y: desc.py } : null;
    upgraded++;
  }
  return upgraded;
}

/**
 * Returns a canonical regional dungeon descriptor with name and dungeon type.
 * For outer provinces (62..70), uses real on-map dungeons when registered via `setRegionalDungeonProvider`.
 * @param {number} regionIndex
 * @param {number} slotIndex
 * @returns {{ id: string|number, mapId?: number, name: string, type: string, px?: number|null, py?: number|null, isRealMapDungeon?: boolean }}
 */
export function getRegionalDungeonDescriptor(regionIndex, slotIndex) {
  const realList = getRegionalDungeonPool(regionIndex);
  if (realList) {
    const idx = Math.abs(Math.trunc(Number(slotIndex) || 0)) % realList.length;
    const d = realList[idx];
    const id = d.mapId ?? d.id ?? `dungeon_${regionIndex}_${idx}`;
    const type = d.type || 'Labyrinth';
    return {
      id,
      mapId: d.mapId ?? (typeof id === 'number' ? id : undefined),
      name: `${d.name} [${type}]`,
      type,
      px: d.px ?? null,
      py: d.py ?? null,
      isRealMapDungeon: true,
    };
  }
  const regName = REGION_NAMES[regionIndex] || 'Wilderness';
  const slot = Math.abs(Math.trunc(Number(slotIndex) || 0)) % ILIAC_BAY_DUNGEON_SLOTS;
  const tmpl = REGIONAL_DUNGEON_NAMES[slot % REGIONAL_DUNGEON_NAMES.length] || REGIONAL_DUNGEON_NAMES[0];
  if (regionIndex === 17 && slot === 0) return { id: `dungeon_${regionIndex}_0`, name: "Privateer's Hold [Keep]", type: 'Keep' };
  if (regionIndex === 17 && slot === 1) return { id: `dungeon_${regionIndex}_1`, name: "Castle Daggerfall Dungeons [Labyrinth]", type: 'Labyrinth' };
  if (regionIndex === 23 && slot === 0) return { id: `dungeon_${regionIndex}_0`, name: "Wayrest Sewers [Labyrinth]", type: 'Labyrinth' };
  if (regionIndex === 20 && slot === 0) return { id: `dungeon_${regionIndex}_0`, name: "Ruins of Kemel-Ze [Ruin]", type: 'Ruin' };
  return {
    id: `dungeon_${regionIndex}_${slot}`,
    name: `${regName} ${tmpl.suffix} [${tmpl.type}]`,
    type: tmpl.type,
  };
}

function recordFallenRemains(reg, locId, entry) {
  if (!locId) return;
  if (!reg.fallenRemains[locId]) reg.fallenRemains[locId] = [];
  reg.fallenRemains[locId].push({
    ...entry,
    simDay: Number(reg.simDay || 0),
  });
  while (reg.fallenRemains[locId].length > MAX_FALLEN_REMAINS_PER_SLOT) {
    reg.fallenRemains[locId].shift();
  }
}

/**
 * Calculates delve success and survival probabilities.
 * @param {Object} adv
 * @param {string} dungeonType
 * @param {string} [regionCrisis]
 * @param {number} [playerLevel=1]
 * @param {Function} [rng=Math.random]
 * @param {number} [regionalElites=0]
 */
export function calculateDelveOutcome(adv, dungeonType, regionCrisis = null, playerLevel = 1, rng = Math.random, regionalElites = 0) {
  const lvl = adv.level || 1;
  let baseSuccess = 0.56 + Math.min(0.30, lvl * 0.02);
  if (lvl > 20) {
    baseSuccess -= Math.min(0.04, (lvl - 20) * 0.002);
  }
  let demiseChanceOnFail = 0.14;

  switch (adv.trait) {
    case 'CAUTIOUS':
      baseSuccess -= 0.04;
      demiseChanceOnFail -= 0.05;
      break;
    case 'ARROGANT':
      baseSuccess += 0.05;
      demiseChanceOnFail += 0.07;
      break;
    case 'ENVIOUS':
      if (playerLevel > lvl) {
        baseSuccess += 0.06;
        demiseChanceOnFail += 0.06;
      }
      break;
    case 'CUTTHROAT':
      if (dungeonType === 'Ruin' || dungeonType === 'Crypt' || dungeonType === 'Den') {
        baseSuccess += 0.07;
      }
      demiseChanceOnFail -= 0.02;
      break;
    case 'HONORABLE':
      if (dungeonType === 'Crypt' || dungeonType === 'Catacombs') {
        baseSuccess += 0.08;
      }
      break;
    case 'DUELIST':
      if (dungeonType === 'Keep' || dungeonType === 'Labyrinth') {
        baseSuccess += 0.08;
      }
      break;
    case 'MERCENARY':
      if (dungeonType === 'Mine' || dungeonType === 'Vault') {
        baseSuccess += 0.07;
      }
      demiseChanceOnFail -= 0.03;
      break;
  }

  // Regional elite soft-cap: when region already has >= 2 elites (Lv 25+),
  // challengers face steeper contest so only a few dominate each region.
  if (lvl >= 18 && regionalElites >= REGIONAL_ELITE_SOFT_CAP) {
    const excess = Math.min(4, regionalElites - REGIONAL_ELITE_SOFT_CAP + 1);
    const scale = lvl >= 30 ? 0.45 : 1.0;
    baseSuccess -= 0.05 * excess * scale;
    demiseChanceOnFail += 0.05 * excess * scale;
  }

  // Regional Crisis Modifiers
  if (regionCrisis === 'WAR' || regionCrisis === 'CIVIL_STRIFE') {
    baseSuccess -= 0.10;
    demiseChanceOnFail += 0.10;
  } else if (regionCrisis === 'PLAGUE' || regionCrisis === 'FAMINE') {
    baseSuccess -= 0.05;
    demiseChanceOnFail += 0.05;
  }

  baseSuccess = Math.max(0.15, Math.min(0.88, baseSuccess));
  demiseChanceOnFail = Math.round(Math.max(0.08, Math.min(0.65, demiseChanceOnFail)) * 1000) / 1000;
  const success = rng() < baseSuccess;
  const demise = !success && rng() >= (1 - demiseChanceOnFail);

  return { success, demise, baseSuccess, demiseChanceOnFail };
}

/**
 * Forces an active delving adventurer to perish in their current dungeon, leaving fallen remains.
 * @param {number|null} [regionIndex=null]
 * @returns {{ adventurer: any, dungeonId: string, dungeonName: string }|null}
 */
export function killAdventurerInDungeon(regionIndex = null) {
  const reg = getAdventurerSimRegistry();
  const pool = reg.pool || [];
  const target = pool.find((a) => a.status === ADVENTURER_STATUS.DELVING && (regionIndex == null || a.currentRegion === regionIndex))
    || pool.find((a) => a.status !== ADVENTURER_STATUS.DEAD && (regionIndex == null || a.currentRegion === regionIndex));
  if (!target) return null;

  target.status = ADVENTURER_STATUS.DEAD;
  target.daysRemainingInAction = 0;
  const slot = Math.floor(Math.random() * ILIAC_BAY_DUNGEON_SLOTS);
  const desc = getRegionalDungeonDescriptor(target.currentRegion, slot);
  const locId = target.targetLocationId || desc.id;
  const dungeonName = target.targetLocationName || desc.name;

  recordFallenRemains(reg, locId, {
    adventurerName: target.name,
    className: target.className,
    trait: target.trait,
    level: target.level,
    gearTier: target.gearTier,
    dungeonName,
  });

  // Respawn newcomer immediately
  reg.nextId = (reg.nextId || pool.length) + 1;
  const newcomer = createVirtualAdventurer(reg.nextId, target.currentRegion, Math.random);
  pool.push(newcomer);

  return { adventurer: target, dungeonId: locId, dungeonName };
}

/**
 * Sets an adventurer's level and recalculates their gear tier (1..9).
 * @param {string|number} identifier Name substring or ID
 * @param {number} newLevel 1..LEVEL_CAP
 * @returns {any|null}
 */
export function setAdventurerLevel(identifier, newLevel) {
  ensureAdventurerPool();
  const reg = getAdventurerSimRegistry();
  const alive = (reg.pool || []).filter((a) => a && a.status !== ADVENTURER_STATUS.DEAD);
  const level = Math.max(1, Math.min(LEVEL_CAP, Math.trunc(Number(newLevel) || 1)));
  let found = null;
  if (Number.isFinite(Number(identifier))) {
    const idNum = Number(identifier);
    found = alive.find((a) => a.id === idNum) || alive[idNum];
  }
  if (!found && typeof identifier === 'string') {
    const q = identifier.toLowerCase();
    found = alive.find((a) => a.name.toLowerCase().includes(q));
  }
  if (!found) return null;
  found.level = level;
  found.gearTier = Math.min(9, Math.floor(level / 5) + 1);
  return found;
}

/**
 * Sets a virtual adventurer's personality trait (updates haggle quality & behavior).
 * @param {string|number} identifier Name substring or ID
 * @param {string} newTrait One of ADVENTURER_TRAITS
 * @returns {any|null}
 */
export function setAdventurerTrait(identifier, newTrait) {
  const trait = String(newTrait || '').trim().toUpperCase();
  if (!ADVENTURER_TRAITS.includes(trait)) return null;
  ensureAdventurerPool();
  const reg = getAdventurerSimRegistry();
  const alive = (reg.pool || []).filter((a) => a && a.status !== ADVENTURER_STATUS.DEAD);
  let found = null;
  if (Number.isFinite(Number(identifier))) {
    const idNum = Number(identifier);
    found = alive.find((a) => a.id === idNum) || alive[idNum];
  }
  if (!found && typeof identifier === 'string') {
    const q = identifier.toLowerCase();
    found = alive.find((a) => a.name.toLowerCase().includes(q));
  }
  if (!found) return null;
  found.trait = trait;
  return found;
}

/**
 * Simulates one daily step for the entire adventurer ecosystem.
 *
 * @param {Object} [params]
 * @param {Array<{ mapId: number|string, isMainQuest?: boolean }>} [params.activeQuestSites] List of active player quest sites
 * @param {() => number} [params.rng]
 * @param {any} [params.playerEntity]
 */
export function tickAdventurerSimulation({
  activeQuestSites = [],
  rng = Math.random,
  playerEntity = null,
  allowQuestCompetition = undefined,
} = {}) {
  const events = [];
  const tier = Number(LivingTamrielConfig.adventurers);
  if (tier === PRESENCE.OFF) return { events };

  const reg = getAdventurerSimRegistry();
  reg.simDay = (Number(reg.simDay) || 0) + 1;
  // Prune any dead records from previous days before today's simulation step
  // so the pool never grows unbounded across long campaigns.
  if (Array.isArray(reg.pool) && reg.pool.some((a) => a.status === ADVENTURER_STATUS.DEAD)) {
    reg.pool = reg.pool.filter((a) => a.status !== ADVENTURER_STATUS.DEAD);
  }
  const pool = ensureAdventurerPool(rng);
  upgradeSyntheticProvinceDelves(pool);
  const allowComp = allowQuestCompetition !== undefined
    ? Boolean(allowQuestCompetition)
    : Boolean(LivingTamrielConfig.allowQuestCompetition);

  // 1. Tick dungeon cooldowns down & expire old stamped fallenRemains
  if (reg.dungeonCooldowns) {
    for (const [locId, days] of Object.entries(reg.dungeonCooldowns)) {
      if (days <= 1) {
        delete reg.dungeonCooldowns[locId];
      } else {
        reg.dungeonCooldowns[locId] = days - 1;
      }
    }
  }
  if (reg.fallenRemains) {
    for (const [locId, list] of Object.entries(reg.fallenRemains)) {
      if (!Array.isArray(list) || list.length === 0) {
        delete reg.fallenRemains[locId];
        continue;
      }
      const kept = list.filter(
        (e) => !Number.isFinite(e?.simDay) || (reg.simDay - e.simDay) <= FALLEN_REMAINS_TTL_DAYS,
      );
      if (kept.length === 0) delete reg.fallenRemains[locId];
      else if (kept.length !== list.length) reg.fallenRemains[locId] = kept;
    }
  }

  // Track regional Lv25+ elites for soft-cap pressure & protect hired companion
  const eliteCounts = new Int32Array(TOTAL_REGION_COUNT);
  for (const a of pool) {
    if (a.status !== ADVENTURER_STATUS.DEAD && (a.level || 1) >= REGIONAL_ELITE_LEVEL) {
      if (a.currentRegion >= 0 && a.currentRegion < TOTAL_REGION_COUNT) {
        eliteCounts[a.currentRegion]++;
      }
    }
  }
  const activeCompId = reg.activeCompanion?.id ?? null;

  // 2. Process each adventurer's action
  const initialPoolLength = pool.length;
  for (let i = 0; i < initialPoolLength; i++) {
    const adv = pool[i];
    if (adv.status === ADVENTURER_STATUS.DEAD) {
      continue;
    }
    if (activeCompId != null && String(adv.id) === String(activeCompId)) {
      continue;
    }

    if (adv.daysRemainingInAction > 1) {
      adv.daysRemainingInAction--;
      continue;
    }

    // Action finishes today
    if (adv.status === ADVENTURER_STATUS.DELVING) {
      const locId = adv.targetLocationId;
      const isImmune = isQuestImmuneLocation(locId, activeQuestSites, allowComp);

      const locMatch = /^dungeon_\d+_(\d+)$/.exec(String(locId));
      const slot = locMatch
        ? Number(locMatch[1]) % ILIAC_BAY_DUNGEON_SLOTS
        : Math.abs(parseInt(String(locId).replace(/\D/g, ''), 10) || 0) % ILIAC_BAY_DUNGEON_SLOTS;
      const desc = getRegionalDungeonDescriptor(adv.currentRegion, slot);
      const dungName = adv.targetLocationName || desc.name;
      const dungeonType = adv.targetDungeonType || desc.type;
      const regCrisis = getRegionState(adv.currentRegion)?.crisis;
      const pLevel = Number(playerEntity?.level || 1);
      const regElites = (adv.currentRegion >= 0 && adv.currentRegion < TOTAL_REGION_COUNT)
        ? eliteCounts[adv.currentRegion]
        : 0;
      const outcome = calculateDelveOutcome(adv, dungeonType, regCrisis, pLevel, rng, regElites);

      if (outcome.success && !isImmune) {
        adv.status = ADVENTURER_STATUS.IDLE;
        adv.delveSuccessCount++;
        adv.delveLevelProgress = (Number(adv.delveLevelProgress) || 0) + 1;
        adv.daysRemainingInAction = 0;

        let lvlMsg = '';
        if (adv.delveLevelProgress >= getDelvesRequiredForLevel(adv.level) && adv.level < LEVEL_CAP) {
          adv.delveLevelProgress = 0;
          const wasElite = adv.level >= REGIONAL_ELITE_LEVEL;
          adv.level++;
          adv.gearTier = Math.min(9, Math.floor(adv.level / 5) + 1);
          if (!wasElite && adv.level >= REGIONAL_ELITE_LEVEL && adv.currentRegion >= 0 && adv.currentRegion < TOTAL_REGION_COUNT) {
            eliteCounts[adv.currentRegion]++;
          }
          lvlMsg = ` (Leveled up to ${adv.level}!)`;
        }
        events.push(`${adv.name} (${adv.className}) cleared ${dungName}${lvlMsg}`);

        // Apply dungeon clear cooldown (3..5 days)
        if (locId) {
          const cooldownDays = 3 + Math.floor(rng() * 3);
          reg.dungeonCooldowns[locId] = cooldownDays;

          // If this dungeon was a non-main quest site and competition is ON, intercept!
          if (allowComp && activeQuestSites?.length) {
            const matchedSite = activeQuestSites.find((s) => matchesQuestSite(s, locId));
            if (matchedSite && !matchedSite.isMainQuest) {
              reg.interceptedQuests[locId] = {
                questId: matchedSite.mapId ?? matchedSite.locationId,
                locationId: locId,
                adventurerId: adv.id,
                adventurerName: adv.name,
                adventurerClass: adv.className,
                adventurerLevel: adv.level,
                adventurerTrait: adv.trait,
                recovered: false,
                claimedByAdventurer: true,
              };
              events.push(`${adv.name} intercepted quest item in ${dungName}!`);
            }
          }
        }

        // Legend retirement at cap (Lv 45): peacefully retires without leaving remains
        if (adv.level >= LEVEL_CAP && rng() < CAP_RETIREMENT_CHANCE) {
          if (adv.currentRegion >= 0 && adv.currentRegion < TOTAL_REGION_COUNT) {
            eliteCounts[adv.currentRegion] = Math.max(0, eliteCounts[adv.currentRegion] - 1);
          }
          adv.status = ADVENTURER_STATUS.DEAD;
          adv.daysRemainingInAction = 0;
          reg.retiredCount = (Number(reg.retiredCount) || 0) + 1;
          reg.nextId = (reg.nextId || pool.length) + 1;
          const newcomer = createVirtualAdventurer(reg.nextId, adv.currentRegion, rng);
          pool.push(newcomer);
          events.push(`${adv.name} retired as a legend! Newcomer ${newcomer.name} arrived in region.`);
        }
      } else if (outcome.demise) {
        if (adv.level >= REGIONAL_ELITE_LEVEL && adv.currentRegion >= 0 && adv.currentRegion < TOTAL_REGION_COUNT) {
          eliteCounts[adv.currentRegion] = Math.max(0, eliteCounts[adv.currentRegion] - 1);
        }
        adv.status = ADVENTURER_STATUS.DEAD;
        adv.daysRemainingInAction = 0;

        recordFallenRemains(reg, locId, {
          adventurerName: adv.name,
          className: adv.className,
          trait: adv.trait,
          level: adv.level,
          gearTier: adv.gearTier,
          dungeonName: dungName,
        });

        reg.nextId = (reg.nextId || pool.length) + 1;
        const newcomer = createVirtualAdventurer(reg.nextId, adv.currentRegion, rng);
        pool.push(newcomer);
        events.push(`${adv.name} fell in ${dungName}! Newcomer ${newcomer.name} arrived in region.`);
      } else {
        // Failed delve, but survived (retreated wounded)
        adv.status = ADVENTURER_STATUS.IDLE;
        adv.daysRemainingInAction = 1;
        events.push(`${adv.name} retreated wounded from ${dungName}`);
      }
      adv.targetLocationId = null;
      adv.targetLocationName = null;
      adv.targetDungeonType = null;
      adv.targetPixel = null;
      continue;
    }

    if (adv.status === ADVENTURER_STATUS.TRAVELING) {
      adv.status = ADVENTURER_STATUS.IDLE;
      adv.daysRemainingInAction = 0;
      events.push(`${adv.name} arrived in Region ${adv.currentRegion}`);
    }

    // Currently IDLE: Pick next endeavor (Move or Delve)
    if (rng() < 0.60) {
      // Start a dungeon delve
      const realList = getRegionalDungeonPool(adv.currentRegion);
      const slot = realList ? Math.floor(rng() * realList.length) : Math.floor(rng() * ILIAC_BAY_DUNGEON_SLOTS);
      const desc = getRegionalDungeonDescriptor(adv.currentRegion, slot);
      if (!isQuestImmuneLocation(desc.id, activeQuestSites, allowComp)) {
        adv.status = ADVENTURER_STATUS.DELVING;
        adv.targetLocationId = desc.id;
        adv.targetLocationName = desc.name;
        adv.targetDungeonType = desc.type;
        adv.targetPixel = desc.px != null && desc.py != null ? { x: desc.px, y: desc.py } : null;
        adv.daysRemainingInAction = 2 + Math.floor(rng() * 2);
        events.push(`${adv.name} set out to delve ${desc.name}`);
      }
    } else {
      // Travel to adjacent region across all of Tamriel
      const neighbors = getRegionNeighbors(adv.currentRegion);
      const neighborRegion = neighbors.length > 0
        ? neighbors[Math.floor(rng() * neighbors.length)]
        : (adv.currentRegion + 1) % TOTAL_REGION_COUNT;
      if (adv.level >= REGIONAL_ELITE_LEVEL) {
        if (adv.currentRegion >= 0 && adv.currentRegion < TOTAL_REGION_COUNT) eliteCounts[adv.currentRegion] = Math.max(0, eliteCounts[adv.currentRegion] - 1);
        if (neighborRegion >= 0 && neighborRegion < TOTAL_REGION_COUNT) eliteCounts[neighborRegion]++;
      }
      adv.status = ADVENTURER_STATUS.TRAVELING;
      adv.currentRegion = neighborRegion;
      adv.daysRemainingInAction = 1 + Math.floor(rng() * 2);
      events.push(`${adv.name} traveled toward Region ${neighborRegion}`);
    }
  }

  return { events };
}

/**
 * Checks whether a dungeon is currently in cleared cooldown (monsters suppressed).
 * Supports both direct locationId match and deterministic regional dungeon slot matching.
 * @param {string|number} locationId
 * @param {number|null} [regionIndex=null]
 * @returns {boolean}
 */
export function isDungeonInCooldown(locationId, regionIndex = null) {
  const reg = getAdventurerSimRegistry();
  if (typeof reg.dungeonCooldowns?.[locationId] === 'number') return true;
  if (regionIndex != null && Number.isFinite(Number(locationId))) {
    const slotKey = getDungeonSlotKey(regionIndex, locationId);
    if (typeof reg.dungeonCooldowns?.[slotKey] === 'number') return true;
  }
  return false;
}

/**
 * Returns any fallen adventurer remains in a specific dungeon, removing them once claimed.
 * Supports both direct locationId match and deterministic regional dungeon slot matching.
 * @param {string|number} locationId
 * @param {number|null} [regionIndex=null]
 * @returns {Array<any>|null}
 */
export function claimFallenAdventurerRemains(locationId, regionIndex = null) {
  const reg = getAdventurerSimRegistry();
  if (reg.fallenRemains?.[locationId]?.length) {
    const loot = [...reg.fallenRemains[locationId]];
    delete reg.fallenRemains[locationId];
    return loot;
  }
  if (regionIndex != null && Number.isFinite(Number(locationId))) {
    const slotKey = getDungeonSlotKey(regionIndex, locationId);
    if (reg.fallenRemains?.[slotKey]?.length) {
      const loot = [...reg.fallenRemains[slotKey]];
      delete reg.fallenRemains[slotKey];
      return loot;
    }
  }
  return null;
}

/**
 * Evaluates tension and challenge dynamics between an adventurer and the player.
 *
 * @param {Object} adv Adventurer record
 * @param {any} playerEntity Player state
 * @returns {{ attitude: string, tensionScore: number, challengeType: string, wagerGold: number }}
 */
export function evaluateAdventurerTension(adv, playerEntity) {
  const playerLevel = Number(playerEntity?.level ?? 1);
  const playerRep = Number(
    playerEntity?.legalRep?.[adv.currentRegion] ?? playerEntity?.regionalReputations?.[adv.currentRegion] ?? 0,
  );

  let tensionScore = 20;
  /** @type {string} */
  let attitude = RIVALRY_ATTITUDES.TENSE;
  /** @type {string} */
  let challengeType = CHALLENGE_TYPE.HONOR_DUEL;
  let wagerGold = Math.max(25, adv.level * 15);

  switch (adv.trait) {
    case 'ENVIOUS':
      // Envious of player's superior level or renown
      if (playerLevel >= adv.level) {
        tensionScore += 45;
        attitude = RIVALRY_ATTITUDES.RIVAL;
        challengeType = CHALLENGE_TYPE.ENVY_PROVOCATION;
      } else {
        tensionScore += 25;
        attitude = RIVALRY_ATTITUDES.TENSE;
        challengeType = CHALLENGE_TYPE.DARE;
      }
      break;

    case 'ARROGANT':
      // Dares the player "на слабо" with a bold wager
      attitude = RIVALRY_ATTITUDES.RIVAL;
      challengeType = CHALLENGE_TYPE.DARE;
      wagerGold *= 2;
      tensionScore += 35;
      break;

    case 'DUELIST':
      // Pure martial honor
      attitude = RIVALRY_ATTITUDES.HONORABLE;
      challengeType = CHALLENGE_TYPE.HONOR_DUEL;
      tensionScore += 15;
      break;

    case 'CUTTHROAT':
      attitude = RIVALRY_ATTITUDES.HOSTILE;
      challengeType = CHALLENGE_TYPE.EXTORTION;
      tensionScore += 60;
      break;

    case 'MERCENARY':
      attitude = RIVALRY_ATTITUDES.TENSE;
      challengeType = CHALLENGE_TYPE.DARE;
      tensionScore += 20;
      break;

    case 'HONORABLE':
      if (playerRep >= 0) {
        attitude = RIVALRY_ATTITUDES.HONORABLE;
        challengeType = CHALLENGE_TYPE.MUTUAL_RESPECT;
        tensionScore = 10;
      } else {
        attitude = RIVALRY_ATTITUDES.TENSE;
        challengeType = CHALLENGE_TYPE.HONOR_DUEL;
        tensionScore = 40;
      }
      break;

    case 'CAUTIOUS':
    default:
      if (playerLevel > adv.level) {
        attitude = RIVALRY_ATTITUDES.AMICABLE;
        challengeType = CHALLENGE_TYPE.MUTUAL_RESPECT;
        tensionScore = 5;
      } else {
        attitude = RIVALRY_ATTITUDES.TENSE;
        challengeType = CHALLENGE_TYPE.HONOR_DUEL;
        tensionScore = 20;
      }
      break;
  }

  return {
    attitude,
    tensionScore: Math.min(100, tensionScore),
    challengeType,
    wagerGold,
  };
}

/**
 * Resolves an encounter or duel with an adventurer.
 *
 * @param {Object} params
 * @param {Object} params.adv Adventurer entity
 * @param {any} params.playerEntity
 * @param {string} params.action - 'ACCEPT_DUEL' | 'ACCEPT_DARE' | 'INTIMIDATE' | 'APPEAL_ETIQUETTE' | 'DECLINE'
 * @param {number} [params.wagerGold=50]
 * @param {() => number} [params.rng=Math.random]
 * @returns {{ outcome: string, goldDelta: number, messageKey: string }}
 */
export function resolveAdventurerEncounter({
  adv,
  playerEntity,
  action,
  wagerGold = 50,
  rng = Math.random,
}) {
  const playerLuck = readPlayerStat(playerEntity, 'luck', 50);

  if (action === 'DECLINE') {
    return {
      outcome: DUEL_OUTCOME.DECLINED,
      goldDelta: 0,
      messageKey: 'living.adventurer.reclaimFailed',
    };
  }

  if (action === 'ACCEPT_DUEL' || action === 'ACCEPT_DARE') {
    const advCombatScore = adv.level * 4 + Math.floor(rng() * 40);
    const duelRes = resolveLivingRoll({
      formulaId: 'TACTICAL_DUEL_WAGER',
      playerEntity,
      statName: 'strength',
      difficulty: advCombatScore,
      targetLevel: adv.level,
      allowLuckReroll: false,
      rng,
    });
    const margin = duelRes.margin;

    if (margin >= 0) {
      adv.duelsLost = (adv.duelsLost || 0) + 1;
      return {
        outcome: DUEL_OUTCOME.PLAYER_WON,
        degree: duelRes.degree,
        rollResult: duelRes,
        goldDelta: wagerGold,
        messageKey: 'living.adventurer.duelWon',
      };
    }

    // Near defeat: check Luck reroll threshold (margin <= 5)
    if (Math.abs(margin) <= LivingTamrielConfig.luckRerollThreshold && rng() * 100 < playerLuck) {
      adv.duelsLost = (adv.duelsLost || 0) + 1;
      return {
        outcome: DUEL_OUTCOME.LUCK_REVERSAL,
        degree: 'PARTIAL',
        rollResult: duelRes,
        goldDelta: wagerGold,
        messageKey: 'living.adventurer.duelWon',
      };
    }

    adv.duelsWon = (adv.duelsWon || 0) + 1;
    return {
      outcome: DUEL_OUTCOME.PLAYER_LOST,
      degree: duelRes.degree,
      rollResult: duelRes,
      goldDelta: -wagerGold,
      messageKey: 'living.adventurer.duelLost',
    };
  }

  if (action === 'INTIMIDATE') {
    const sw = readPlayerSkill(playerEntity, SKILLS.Streetwise, 30);
    const pers = readPlayerStat(playerEntity, 'personality', 50);
    const statMod = Math.trunc((pers - 50) * 0.25);
    const difficulty = Math.min(95, adv.level * 3 + 30);
    const roll = Math.floor(rng() * 100) + 1;
    const effectivePool = sw + statMod;
    const margin = effectivePool - difficulty;

    if (roll <= effectivePool || (margin >= -LivingTamrielConfig.luckRerollThreshold && rng() * 100 < playerLuck)) {
      return {
        outcome: DUEL_OUTCOME.DIPLOMACY_PEACE,
        goldDelta: 0,
        messageKey: 'living.adventurer.duelWon',
      };
    }
    return {
      outcome: DUEL_OUTCOME.HOSTILE_DRAW,
      goldDelta: 0,
      messageKey: 'living.adventurer.enviousTaunt',
    };
  }

  if (action === 'APPEAL_ETIQUETTE') {
    const et = readPlayerSkill(playerEntity, SKILLS.Etiquette, 30);
    const pers = readPlayerStat(playerEntity, 'personality', 50);
    const statMod = Math.trunc((pers - 50) * 0.25);
    const bonus = adv.trait === 'HONORABLE' ? 20 : 0;
    const difficulty = Math.min(95, adv.level * 3 + 25 - bonus);
    const roll = Math.floor(rng() * 100) + 1;
    const effectivePool = et + bonus + statMod;
    const margin = effectivePool - difficulty;

    if (roll <= effectivePool || (margin >= -LivingTamrielConfig.luckRerollThreshold && rng() * 100 < playerLuck)) {
      return {
        outcome: DUEL_OUTCOME.DIPLOMACY_PEACE,
        goldDelta: 0,
        messageKey: 'living.adventurer.duelWon',
      };
    }
    return {
      outcome: DUEL_OUTCOME.HOSTILE_DRAW,
      goldDelta: 0,
      messageKey: 'living.adventurer.enviousTaunt',
    };
  }

  return {
    outcome: DUEL_OUTCOME.DECLINED,
    goldDelta: 0,
    messageKey: 'living.adventurer.reclaimFailed',
  };
}

/**
 * Resolves a dungeon locationId or numeric mapId + regionIndex into the matching interceptedQuests record.
 * @param {string|number} locationId
 * @param {number|null} [regionIndex=null]
 * @returns {{ key: string, record: any }|null}
 */
export function findInterceptedQuestAt(locationId, regionIndex = null) {
  const reg = getAdventurerSimRegistry();
  if (!reg.interceptedQuests) return null;
  if (reg.interceptedQuests[locationId] && !reg.interceptedQuests[locationId].recovered) {
    return { key: String(locationId), record: reg.interceptedQuests[locationId] };
  }
  if (regionIndex != null && Number.isFinite(Number(locationId))) {
    const slotKey = getDungeonSlotKey(regionIndex, locationId);
    if (reg.interceptedQuests[slotKey] && !reg.interceptedQuests[slotKey].recovered) {
      return { key: slotKey, record: reg.interceptedQuests[slotKey] };
    }
  }
  return null;
}

/**
 * Returns an active living adventurer delving inside this dungeon (or one who intercepted
 * a quest here) so `dungeonContext.js` can physically spawn them in the dungeon hall.
 *
 * @param {string|number} locationId
 * @param {number|null} [regionIndex=null]
 * @param {boolean} [allowQuestCompetition=LivingTamrielConfig.allowQuestCompetition]
 * @returns {{ adv: any, intercepted: any|null, slotKey: string }|null}
 */
export function getDungeonActiveAdventurer(
  locationId,
  regionIndex = null,
  allowQuestCompetition = LivingTamrielConfig.allowQuestCompetition,
) {
  if (Number(LivingTamrielConfig.adventurers) <= PRESENCE.OFF) return null;
  const reg = getAdventurerSimRegistry();
  const slotKey =
    regionIndex != null && Number.isFinite(Number(locationId))
      ? getDungeonSlotKey(regionIndex, locationId)
      : String(locationId);

  const interceptedHit = allowQuestCompetition
    ? findInterceptedQuestAt(locationId, regionIndex)
    : null;
  if (interceptedHit) {
    const rec = interceptedHit.record;
    const poolAdv = (reg.pool || []).find((a) => a.id === rec.adventurerId && a.status !== ADVENTURER_STATUS.DEAD);
    const adv = poolAdv || {
      id: rec.adventurerId ?? 900,
      name: rec.adventurerName || 'Valen the Swift',
      className: rec.adventurerClass || 'Rogue',
      level: rec.adventurerLevel || 8,
      trait: rec.adventurerTrait || 'ARROGANT',
      gearTier: Math.min(9, Math.floor((rec.adventurerLevel || 8) / 5) + 1),
      currentRegion: regionIndex ?? 0,
    };
    return { adv, intercepted: rec, slotKey: interceptedHit.key };
  }

  const delvingAdv = (reg.pool || []).find(
    (a) =>
      a.status === ADVENTURER_STATUS.DELVING &&
      (String(a.targetLocationId) === String(locationId) || String(a.targetLocationId) === slotKey),
  );
  if (delvingAdv) {
    return { adv: delvingAdv, intercepted: null, slotKey };
  }
  return null;
}

/**
 * Confronts an adventurer who intercepted a non-main quest to reclaim the objective.
 *
 * @param {Object} params
 * @param {string|number} params.locationId
 * @param {number|null} [params.regionIndex=null]
 * @param {any} params.playerEntity
 * @param {string} params.method - 'DUEL' | 'BUYOUT' | 'APPEAL' | 'FORFEIT'
 * @param {number} [params.goldOffered=0]
 * @param {() => number} [params.rng=Math.random]
 * @returns {{ outcome: string, recovered: boolean, goldCost?: number, messageKey: string }|null}
 */
export function confrontInterceptingAdventurer({
  locationId,
  regionIndex = null,
  playerEntity,
  method,
  goldOffered = 0,
  rng = Math.random,
}) {
  const hit = findInterceptedQuestAt(locationId, regionIndex);
  const record = hit?.record;
  if (!record || record.recovered) return null;

  const playerLuck = readPlayerStat(playerEntity, 'luck', 50);

  if (method === 'FORFEIT') {
    record.forfeited = true;
    return {
      outcome: RECLAIM_OUTCOME.FORFEITED,
      recovered: false,
      messageKey: 'living.surrender.conceded',
    };
  }

  if (method === 'DUEL') {
    const advScore = record.adventurerLevel * 4 + Math.floor(rng() * 35);
    const duelRes = resolveLivingRoll({
      formulaId: 'TACTICAL_DUEL_WAGER',
      playerEntity,
      statName: 'strength',
      difficulty: advScore,
      targetLevel: record.adventurerLevel,
      allowLuckReroll: false,
      rng,
    });
    const margin = duelRes.margin;

    if (margin >= 0 || (Math.abs(margin) <= LivingTamrielConfig.luckRerollThreshold && rng() * 100 < playerLuck)) {
      record.recovered = true;
      return {
        outcome: RECLAIM_OUTCOME.DUEL_WON,
        degree: duelRes.degree,
        rollResult: duelRes,
        recovered: true,
        messageKey: 'living.adventurer.reclaimSuccess',
      };
    }

    return {
      outcome: RECLAIM_OUTCOME.DUEL_LOST,
      degree: duelRes.degree,
      rollResult: duelRes,
      recovered: false,
      messageKey: 'living.adventurer.duelLost',
    };
  }

  if (method === 'BUYOUT') {
    const baseDemand = Math.max(100, record.adventurerLevel * 35);
    const mult = computeRoleplayBribeMultiplier(playerEntity, SKILLS.Streetwise);
    const requiredGold = Math.floor(baseDemand * mult);

    if (goldOffered >= requiredGold) {
      record.recovered = true;
      return {
        outcome: RECLAIM_OUTCOME.BOUGHT_BACK,
        recovered: true,
        goldCost: requiredGold,
        messageKey: 'living.adventurer.reclaimSuccess',
      };
    }

    return {
      outcome: RECLAIM_OUTCOME.INSUFFICIENT_GOLD,
      recovered: false,
      goldCost: requiredGold,
      messageKey: 'living.adventurer.reclaimFailed',
    };
  }

  if (method === 'APPEAL') {
    const et = readPlayerSkill(playerEntity, SKILLS.Etiquette, 30);
    const pers = readPlayerStat(playerEntity, 'personality', 50);
    const statMod = Math.trunc((pers - 50) * 0.25);
    const bonus = record.adventurerTrait === 'HONORABLE' ? 25 : 0;
    const difficulty = Math.min(90, record.adventurerLevel * 3 + 20 - bonus);
    const roll = Math.floor(rng() * 100) + 1;
    const effectivePool = et + bonus + statMod;
    const margin = effectivePool - difficulty;

    if (roll <= effectivePool || (margin >= -LivingTamrielConfig.luckRerollThreshold && rng() * 100 < playerLuck)) {
      record.recovered = true;
      return {
        outcome: RECLAIM_OUTCOME.CONVINCED_ETIQUETTE,
        recovered: true,
        messageKey: 'living.adventurer.reclaimSuccess',
      };
    }

    return {
      outcome: RECLAIM_OUTCOME.DUEL_LOST,
      recovered: false,
      messageKey: 'living.adventurer.reclaimFailed',
    };
  }

  return null;
}

// ═══════════════════════════════════════════════════════════════════════════════
// WANDERING ROAD & WILDERNESS ADVENTURERS (Non-Seeking Encounters)
//
// Adventurers from the regional pool who are NOT hunting the player:
//   - Traveling along highways between settlements and dungeons
//   - Camping by the roadside to rest and mend gear
//   - Clashing with local monsters or highwaymen in real time
//   - Returning from cleared dungeons with chests of spoils
// Controlled by the 4-tier setting `LivingTamrielConfig.roadAdventurers` (0..3).
// ═══════════════════════════════════════════════════════════════════════════════

export const ROAD_ADVENTURER_SITUATION = Object.freeze({
  TRAVELING_ON_ROAD: 'TRAVELING_ON_ROAD',
  ROADSIDE_CAMP: 'ROADSIDE_CAMP',
  SKIRMISH_WITH_MONSTERS: 'SKIRMISH_WITH_MONSTERS',
  RETURNING_WITH_SPOILS: 'RETURNING_WITH_SPOILS',
});

export const WANDERING_OUTCOME = Object.freeze({
  INTEL_SHARED: 'INTEL_SHARED',
  RECRUITED_ALLY: 'RECRUITED_ALLY',
  SPAR_WON: 'SPAR_WON',
  SPAR_LOST: 'SPAR_LOST',
  EXTORTED_SPOILS: 'EXTORTED_SPOILS',
  HOSTILE_DRAW: 'HOSTILE_DRAW',
  PARTED_PEACEFULLY: 'PARTED_PEACEFULLY',
  DECLINED: 'DECLINED',
});

const ADVENTURER_FORENAMES = Object.freeze([
  'Kaelen', 'Valen', 'Barenziah', 'Gothryd', 'Morgiah', 'Aubk-i',
  'Cyrus', 'Lhotun', 'Eadwyre', 'Nulfaga', 'Medora', 'Symmachus',
  'Arctus', 'Dralsi', 'Sorcalin', 'Thulgeg', 'Varnis', 'Elysana',
  'Alaric', 'Bram', 'Cassian', 'Dorian', 'Elowen', 'Faelar',
  'Garrick', 'Haldor', 'Ildari', 'Jorund', 'Kharjo', 'Liriel',
  'Maeror', 'Naryu', 'Orin', 'Pelladil', 'Quentin', 'Ralof',
  'Seryn', 'Teldryn', 'Ulfr', 'Velsa', 'Wulfgar', 'Ysolda',
  'Zara', 'Aerin', 'Balgruuf', 'Calcelmo', 'Delvin', 'Erdi',
  'Farkas', 'Ghorbash', 'Hroki', 'Idgrod', 'Jaree', 'Karliah',
  'Lydia', 'Marcurio', 'Neloth', 'Ondolemar', 'Proventus', 'Rikke',
]);

/**
 * Returns a lore-friendly display name for an adventurer while keeping `adv.name` intact.
 * @param {any} adv
 * @returns {string}
 */
export function getAdventurerDisplayName(adv) {
  if (!adv) return 'Wandering Adventurer';
  const raw = String(adv.name || '');
  if (raw && !/^[A-Za-z]+_\d+$/.test(raw)) {
    if (raw.includes(' the ') || raw.includes('(')) return raw;
    return `${raw} (${adv.className || 'Adventurer'})`;
  }
  const idNum = Math.abs(Number(adv.id) || 0);
  const forename = ADVENTURER_FORENAMES[idNum % ADVENTURER_FORENAMES.length];
  const cls = adv.className || 'Warrior';
  return `${forename} the ${cls}`;
}

/**
 * Returns the 3D site spawn probability for non-seeking wandering adventurers
 * based on the 4-tier `LivingTamrielConfig.roadAdventurers` setting (0..3).
 *
 * @param {number} [tier]
 * @returns {number} Probability in [0, 1]
 */
export function getRoadAdventurerSiteChance(tier = Number(LivingTamrielConfig.roadAdventurers)) {
  if (tier <= PRESENCE.OFF) return 0;
  if (tier === PRESENCE.LIGHT) return 0.12;
  if (tier === PRESENCE.MID) return 0.24;
  return 0.40; // HIGH
}

/**
 * Returns the ambient road/wilderness encounter replacement share for wandering adventurers
 * based on the 4-tier `LivingTamrielConfig.roadAdventurers` setting (0..3).
 *
 * @param {number} [tier]
 * @returns {number} Share in [0, 1]
 */
export function getRoadAdventurerAmbientShare(tier = Number(LivingTamrielConfig.roadAdventurers)) {
  if (tier <= PRESENCE.OFF) return 0;
  if (tier === PRESENCE.LIGHT) return 0.06;
  if (tier === PRESENCE.MID) return 0.14;
  return 0.25; // HIGH
}

export const ADVENTURER_HIRE_GOLD_PER_LEVEL_PER_DAY = 200;
export const COMPANION_CONTRACT_OPTIONS_DAYS = Object.freeze([1, 3, 7]);
export const MAX_COMPANION_CONTRACT_DAYS = 14;
export const ADVENTURER_TRAIT_HAGGLE_QUALITY = Object.freeze({
  HONORABLE: 16,
  CAUTIOUS: 16,
  DUELIST: 18,
  MERCENARY: 20,
  ARROGANT: 20,
  ENVIOUS: 20,
  CUTTHROAT: 20,
});

/**
 * Returns the merchant haggle quality tier (16..20) associated with an adventurer's trait.
 * @param {string} [trait]
 * @returns {number}
 */
export function getAdventurerHaggleQuality(trait) {
  return ADVENTURER_TRAIT_HAGGLE_QUALITY[trait] ?? 18;
}

/**
 * Calculates adventurer companion hiring cost (200g/level/day base)
 * with wartime demand, Merchants Festival discount, haggling, RCF and taint.
 * @param {any} adv
 * @param {any} [playerEntity=null]
 * @param {{ days?: number, regionIndex?: number, nowMinutes?: number }} [opts]
 */
export function calculateAdventurerHireQuote(
  adv,
  playerEntity = null,
  { days = 1, regionIndex = 0, nowMinutes = 0 } = {},
) {
  const advLevel = Math.max(1, Math.trunc(Number(adv?.level ?? 1)));
  const safeDays = Math.max(1, Math.min(MAX_COMPANION_CONTRACT_DAYS, Math.trunc(Number(days) || 1)));
  const baseDaily = ADVENTURER_HIRE_GOLD_PER_LEVEL_PER_DAY * advLevel;
  const baseCost = baseDaily * safeDays;

  const econ = getRegionEconomyMultipliers(Number.isFinite(regionIndex) ? regionIndex : 0);
  const warFactor = Number.isFinite(econ?.weaponsArmor) && econ.weaponsArmor > 0 ? econ.weaponsArmor : 1.0;
  const isWartime = warFactor > 1.001;
  let preHaggle = Math.max(1, Math.round(baseCost * warFactor));

  const safeMinutes = Number.isFinite(nowMinutes) ? nowMinutes : 0;
  const holidayId = getHolidayId(safeMinutes, Number.isFinite(regionIndex) ? regionIndex : 0);
  const isMerchantsFestival = holidayId === HOLIDAYS.Merchants_Festival;
  if (isMerchantsFestival) {
    preHaggle = Math.max(1, Math.trunc(preHaggle / 2));
  }

  const rawMerc = readPlayerSkill(playerEntity, SKILLS.Mercantile, 0);
  const rawPers = readPlayerStat(playerEntity, 'personality', 50);
  // Offline MERC-CAP guard: keep haggle inputs within 0..100 so buffs past 200 never yield negative/zero prices.
  const mercantile = Math.max(0, Math.min(ONLINE_HAGGLE_MAX, Number.isFinite(rawMerc) ? rawMerc : 0));
  const personality = Math.max(0, Math.min(ONLINE_HAGGLE_MAX, Number.isFinite(rawPers) ? rawPers : 50));
  const quality = getAdventurerHaggleQuality(adv?.trait);
  const tradeEntity = playerEntity ?? {};
  const tradeTaint = FORK_FLAGS.ENABLE_NECROMANCY ? getEffectiveTradeTaint(tradeEntity) : 0;
  const disguised = FORK_FLAGS.ENABLE_NECROMANCY ? isPlayerDisguised(tradeEntity) : false;
  const effectivePersonality =
    FORK_FLAGS.ENABLE_NECROMANCY &&
    !(mercantile === ONLINE_HAGGLE_MAX && personality === ONLINE_HAGGLE_MAX) &&
    tradeTaint > 0
      ? applyTaintDisposition(personality, tradeEntity)
      : personality;
  const repBuyMult = getReputationPriceModifier(tradeEntity, quality)?.buyMult ?? 1;

  const haggled = calculateTradePrice(
    preHaggle,
    quality,
    { mercantile, personality, entity: tradeEntity },
    false,
    { online: false },
  );
  const totalCost = Math.max(safeDays, Number.isFinite(haggled) ? haggled : preHaggle);
  const dailyCost = Math.max(1, Math.round(totalCost / safeDays));
  const discountPct = baseCost > 0 ? Math.round((1 - totalCost / baseCost) * 100) : 0;

  return {
    days: safeDays,
    advLevel,
    quality,
    baseDaily,
    baseCost,
    dailyCost,
    totalCost,
    discountPct,
    warFactor,
    isWartime,
    isMerchantsFestival,
    mercantile,
    personality,
    effectivePersonality,
    tradeTaint,
    disguised,
    repBuyMult,
  };
}

/**
 * Picks a non-seeking adventurer from the regional pool and determines what they
 * are currently doing in the wilderness or on the road.
 *
 * @param {Object} params
 * @param {number} [params.regionIndex=0]
 * @param {boolean} [params.onRoad=true]
 * @param {boolean} [params.isDay=true]
 * @param {any} [params.playerEntity=null]
 * @param {number} [params.nowMinutes=0]
 * @param {() => number} [params.rng=Math.random]
 * @returns {{
 *   adv: any,
 *   displayName: string,
 *   situation: string,
 *   hireCost: number,
 *   hireQuote: ReturnType<typeof calculateAdventurerHireQuote>,
 *   tension: { attitude: string, tensionScore: number, challengeType: string, wagerGold: number }
 * } | null}
 */
export function pickWanderingAdventurerEncounter({
  regionIndex = 0,
  onRoad = true,
  isDay = true,
  playerEntity = null,
  nowMinutes = 0,
  rng = Math.random,
} = {}) {
  const tier = Number(LivingTamrielConfig.roadAdventurers);
  if (tier <= PRESENCE.OFF) return null;

  const reg = getAdventurerSimRegistry();
  const pool = Array.isArray(reg.pool) && reg.pool.length > 0 ? reg.pool : ensureAdventurerPool(rng);

  // Prefer adventurers in this region who are TRAVELING or IDLE (not inside a dungeon)
  const candidates = pool.filter(
    (a) =>
      a.status !== ADVENTURER_STATUS.DEAD &&
      a.currentRegion === regionIndex &&
      (a.status === ADVENTURER_STATUS.TRAVELING || a.status === ADVENTURER_STATUS.IDLE),
  );
  const fallbackCandidates = pool.filter(
    (a) => a.status !== ADVENTURER_STATUS.DEAD && a.currentRegion === regionIndex,
  );
  const list = candidates.length > 0 ? candidates : fallbackCandidates;

  const playerLevel = Math.max(1, Number(playerEntity?.level ?? 1));
  const adv =
    list.length > 0
      ? list[Math.floor(rng() * list.length)]
      : {
          id: 950,
          name: 'Kaelen',
          className: 'Ranger',
          trait: 'HONORABLE',
          level: playerLevel,
          gearTier: Math.min(9, Math.floor(playerLevel / 5) + 1),
          currentRegion: regionIndex,
          status: onRoad ? ADVENTURER_STATUS.TRAVELING : ADVENTURER_STATUS.IDLE,
          delveSuccessCount: 1,
        };

  const roll = rng();
  /** @type {string} */
  let situation = ROAD_ADVENTURER_SITUATION.TRAVELING_ON_ROAD;
  if (roll < 0.30) {
    situation = ROAD_ADVENTURER_SITUATION.SKIRMISH_WITH_MONSTERS;
  } else if ((adv.delveSuccessCount || 0) > 0 && roll < 0.55) {
    situation = ROAD_ADVENTURER_SITUATION.RETURNING_WITH_SPOILS;
  } else if (!isDay || !onRoad || adv.status === ADVENTURER_STATUS.IDLE) {
    situation = ROAD_ADVENTURER_SITUATION.ROADSIDE_CAMP;
  } else {
    situation = ROAD_ADVENTURER_SITUATION.TRAVELING_ON_ROAD;
  }

  const tension = evaluateAdventurerTension(adv, playerEntity);
  const hireQuote = calculateAdventurerHireQuote(adv, playerEntity, { days: 1, regionIndex, nowMinutes });
  const hireCost = hireQuote.totalCost;

  return {
    adv,
    displayName: getAdventurerDisplayName(adv),
    situation,
    hireCost,
    hireQuote,
    tension,
  };
}

/**
 * Resolves a player's interaction with a non-seeking wandering adventurer on the road or in the wilds.
 *
 * @param {Object} params
 * @param {any} params.adv
 * @param {string} [params.situation='TRAVELING_ON_ROAD']
 * @param {any} params.playerEntity
 * @param {'SHARE_INTEL'|'RECRUIT_ALLY'|'WAGER_SPAR'|'EXTORT_SPOILS'|'LEAVE'} params.action
 * @param {number} [params.regionIndex=0]
 * @param {number} [params.nowMinutes=0]
 * @param {number} [params.days=1]
 * @param {((opts: { regionIndex: number, locationId?: number|string|null, slotIndex?: number|null, preferUndiscovered?: boolean, rng?: () => number }) => any)|null} [params.resolveRegionDungeon=null]
 * @param {((opts: { mapId: number, name?: string, regionName?: string, regionIndex?: number }) => any)|null} [params.discoverDungeon=null]
 * @param {() => number} [params.rng=Math.random]
 * @returns {any}
 */
export function resolveWanderingAdventurerInteraction({
  adv,
  situation = ROAD_ADVENTURER_SITUATION.TRAVELING_ON_ROAD,
  playerEntity,
  action,
  regionIndex = 0,
  nowMinutes = 0,
  days = 1,
  resolveRegionDungeon = null,
  discoverDungeon = null,
  rng = Math.random,
}) {
  const advLevel = Math.max(1, Number(adv?.level ?? 1));
  const wagerGold = Math.max(25, advLevel * 15);

  const applyRep = (delta) => {
    if (delta && playerEntity && typeof playerEntity === 'object' && regionIndex !== undefined) {
      const current = Number(
        playerEntity.legalRep?.[regionIndex] ?? playerEntity.regionalReputations?.[regionIndex] ?? 0,
      );
      const next = Math.max(-100, Math.min(100, current + delta));
      if (!playerEntity.legalRep || typeof playerEntity.legalRep !== 'object') {
        playerEntity.legalRep = {};
      }
      if (playerEntity.legalRep[regionIndex] == null) playerEntity.legalRep[regionIndex] = current;
      changeLegalRep(playerEntity, regionIndex, next - current);
      if (!playerEntity.regionalReputations || typeof playerEntity.regionalReputations !== 'object') {
        playerEntity.regionalReputations = {};
      }
      playerEntity.regionalReputations[regionIndex] = next;
    }
  };

  if (action === 'LEAVE') {
    return {
      outcome: WANDERING_OUTCOME.PARTED_PEACEFULLY,
      goldDelta: 0,
      repDelta: 0,
      healed: false,
      allied: false,
      hostile: false,
      spoilsItem: false,
      messageKey: 'living.roadAdv.parted',
    };
  }

  if (action === 'SHARE_INTEL') {
    let goldDelta = 0;
    let repDelta = 1;
    let healed = false;
    let healthRestored = 0;
    let fatigueRestored = 0;

    if (situation === ROAD_ADVENTURER_SITUATION.SKIRMISH_WITH_MONSTERS) {
      // Grateful adventurer shares coin after fighting off roadside beasts/bandits together
      goldDelta = Math.max(25, advLevel * 12);
      repDelta = 2;
      if (playerEntity && typeof playerEntity.goldPieces === 'number') {
        playerEntity.goldPieces += goldDelta;
      }
    } else if (situation === ROAD_ADVENTURER_SITUATION.ROADSIDE_CAMP) {
      // Resting by the adventurer's campfire restores player health (+15) and fatigue
      healed = true;
      if (playerEntity && typeof playerEntity.health === 'number') {
        const beforeH = playerEntity.health;
        const maxH = Number(playerEntity.maxHealth || beforeH + 15);
        playerEntity.health = Math.min(maxH, beforeH + 15);
        healthRestored = Math.max(0, Math.round(playerEntity.health - beforeH));
      }
      if (playerEntity && typeof playerEntity.fatigue === 'number') {
        const computedMaxF = playerEntity?.stats ? maxFatigue(playerEntity) : 0;
        const maxF =
          Number.isFinite(playerEntity?.maxFatigue) && playerEntity.maxFatigue > 0
            ? playerEntity.maxFatigue
            : computedMaxF > 0
              ? computedMaxF
              : Number(playerEntity.fatigue) || 0;
        if (maxF > 0) {
          const rawGain = maxF >= FATIGUE_MULTIPLIER * 4 ? Math.round(maxF * 0.25) : 30;
          const beforeF = playerEntity.fatigue;
          playerEntity.fatigue = Math.min(maxF, beforeF + rawGain);
          const restoredRaw = Math.max(0, playerEntity.fatigue - beforeF);
          fatigueRestored =
            maxF >= FATIGUE_MULTIPLIER * 4
              ? restoredRaw > 0
                ? Math.max(1, Math.round(restoredRaw / FATIGUE_MULTIPLIER))
                : 0
              : Math.round(restoredRaw);
        }
      }
    }

    applyRep(repDelta);

    // Trait disposition & social check
    const etiquette = readPlayerSkill(playerEntity, SKILLS.Etiquette, 25);
    const streetwise = readPlayerSkill(playerEntity, SKILLS.Streetwise, 25);
    const personality = readPlayerStat(playerEntity, 'personality', 50);
    const trait = adv?.trait;
    let traitTone = 'GENEROUS';
    let sharesDeepIntel = true;
    if (trait === 'ARROGANT' || trait === 'DUELIST') {
      traitTone = 'BOASTFUL';
    } else if (trait === 'MERCENARY') {
      traitTone = 'PRAGMATIC';
      sharesDeepIntel = etiquette >= 35 || streetwise >= 35 || personality >= 55;
    } else if (trait === 'ENVIOUS' || trait === 'CUTTHROAT') {
      traitTone = 'GUARDED';
      sharesDeepIntel = streetwise >= 45 || personality >= 60;
    }

    // Practice Etiquette or Streetwise
    let practicedSkill = null;
    if (Array.isArray(playerEntity?.skillUses)) {
      const skillId =
        situation === ROAD_ADVENTURER_SITUATION.SKIRMISH_WITH_MONSTERS ||
        trait === 'CUTTHROAT' ||
        trait === 'MERCENARY' ||
        trait === 'ENVIOUS'
          ? SKILLS.Streetwise
          : SKILLS.Etiquette;
      tallySkill(playerEntity, skillId, 1);
      practicedSkill = skillId === SKILLS.Streetwise ? 'Streetwise' : 'Etiquette';
    }

    // Grant 24-hour Road Intel travel safety buff
    let roadWarningGranted = false;
    let roadIntelHours = 0;
    if (
      situation === ROAD_ADVENTURER_SITUATION.TRAVELING_ON_ROAD ||
      situation === ROAD_ADVENTURER_SITUATION.SKIRMISH_WITH_MONSTERS ||
      traitTone === 'GENEROUS'
    ) {
      const buff = grantRoadIntelBuff(regionIndex, nowMinutes);
      roadWarningGranted = true;
      roadIntelHours = buff.durationHours;
    }

    // Road News: current region crisis/economy, or nearest neighbor in crisis
    let roadNews = null;
    const checkRegionNews = (rIdx) => {
      const rumor = getRegionCrisisRumor(rIdx);
      if (!rumor) return null;
      return {
        regionIndex: rIdx,
        regionName: REGION_NAMES[rIdx] || `Region ${rIdx}`,
        isNeighbor: rIdx !== regionIndex,
        rumor,
        economyLine: getRegionCrisisEconomyLine(rIdx),
      };
    };
    roadNews = checkRegionNews(regionIndex);
    if (!roadNews) {
      const neighbors = getRegionNeighbors(regionIndex);
      for (const nIdx of neighbors) {
        roadNews = checkRegionNews(nIdx);
        if (roadNews) break;
      }
    }

    // Dungeon Intel (supports both Iliac Bay slots and Outer Provinces numeric mapIds)
    const reg = getAdventurerSimRegistry();
    const provincePool = getRegionalDungeonPool(regionIndex);
    const parseSimLocationKey = (key, targetRegion) => {
      const sKey = String(key ?? '');
      const m = /^dungeon_(\d+)_(\d+)$/.exec(sKey);
      if (m) {
        if (Number(m[1]) !== targetRegion) return null;
        return { locationId: sKey, slotIndex: Number(m[2]), isNumeric: false };
      }
      if (/^\d+$/.test(sKey)) {
        const numId = Number(sKey);
        if (provincePool?.some((d) => String(d.mapId ?? d.id) === sKey)) {
          return { locationId: numId, slotIndex: null, isNumeric: true };
        }
        const resolved = resolveRegionDungeon?.({
          regionIndex: targetRegion,
          locationId: numId,
          preferUndiscovered: false,
          rng,
        });
        if (resolved) {
          return { locationId: numId, slotIndex: null, isNumeric: true };
        }
      }
      return null;
    };

    const resolveAndReveal = ({ locationId = null, slotIndex = null, fallbackName = '', preferUndiscovered = true }) => {
      let resolved =
        typeof resolveRegionDungeon === 'function'
          ? resolveRegionDungeon({ regionIndex, locationId, slotIndex, preferUndiscovered, rng })
          : null;
      if (!resolved && provincePool?.length) {
        let match = null;
        if (locationId != null && Number.isFinite(Number(locationId))) {
          match = provincePool.find((d) => Number(d.mapId ?? d.id) === Number(locationId)) || null;
        }
        if (!match && slotIndex != null && provincePool.length > 0) {
          match = provincePool[Math.abs(slotIndex) % provincePool.length];
        }
        if (!match) {
          match = provincePool[Math.floor(rng() * provincePool.length)];
        }
        if (match) {
          resolved = {
            mapId: match.mapId ?? match.id,
            name: match.name,
            shown: match.name,
            regionName: REGION_NAMES[regionIndex] || '',
          };
        }
      }
      let discovered = null;
      if (resolved?.mapId != null && typeof discoverDungeon === 'function') {
        discovered = discoverDungeon({
          mapId: resolved.mapId,
          name: resolved.name,
          regionName: resolved.regionName || REGION_NAMES[regionIndex] || '',
          regionIndex,
        });
      }
      return {
        dungeonName: discovered?.shown || resolved?.shown || resolved?.name || fallbackName,
        mapId: resolved?.mapId ?? null,
        newlyDiscovered: Boolean(discovered?.newlyDiscovered),
      };
    };

    const tryInterceptedQuest = () => {
      if (!LivingTamrielConfig.allowQuestCompetition || !reg.interceptedQuests) return null;
      for (const [locKey, iq] of Object.entries(reg.interceptedQuests)) {
        if (!iq || iq.recovered || iq.forfeited) continue;
        const parsed = parseSimLocationKey(locKey, regionIndex);
        if (!parsed && adv?.currentRegion !== regionIndex) continue;
        const rev = resolveAndReveal({
          locationId: parsed?.isNumeric ? parsed.locationId : iq.questId ?? null,
          slotIndex: parsed?.slotIndex ?? null,
          fallbackName: String(iq.locationId || locKey),
          preferUndiscovered: false,
        });
        return {
          type: 'INTERCEPTED_QUEST',
          rivalName: iq.adventurerName || 'Rival Adventurer',
          dungeonName: rev.dungeonName,
          mapId: rev.mapId,
          newlyDiscovered: rev.newlyDiscovered,
        };
      }
      return null;
    };

    const tryFallenRemains = () => {
      if (!reg.fallenRemains) return null;
      for (const [locKey, list] of Object.entries(reg.fallenRemains)) {
        if (!Array.isArray(list) || list.length === 0) continue;
        const parsed = parseSimLocationKey(locKey, regionIndex);
        if (!parsed) continue;
        const fallen = list[0];
        const rev = resolveAndReveal({
          locationId: parsed.isNumeric ? parsed.locationId : null,
          slotIndex: parsed.slotIndex,
          fallbackName: fallen.dungeonName || locKey,
          preferUndiscovered: true,
        });
        return {
          type: 'FALLEN_REMAINS',
          fallenName: fallen.adventurerName || 'Fallen Adventurer',
          fallenClass: fallen.className || 'Adventurer',
          fallenLevel: Number(fallen.level || 5),
          dungeonName: rev.dungeonName,
          mapId: rev.mapId,
          newlyDiscovered: rev.newlyDiscovered,
        };
      }
      return null;
    };

    const tryClearedCooldown = () => {
      if (!reg.dungeonCooldowns) return null;
      for (const [locKey, daysLeft] of Object.entries(reg.dungeonCooldowns)) {
        if (!(Number(daysLeft) >= 1)) continue;
        const parsed = parseSimLocationKey(locKey, regionIndex);
        if (!parsed) continue;
        const desc = getRegionalDungeonDescriptor(regionIndex, parsed.slotIndex ?? 0);
        const rev = resolveAndReveal({
          locationId: parsed.isNumeric ? parsed.locationId : null,
          slotIndex: parsed.slotIndex,
          fallbackName: desc.name,
          preferUndiscovered: false,
        });
        return {
          type: 'CLEARED_COOLDOWN',
          daysLeft: Number(daysLeft),
          dungeonName: rev.dungeonName,
          mapId: rev.mapId,
          newlyDiscovered: rev.newlyDiscovered,
        };
      }
      return null;
    };

    const tryDiscoveredDungeon = () => {
      const rev = resolveAndReveal({ preferUndiscovered: true });
      if (!rev.dungeonName) return null;
      return {
        type: 'DISCOVERED_DUNGEON',
        dungeonName: rev.dungeonName,
        mapId: rev.mapId,
        newlyDiscovered: rev.newlyDiscovered,
      };
    };

    let dungeonIntel = null;
    if (sharesDeepIntel) {
      dungeonIntel = tryInterceptedQuest() || tryFallenRemains();
      if (!dungeonIntel) {
        if (situation === ROAD_ADVENTURER_SITUATION.RETURNING_WITH_SPOILS || traitTone === 'BOASTFUL') {
          dungeonIntel = tryClearedCooldown() || tryDiscoveredDungeon();
        } else {
          dungeonIntel = tryDiscoveredDungeon() || tryClearedCooldown();
        }
      }
    } else if (situation === ROAD_ADVENTURER_SITUATION.RETURNING_WITH_SPOILS) {
      dungeonIntel = tryClearedCooldown();
    }

    return {
      outcome: WANDERING_OUTCOME.INTEL_SHARED,
      goldDelta,
      repDelta,
      healed,
      healthRestored,
      fatigueRestored,
      regionName: REGION_NAMES[regionIndex] || `Region ${regionIndex}`,
      traitTone,
      practicedSkill,
      roadWarningGranted,
      roadIntelHours,
      roadNews,
      dungeonIntel,
      allied: situation === ROAD_ADVENTURER_SITUATION.SKIRMISH_WITH_MONSTERS,
      hostile: false,
      spoilsItem: false,
      messageKey: 'living.roadAdv.intelShared',
    };
  }

  if (action === 'RECRUIT_ALLY') {
    const quote = calculateAdventurerHireQuote(adv, playerEntity, { days, regionIndex, nowMinutes });
    const existing = getActiveAdventurerCompanion(nowMinutes);
    const sameCompanion = Boolean(existing && adv?.id != null && String(existing.id) === String(adv.id));
    if (sameCompanion) {
      const remMin = getCompanionRemainingMinutes(existing, nowMinutes);
      if (remMin + quote.days * COMPANION_DURATION_MINUTES > MAX_COMPANION_CONTRACT_DAYS * COMPANION_DURATION_MINUTES) {
        return {
          outcome: WANDERING_OUTCOME.DECLINED,
          goldDelta: 0,
          repDelta: 0,
          healed: false,
          allied: false,
          hostile: false,
          spoilsItem: false,
          maxDuration: true,
          maxDays: MAX_COMPANION_CONTRACT_DAYS,
          hireCost: quote.totalCost,
          quote,
          messageKey: 'living.roadAdv.compMaxDays',
        };
      }
    }

    const haveGold = playerEntity ? totalGoldAmount(playerEntity) : 0;
    if (haveGold < quote.totalCost) {
      return {
        outcome: WANDERING_OUTCOME.DECLINED,
        goldDelta: 0,
        repDelta: 0,
        healed: false,
        allied: false,
        hostile: false,
        spoilsItem: false,
        goldShortage: true,
        hireCost: quote.totalCost,
        quote,
        messageKey: 'living.roadAdv.noGold',
      };
    }

    if (playerEntity) {
      deductGold(playerEntity, quote.totalCost);
      if (Array.isArray(playerEntity.skillUses)) {
        tallySkill(playerEntity, SKILLS.Mercantile, 1);
      }
    }

    let companion;
    if (sameCompanion && existing) {
      existing.expiresAtMinutes += quote.days * COMPANION_DURATION_MINUTES;
      companion = existing;
    } else {
      companion = recruitAdventurerCompanion(adv, nowMinutes, quote.days);
    }

    return {
      outcome: WANDERING_OUTCOME.RECRUITED_ALLY,
      goldDelta: -quote.totalCost,
      hireCost: quote.totalCost,
      quote,
      companion,
      days: quote.days,
      repDelta: 1,
      healed: false,
      allied: true,
      hostile: false,
      spoilsItem: false,
      messageKey: 'living.roadAdv.recruited',
    };
  }

  if (action === 'WAGER_SPAR') {
    const spar = resolveAdventurerEncounter({
      adv,
      playerEntity,
      action: 'ACCEPT_DARE',
      wagerGold,
      rng,
    });
    if (playerEntity && spar.goldDelta) {
      playerEntity.goldPieces = Math.max(0, Number(playerEntity.goldPieces ?? 0) + spar.goldDelta);
    }
    const won = spar.outcome === DUEL_OUTCOME.PLAYER_WON || spar.outcome === DUEL_OUTCOME.LUCK_REVERSAL;
    return {
      outcome: won ? WANDERING_OUTCOME.SPAR_WON : WANDERING_OUTCOME.SPAR_LOST,
      goldDelta: spar.goldDelta,
      repDelta: won ? 1 : 0,
      healed: false,
      allied: false,
      hostile: false,
      spoilsItem: false,
      messageKey: spar.messageKey,
    };
  }

  if (action === 'EXTORT_SPOILS') {
    const sw = readPlayerSkill(playerEntity, SKILLS.Streetwise, 30);
    const traitMod = adv?.trait === 'CAUTIOUS' ? -15 : adv?.trait === 'HONORABLE' || adv?.trait === 'DUELIST' ? 20 : 0;
    const difficulty = Math.min(95, Math.max(15, advLevel * 3 + 30 + traitMod));
    const rollRes = resolveLivingRoll({
      formulaId: 'STREETWISE_LEVERAGE',
      playerEntity,
      skillId: SKILLS.Streetwise,
      statName: 'personality',
      difficulty,
      contextBonus: -traitMod,
      targetLevel: advLevel,
      regionIndex,
      rng,
    });
    const roll = rollRes.roll + 1;

    if (roll <= sw || rollRes.cleanSuccess) {
      const baseGold = Math.max(30, advLevel * 20);
      const extortedGold = rollRes.isTriumph ? Math.round(baseGold * 1.25) : baseGold;
      if (playerEntity && typeof playerEntity.goldPieces === 'number') {
        playerEntity.goldPieces += extortedGold;
      }
      if (Array.isArray(playerEntity?.items)) {
        const gemIdx = Math.min(GEM_IDS.length - 1, Math.floor(rng() * GEM_IDS.length));
        const gem = mintCondition(setItemFields({ group: 'Gems', templateIndex: gemIdx, weightInKg: 0.25 }));
        if (gem) addItem(playerEntity.items, gem);
      }
      applyRep(-2);
      return {
        outcome: WANDERING_OUTCOME.EXTORTED_SPOILS,
        degree: rollRes.degree,
        rollResult: rollRes,
        goldDelta: extortedGold,
        repDelta: -2,
        healed: false,
        allied: false,
        hostile: false,
        spoilsItem: true,
        messageKey: 'living.roadAdv.extorted',
      };
    }

    if (rollRes.isPartial) {
      const partialGold = Math.max(15, advLevel * 10);
      if (playerEntity && typeof playerEntity.goldPieces === 'number') {
        playerEntity.goldPieces += partialGold;
      }
      applyRep(-1);
      return {
        outcome: WANDERING_OUTCOME.EXTORTED_SPOILS,
        degree: rollRes.degree,
        rollResult: rollRes,
        goldDelta: partialGold,
        repDelta: -1,
        healed: false,
        allied: false,
        hostile: false,
        spoilsItem: false,
        messageKey: 'living.roadAdv.extortPartial',
      };
    }

    applyRep(-1);
    return {
      outcome: WANDERING_OUTCOME.HOSTILE_DRAW,
      degree: rollRes.degree,
      rollResult: rollRes,
      goldDelta: 0,
      repDelta: -1,
      healed: false,
      allied: false,
      hostile: true,
      spoilsItem: false,
      messageKey: 'living.adventurer.enviousTaunt',
    };
  }

  return {
    outcome: WANDERING_OUTCOME.PARTED_PEACEFULLY,
    goldDelta: 0,
    repDelta: 0,
    healed: false,
    allied: false,
    hostile: false,
    spoilsItem: false,
    messageKey: 'living.roadAdv.parted',
  };
}

// ═══════════════════════════════════════════════════════════════════════════════
// PERSISTENT RECRUITED ADVENTURER COMPANION (Multi-Day Contracts)
// ═══════════════════════════════════════════════════════════════════════════════

export const COMPANION_DURATION_MINUTES = 1440; // 24 in-game hours

/**
 * Recruits an adventurer as a persistent companion for `days` in-game days,
 * persisted in the LivingDirector save state across map pixels and into dungeons.
 *
 * @param {any} adv
 * @param {number} [nowMinutes=0]
 * @param {number} [days=1]
 * @returns {{ id: number|string, name: string, displayName: string, className: string, level: number, gearTier: number, trait: string, recruitedAtMinutes: number, expiresAtMinutes: number }}
 */
export function recruitAdventurerCompanion(adv, nowMinutes = 0, days = 1) {
  const reg = getAdventurerSimRegistry();
  const fallbackNow = Number(getLivingDirectorState()?.lastWorldTickMinute) || 0;
  const now = Number.isFinite(nowMinutes) && nowMinutes > 0 ? nowMinutes : fallbackNow;
  const safeDays = Math.max(1, Math.min(MAX_COMPANION_CONTRACT_DAYS, Math.trunc(Number(days) || 1)));
  const level = Math.max(1, Number(adv?.level ?? 5));
  const gearTier = Math.max(1, Math.min(9, Math.trunc(Number(adv?.gearTier) || (Math.floor(level / 5) + 1))));
  const companion = {
    id: adv?.id ?? 950,
    name: adv?.name || 'Kaelen',
    displayName: getAdventurerDisplayName(adv),
    className: adv?.className || 'Ranger',
    level,
    gearTier,
    trait: adv?.trait || 'HONORABLE',
    recruitedAtMinutes: now,
    expiresAtMinutes: now + safeDays * COMPANION_DURATION_MINUTES,
  };
  reg.activeCompanion = companion;
  return companion;
}

/**
 * Returns the currently active recruited adventurer companion if still within
 * their contract window, or `null` if none / expired.
 *
 * @param {number} [nowMinutes=0]
 * @returns {{ id: number|string, name: string, displayName: string, className: string, level: number, gearTier: number, trait: string, recruitedAtMinutes: number, expiresAtMinutes: number } | null}
 */
export function getActiveAdventurerCompanion(nowMinutes = 0) {
  const reg = getAdventurerSimRegistry();
  const comp = reg?.activeCompanion;
  if (!comp) return null;
  if (!Number.isFinite(comp.gearTier)) {
    const lvl = Math.max(1, Number(comp.level ?? 1));
    comp.gearTier = Math.max(1, Math.min(9, Math.floor(lvl / 5) + 1));
  }
  if (
    Number.isFinite(nowMinutes) &&
    nowMinutes > 0 &&
    comp.recruitedAtMinutes === 0 &&
    comp.expiresAtMinutes === COMPANION_DURATION_MINUTES &&
    nowMinutes > COMPANION_DURATION_MINUTES
  ) {
    comp.recruitedAtMinutes = nowMinutes;
    comp.expiresAtMinutes = nowMinutes + COMPANION_DURATION_MINUTES;
  }
  if (
    Number.isFinite(nowMinutes) &&
    nowMinutes > 0 &&
    Number.isFinite(comp.expiresAtMinutes) &&
    comp.expiresAtMinutes > 0 &&
    nowMinutes >= comp.expiresAtMinutes
  ) {
    reg.activeCompanion = null;
    return null;
  }
  return comp;
}

/**
 * Returns remaining minutes on a companion's contract.
 * @param {any} comp
 * @param {number} [nowMinutes=0]
 * @returns {number}
 */
export function getCompanionRemainingMinutes(comp, nowMinutes = 0) {
  if (!comp || !Number.isFinite(comp.expiresAtMinutes)) return 0;
  const now = Number.isFinite(nowMinutes) && nowMinutes > 0
    ? nowMinutes
    : Number(comp.recruitedAtMinutes || 0);
  return Math.max(0, comp.expiresAtMinutes - now);
}

/**
 * Extends the currently active adventurer companion's contract by `days` days,
 * charging the player according to merchant pricing rules and capping total duration.
 *
 * @param {{ playerEntity: any, days?: number, regionIndex?: number, nowMinutes?: number }} [params]
 * @returns {{ ok: boolean, reason?: string, companion?: any, days?: number, maxDays?: number, goldDelta?: number, hireCost?: number, quote?: any }}
 */
export function extendAdventurerCompanion({
  playerEntity,
  days = 1,
  regionIndex = 0,
  nowMinutes = 0,
} = {}) {
  const comp = getActiveAdventurerCompanion(nowMinutes);
  if (!comp) return { ok: false, reason: 'no_companion' };

  const addDays = Math.max(1, Math.min(MAX_COMPANION_CONTRACT_DAYS, Math.trunc(Number(days) || 1)));
  const remMin = getCompanionRemainingMinutes(comp, nowMinutes);
  const maxMin = MAX_COMPANION_CONTRACT_DAYS * COMPANION_DURATION_MINUTES;
  if (remMin + addDays * COMPANION_DURATION_MINUTES > maxMin) {
    return { ok: false, reason: 'max_duration', maxDays: MAX_COMPANION_CONTRACT_DAYS };
  }

  const quote = calculateAdventurerHireQuote(comp, playerEntity, {
    days: addDays,
    regionIndex,
    nowMinutes,
  });
  const haveGold = playerEntity ? totalGoldAmount(playerEntity) : 0;
  if (haveGold < quote.totalCost) {
    return { ok: false, reason: 'gold_shortage', hireCost: quote.totalCost, quote };
  }

  if (playerEntity) {
    deductGold(playerEntity, quote.totalCost);
    if (Array.isArray(playerEntity.skillUses)) {
      tallySkill(playerEntity, SKILLS.Mercantile, 1);
    }
  }
  comp.expiresAtMinutes += addDays * COMPANION_DURATION_MINUTES;
  return {
    ok: true,
    companion: comp,
    days: addDays,
    goldDelta: -quote.totalCost,
    hireCost: quote.totalCost,
    quote,
  };
}

/**
 * Dismisses the active adventurer companion (e.g. upon death or manual release).
 */
export function dismissAdventurerCompanion() {
  const reg = getAdventurerSimRegistry();
  if (reg) {
    reg.activeCompanion = null;
  }
}

/**
 * Returns global and optional per-region adventurer ecosystem telemetry.
 * @param {number|null} [regionIndex=null]
 */
export function getAdventurerEcosystemStats(regionIndex = null) {
  const pool = ensureAdventurerPool();
  const reg = getAdventurerSimRegistry();
  const poolPerRegion = LivingTamrielConfig.adventurerPoolPerRegion || 30;
  const alive = pool.filter((a) => a && a.status !== ADVENTURER_STATUS.DEAD);
  const byRegionElites = new Set();
  const traitCountsAt25 = {};
  let globalElites25 = 0;
  let globalLegends35 = 0;
  let globalCap45 = 0;
  let maxLevel = 0;

  let regionAlive = 0;
  let regionElites25 = 0;
  let regionLegends35 = 0;
  let regionMaxLevel = 0;

  for (const a of alive) {
    const lvl = a.level || 1;
    if (lvl > maxLevel) maxLevel = lvl;
    if (lvl >= REGIONAL_ELITE_LEVEL) {
      globalElites25++;
      byRegionElites.add(a.currentRegion);
      traitCountsAt25[a.trait] = (traitCountsAt25[a.trait] || 0) + 1;
    }
    if (lvl >= 35) globalLegends35++;
    if (lvl >= LEVEL_CAP) globalCap45++;
    if (regionIndex != null && a.currentRegion === regionIndex) {
      regionAlive++;
      if (lvl > regionMaxLevel) regionMaxLevel = lvl;
      if (lvl >= REGIONAL_ELITE_LEVEL) regionElites25++;
      if (lvl >= 35) regionLegends35++;
    }
  }

  const cdEntries = Object.entries(reg.dungeonCooldowns || {});
  const remEntries = Object.entries(reg.fallenRemains || {});
  const cooldownCount = cdEntries.length;
  const cooldownPct = Math.round((cooldownCount / (TOTAL_REGION_COUNT * ILIAC_BAY_DUNGEON_SLOTS)) * 1000) / 10;
  const remainsCount = remEntries.reduce((acc, [, list]) => acc + (Array.isArray(list) ? list.length : 0), 0);

  let regionCooldowns = 0;
  let regionRemains = 0;
  if (regionIndex != null) {
    const prefix = `dungeon_${regionIndex}_`;
    for (const [k] of cdEntries) if (k.startsWith(prefix)) regionCooldowns++;
    for (const [k, list] of remEntries) if (k.startsWith(prefix) && Array.isArray(list)) regionRemains += list.length;
  }

  return {
    poolPerRegion,
    simDay: Number(reg.simDay || 0),
    totalAlive: alive.length,
    retiredCount: Number(reg.retiredCount || 0),
    cooldownCount,
    cooldownPct,
    remainsCount,
    globalElites25,
    globalLegends35,
    globalCap45,
    maxLevel,
    avgElitesPerRegion: Math.round((globalElites25 / TOTAL_REGION_COUNT) * 100) / 100,
    regionsWithElites: byRegionElites.size,
    traitCountsAt25,
    regionAlive,
    regionElites25,
    regionLegends35,
    regionMaxLevel,
    regionCooldowns,
    regionRemains,
  };
}


