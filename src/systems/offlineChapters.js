// @ts-check
// ═══════════════════════════════════════════════════════════════════
// OFFLINE GUILD CHAPTERS & NOTICE BOARD WORK (Daggerfall Forever)
//
// Phase 1 vertical slice: regional guild chapters, town Notice Boards,
// daily Court/Chapter/Member/Crafting writs, Merit tracking (600/week,
// one chapter per guild per game week, no 7-real-day tenure wait),
// and Regional Risk Zones gold payout multipliers across all 71 regions.
// ═══════════════════════════════════════════════════════════════════

import { FORK_FLAGS } from '../config/forkFlags.js';
import { getPref } from './uiPrefs.js';
import { appStorage } from './appStorage.js';
import { characterIdOf } from './characterId.js';
import { registerModSaveData } from './modSaveData.js';
import { isOfflineProfessionsActive } from './offlineProfessions.js';
import { regionRiskTierOf } from './regionRisk.js';
import { REGION_TEMPLES } from '../formats/mapsFile.js';
import { GUILD_FACTION_IDS, DIVINES, ORDERS } from './guild/guildFactions.js';
import { ensureFactionRep, changeReputation } from './faction/factionRep.js';
import { totalGoldAmount, deductGold, addGold } from './court.js';
import { heraldryOf, heraldryText } from '../net/heraldryLaw.js';
import { chapterCandidateName } from '../net/chapterEvents.js';
import { COURT_WRITS_PER_DAY, writRenown, WEAVERS_STOCK, APOTHECARY_STOCK, SMITH_STOCK, STOCK_MAX } from '../net/professionLaw.js';
import { RECIPES, recipeById } from '../net/recipeLaw.js';
import { isLocked } from './item/itemLock.js';
import { regionWritTable, courtWrits } from '../net/nodeLaw.js';
import {
  isRollFaction,
  rollMembersOf,
  hallWrits,
  hallWritId,
  memberWrit,
  memberWritId,
  MERIT_CAP_WEEK,
  MERIT_WRIT,
  HALL_WRIT_REP,
  RECEIPT_REP,
  meritOfReceipt,
  hallPosterName,
  isChapterWrit,
  hallHidden,
  chapterBandOf,
  chapterSeasonOf,
  chapterBackOk,
  chapterEventOk,
  chapterFocusOk,
  chapterFocusesOf,
  SEAT_RANK,
  doctrineWritCount,
  crackdownMerit,
  schismDoctrinesOf,
  chapterRivalsOf,
  chapterRivalPick,
} from '../net/npcChapterLaw.js';
import {
  OFFLINE_WEEKS_PER_SEASON,
  offlineWeeksPerSeason,
  offlineSeasonOfWeek,
  offlineSeatStipendGold,
  createChapterRecord,
  sanitizeChapterRecord,
  stepRegionChaptersWeek,
} from './offlineChapterSim.js';
import { recordWorldEvent } from './gameLog.js';
import {
  CRAFT_WRITS_PER_DAY,
  craftWritsFor,
  craftWritId,
} from '../net/craftWritLaw.js';

export const OFFLINE_CHAPTERS_VENDOR = 'chapters';
export const OFFLINE_CHAPTERS_STORAGE_PREFIX = 'chap1.offline.';
export const OFFLINE_REGION_COUNT = 71;
export const OFFLINE_DUTY_KINDS = Object.freeze(['raid', 'starfall', 'bounty', 'quest']);
/** Canonical Living Tamriel urban settlement-defense events credited as offline chapter duties. */
export const LT_SETTLEMENT_DEFENSE_EVENTS = Object.freeze(new Set([
  'EVT_WAR_INTERPROVINCIAL',
  'EVT_WAR_ORSINIUM_RAID',
  'EVT_WAR_DESERTERS_SHAKEDOWN',
  'EVT_UNDEAD_HORDE_INVASION',
  'EVT_PLAGUE_PYRE_DESECRATION',
  'EVT_PLAGUE_RAT_SWARM',
  'EVT_FAMINE_PREDATOR_INVASION',
  'EVT_FAMINE_RELIEF_CARAVAN',
  'EVT_WITCH_COVEN_ASSAULT',
  'EVT_WITCH_DAEDRA_PACT_SIGHTING',
  'EVT_SCARY_NIGHT_HORROR',
  'EVT_MAD_WIZARD_RAMPAGE',
  'EVT_TEMPLE_PURGE_SIEGE',
  'EVT_HOLY_DAY_FANATICS',
  'EVT_CRIME_DAYLIGHT_HEIST',
  'EVT_NEW_RULER_CORONATION',
]));
/** True if `eventId` is one of the 16 LT settlement-defense events. */
export const isLtSettlementDefenseEvent = (eventId) =>
  typeof eventId === 'string' && LT_SETTLEMENT_DEFENSE_EVENTS.has(eventId);
export const OFFLINE_PATRON_GUILD_ID = 'goffline001'; // matches GUILD_ID_RE /^g[0-9a-z]{10}$/
export const OFFLINE_PATRON_TAG = 'PAT'; // matches GUILD_TAG_RE /^[A-Z0-9]{2,4}$/
export const OFFLINE_PATRON_COST_GOLD = 2500;
export const DEFAULT_OFFLINE_HERALDRY = Object.freeze({ field: 'azure', border: 'gold', device: 'dragon' });
export const OFFLINE_SUPPLIER_GOLD_PER_MARK = 5;
export const OFFLINE_SUPPLIER_STOCK = Object.freeze([...WEAVERS_STOCK, ...APOTHECARY_STOCK, ...SMITH_STOCK]);
export const OFFLINE_COMMISSIONS_PER_DAY = 3;
export const OFFLINE_COMMISSION_MERIT = 50;
const DUTY_FIRST_TODAY_MERIT_BONUS = 25;

const DIVINE_SET = new Set(/** @type {number[]} */ (Object.values(DIVINES)));
const ORDER_SET = new Set(/** @type {number[]} */ (Object.values(ORDERS)));

/**
 * Canonical offline Duty kinds asked by a guild chapter.
 * @param {number} faction
 * @returns {readonly string[]}
 */
export function offlineChapterDutyKinds(faction) {
  if (faction === GUILD_FACTION_IDS.FightersGuild) return ['raid', 'bounty', 'quest'];
  if (faction === GUILD_FACTION_IDS.MagesGuild) return ['starfall', 'quest'];
  if (faction === GUILD_FACTION_IDS.DarkBrotherhood) return ['raid', 'bounty', 'quest'];
  if (faction === GUILD_FACTION_IDS.ThievesGuild) return ['bounty', 'quest'];
  if (DIVINE_SET.has(faction)) return ['starfall', 'quest'];
  if (ORDER_SET.has(faction)) return ['raid', 'starfall', 'quest'];
  return [];
}

const MAX_SAVED_WRIT_DAYS = 7;
const MAX_HISTORY_ENTRIES = 40;
const MAX_CATCHUP_WEEKS = 52;
const COURT_WRIT_COUNT = 5;
const HALL_WRIT_COUNT = 2;

const RISK_PAY_MULTIPLIERS = Object.freeze({
  1: 1.0,
  2: 1.15,
  3: 1.3,
  4: 1.5,
});

/** Canonical default climates per region index (fallback when maps lacks pixel climates, e.g. sparse outer provinces). */
const DEFAULT_CLIMATES_FALLBACK = Object.freeze([231, 232]); // Temperate Woodland, Subtropical

/** @type {{ version: number, lastTurnedWeek: number|null, knownHalls: Record<string, number[]>, writFills: Record<string, { court: string[], craft: string[], commissions?: string[] }>, dutyFills: Record<string, Record<string, string[]>>, merit: Record<string, { week: number, region: number, earned: number }>, seenBoardAt: Record<string, number>, heraldry: { field: string, border: string, device: string }, pendingStipendGold: number, chapters: Record<string, import('./offlineChapterSim.js').ChapterState>, history: import('./offlineChapterSim.js').ChapterChronicleEntry[] }} */
let _state = createFreshState();
/** @type {Set<() => void>} */
const _resetListeners = new Set();
/** @type {Set<() => void>} */
const _changeListeners = new Set();
/** @type {Map<string, any>} */
const _drafts = new Map();
let _noticeDraft = { subject: '', body: '', days: 3 };
/** @type {string|null} */
let _activeCharId = null;
/** @type {any} */
let _activePlayerEntity = null;
let _restoredFromSave = false;

function createFreshState() {
  return {
    version: 2,
    lastTurnedWeek: null,
    knownHalls: {},
    writFills: {},
    dutyFills: {},
    merit: {},
    seenBoardAt: {},
    heraldry: { ...DEFAULT_OFFLINE_HERALDRY },
    pendingStipendGold: 0,
    chapters: {},
    history: [],
  };
}

/** Whether the current page is running in online mode (?online). */
export function isOnlinePage() {
  try {
    const search = globalThis.location?.search ?? '';
    return new URLSearchParams(search).has('online');
  } catch {
    return false;
  }
}

/** Whether offline guild chapters & notice boards are active right now. */
export function isOfflineChaptersActive() {
  return Boolean(
    FORK_FLAGS.ENABLE_OFFLINE_CHAPTERS &&
      getPref('offlineChapters') !== false &&
      isOfflineProfessionsActive() &&
      !isOnlinePage(),
  );
}

/** Current in-game day (1-indexed). */
export function offlineGameDay(worldMinutes = 0) {
  const m = Number(worldMinutes);
  return Math.max(1, Math.floor((Number.isFinite(m) ? m : 0) / 1440) + 1);
}

/** Current in-game week (0-indexed, 7 game days per week). */
export function offlineGameWeek(worldMinutes = 0) {
  return Math.max(0, Math.floor((offlineGameDay(worldMinutes) - 1) / 7));
}

/** Effective chapter week synced with manual `chapters turn` / `chapters season` advances. */
export function offlineEffectiveWeek(worldMinutes = 0) {
  const cal = offlineGameWeek(worldMinutes);
  const turned = Number.isSafeInteger(_state.lastTurnedWeek) ? _state.lastTurnedWeek : 0;
  return Math.max(cal, turned);
}

/** Timestamp (in seconds relative to nowSec) when the current game day ends, for card countdowns. */
export function offlineDayEndSec(worldMinutes = 0, nowSec = Math.floor(Date.now() / 1000)) {
  const m = Number.isFinite(Number(worldMinutes)) ? Number(worldMinutes) : 0;
  const mod = ((Math.floor(m) % 1440) + 1440) % 1440;
  const remMinutes = Math.max(1, 1440 - mod);
  return Math.floor(nowSec) + remMinutes * 60;
}

/**
 * Deterministic 21-char realm character ID matching /^r[0-9a-f]{20}$/.
 * Accepted natively by REALM_CHARACTER_RE and CRAFT_WRIT_ID_RE.
 * @param {any} playerEntity
 */
export function offlineRealmCharId(playerEntity) {
  const seed = String(playerEntity?.characterId ?? playerEntity?.name ?? 'offline-hero');
  // Five independent 32-bit FNV-1a passes -> 20 lowercase hex chars after 'r'.
  let hex = '';
  for (let pass = 0; pass < 5; pass++) {
    let h = (0x811c9dc5 ^ (pass * 0x01000193)) >>> 0;
    const text = `${pass}:${seed}`;
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    hex += h.toString(16).padStart(8, '0').slice(-4);
  }
  return `r${hex}`;
}

/**
 * Regional Risk Zones gold payout multiplier (1.0x / 1.15x / 1.3x / 1.5x).
 * Returns 1.0 when regionalRiskZones is 'off'.
 * @param {number} regionIndex
 */
export function offlineRiskMultiplier(regionIndex) {
  if (getPref('regionalRiskZones') === 'off') return 1.0;
  const tier = regionRiskTierOf(regionIndex);
  return RISK_PAY_MULTIPLIERS[/** @type {1|2|3|4} */ (tier)] ?? 1.0;
}

/** @param {any} raw */
function sanitizeState(raw) {
  if (!raw || typeof raw !== 'object') return createFreshState();
  const out = createFreshState();
  if (raw.knownHalls && typeof raw.knownHalls === 'object') {
    for (const [k, v] of Object.entries(raw.knownHalls)) {
      const r = Number(k);
      if (!Number.isInteger(r) || r < 0 || r >= OFFLINE_REGION_COUNT || !Array.isArray(v)) continue;
      const list = [...new Set(v.map(Number).filter(isRollFaction))].sort((a, b) => a - b);
      if (list.length) out.knownHalls[String(r)] = list;
    }
  }
  if (raw.writFills && typeof raw.writFills === 'object') {
    for (const [dayKey, v] of Object.entries(raw.writFills)) {
      if (!v || typeof v !== 'object') continue;
      out.writFills[String(dayKey)] = {
        court: Array.isArray(v.court) ? v.court.filter((x) => typeof x === 'string') : [],
        craft: Array.isArray(v.craft) ? v.craft.filter((x) => typeof x === 'string') : [],
        commissions: Array.isArray(v.commissions) ? v.commissions.filter((x) => typeof x === 'string') : [],
      };
    }
  }
  if (raw.dutyFills && typeof raw.dutyFills === 'object') {
    for (const [dayKey, byKind] of Object.entries(raw.dutyFills)) {
      if (!byKind || typeof byKind !== 'object') continue;
      /** @type {Record<string, string[]>} */
      const cleaned = {};
      for (const [kind, ids] of Object.entries(byKind)) {
        if (OFFLINE_DUTY_KINDS.includes(kind) && Array.isArray(ids)) {
          cleaned[kind] = ids.filter((x) => typeof x === 'string');
        }
      }
      if (Object.keys(cleaned).length) out.dutyFills[String(dayKey)] = cleaned;
    }
  }
  if (raw.merit && typeof raw.merit === 'object') {
    for (const [fKey, v] of Object.entries(raw.merit)) {
      if (!v || typeof v !== 'object') continue;
      const f = Number(fKey);
      if (!isRollFaction(f)) continue;
      out.merit[String(f)] = {
        week: Number.isSafeInteger(v.week) ? v.week : 0,
        region: Number.isInteger(v.region) ? v.region : 0,
        earned: Math.max(0, Math.floor(Number(v.earned) || 0)),
      };
    }
  }
  if (raw.seenBoardAt && typeof raw.seenBoardAt === 'object') {
    for (const [mKey, ts] of Object.entries(raw.seenBoardAt)) {
      const n = Number(ts);
      if (Number.isFinite(n) && n > 0) out.seenBoardAt[String(mKey)] = Math.floor(n);
    }
  }
  if (Number.isSafeInteger(raw.lastTurnedWeek) && raw.lastTurnedWeek >= 0) {
    out.lastTurnedWeek = raw.lastTurnedWeek;
  }
  const cleanH = heraldryOf(raw.heraldry);
  if (cleanH) out.heraldry = cleanH;
  if (Number.isFinite(Number(raw.pendingStipendGold)) && Number(raw.pendingStipendGold) > 0) {
    out.pendingStipendGold = Math.floor(Number(raw.pendingStipendGold));
  }
  if (raw.chapters && typeof raw.chapters === 'object') {
    for (const [key, v] of Object.entries(raw.chapters)) {
      const [fStr, rStr] = key.split('|');
      const f = Number(fStr);
      const r = Number(rStr);
      if (!isRollFaction(f) || !Number.isInteger(r) || r < 0 || r >= OFFLINE_REGION_COUNT) continue;
      out.chapters[`${f}|${r}`] = sanitizeChapterRecord(v, f, r);
    }
  }
  if (Array.isArray(raw.history)) {
    out.history = raw.history
      .filter((e) => e && typeof e.text === 'string' && e.text.length > 0)
      .slice(-MAX_HISTORY_ENTRIES)
      .map((e) => ({
        season: Number.isSafeInteger(e.season) ? e.season : 0,
        week: Number.isSafeInteger(e.week) ? e.week : 0,
        region: Number.isInteger(e.region) ? e.region : 0,
        faction: Number.isInteger(e.faction) ? e.faction : 0,
        kind: typeof e.kind === 'string' ? e.kind : 'event',
        text: String(e.text),
      }));
  }
  return out;
}

function saveToStorage(charId = _activeCharId) {
  if (!charId) return;
  try {
    appStorage()?.setItem(`${OFFLINE_CHAPTERS_STORAGE_PREFIX}${charId}`, JSON.stringify(_state));
  } catch {
    /* ignore storage quota errors */
  }
}

/** Register a callback invoked whenever offline chapter state mutates (invalidates writ cache). */
export function onOfflineChaptersChanged(fn) {
  if (typeof fn !== 'function') return () => {};
  _changeListeners.add(fn);
  return () => _changeListeners.delete(fn);
}

function notifyChaptersChanged() {
  for (const fn of _changeListeners) {
    try {
      fn();
    } catch {
      /* listener error must not block mutations */
    }
  }
}

function loadFromStorage(charId) {
  if (!charId) return null;
  try {
    const raw = appStorage()?.getItem(`${OFFLINE_CHAPTERS_STORAGE_PREFIX}${charId}`);
    if (!raw) return null;
    return sanitizeState(JSON.parse(raw));
  } catch {
    return null;
  }
}

/** Register a callback invoked whenever offline chapter state is reset (QuickLoad/NewGame/restore). */
export function onOfflineChaptersReset(fn) {
  if (typeof fn !== 'function') return () => {};
  _resetListeners.add(fn);
  return () => _resetListeners.delete(fn);
}

/** Clear all in-memory caches and notify listeners (QuickLoad/NewGame contract). */
export function resetOfflineChaptersState(nextState = null) {
  _state = nextState ? sanitizeState(nextState) : createFreshState();
  _drafts.clear();
  _noticeDraft = { subject: '', body: '', days: 3 };
  for (const fn of _resetListeners) {
    try {
      fn();
    } catch {
      /* listener error must not block load */
    }
  }
}

/** Sync active character ID (lazy backup load if switching character before restoreSaveData). */
export function syncOfflineChaptersChar(playerEntity) {
  if (playerEntity) _activePlayerEntity = playerEntity;
  const charId = characterIdOf(playerEntity);
  if (charId && charId !== _activeCharId) {
    _activeCharId = charId;
    if (_restoredFromSave) {
      _restoredFromSave = false;
      saveToStorage(charId);
    } else {
      const stored = loadFromStorage(charId);
      if (stored) _state = stored;
    }
  }
  return charId;
}

/** Get the current offline chapter state snapshot (for saving or testing). */
export function getOfflineChaptersState() {
  return JSON.parse(JSON.stringify(_state));
}

registerModSaveData(OFFLINE_CHAPTERS_VENDOR, {
  newSaveData: () => createFreshState(),
  getSaveData: () => getOfflineChaptersState(),
  restoreSaveData: (data) => {
    _restoredFromSave = true;
    resetOfflineChaptersState(data);
    if (_activePlayerEntity) {
      _activeCharId = characterIdOf(_activePlayerEntity);
      _restoredFromSave = false;
      saveToStorage(_activeCharId);
    }
  },
  newGame: () => {
    _restoredFromSave = true;
    resetOfflineChaptersState(null);
    if (_activePlayerEntity) {
      _activeCharId = characterIdOf(_activePlayerEntity);
      _restoredFromSave = false;
      saveToStorage(_activeCharId);
    }
  },
});

/** Test reset helper. */
export function _resetOfflineChaptersForTests() {
  _activeCharId = null;
  _activePlayerEntity = null;
  _restoredFromSave = false;
  resetOfflineChaptersState(null);
}

/** Canonical mapping from FALL.EXE REGION_TEMPLES subfaction IDs to DIVINES faction IDs. */
const TEMPLE_SUBFACTION_TO_DIVINE = Object.freeze({
  36: 35,  // Kynareth
  82: 21,  // Arkay
  84: 22,  // Zenithar
  88: 24,  // Mara
  92: 26,  // Akatosh
  94: 27,  // Julianos
  98: 29,  // Dibella
  106: 33, // Stendarr
});

/**
 * Extract valid guild chapter faction IDs that the player currently belongs to.
 * Uses canonical `rollMembersOf` for DFU GuildGroups-keyed stores, with fallback for numeric/array test mocks.
 * @param {any} playerEntity
 * @returns {number[]}
 */
export function playerGuildFactions(playerEntity) {
  if (!playerEntity || typeof playerEntity !== 'object') return [];
  /** @type {Set<number>} */
  const out = new Set();
  const vamp = Boolean(
    playerEntity.racialOverride &&
      !playerEntity.racialOverride.ended &&
      playerEntity.racialOverride.racial === 'vampirism',
  );
  const store = playerEntity.guildMemberships;
  if (store && typeof store === 'object') {
    const roll = rollMembersOf(store, vamp);
    if (Array.isArray(roll)) {
      for (const row of roll) {
        if (row && row.d !== 1 && isRollFaction(row.f)) out.add(row.f);
      }
    }
    // Backward-compatible fallback for numeric faction-keyed mock stores (e.g. `{ mortal: { 40: true } }`)
    const buckets = store.mortal || store.vampire ? [store.mortal, store.vampire] : [store];
    for (const b of buckets) {
      if (!b || typeof b !== 'object') continue;
      for (const [k, v] of Object.entries(b)) {
        if (!v) continue;
        const fid = Number(k);
        if (Number.isInteger(fid) && isRollFaction(fid)) out.add(fid);
      }
    }
  }
  // Fallback for lightweight array mocks (`guildMembership: [{ factionId }]`)
  if (Array.isArray(playerEntity.guildMembership)) {
    for (const m of playerEntity.guildMembership) {
      const fid = Number(m?.factionId);
      if (isRollFaction(fid)) out.add(fid);
    }
  }
  return [...out].sort((a, b) => a - b);
}

/**
 * Record real guild halls / knightly orders witnessed in a town directly into `_state.knownHalls[regionIndex]`.
 * @param {number} regionIndex
 * @param {Iterable<number>} factions
 * @param {number} [worldMinutes]
 * @returns {number[]}
 */
export function witnessOfflineRegionHalls(regionIndex, factions, worldMinutes = 0) {
  if (!Number.isInteger(regionIndex) || regionIndex < 0 || regionIndex >= OFFLINE_REGION_COUNT) return [];
  const key = String(regionIndex);
  const cur = Array.isArray(_state.knownHalls[key]) ? _state.knownHalls[key] : discoverRegionChapters(regionIndex, null);
  const merged = new Set(cur);
  let added = false;
  for (const raw of factions ?? []) {
    const f = Number(raw);
    if (isRollFaction(f) && !merged.has(f)) {
      merged.add(f);
      added = true;
    }
  }
  if (!added) return [...merged].sort((a, b) => a - b);
  const list = [...merged].sort((a, b) => a - b);
  _state.knownHalls[key] = list;
  const season = offlineSeasonOfWeek(offlineEffectiveWeek(worldMinutes));
  for (const f of list) {
    const k = `${f}|${regionIndex}`;
    if (!_state.chapters[k]) _state.chapters[k] = createChapterRecord(f, regionIndex, season);
  }
  saveToStorage();
  return list;
}

/**
 * Lazy per-region chapter discovery across all 71 Tamriel regions (0..70).
 * Caches discovered faction IDs in `_state.knownHalls[regionIndex]`.
 * @param {number} regionIndex
 * @param {any} [maps]
 * @returns {number[]}
 */
export function discoverRegionChapters(regionIndex, maps = null) {
  if (!Number.isInteger(regionIndex) || regionIndex < 0 || regionIndex >= OFFLINE_REGION_COUNT) {
    return [];
  }
  const key = String(regionIndex);
  const cached = _state.knownHalls[key];
  if (Array.isArray(cached) && cached.length > 0) return [...cached];

  /** @type {Set<number>} */
  const found = new Set([
    GUILD_FACTION_IDS.FightersGuild,
    GUILD_FACTION_IDS.MagesGuild,
  ]);

  const rawTemple = REGION_TEMPLES[regionIndex] ?? 0;
  const temple = TEMPLE_SUBFACTION_TO_DIVINE[/** @type {keyof typeof TEMPLE_SUBFACTION_TO_DIVINE} */ (rawTemple)] ?? rawTemple;
  if (isRollFaction(temple)) found.add(temple);

  // Inspect optional region knightly order or building faction metadata if provided by maps.
  try {
    const reg = maps?.regions?.[regionIndex] ?? maps?.getRegion?.(regionIndex) ?? null;
    if (reg) {
      if (Array.isArray(reg.factions)) {
        for (const f of reg.factions) {
          if (isRollFaction(Number(f))) found.add(Number(f));
        }
      }
      if (isRollFaction(Number(reg.orderFactionId))) found.add(Number(reg.orderFactionId));
      if (isRollFaction(Number(reg.templeFactionId))) found.add(Number(reg.templeFactionId));
    }
  } catch {
    /* fallback to canonical regional chapters */
  }

  // Always include Thieves Guild & Dark Brotherhood chapter presence for parity across all 71 regions
  // (classic Daggerfall has hidden guild chapters operating in every province).
  found.add(GUILD_FACTION_IDS.ThievesGuild);
  found.add(GUILD_FACTION_IDS.DarkBrotherhood);

  const list = [...found].sort((a, b) => a - b);
  _state.knownHalls[key] = list;
  saveToStorage();
  return [...list];
}

/**
 * Sample climate pixels for a region (supporting all 71 regions 0..70).
 * Falls back cleanly to temperate/subtropical climates when `maps` is unavailable.
 * @param {number} regionIndex
 * @param {any} [maps]
 * @returns {Array<{ climate: number, confirmed: boolean }>}
 */
function sampleRegionClimates(regionIndex, maps) {
  /** @type {Set<number>} */
  const climates = new Set();
  try {
    const reg = maps?.regions?.[regionIndex];
    const mapTable = reg?.MapTable;
    if (Array.isArray(mapTable)) {
      const step = Math.max(1, Math.floor(mapTable.length / 24));
      for (let i = 0; i < mapTable.length; i += step) {
        const loc = mapTable[i];
        const px = loc?.MapPixelX ?? loc?.px;
        const py = loc?.MapPixelY ?? loc?.py;
        if (Number.isInteger(px) && Number.isInteger(py) && typeof maps?.getClimateIndex === 'function') {
          const c = maps.getClimateIndex(px, py);
          if (Number.isInteger(c) && c >= 224 && c <= 232) climates.add(c);
        }
        if (climates.size >= 4) break;
      }
    }
  } catch {
    /* fallback below */
  }
  if (!climates.size) {
    // Deterministic climate variety per region index so every province has a rich writ table.
    const a = 224 + (regionIndex % 9);
    climates.add(a);
    climates.add(DEFAULT_CLIMATES_FALLBACK[regionIndex % DEFAULT_CLIMATES_FALLBACK.length]);
  }
  return [...climates].map((climate) => ({ climate, confirmed: true }));
}

function seasonOfGameDay(gameDay) {
  // 0..3 matching nodeLaw daySeason
  return Math.floor(((Math.max(1, gameDay) - 1) % 360) / 90) % 4;
}

function getDayFills(gameDay) {
  const k = String(gameDay);
  if (!_state.writFills[k]) _state.writFills[k] = { court: [], craft: [], commissions: [] };
  if (!Array.isArray(_state.writFills[k].commissions)) _state.writFills[k].commissions = [];
  return _state.writFills[k];
}

function pruneOldFills(currentDay) {
  for (const k of Object.keys(_state.writFills)) {
    const d = Number(k);
    if (!Number.isFinite(d) || currentDay - d > MAX_SAVED_WRIT_DAYS) {
      delete _state.writFills[k];
    }
  }
}

/**
 * Current Merit row for a guild faction in the given region and game week.
 * No 7-real-day tenure wait in offline mode (`from: null`).
 * @param {number} faction
 * @param {number} region
 * @param {number} week
 */
export function getOfflineMeritRow(faction, region, week) {
  const entry = _state.merit[String(faction)];
  if (!entry || entry.week !== week) {
    return { faction, merit: 0, max: MERIT_CAP_WEEK, elsewhere: false, from: null };
  }
  const elsewhere = entry.region !== region;
  return {
    faction,
    merit: elsewhere ? 0 : Math.min(MERIT_CAP_WEEK, entry.earned),
    max: MERIT_CAP_WEEK,
    elsewhere,
    from: null,
  };
}

/**
 * Ensure chapter records exist for every discovered guild in `region`.
 * @param {number} region
 * @param {number} [worldMinutes]
 * @param {any} [maps]
 * @returns {import('./offlineChapterSim.js').ChapterState[]}
 */
export function ensureRegionChapterRecords(region, worldMinutes = 0, maps = null) {
  if (!Number.isInteger(region) || region < 0 || region >= OFFLINE_REGION_COUNT) return [];
  const factions = discoverRegionChapters(region, maps);
  const season = offlineSeasonOfWeek(offlineEffectiveWeek(worldMinutes));
  /** @type {import('./offlineChapterSim.js').ChapterState[]} */
  const out = [];
  let dirty = false;
  for (const f of factions) {
    const k = `${f}|${region}`;
    if (!_state.chapters[k]) {
      _state.chapters[k] = createChapterRecord(f, region, season);
      dirty = true;
    }
    out.push(_state.chapters[k]);
  }
  if (dirty) saveToStorage();
  return out;
}

/**
 * Append chronicle entries to `_state.history` (capped) and optionally log to `gameLog.js`.
 * @param {import('./offlineChapterSim.js').ChapterChronicleEntry[]} entries
 * @param {boolean} [logEvents]
 */
function appendChronicle(entries, logEvents = true) {
  if (!entries.length) return;
  for (const e of entries) {
    _state.history.push(e);
    if (logEvents) {
      try {
        recordWorldEvent('chapter', e.text);
      } catch {
        /* gameLog isolation */
      }
    }
  }
  if (_state.history.length > MAX_HISTORY_ENTRIES) {
    _state.history.splice(0, _state.history.length - MAX_HISTORY_ENTRIES);
  }
}

/**
 * Group all tracked chapter records by region.
 * @returns {Map<number, Map<number, import('./offlineChapterSim.js').ChapterState>>}
 */
function chaptersByRegion() {
  /** @type {Map<number, Map<number, import('./offlineChapterSim.js').ChapterState>>} */
  const byRegion = new Map();
  for (const c of Object.values(_state.chapters)) {
    if (!byRegion.has(c.region)) byRegion.set(c.region, new Map());
    /** @type {Map<number, import('./offlineChapterSim.js').ChapterState>} */ (byRegion.get(c.region)).set(c.faction, c);
  }
  return byRegion;
}

/**
 * Advance all tracked offline chapters through any completed weekly `Turning`s up to `worldMinutes`.
 * Caps catch-up at 52 weeks per call.
 * @param {number} worldMinutes
 * @param {{ maps?: any, logEvents?: boolean, memberFactions?: Set<number>|number[]|null, playerEntity?: any }} [opts]
 */
export function advanceOfflineChaptersTo(worldMinutes, { maps = null, logEvents = true, memberFactions = null, playerEntity = null } = {}) {
  if (playerEntity) _activePlayerEntity = playerEntity;
  const targetWeek = offlineGameWeek(worldMinutes);
  if (_state.lastTurnedWeek === null) {
    _state.lastTurnedWeek = targetWeek;
    saveToStorage();
    return { weeksAdvanced: 0, events: [], stipendGold: 0 };
  }
  if (targetWeek <= _state.lastTurnedWeek) {
    return { weeksAdvanced: 0, events: [], stipendGold: 0 };
  }
  const memberSet = memberFactions instanceof Set
    ? memberFactions
    : Array.isArray(memberFactions)
      ? new Set(memberFactions)
      : new Set(playerGuildFactions(playerEntity ?? _activePlayerEntity));
  const startWeek = Math.max(_state.lastTurnedWeek, targetWeek - MAX_CATCHUP_WEEKS);
  for (const rKey of Object.keys(_state.knownHalls)) {
    ensureRegionChapterRecords(Number(rKey), startWeek * 7 * 1440, maps);
  }
  /** @type {import('./offlineChapterSim.js').ChapterChronicleEntry[]} */
  const allEvents = [];
  let stipendGold = 0;
  let weeksAdvanced = 0;
  for (let w = startWeek; w < targetWeek; w++) {
    const byRegion = chaptersByRegion();
    for (const [region, regMap] of byRegion) {
      /** @type {Map<number, number>} */
      const playerMerit = new Map();
      for (const [fKey, m] of Object.entries(_state.merit)) {
        if (m && m.week === w && m.region === region) {
          playerMerit.set(Number(fKey), m.earned);
        }
      }
      const res = stepRegionChaptersWeek(regMap, w, playerMerit, memberSet);
      allEvents.push(...res.events);
      stipendGold += res.stipendGold || 0;
    }
    weeksAdvanced++;
  }
  if (stipendGold > 0) _state.pendingStipendGold = Math.max(0, (_state.pendingStipendGold | 0) + stipendGold);
  _state.lastTurnedWeek = targetWeek;
  appendChronicle(allEvents, logEvents);
  saveToStorage();
  notifyChaptersChanged();
  return { weeksAdvanced, events: allEvents, stipendGold };
}

/**
 * Force-advance `weeks` weekly Turnings immediately (used by `chapters turn` / `chapters season` console commands).
 * @param {number} [weeks]
 * @param {{ maps?: any, region?: number|null, worldMinutes?: number, memberFactions?: Set<number>|number[]|null, playerEntity?: any }} [opts]
 */
export function forceOfflineChapterTurning(weeks = 1, { maps = null, region = null, worldMinutes = 0, memberFactions = null, playerEntity = null } = {}) {
  if (playerEntity) _activePlayerEntity = playerEntity;
  const n = Math.max(1, Math.min(MAX_CATCHUP_WEEKS, Math.trunc(Number(weeks) || 1)));
  const memberSet = memberFactions instanceof Set
    ? memberFactions
    : Array.isArray(memberFactions)
      ? new Set(memberFactions)
      : new Set(playerGuildFactions(playerEntity ?? _activePlayerEntity));
  if (Number.isInteger(region) && /** @type {number} */ (region) >= 0 && /** @type {number} */ (region) < OFFLINE_REGION_COUNT) {
    ensureRegionChapterRecords(/** @type {number} */ (region), worldMinutes, maps);
  }
  if (_state.lastTurnedWeek === null) {
    _state.lastTurnedWeek = offlineGameWeek(worldMinutes);
  }
  /** @type {import('./offlineChapterSim.js').ChapterChronicleEntry[]} */
  const allEvents = [];
  let stipendGold = 0;
  for (let i = 0; i < n; i++) {
    const w = _state.lastTurnedWeek;
    const byRegion = chaptersByRegion();
    for (const [reg, regMap] of byRegion) {
      /** @type {Map<number, number>} */
      const playerMerit = new Map();
      for (const [fKey, m] of Object.entries(_state.merit)) {
        if (m && m.week === w && m.region === reg) {
          playerMerit.set(Number(fKey), m.earned);
        }
      }
      const res = stepRegionChaptersWeek(regMap, w, playerMerit, memberSet);
      allEvents.push(...res.events);
      stipendGold += res.stipendGold || 0;
    }
    _state.lastTurnedWeek = w + 1;
  }
  if (stipendGold > 0) _state.pendingStipendGold = Math.max(0, (_state.pendingStipendGold | 0) + stipendGold);
  appendChronicle(allEvents, true);
  saveToStorage();
  notifyChaptersChanged();
  return { weeksAdvanced: n, currentWeek: _state.lastTurnedWeek, currentSeason: offlineSeasonOfWeek(_state.lastTurnedWeek), events: allEvents, stipendGold };
}

/** Return the current tracked turning week (or derived from worldMinutes if not yet initialized). */
export function offlineCurrentTurnedWeek(worldMinutes = 0) {
  return offlineEffectiveWeek(worldMinutes);
}

/** Console/QA helper: set a chapter's Strength (0..100). */
export function setOfflineChapterStrength(faction, region, strength, worldMinutes = 0, maps = null) {
  if (!isRollFaction(faction) || !Number.isInteger(region) || region < 0 || region >= OFFLINE_REGION_COUNT) return null;
  ensureRegionChapterRecords(region, worldMinutes, maps);
  const c = _state.chapters[`${faction}|${region}`];
  if (!c) return null;
  c.strength = Math.max(0, Math.min(100, Math.round(Number(strength) || 0)));
  saveToStorage();
  notifyChaptersChanged();
  return c;
}

/** Console/QA helper: force a chapter's Season event (`calm|schism|succession|crackdown|rivalry`). */
export function setOfflineChapterEvent(faction, region, eventId, worldMinutes = 0, maps = null) {
  if (!isRollFaction(faction) || !chapterEventOk(eventId) || !Number.isInteger(region) || region < 0 || region >= OFFLINE_REGION_COUNT) return null;
  ensureRegionChapterRecords(region, worldMinutes, maps);
  const c = _state.chapters[`${faction}|${region}`];
  if (!c) return null;
  c.event = /** @type {import('./offlineChapterSim.js').ChapterState['event']} */ (eventId);
  c.heir = null;
  c.backed = null;
  c.sides = null;
  c.rival = null;
  if (eventId === 'schism') {
    const drawn = schismDoctrinesOf(c.season, faction, region);
    c.sides = drawn.length === 2 ? drawn : ['training', 'writs'];
  } else if (eventId === 'rivalry') {
    const rivals = chapterRivalsOf(faction)
      .map((fid) => _state.chapters[`${fid}|${region}`])
      .filter(Boolean)
      .map((rc) => ({ faction: rc.faction, strength: rc.strength }));
    c.rival = chapterRivalPick(rivals);
  }
  saveToStorage();
  notifyChaptersChanged();
  return c;
}

/** Console/QA helper: toggle a chapter's hall `shut` status. */
export function setOfflineChapterShut(faction, region, shut, worldMinutes = 0, maps = null) {
  if (!isRollFaction(faction) || !Number.isInteger(region) || region < 0 || region >= OFFLINE_REGION_COUNT) return null;
  ensureRegionChapterRecords(region, worldMinutes, maps);
  const c = _state.chapters[`${faction}|${region}`];
  if (!c) return null;
  c.shut = Boolean(shut);
  saveToStorage();
  notifyChaptersChanged();
  return c;
}

/** Console/QA helper: set a chapter's current weekly Merit (0..600). */
export function setOfflineChapterMerit(faction, region, amount, worldMinutes = 0, maps = null) {
  if (!isRollFaction(faction) || !Number.isInteger(region) || region < 0 || region >= OFFLINE_REGION_COUNT) return null;
  ensureRegionChapterRecords(region, worldMinutes, maps);
  const week = offlineCurrentTurnedWeek(worldMinutes);
  const earned = Math.max(0, Math.min(MERIT_CAP_WEEK, Math.round(Number(amount) || 0)));
  _state.merit[String(faction)] = { week, region, earned };
  saveToStorage();
  notifyChaptersChanged();
  return { faction, region, week, earned, max: MERIT_CAP_WEEK };
}

/** Return recent offline chapter chronicle entries. */
export function getOfflineChapterHistory(limit = 20) {
  const n = Math.max(1, Math.trunc(Number(limit) || 20));
  return _state.history.slice(-n);
}

/** Display name for the player's personal Patronage. */
function patronNameOf(playerEntity) {
  const n = typeof playerEntity?.name === 'string' ? playerEntity.name.trim() : '';
  return n || 'Champion';
}

/** Get the player's current personal heraldry copy. */
export function getOfflineChapterHeraldry() {
  return { ..._state.heraldry };
}

/** Set the player's personal heraldry (validated strictly via `heraldryOf`). */
export function setOfflineChapterHeraldry(field, border, device) {
  const clean = heraldryOf({ field, border, device });
  if (!clean) return { ok: false, error: 'bad-heraldry' };
  _state.heraldry = clean;
  saveToStorage();
  notifyChaptersChanged();
  return { ok: true, heraldry: { ...clean } };
}

/** Claim pending council stipend gold into the player's purse. */
export function claimOfflineChapterStipend(playerEntity) {
  const amt = Math.max(0, Math.floor(Number(_state.pendingStipendGold) || 0));
  if (amt <= 0 || !playerEntity) return { gold: 0, message: '' };
  addGold(playerEntity, amt);
  _state.pendingStipendGold = 0;
  saveToStorage();
  return { gold: amt, message: `Council stipend collected: ${amt.toLocaleString('en-US')} gold.` };
}

/** Return the guild rank granted by an offline chapter chair (`8` officer, `9` master) or `null`. */
export function offlineSeatRankHere(faction, region, worldMinutes = 0) {
  if (!isOfflineChaptersActive() || !isRollFaction(faction)) return null;
  if (!Number.isInteger(region) || region < 0 || region >= OFFLINE_REGION_COUNT) return null;
  const c = _state.chapters[`${faction}|${region}`];
  if (!c?.playerSeat) return null;
  return SEAT_RANK[c.playerSeat] ?? null;
}

/** Console/QA helper: set player's chair in a chapter (`null | 'officer' | 'master'`). */
export function setOfflineChapterSeat(faction, region, seat, worldMinutes = 0, maps = null) {
  if (!isRollFaction(faction) || !Number.isInteger(region) || region < 0 || region >= OFFLINE_REGION_COUNT) return null;
  ensureRegionChapterRecords(region, worldMinutes, maps);
  const c = _state.chapters[`${faction}|${region}`];
  if (!c) return null;
  c.playerSeat = seat === 'master' || seat === 'officer' ? seat : null;
  saveToStorage();
  notifyChaptersChanged();
  return c;
}

/** Set a chapter's weekly Focus (Master chair only). */
export function setOfflineChapterFocus(faction, region, focus, worldMinutes = 0, playerEntity = null, { force = false } = {}) {
  if (!isOfflineChaptersActive()) return { ok: false, error: 'chapters-closed' };
  if (!isRollFaction(faction) || !Number.isInteger(region) || region < 0 || region >= OFFLINE_REGION_COUNT) {
    return { ok: false, error: 'bad-focus' };
  }
  ensureRegionChapterRecords(region, worldMinutes, null);
  const c = _state.chapters[`${faction}|${region}`];
  if (!c) return { ok: false, error: 'bad-focus' };
  if (!force && c.playerSeat !== 'master') return { ok: false, error: 'not-master' };
  if (!chapterFocusOk(faction, focus)) return { ok: false, error: 'bad-focus' };
  c.focus = focus;
  saveToStorage();
  notifyChaptersChanged();
  return { ok: true, data: { faction, region, focus } };
}

/** Sponsor personal Patronage for a chapter this Season (costs 2,500 gold unless `free`). */
export function sponsorOfflineChapterPatron(faction, region, worldMinutes = 0, playerEntity = null, { free = false } = {}) {
  if (!isOfflineChaptersActive()) return { ok: false, error: 'chapters-closed' };
  if (!isRollFaction(faction) || hallHidden(faction) || !Number.isInteger(region) || region < 0 || region >= OFFLINE_REGION_COUNT) {
    return { ok: false, error: 'patron-refused' };
  }
  ensureRegionChapterRecords(region, worldMinutes, null);
  const c = _state.chapters[`${faction}|${region}`];
  if (!c || c.shut) return { ok: false, error: 'patron-refused' };
  if (c.patron) return { ok: false, error: 'patron-already' };
  if (!free) {
    if (!playerEntity || totalGoldAmount(playerEntity) < OFFLINE_PATRON_COST_GOLD) {
      return { ok: false, error: 'not-enough-gold' };
    }
    if (deductGold(playerEntity, OFFLINE_PATRON_COST_GOLD) > 0) {
      return { ok: false, error: 'not-enough-gold' };
    }
  }
  c.patron = true;
  const week = offlineEffectiveWeek(worldMinutes);
  appendChronicle(
    [
      {
        season: offlineSeasonOfWeek(week),
        week,
        region,
        faction,
        kind: 'patron',
        text: `${patronNameOf(playerEntity)} became Patron of the ${hallPosterName(faction) ?? 'guild'} for Season ${offlineSeasonOfWeek(week) + 1}.`,
      },
    ],
    true,
  );
  saveToStorage();
  notifyChaptersChanged();
  return { ok: true, data: { faction, region, cost: free ? 0 : OFFLINE_PATRON_COST_GOLD } };
}

/** Console/QA helper: toggle chapter Patronage directly. */
export function setOfflineChapterPatron(faction, region, on, worldMinutes = 0, maps = null) {
  if (!isRollFaction(faction) || hallHidden(faction) || !Number.isInteger(region) || region < 0 || region >= OFFLINE_REGION_COUNT) return null;
  ensureRegionChapterRecords(region, worldMinutes, maps);
  const c = _state.chapters[`${faction}|${region}`];
  if (!c) return null;
  c.patron = Boolean(on);
  saveToStorage();
  notifyChaptersChanged();
  return c;
}

/** Build offline Chronicle + Roll of Arms data for `hallOfRecordsWindow`. */
export function offlineHallOfRecordsData(region, playerEntity = null) {
  const regLines = _state.history.filter((e) => e.region === region).map((e) => e.text);
  const lines = regLines.length ? regLines : _state.history.slice(-20).map((e) => e.text);
  /** @type {string[]} */
  const standing = [];
  for (const c of Object.values(_state.chapters)) {
    if (c.region !== region || hallHidden(c.faction)) continue;
    const gName = hallPosterName(c.faction) ?? `Faction ${c.faction}`;
    if (c.playerSeat === 'master') standing.push(`Current Master of the ${gName}: ${patronNameOf(playerEntity)}.`);
    else if (c.playerSeat === 'officer') standing.push(`Current Councillor of the ${gName}: ${patronNameOf(playerEntity)}.`);
    if (c.patron) standing.push(`Current Patron of the ${gName}: ${patronNameOf(playerEntity)}.`);
  }
  const offlineLines = [...standing, ...lines];
  const armsText = `${patronNameOf(playerEntity)}: ${heraldryText(_state.heraldry)}.`;
  return { rows: [], zero: null, offlineLines, offlineArms: [armsText], offlineHeraldry: { ..._state.heraldry } };
}

/**
 * Member vote / backing on a chapter's active Schism or Succession event.
 * @param {number} faction
 * @param {number} region
 * @param {number} side
 * @param {number} [worldMinutes]
 * @param {any} [playerEntity]
 */
export function backOfflineChapterSide(faction, region, side, worldMinutes = 0, playerEntity = null) {
  if (!isOfflineChaptersActive()) return { ok: false, error: 'chapters-closed' };
  if (!isRollFaction(faction) || !Number.isInteger(region) || region < 0 || region >= OFFLINE_REGION_COUNT) {
    return { ok: false, error: 'chapter-back' };
  }
  const members = playerGuildFactions(playerEntity);
  if (!members.includes(faction)) return { ok: false, error: 'not-member' };
  ensureRegionChapterRecords(region, worldMinutes, null);
  const c = _state.chapters[`${faction}|${region}`];
  if (!c || !chapterBackOk(c.event, side)) return { ok: false, error: 'chapter-back' };
  if (c.event === 'succession' && c.heir !== null) return { ok: false, error: 'chapter-back' };
  c.backed = side;
  saveToStorage();
  notifyChaptersChanged();
  return { ok: true, data: { faction, region, side } };
}

/**
 * Build an offline ChapterSheet mirroring `src/net/chapterSheet.js` synchronously.
 * Plugs directly into `world.js` & `worldModes.js` for guild hall prices, shelves,
 * Crackdown closures, `The Hall's Roll`, and town gossip.
 * @param {{ getWorldMinutes?: () => number, maps?: any, getPlayerName?: () => string, getPlayerEntity?: () => any }} [opts]
 */
export function createOfflineChapterSheet({ getWorldMinutes = () => 0, maps = null, getPlayerName = () => 'Champion', getPlayerEntity = () => null } = {}) {
  const readChapter = (/** @type {unknown} */ faction, /** @type {unknown} */ region) => {
    if (!isOfflineChaptersActive()) return null;
    if (!isRollFaction(faction) || hallHidden(faction)) return null;
    if (!Number.isInteger(region) || /** @type {number} */ (region) < 0 || /** @type {number} */ (region) >= OFFLINE_REGION_COUNT) return null;
    const wm = getWorldMinutes();
    const pe = getPlayerEntity?.() ?? _activePlayerEntity;
    advanceOfflineChaptersTo(wm, { maps, playerEntity: pe });
    ensureRegionChapterRecords(/** @type {number} */ (region), wm, maps);
    return _state.chapters[`${faction}|${region}`] ?? null;
  };
  return {
    refresh() {
      if (!isOfflineChaptersActive()) return false;
      const pe = getPlayerEntity?.() ?? _activePlayerEntity;
      advanceOfflineChaptersTo(getWorldMinutes(), { maps, playerEntity: pe });
      return true;
    },
    strengthOf(/** @type {unknown} */ faction, /** @type {unknown} */ region) {
      const c = readChapter(faction, region);
      return c ? c.strength : null;
    },
    chapterOf(/** @type {unknown} */ faction, /** @type {unknown} */ region) {
      const c = readChapter(faction, region);
      if (!c) return null;
      const season = chapterSeasonOf(c);
      const pName = getPlayerName() || 'Champion';
      /** @type {Array<{ seat: string, name: string }>} */
      const seats = [];
      if (c.playerSeat === 'master') seats.push({ seat: 'master', name: pName });
      else if (c.playerSeat === 'officer') seats.push({ seat: 'officer', name: pName });
      if (!seats.some((s) => s.seat === 'officer')) {
        seats.push({ seat: 'officer', name: chapterCandidateName(c.season, c.faction, c.region, 0) });
      }
      const patron = c.patron
        ? { id: OFFLINE_PATRON_GUILD_ID, name: pName, tag: OFFLINE_PATRON_TAG, heraldry: { ..._state.heraldry } }
        : null;
      return {
        strength: c.strength,
        seats,
        ...season,
        sides: season.sides ? [...season.sides] : null,
        patron,
        bannerHeraldry: c.patron || c.playerSeat === 'master' ? { ..._state.heraldry } : null,
      };
    },
    patronsIn() {
      return [];
    },
    get stopped() {
      return !isOfflineChaptersActive();
    },
  };
}

export { OFFLINE_WEEKS_PER_SEASON, offlineWeeksPerSeason, offlineSeasonOfWeek };

/**
 * Build the complete offline writ table + live Phase 2 chapter cards for a region and game day.
 * Matches the shape expected by `profBook.writs(region)` and `src/ui/noticeWindow.js`.
 * @param {number} region
 * @param {number} gameDay
 * @param {{ maps?: any, playerEntity?: any, tracks?: Record<string, any>, nowSec?: number, worldMinutes?: number }} [opts]
 */
export function offlineRegionWritTable(region, gameDay, opts = {}) {
  const { maps = null, playerEntity = null, tracks = {}, nowSec = Math.floor(Date.now() / 1000), worldMinutes = (gameDay - 1) * 1440 } = opts;
  if (!Number.isInteger(region) || region < 0 || region >= OFFLINE_REGION_COUNT) {
    return { region, day: gameDay, writs: [], today: { filled: 0, max: COURT_WRITS_PER_DAY }, chapters: [], merit: [], crafts: { writs: [], today: { filled: 0, max: CRAFT_WRITS_PER_DAY } }, receipts: null };
  }

  syncOfflineChaptersChar(playerEntity);
  advanceOfflineChaptersTo(worldMinutes, { maps, playerEntity });
  ensureRegionChapterRecords(region, worldMinutes, maps);
  const season = offlineSeasonOfWeek(offlineEffectiveWeek(worldMinutes));
  const week = offlineEffectiveWeek(worldMinutes);
  const expiresAt = offlineDayEndSec(worldMinutes, nowSec);
  const charId = offlineRealmCharId(playerEntity);
  const riskMult = offlineRiskMultiplier(region);
  const applyRisk = (/** @type {number} */ base) => Math.max(1, Math.round((Number(base) || 0) * riskMult));
  const fills = getDayFills(gameDay);
  const courtFilledSet = new Set(fills.court);
  const craftFilledSet = new Set(fills.craft);

  const pixels = sampleRegionClimates(region, maps);
  const table = regionWritTable(region, pixels, season);

  /** @type {any[]} */
  const writs = [];

  // 1. Court writs (5 per day)
  const courtRows = courtWrits(gameDay, region, COURT_WRIT_COUNT, table);
  for (const w of courtRows) {
    const id = `c:${gameDay}:${region}:${w.slot}`;
    writs.push({
      id,
      kind: 'court',
      slot: w.slot,
      region,
      faction: null,
      material: w.material,
      tier: w.tier,
      qty: w.units,
      pay: applyRisk(w.pay),
      renown: w.renown ?? writRenown(w.tier, w.units),
      state: courtFilledSet.has(id) ? 'mine' : 'open',
      expiresAt,
    });
  }

  // 2. Discovered guild chapters + dynamic Hall writs (0 if halls shut this Season)
  const chapterFactions = discoverRegionChapters(region, maps);
  const memberSet = new Set(playerGuildFactions(playerEntity));

  for (const faction of chapterFactions) {
    const rec = _state.chapters[`${faction}|${region}`] ?? createChapterRecord(faction, region, offlineSeasonOfWeek(week));
    if (!rec.shut) {
      const bandCount = Math.max(1, Math.round(HALL_WRIT_COUNT * chapterBandOf(rec.strength).writs));
      const hCount = doctrineWritCount(bandCount, rec.doctrine);
      const hRows = hallWrits(gameDay, region, faction, hCount, table, rec.focus);
      for (const w of hRows) {
        const id = hallWritId(gameDay, region, faction, w.slot);
        writs.push({
          id,
          kind: 'hall',
          slot: w.slot,
          region,
          faction,
          material: w.material,
          tier: w.tier,
          qty: w.units,
          pay: applyRisk(w.pay),
          renown: w.renown ?? writRenown(w.tier, w.units),
          state: courtFilledSet.has(id) ? 'mine' : 'open',
          expiresAt,
        });
      }
    }

    // 3. Personal Member writ (for guilds the player belongs to)
    if (memberSet.has(faction) && !rec.shut) {
      const mw = memberWrit(gameDay, region, faction, charId, table);
      if (mw) {
        const id = memberWritId(gameDay, region, faction, charId);
        writs.push({
          id,
          kind: 'member',
          slot: 0,
          region,
          faction,
          material: mw.material,
          tier: mw.tier,
          qty: mw.units,
          pay: applyRisk(mw.pay),
          renown: mw.renown ?? writRenown(mw.tier, mw.units),
          state: courtFilledSet.has(id) ? 'mine' : 'open',
          expiresAt,
        });
      }
    }
  }

  // 4. Live Chapter cards (Phase 2–4: Strength, Seasons, Events, Doctrine, Shut, Seats, Focus, Patron)
  const pName = patronNameOf(playerEntity);
  const chapters = chapterFactions.map((faction) => {
    const rec = _state.chapters[`${faction}|${region}`] ?? createChapterRecord(faction, region, offlineSeasonOfWeek(week));
    return {
      faction,
      region,
      strength: rec.strength,
      season: rec.season,
      event: rec.event,
      rival: rec.rival,
      sides: rec.sides ? [...rec.sides] : null,
      heir: rec.heir,
      doctrine: rec.doctrine,
      shut: rec.shut,
      backed: rec.backed,
      playerSeat: rec.playerSeat,
      focus: rec.focus,
      focuses: rec.playerSeat === 'master' ? chapterFocusesOf(faction) : [],
      patron: rec.patron && !hallHidden(faction)
        ? { id: OFFLINE_PATRON_GUILD_ID, name: pName, tag: OFFLINE_PATRON_TAG, heraldry: { ..._state.heraldry } }
        : null,
      canSponsor: !hallHidden(faction) && !rec.patron && !rec.shut,
      patronCost: OFFLINE_PATRON_COST_GOLD,
      patronBid: null,
      master: rec.playerSeat === 'master',
      heraldry: rec.patron || rec.playerSeat === 'master' ? { ..._state.heraldry } : null,
    };
  });

  // 5. Merit rows for player-member chapters here
  const merit = chapterFactions
    .filter((f) => memberSet.has(f))
    .map((f) => getOfflineMeritRow(f, region, week));

  // 6. Daily Crafting Writs (3 per day)
  const provRank = Math.max(0, trackRankOf(tracks, 'provisioning') || trackRankOf(tracks, 'alchemy'));
  const smithRank = Math.max(0, trackRankOf(tracks, 'smithing'));
  const smithTrack = tracks instanceof Map ? tracks.get('smithing') : tracks?.smithing;
  const smithed = smithRank > 0 || Number(smithTrack?.xp ?? 0) > 0;
  const rawCrafts = craftWritsFor(gameDay, charId, { provisioning: provRank, smithing: smithRank, smithed });
  const craftWritsList = rawCrafts.map((cw) => {
    const id = craftWritId(gameDay, charId, cw.slot);
    return {
      id,
      slot: cw.slot,
      product: cw.product,
      kind: cw.kind,
      tier: cw.tier,
      faction: cw.faction,
      qty: cw.qty,
      pay: applyRisk(cw.pay),
      xp: cw.xp,
      renown: cw.renown,
      track: cw.track,
      state: craftFilledSet.has(id) ? 'mine' : 'open',
      expiresAt,
    };
  });

  const dayDuties = _state.dutyFills[String(gameDay)] ?? {};
  /** @type {Array<{ faction: number, kind: string, member: boolean, done: boolean }>} */
  const offlineDuties = [];
  for (const f of chapterFactions) {
    const isMember = memberSet.has(f);
    for (const kind of offlineChapterDutyKinds(f)) {
      offlineDuties.push({
        faction: f,
        kind,
        member: isMember,
        done: Array.isArray(dayDuties[kind]) && dayDuties[kind].length > 0,
      });
    }
  }

  return {
    region,
    day: gameDay,
    writs,
    today: { filled: fills.court.length, max: COURT_WRITS_PER_DAY },
    chapters,
    merit,
    crafts: {
      writs: craftWritsList,
      today: { filled: fills.craft.length, max: CRAFT_WRITS_PER_DAY },
    },
    offlineDuties,
    pendingStipendGold: _state.pendingStipendGold,
    heraldry: { ..._state.heraldry },
    receipts: null,
  };
}

/**
 * Credit an offline regional Duty (`raid`, `starfall`, `bounty`, `quest`) across all eligible
 * non-shut player-member chapters in `region`.
 * Enforces deduplication per `(gameDay, kind, id)`, shared Merit (`meritOfReceipt(n)` + +25 first today),
 * `MERIT_CAP_WEEK = 600`, and one chapter per guild per game week.
 * @param {{ kind: string, id: string|number, region: number, worldMinutes?: number, playerEntity?: any, maps?: any, meritMultiplier?: number }} args
 */
export function recordOfflineDuty({ kind, id, region, worldMinutes = 0, playerEntity = null, maps = null, meritMultiplier = 1 }) {
  if (!isOfflineChaptersActive()) return { ok: false, duplicate: false, firstToday: false, credited: [], summaryLine: '' };
  const normKind = kind === 'defense' ? 'raid' : kind;
  if (!OFFLINE_DUTY_KINDS.includes(normKind)) return { ok: false, duplicate: false, firstToday: false, credited: [], summaryLine: '' };
  const idStr = String(id ?? '').trim();
  if (!idStr || !Number.isInteger(region) || region < 0 || region >= OFFLINE_REGION_COUNT) {
    return { ok: false, duplicate: false, firstToday: false, credited: [], summaryLine: '' };
  }

  syncOfflineChaptersChar(playerEntity);
  const gameDay = offlineGameDay(worldMinutes);
  const week = offlineEffectiveWeek(worldMinutes);
  pruneOldFills(gameDay);
  for (const k of Object.keys(_state.dutyFills)) {
    const d = Number(k);
    if (!Number.isFinite(d) || gameDay - d > MAX_SAVED_WRIT_DAYS) delete _state.dutyFills[k];
  }

  const dk = String(gameDay);
  _state.dutyFills[dk] ??= {};
  const list = (_state.dutyFills[dk][normKind] ??= []);
  if (list.includes(idStr)) {
    return { ok: false, duplicate: true, firstToday: false, credited: [], summaryLine: '' };
  }
  const firstToday = list.length === 0;

  advanceOfflineChaptersTo(worldMinutes, { maps, playerEntity });
  ensureRegionChapterRecords(region, worldMinutes, maps);
  const members = new Set(playerGuildFactions(playerEntity));
  const regionalChapters = discoverRegionChapters(region, maps).filter(
    (f) => members.has(f) && !_state.chapters[`${f}|${region}`]?.shut,
  );
  if (!regionalChapters.length) {
    saveToStorage();
    return { ok: true, duplicate: false, firstToday: false, credited: [], summaryLine: '' };
  }
  list.push(idStr);

  const asking = regionalChapters.filter((f) => offlineChapterDutyKinds(f).includes(normKind));
  const sharedBase = meritOfReceipt(asking.length || 1);
  const mult = Math.max(1, Number(meritMultiplier) || 1);
  /** @type {Array<{ faction: number, merit: number, rep: number }>} */
  const credited = [];

  for (const f of regionalChapters) {
    const asksKind = asking.includes(f);
    const repDelta = RECEIPT_REP + (firstToday && asksKind ? HALL_WRIT_REP : 0);
    if (playerEntity) {
      ensureFactionRep(playerEntity);
      if (playerEntity.factionRep?.factions instanceof Map) {
        changeReputation(playerEntity.factionRep, f, repDelta, true);
      }
    }

    let meritEarned = 0;
    if (asksKind) {
      const wantMerit = Math.round((sharedBase + (firstToday ? DUTY_FIRST_TODAY_MERIT_BONUS : 0)) * mult);
      const fKey = String(f);
      const cur = _state.merit[fKey];
      if (!cur || cur.week !== week) {
        meritEarned = Math.min(wantMerit, MERIT_CAP_WEEK);
        _state.merit[fKey] = { week, region, earned: meritEarned };
      } else if (cur.region === region) {
        const room = Math.max(0, MERIT_CAP_WEEK - cur.earned);
        meritEarned = Math.min(wantMerit, room);
        cur.earned += meritEarned;
      }
    }
    credited.push({ faction: f, merit: meritEarned, rep: repDelta });
  }

  const label = normKind === 'raid'
    ? 'settlement defended'
    : normKind === 'starfall'
      ? 'fallen star cleared'
      : normKind === 'bounty'
        ? 'bounty fulfilled'
        : 'regional quest completed';
  const parts = credited
    .filter((c) => c.merit > 0 || c.rep > 0)
    .map((c) => `${hallPosterName(c.faction) ?? c.faction} (+${c.rep} rep${c.merit > 0 ? `, +${c.merit} Merit` : ''})`);
  const summaryLine = parts.length ? `Chapter duty (${label}): ${parts.join(', ')}.` : '';
  if (summaryLine) {
    appendChronicle([{ season: offlineSeasonOfWeek(week), week, region, faction: regionalChapters[0], kind: 'duty', text: summaryLine }], true);
  }
  saveToStorage();
  if (credited.length > 0) notifyChaptersChanged();
  return { ok: true, duplicate: false, firstToday, credited, summaryLine };
}

/**
 * Credit one of the 16 approved Living Tamriel settlement-defense events (`defenders` or `peace` stance).
 * Grants 2x Merit and Strength boost for `EVT_UNDEAD_HORDE`.
 * @param {{ eventId: string, stance: string, region: number, worldMinutes?: number, playerEntity?: any, maps?: any, id?: string|null }} args
 */
export function recordOfflineLtDefenseDuty({
  eventId,
  stance,
  region,
  worldMinutes = 0,
  playerEntity = null,
  maps = null,
  id = null,
}) {
  if (!isOfflineChaptersActive()) return { ok: false, duplicate: false, firstToday: false, credited: [], summaryLine: '' };
  if (!isLtSettlementDefenseEvent(eventId)) return { ok: false, duplicate: false, firstToday: false, credited: [], summaryLine: '' };
  if (stance !== 'defenders' && stance !== 'peace') return { ok: false, duplicate: false, firstToday: false, credited: [], summaryLine: '' };

  const mult = eventId === 'EVT_UNDEAD_HORDE_INVASION' ? 2 : 1;
  const dutyId = id ?? `lt:${eventId}:${offlineGameDay(worldMinutes)}:${region}`;
  const res = recordOfflineDuty({
    kind: 'defense',
    id: dutyId,
    region,
    worldMinutes,
    playerEntity,
    maps,
    meritMultiplier: mult,
  });

  if (res.ok && res.credited.length > 0) {
    const strBoost = 2 * mult;
    let changed = false;
    for (const c of res.credited) {
      if (c.merit > 0) {
        const ch = _state.chapters[`${c.faction}|${region}`];
        if (ch && !ch.shut) {
          ch.strength = Math.max(0, Math.min(100, (ch.strength | 0) + strBoost));
          changed = true;
        }
      }
    }
    if (changed) {
      saveToStorage();
      notifyChaptersChanged();
    }
  }
  return res;
}

/**
 * Record a filled writ and credit Merit for chapter/member writs when eligible.
 * Enforces: one chapter per guild per game week, MERIT_CAP_WEEK = 600, no 7-real-day tenure wait.
 * @param {{ gameDay: number, worldMinutes?: number, writId: string, isCraft?: boolean, faction?: number|null, region: number, kind?: string, isMember?: boolean }} args
 */
export function recordOfflineWritFill(args) {
  const { gameDay, worldMinutes = (gameDay - 1) * 1440, writId, isCraft = false, faction = null, region, kind = 'court', isMember = false } = args;
  pruneOldFills(gameDay);
  const fills = getDayFills(gameDay);
  const list = isCraft ? fills.craft : fills.court;
  if (!list.includes(writId)) list.push(writId);

  let meritEarned = 0;
  let meritTotal = 0;
  const week = offlineGameWeek(worldMinutes);

  if (!isCraft && isChapterWrit(kind) && isRollFaction(faction) && isMember) {
    const fKey = String(faction);
    const cur = _state.merit[fKey];
    const chap = _state.chapters[`${faction}|${region}`];
    const baseMerit = kind === 'member' && chap?.event === 'crackdown' ? crackdownMerit(MERIT_WRIT) : MERIT_WRIT;
    if (!cur || cur.week !== week) {
      meritEarned = Math.min(baseMerit, MERIT_CAP_WEEK);
      _state.merit[fKey] = { week, region, earned: meritEarned };
      meritTotal = meritEarned;
    } else if (cur.region === region) {
      const room = Math.max(0, MERIT_CAP_WEEK - cur.earned);
      meritEarned = Math.min(baseMerit, room);
      cur.earned += meritEarned;
      meritTotal = cur.earned;
    } else {
      // Locked to another region's chapter this game week.
      meritEarned = 0;
      meritTotal = cur.earned;
    }
  }

  saveToStorage();
  return {
    meritEarned,
    meritTotal,
    meritCap: MERIT_CAP_WEEK,
    repFaction: isChapterWrit(kind) && isRollFaction(faction) ? faction : null,
    repDelta: isChapterWrit(kind) ? HALL_WRIT_REP : 0,
    today: {
      filled: list.length,
      max: isCraft ? CRAFT_WRITS_PER_DAY : COURT_WRITS_PER_DAY,
    },
  };
}

/** Check if a writ ID has already been filled today. */
export function isOfflineWritFilled(gameDay, writId, isCraft = false) {
  const fills = _state.writFills[String(gameDay)];
  if (!fills) return false;
  return (isCraft ? fills.craft : fills.court).includes(writId);
}

/** Get count of filled writs today. */
export function offlineWritFilledCount(gameDay, isCraft = false) {
  const fills = _state.writFills[String(gameDay)];
  if (!fills) return 0;
  return (isCraft ? fills.craft : fills.court).length;
}

// ─── PHASE 5: OFFLINE SUPPLIERS, NPC COMMISSIONS & MY CHAPTERS ──────────

/**
 * Deterministic 32-bit FNV-1a hash for daily commission picks.
 * @param {string} text
 */
function commHash(text) {
  let h = 0x811c9dc5 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** Read a profession track rank whether `tracks` is a `Map` (profBook.state.tracks) or plain object. */
function trackRankOf(tracks, key) {
  if (!tracks) return 0;
  const t = tracks instanceof Map ? tracks.get(key) : tracks[key];
  const r = Number(t?.rank ?? 0);
  return Number.isFinite(r) ? r : 0;
}

/** Craftable recipes eligible for NPC commissions (excludes siege kits and online-only/spec-locked recipes). */
const ONLINE_ONLY_INPUTS = new Set(['cloth:standard', 'ingot:warforged']);
const COMMISSION_RECIPE_POOL = Object.freeze(
  RECIPES.filter(
    (r) =>
      r &&
      typeof r.id === 'string' &&
      typeof r.name === 'string' &&
      typeof r.profession === 'string' &&
      r.kind !== 'kit' &&
      r.kind !== 'arrows' &&
      r.kind !== 'furniture' &&
      r.templateIndex !== 690 &&
      !r.later &&
      !r.spec &&
      r.cloth !== 'cloth:standard' &&
      !(Array.isArray(r.inputs) && r.inputs.some((inp) => ONLINE_ONLY_INPUTS.has(inp?.key))),
  ),
);

/**
 * Unit gold price for an offline Suppliers counter item (`marks * OFFLINE_SUPPLIER_GOLD_PER_MARK`), or `null`.
 * @param {string} key
 */
export function offlineSupplierUnitGold(key) {
  const s = OFFLINE_SUPPLIER_STOCK.find((x) => x.key === key);
  if (!s) return null;
  return Math.max(1, (Number(s.marks) | 0) * OFFLINE_SUPPLIER_GOLD_PER_MARK);
}

/**
 * Synchronous variant of `buyOfflineSupplierStock` for the in-game console (`chapters buy`).
 * @param {string} key
 * @param {number} qty
 * @param {any} playerEntity
 * @param {(key: string, qty: number) => any} creditSyncFn
 */
export function buyOfflineSupplierStockSync(key, qty, playerEntity, creditSyncFn) {
  if (!isOfflineChaptersActive()) return { ok: false, error: 'chapters-closed' };
  const entry = OFFLINE_SUPPLIER_STOCK.find((x) => x.key === key);
  if (!entry) return { ok: false, error: 'no-stock' };
  const n = Math.trunc(Number(qty) || 0);
  if (n < 1 || n > STOCK_MAX) return { ok: false, error: 'bad-qty' };
  const unit = offlineSupplierUnitGold(key);
  if (!unit) return { ok: false, error: 'no-stock' };
  const cost = unit * n;
  if (!playerEntity || totalGoldAmount(playerEntity) < cost) {
    return { ok: false, error: 'no-gold', cost };
  }
  if (deductGold(playerEntity, cost) > 0) {
    return { ok: false, error: 'no-gold', cost };
  }
  let credited = null;
  try {
    credited = typeof creditSyncFn === 'function' ? creditSyncFn(key, n) : null;
  } catch {
    credited = null;
  }
  if (!credited?.ok) {
    addGold(playerEntity, cost);
    return { ok: false, error: credited?.error ?? 'stock-failed', cost };
  }
  return {
    ok: true,
    key,
    qty: n,
    cost,
    counter: entry.counter,
    store: credited.data?.store ?? null,
  };
}

/**
 * Buy cloth/reagents from the offline Weavers' or Apothecaries' counter for gold straight into crafting Stores.
 * Refunds gold automatically if the Store credit step fails.
 * @param {string} key
 * @param {number} qty
 * @param {any} playerEntity
 * @param {(key: string, qty: number) => Promise<any>|any} creditStoreFn
 */
export async function buyOfflineSupplierStock(key, qty, playerEntity, creditStoreFn) {
  if (!isOfflineChaptersActive()) return { ok: false, error: 'chapters-closed' };
  const entry = OFFLINE_SUPPLIER_STOCK.find((x) => x.key === key);
  if (!entry) return { ok: false, error: 'no-stock' };
  const n = Math.trunc(Number(qty) || 0);
  if (n < 1 || n > STOCK_MAX) return { ok: false, error: 'bad-qty' };
  const unit = offlineSupplierUnitGold(key);
  if (!unit) return { ok: false, error: 'no-stock' };
  const cost = unit * n;
  if (!playerEntity || totalGoldAmount(playerEntity) < cost) {
    return { ok: false, error: 'no-gold', cost };
  }
  if (deductGold(playerEntity, cost) > 0) {
    return { ok: false, error: 'no-gold', cost };
  }
  let credited = null;
  try {
    credited = typeof creditStoreFn === 'function' ? await creditStoreFn(key, n) : null;
  } catch {
    credited = null;
  }
  if (!credited?.ok) {
    addGold(playerEntity, cost);
    return { ok: false, error: credited?.error ?? 'stock-failed', cost };
  }
  return {
    ok: true,
    key,
    qty: n,
    cost,
    counter: entry.counter,
    store: credited.data?.store ?? null,
  };
}

/**
 * Check if an NPC commission ID has already been filled on `gameDay`.
 * @param {number} gameDay
 * @param {string} commId
 */
export function isOfflineCommissionFilled(gameDay, commId) {
  const fills = _state.writFills[String(gameDay)];
  return Array.isArray(fills?.commissions) && fills.commissions.includes(commId);
}

/**
 * Find unequipped player-crafted items in `playerEntity.items` matching an NPC commission's recipe.
 * @param {{ recipeId: string }} comm
 * @param {any} playerEntity
 */
export function findCommissionPackPieces(comm, playerEntity) {
  const items = Array.isArray(playerEntity?.items) ? playerEntity.items : [];
  if (!comm?.recipeId) return [];
  const r = recipeById(comm.recipeId);
  return items.filter((it) => {
    if (!it || it.equipSlot != null || it.questItem || it.isQuestItem || isLocked(it) || it.boundConjured || (it.timeForItemToDisappear > 0)) return false;
    if (it.recipe === comm.recipeId) return true;
    // Offline single-player design: accept any matching item regardless of provenance/origin.
    if (r && Number.isInteger(r.templateIndex) && it.templateIndex === r.templateIndex) {
      if (r.metal != null && Number.isInteger(r.material)) {
        const mat = Number.isInteger(it.nativeMaterialValue)
          ? it.nativeMaterialValue
          : (Number.isInteger(it.material) ? it.material : 0);
        return mat === r.material;
      }
      return true;
    }
    return false;
  });
}

/**
 * Generate the 3 deterministic daily NPC Commissions for a region (Tamriel-wide, all 71 regions).
 * @param {number} region
 * @param {number} gameDay
 * @param {{ maps?: any, tracks?: Record<string, any>, playerEntity?: any, worldMinutes?: number }} [opts]
 */
export function offlineRegionCommissions(region, gameDay, opts = {}) {
  const { maps = null, tracks = {}, playerEntity = null, worldMinutes = (gameDay - 1) * 1440 } = opts;
  if (!Number.isInteger(region) || region < 0 || region >= OFFLINE_REGION_COUNT) {
    return { commissions: [], today: { filled: 0, max: OFFLINE_COMMISSIONS_PER_DAY } };
  }
  syncOfflineChaptersChar(playerEntity);
  advanceOfflineChaptersTo(worldMinutes, { maps, playerEntity });
  ensureRegionChapterRecords(region, worldMinutes, maps);

  const chapterFactions = discoverRegionChapters(region, maps);
  const openFactions = chapterFactions.filter((f) => !_state.chapters[`${f}|${region}`]?.shut);
  const riskMult = offlineRiskMultiplier(region);

  let maxCraftRank = 0;
  if (tracks && typeof tracks === 'object') {
    const vals = tracks instanceof Map ? tracks.values() : Object.values(tracks);
    for (const t of vals) {
      const r = Number(t?.rank ?? 0);
      if (Number.isFinite(r) && r > maxCraftRank) maxCraftRank = r;
    }
  }
  const rankCap = Math.max(20, maxCraftRank + 10);
  let pool = COMMISSION_RECIPE_POOL.filter((r) => (Number(r.rank) || 0) <= rankCap);
  if (pool.length < OFFLINE_COMMISSIONS_PER_DAY) pool = [...COMMISSION_RECIPE_POOL];

  const pickedIds = new Set();
  const picks = [];
  for (let slot = 0; slot < OFFLINE_COMMISSIONS_PER_DAY && picks.length < pool.length; slot++) {
    let h = commHash(`comm:${gameDay}:${region}:${slot}`);
    let idx = h % pool.length;
    let tries = 0;
    while (pickedIds.has(pool[idx].id) && tries < pool.length) {
      idx = (idx + 1) % pool.length;
      tries++;
    }
    const r = pool[idx];
    pickedIds.add(r.id);
    picks.push({ slot, recipe: r });
  }

  const fills = getDayFills(gameDay);
  const filledSet = new Set(fills.commissions ?? []);
  const commissions = picks.map(({ slot, recipe: r }) => {
    const seed = commHash(`comm-npc:${gameDay}:${region}:${slot}`);
    const faction = openFactions.length ? openFactions[seed % openFactions.length] : null;
    const tier = Math.max(1, Number(r.tier) || 1);
    const rank = Math.max(0, Number(r.rank) || 0);
    const gold = Math.max(50, Math.round((80 + tier * 65 + rank * 2) * riskMult));
    const xp = Math.max(40, tier * 60);
    const renown = Math.max(10, tier * 12);
    const id = `comm:${gameDay}:${region}:${slot}`;
    const heldCount = playerEntity ? findCommissionPackPieces({ recipeId: r.id }, playerEntity).length : 0;
    return {
      id,
      slot,
      region,
      gameDay,
      patronName: chapterCandidateName(offlineSeasonOfWeek(offlineEffectiveWeek(worldMinutes)), faction ?? 40, region, slot),
      faction,
      guildName: faction != null ? hallPosterName(faction) ?? null : null,
      recipeId: r.id,
      recipeName: r.name,
      profession: r.profession,
      tier,
      gold,
      xp,
      renown,
      merit: faction != null ? OFFLINE_COMMISSION_MERIT : 0,
      filled: filledSet.has(id),
      heldCount,
    };
  });

  return {
    commissions,
    today: { filled: (fills.commissions ?? []).length, max: OFFLINE_COMMISSIONS_PER_DAY },
  };
}

/**
 * Deliver a player-crafted item to fulfill an offline NPC commission for gold, XP, Renown, Rep, and Merit.
 * @param {string} commId
 * @param {string|null} provenance
 * @param {{ region?: number, worldMinutes?: number, maps?: any, playerEntity?: any, tracks?: Record<string, any>, grantTrackXp?: ((prof: string, xp: number) => any)|null, onRenown?: ((pts: number) => any)|null }} opts
 */
export function deliverOfflineCommission(commId, provenance = null, opts = {}) {
  const { region, worldMinutes = 0, maps = null, playerEntity = null, tracks = {}, grantTrackXp = null, onRenown = null } = opts;
  if (!isOfflineChaptersActive()) return { ok: false, error: 'chapters-closed' };
  if (!playerEntity || !Array.isArray(playerEntity.items)) return { ok: false, error: 'no-piece' };

  const gameDay = offlineGameDay(worldMinutes);
  const week = offlineEffectiveWeek(worldMinutes);
  const board = offlineRegionCommissions(region, gameDay, { maps, tracks, playerEntity, worldMinutes });
  const comm = board.commissions.find((c) => c.id === commId);
  if (!comm) return { ok: false, error: 'commission-gone' };
  if (comm.filled || isOfflineCommissionFilled(gameDay, commId)) return { ok: false, error: 'commission-filled' };
  if (board.today.filled >= OFFLINE_COMMISSIONS_PER_DAY) return { ok: false, error: 'commission-cap' };

  const matches = findCommissionPackPieces(comm, playerEntity);
  const piece = provenance ? matches.find((it) => it.provenance === provenance) : matches[0];
  if (!piece) return { ok: false, error: 'no-piece' };

  const idx = playerEntity.items.indexOf(piece);
  if (idx < 0) return { ok: false, error: 'no-piece' };
  if (piece.isStackable && (Number(piece.stackCount) || 1) > 1) {
    piece.stackCount = Number(piece.stackCount) - 1;
  } else {
    playerEntity.items.splice(idx, 1);
  }

  addGold(playerEntity, comm.gold);
  if (typeof grantTrackXp === 'function') grantTrackXp(comm.profession, comm.xp);
  if (typeof onRenown === 'function') onRenown(comm.renown);

  let repDelta = 0;
  let meritEarned = 0;
  if (comm.faction != null && isRollFaction(comm.faction)) {
    repDelta = HALL_WRIT_REP;
    ensureFactionRep(playerEntity);
    if (playerEntity.factionRep?.factions instanceof Map) {
      changeReputation(playerEntity.factionRep, comm.faction, repDelta, true);
    }
    const members = new Set(playerGuildFactions(playerEntity));
    const chap = _state.chapters[`${comm.faction}|${region}`];
    if (members.has(comm.faction) && !chap?.shut) {
      const fKey = String(comm.faction);
      const cur = _state.merit[fKey];
      if (!cur || cur.week !== week) {
        meritEarned = Math.min(OFFLINE_COMMISSION_MERIT, MERIT_CAP_WEEK);
        _state.merit[fKey] = { week, region, earned: meritEarned };
      } else if (cur.region === region) {
        const room = Math.max(0, MERIT_CAP_WEEK - cur.earned);
        meritEarned = Math.min(OFFLINE_COMMISSION_MERIT, room);
        cur.earned += meritEarned;
      }
    }
  }

  pruneOldFills(gameDay);
  const fills = getDayFills(gameDay);
  fills.commissions ??= [];
  if (!fills.commissions.includes(commId)) fills.commissions.push(commId);
  saveToStorage();

  return {
    ok: true,
    comm,
    gold: comm.gold,
    xp: comm.xp,
    profession: comm.profession,
    renown: comm.renown,
    merit: meritEarned,
    repFaction: comm.faction,
    repDelta,
    today: { filled: fills.commissions.length, max: OFFLINE_COMMISSIONS_PER_DAY },
  };
}

/**
 * Tamriel-wide overview of all tracked chapters, player seats, patronages, stipends, and heraldry.
 * @param {number} worldMinutes
 * @param {any} playerEntity
 * @param {readonly string[]|null} [regionNames]
 */
export function getOfflineMyChaptersOverview(worldMinutes = 0, playerEntity = null, regionNames = null) {
  syncOfflineChaptersChar(playerEntity);
  advanceOfflineChaptersTo(worldMinutes, { playerEntity });
  const gameDay = offlineGameDay(worldMinutes);
  const week = offlineEffectiveWeek(worldMinutes);
  const season = offlineSeasonOfWeek(week);
  const members = new Set(playerGuildFactions(playerEntity));

  let seatedCount = 0;
  let patronCount = 0;
  let memberCount = 0;
  const rows = [];

  for (const [key, ch] of Object.entries(_state.chapters)) {
    const band = chapterBandOf(ch.strength);
    const isMember = members.has(ch.faction);
    const isHighMaster = ch.playerSeat === 'master' && ch.strength >= 90;
    const meritRow = _state.merit[String(ch.faction)];
    const merit = meritRow && meritRow.week === week && meritRow.region === ch.region ? meritRow.earned : 0;
    const weeklyStipendGold = ch.playerSeat && !ch.shut ? offlineSeatStipendGold(ch.playerSeat, ch.strength) : 0;

    if (ch.playerSeat) seatedCount++;
    if (ch.patron) patronCount++;
    if (isMember) memberCount++;

    rows.push({
      key,
      faction: ch.faction,
      guildName: hallPosterName(ch.faction) ?? `Faction ${ch.faction}`,
      region: ch.region,
      regionName: regionNames?.[ch.region] ?? `Region ${ch.region}`,
      strength: ch.strength,
      band: band.name,
      event: ch.event,
      doctrine: ch.doctrine ?? null,
      shut: !!ch.shut,
      playerSeat: ch.playerSeat ?? null,
      isHighMaster,
      patron: !!ch.patron,
      isMember,
      merit,
      meritMax: MERIT_CAP_WEEK,
      weeklyStipendGold,
    });
  }

  const seatWeight = (s) => (s === 'master' ? 2 : s === 'officer' ? 1 : 0);
  rows.sort((a, b) => {
    const sd = seatWeight(b.playerSeat) - seatWeight(a.playerSeat);
    if (sd) return sd;
    if (a.patron !== b.patron) return a.patron ? -1 : 1;
    if (a.isMember !== b.isMember) return a.isMember ? -1 : 1;
    if (b.strength !== a.strength) return b.strength - a.strength;
    return a.region - b.region;
  });

  return {
    week,
    season,
    gameDay,
    pendingStipendGold: Math.max(0, Math.floor(Number(_state.pendingStipendGold) || 0)),
    heraldry: { ..._state.heraldry },
    heraldrySummary: heraldryText(_state.heraldry),
    totalChapters: rows.length,
    seatedCount,
    patronCount,
    memberCount,
    rows,
  };
}

/**
 * Create an offline Notice Board book implementing the full `noticeWindow.js` `deps.book` contract.
 */
export function createOfflineNoticeBook() {
  return {
    get open() {
      return isOfflineChaptersActive();
    },
    heartbeatPart() {
      return {
        due: () => false,
        soon: () => false,
        body: () => undefined,
        take: () => {},
      };
    },
    async modRemoveAnywhere() {
      return { ok: false, text: 'Online only.' };
    },
    seenAt(mapId) {
      return _state.seenBoardAt[String(mapId)] ?? 0;
    },
    markSeen(mapId) {
      _state.seenBoardAt[String(mapId)] = Math.floor(Date.now() / 1000);
      saveToStorage();
    },
    async read(mapId) {
      return {
        board: { mapId, notes: [], count: 0 },
        stale: false,
        error: null,
      };
    },
    cached(mapId) {
      return { mapId, notes: [], count: 0 };
    },
    unseen() {
      return 0;
    },
    draft(mapId) {
      const k = String(mapId);
      if (!_drafts.has(k)) _drafts.set(k, { subject: '', body: '', days: 3, button: '' });
      return _drafts.get(k);
    },
    noticeDraft() {
      return _noticeDraft;
    },
  };
}
