// @ts-check
// ═══════════════════════════════════════════════════════════════════
// OFFLINE PROFESSIONS SYSTEM (Daggerfall Forever)
//
// Enables harvesting gathering nodes (mining, logging, herbalism,
// hunting, fishing) and crafting professions in single-player offline mode.
// ═══════════════════════════════════════════════════════════════════

import { FORK_FLAGS } from '../config/forkFlags.js';
import { getPref } from './uiPrefs.js';
import { appStorage } from './appStorage.js';
import { characterIdOf } from './characterId.js';
import { registerModSaveData } from './modSaveData.js';
import { createProfBook } from '../net/profBook.js';
import { createLocalProfDoor } from './professions/localProfDoor.js';
import { rankOfXp, trackOf } from '../net/professionLaw.js';

export const OFFLINE_PROFESSIONS_VENDOR = 'professions';
export const OFFLINE_PROF_STORAGE_PREFIX = 'prof1.offline.';

let _activeRecord = null;
let _activeCharId = null;
let _activePlayerEntity = null;
let _activeProfBook = null;

/**
 * Whether offline professions are active.
 */
export function isOfflineProfessionsActive() {
  return !!FORK_FLAGS.ENABLE_OFFLINE_PROFESSIONS && getPref('offlineProfessions') !== false;
}

/**
 * Create a fresh default professions record.
 */
export function createNewRecord() {
  return {
    tracks: {},
    stores: {},
    carried: {},
    made: { crafts: [], works: [], brews: [] },
    brewCounts: {},
    harvestedNodes: { day: 0, keys: [] },
    hunt: { hides: 0, high: 0 },
    hauls: 0,
  };
}

/**
 * Sanitize an imported or loaded professions record.
 * @param {any} data
 */
export function sanitizeRecord(data) {
  if (!data || typeof data !== 'object') return createNewRecord();
  return {
    tracks: data.tracks && typeof data.tracks === 'object' ? data.tracks : {},
    stores: data.stores && typeof data.stores === 'object' ? data.stores : {},
    carried: data.carried && typeof data.carried === 'object' ? data.carried : {},
    made: {
      crafts: Array.isArray(data.made?.crafts) ? data.made.crafts : [],
      works: Array.isArray(data.made?.works) ? data.made.works : [],
      brews: Array.isArray(data.made?.brews) ? data.made.brews : [],
    },
    brewCounts:
      data.brewCounts && typeof data.brewCounts === 'object' ? { ...data.brewCounts } : {},
    harvestedNodes: {
      day: Number.isSafeInteger(data.harvestedNodes?.day) ? data.harvestedNodes.day : 0,
      keys: Array.isArray(data.harvestedNodes?.keys) ? data.harvestedNodes.keys : [],
    },
    hunt: {
      hides: Number.isSafeInteger(data.hunt?.hides) ? data.hunt.hides : 0,
      high: Number.isSafeInteger(data.hunt?.high) ? data.hunt.high : 0,
    },
    hauls: Number.isSafeInteger(data.hauls) ? data.hauls : 0,
  };
}

/**
 * Load offline record for character from appStorage.
 * @param {string|null} charId
 */
export function loadOfflineRecord(charId) {
  if (!charId) return createNewRecord();
  try {
    const raw = appStorage()?.getItem(`${OFFLINE_PROF_STORAGE_PREFIX}${charId}`);
    if (raw) {
      const data = JSON.parse(raw);
      if (data && typeof data === 'object') {
        return sanitizeRecord(data);
      }
    }
  } catch {
    /* appStorage fallback */
  }
  return createNewRecord();
}

/**
 * Save offline record for character to appStorage.
 * @param {string|null} charId
 * @param {any} record
 */
export function saveOfflineRecord(charId, record) {
  if (!record) return;
  _activeRecord = record;
  if (!charId) return;
  try {
    appStorage()?.setItem(`${OFFLINE_PROF_STORAGE_PREFIX}${charId}`, JSON.stringify(record));
  } catch {
    /* appStorage fallback */
  }
}

/** Set active offline record in memory. */
export function setActiveOfflineRecord(record) {
  _activeRecord = record;
}

/**
 * Get current active record.
 */
export function getActiveOfflineRecord() {
  return _activeRecord;
}

/**
 * Grant Provisioning/Alchemy XP in offline mode (used by Skyrim alchemy mixing and Inspect).
 * @param {number} amount
 */
export function grantOfflineAlchemyXp(amount) {
  if (!isOfflineProfessionsActive() || !(amount > 0)) return 0;
  if (!_activeRecord) _activeRecord = loadOfflineRecord(_activeCharId);
  const rec = _activeRecord;
  rec.tracks ??= {};
  const t = (rec.tracks.provisioning ??= { profession: 'provisioning', xp: 0, rank: 0, specs: { 50: null, 100: null } });
  t.xp = Math.max(0, (t.xp | 0) + Math.round(amount));
  t.rank = rankOfXp(t.xp);
  if (_activeCharId) saveOfflineRecord(_activeCharId, rec);
  _activeProfBook?.refresh?.({ force: true })?.catch(() => {});
  return t.rank;
}

/**
 * Grant Herbalism XP in offline mode (used by reagent Inspect and Skyrim alchemy mixing).
 * @param {number} amount
 */
export function grantOfflineHerbalismXp(amount) {
  if (!isOfflineProfessionsActive() || !(amount > 0)) return 0;
  if (!_activeRecord) _activeRecord = loadOfflineRecord(_activeCharId);
  const rec = _activeRecord;
  rec.tracks ??= {};
  const t = (rec.tracks.herbalism ??= { profession: 'herbalism', xp: 0, rank: 0, specs: { 50: null, 100: null } });
  t.xp = Math.max(0, (t.xp | 0) + Math.round(amount));
  t.rank = rankOfXp(t.xp);
  if (_activeCharId) saveOfflineRecord(_activeCharId, rec);
  _activeProfBook?.refresh?.({ force: true })?.catch(() => {});
  return t.rank;
}

export function grantOfflineTrackXp(profession, amount) {
  if (!isOfflineProfessionsActive() || !(amount > 0) || !profession) return 0;
  const prof = trackOf(profession);
  if (!prof) return 0;
  if (!_activeRecord) _activeRecord = loadOfflineRecord(_activeCharId);
  const rec = _activeRecord;
  rec.tracks ??= {};
  const t = (rec.tracks[prof] ??= { profession: prof, xp: 0, rank: 0, specs: { 50: null, 100: null } });
  t.xp = Math.max(0, (t.xp | 0) + Math.round(amount));
  t.rank = rankOfXp(t.xp);
  if (_activeCharId) saveOfflineRecord(_activeCharId, rec);
  _activeProfBook?.refresh?.({ force: true })?.catch(() => {});
  return t.rank;
}

export function creditOfflineStore(material, qty, origin = 'bought') {
  if (!material || typeof material !== 'string') return { ok: false, error: 'bad-material' };
  const n = Math.trunc(Number(qty) || 0);
  if (n < 1) return { ok: false, error: 'bad-qty' };
  if (!_activeRecord) _activeRecord = loadOfflineRecord(_activeCharId);
  const rec = _activeRecord;
  rec.stores ??= {};
  const s = rec.stores[material] ?? { material, own: 0, bought: 0 };
  s[origin] = (s[origin] | 0) + n;
  rec.stores[material] = s;
  if (_activeCharId) saveOfflineRecord(_activeCharId, rec);
  _activeProfBook?.applyStore?.(s);
  _activeProfBook?.refresh?.({ force: true })?.catch?.(() => {});
  return { ok: true, data: { store: s } };
}

/**
 * Set an offline profession track rank directly (`0..100`) for QA/console testing.
 * @param {'provisioning'|'herbalism'} trackKey
 * @param {number} rank
 */
export function setOfflineProfessionRank(trackKey, rank) {
  if (trackKey !== 'provisioning' && trackKey !== 'herbalism') return null;
  if (!_activeRecord) _activeRecord = loadOfflineRecord(_activeCharId);
  const rec = _activeRecord;
  rec.tracks ??= {};
  const r = Math.max(0, Math.min(100, Math.trunc(Number(rank) || 0)));
  const t = (rec.tracks[trackKey] ??= { profession: trackKey, xp: 0, rank: 0, specs: { 50: null, 100: null } });
  t.xp = r * r * 10;
  t.rank = r;
  if (_activeCharId) saveOfflineRecord(_activeCharId, rec);
  _activeProfBook?.refresh?.({ force: true })?.catch(() => {});
  return r;
}

/**
 * Record brewed bottle counts for offline crafting writs (classic or Skyrim Alchemy).
 * @param {string} potionId
 * @param {number} [count]
 */
export function recordOfflineBrewCount(potionId, count = 1) {
  if (!potionId || typeof potionId !== 'string') return 0;
  const n = Math.max(1, Math.trunc(Number(count) || 1));
  if (!_activeRecord) _activeRecord = loadOfflineRecord(_activeCharId);
  _activeRecord.brewCounts ??= {};
  _activeRecord.brewCounts[potionId] = Math.max(0, (_activeRecord.brewCounts[potionId] | 0) + n);
  if (_activeCharId) saveOfflineRecord(_activeCharId, _activeRecord);
  return _activeRecord.brewCounts[potionId];
}

/**
 * Create a ProfBook for offline play.
 * @param {{
 *   playerEntity: any,
 *   carry?: any,
 *   maps?: any,
 *   now?: () => number,
 *   nowMinutes?: () => number,
 *   saveSoon?: { changed: () => void }
 * }} o
 */
export function createOfflineProfBook({
  playerEntity,
  carry = null,
  maps = null,
  now = () => Date.now(),
  nowMinutes = () => 0,
  saveSoon = null,
}) {
  const charId = characterIdOf(playerEntity);
  _activePlayerEntity = playerEntity;
  _activeCharId = charId;
  _activeRecord = loadOfflineRecord(charId);

  const door = createLocalProfDoor(playerEntity, {
    getRecord: () => {
      if (!_activeRecord) _activeRecord = loadOfflineRecord(_activeCharId);
      return _activeRecord;
    },
    saveRecord: (r) => {
      _activeRecord = r;
      if (_activeCharId) saveOfflineRecord(_activeCharId, r);
    },
    maps,
    nowMinutes,
    saveSoon,
  });

  const book = createProfBook({
    door,
    storage: appStorage(),
    character: () => characterIdOf(playerEntity),
    now,
    carry,
    turnMs: 0,
    offlineAnyGoods: true,
  });

  _activeProfBook = book;
  // Eagerly hydrate state so profBook.state.open is true before the player opens a Notice Board.
  book.refresh?.({ force: true })?.catch?.(() => {});
  return book;
}

// Register with DFU save manager
registerModSaveData(OFFLINE_PROFESSIONS_VENDOR, {
  newSaveData: () => createNewRecord(),
  getSaveData: () => {
    if (_activeRecord) return JSON.parse(JSON.stringify(_activeRecord));
    return createNewRecord();
  },
  restoreSaveData: (data) => {
    const charId = characterIdOf(_activePlayerEntity);
    if (charId) _activeCharId = charId;
    _activeRecord = sanitizeRecord(data);
    if (_activeCharId) {
      saveOfflineRecord(_activeCharId, _activeRecord);
    }
    _activeProfBook?.forgetWrits?.();
    _activeProfBook?.refresh?.({ force: true })?.catch(() => {});
  },
  newGame: () => {
    const charId = characterIdOf(_activePlayerEntity);
    if (charId) _activeCharId = charId;
    _activeRecord = createNewRecord();
    if (_activeCharId) {
      saveOfflineRecord(_activeCharId, _activeRecord);
    }
    _activeProfBook?.forgetWrits?.();
    _activeProfBook?.refresh?.({ force: true })?.catch(() => {});
  },
});

/** Tests only reset seam. */
export function _resetOfflineProfessionsForTests() {
  _activeRecord = null;
  _activeCharId = null;
  _activePlayerEntity = null;
  _activeProfBook = null;
}
