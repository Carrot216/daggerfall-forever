// @ts-check
import '../modsOff.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const _store = new Map();
globalThis.localStorage = {
  getItem: (k) => (_store.has(k) ? _store.get(k) : null),
  setItem: (k, v) => { _store.set(k, String(v)); },
  removeItem: (k) => { _store.delete(k); },
  clear: () => _store.clear(),
  key: (i) => [..._store.keys()][i] ?? null,
  get length() { return _store.size; },
};

const { FEATURES, checkFeature } = await import('../../src/systems/features.js');
const { whereIs } = await import('../../src/ui/settings/settingsMap.js');
const { setPref, _resetForTests } = await import('../../src/systems/uiPrefs.js');
const { modSaveRecords, restoreModSaveRecords } = await import('../../src/systems/modSaveData.js');
const { MOBILE_TYPES } = await import('../../src/characters/mobile/mobileTypes.js');
const R = await import('../../src/systems/revenant/revenant.js');

const makePlayer = (id = 'char-mode') => ({
  isPlayer: true,
  name: 'Ayla Stormwind',
  characterId: id,
  items: [],
  stats: { strength: 50, intelligence: 50, willpower: 50, agility: 50, endurance: 50, personality: 50, speed: 50, luck: 50 },
  skills: new Array(35).fill(30),
  level: 5,
  career: {},
  activeEffects: [],
  health: 100,
  maxHealth: 100,
  magicka: 0,
  maxMagicka: 100,
  armorValues: new Array(7).fill(100),
});
const makeFoe = () => ({ mobileType: MOBILE_TYPES.Orc, level: 6, health: 60, maxHealth: 60, team: 'Orcs', champion: 'mighty', unquiet: true });

function fresh() {
  _resetForTests();
  setPref('lootRarity', true);
  R._resetRevenantForTests();
  _store.clear();
}

test('feat:revenant-mode is registered in Gameplay > Character & survival and passes checkFeature', () => {
  const entry = FEATURES.find((f) => f.id === 'revenant-mode');
  assert.ok(entry, 'revenant-mode feature must exist');
  assert.deepEqual(checkFeature(entry), []);
  assert.equal(entry.control.initial, 'per-save');
  const loc = whereIs('feat:revenant-mode');
  assert.ok(loc);
  assert.equal(loc.tab.id, 'gameplay');
  assert.equal(loc.section.id, 'character');
});

test('per-save (default): does not mirror to appStorage and reloading an earlier save rolls back the revenant', () => {
  fresh();
  assert.equal(R.revenantMode(), 'per-save');
  const me = makePlayer('char-persave');
  const beforeDeathSave = modSaveRecords()[R.REVENANT_SAVE];

  const r = R.revenantDeed(me, makeFoe(), 'slew', { now: 100, rolls: () => 0 });
  assert.ok(r);
  assert.equal(_store.has(`${R.REVENANT_STORE_PREFIX}char-persave`), false, 'per-save must never write to appStorage');
  assert.equal(R.revenantsFor(me).length, 1);

  // Project Legacy killerOf still finds the killer in memory without touching localStorage
  const killer = R.killerOf('char-persave', 100);
  assert.ok(killer && killer.id === r.id);

  // Reloading pre-death save erases the post-death revenant cleanly
  restoreModSaveRecords({ [R.REVENANT_SAVE]: beforeDeathSave });
  assert.equal(R.revenantsFor(me).length, 0);

  // inheritRevenant works in per-save mode without writing localStorage
  const heir = makePlayer('char-heir');
  assert.equal(R.inheritRevenant(heir, killer, { now: 200 }), true);
  assert.equal(_store.has(`${R.REVENANT_STORE_PREFIX}char-heir`), false);
  assert.equal(R.revenantsFor(heir).length, 1);
});

test('cross-save: mirrors to appStorage and survives reloading an earlier save', () => {
  fresh();
  setPref('revenantMode', 'cross-save');
  const me = makePlayer('char-cross');
  const beforeDeathSave = modSaveRecords()[R.REVENANT_SAVE];

  const r = R.revenantDeed(me, makeFoe(), 'slew', { now: 100, rolls: () => 0 });
  assert.ok(r);
  assert.equal(_store.has(`${R.REVENANT_STORE_PREFIX}char-cross`), true);

  restoreModSaveRecords({ [R.REVENANT_SAVE]: beforeDeathSave });
  assert.equal(R.revenantsFor(me).length, 1);
});

test('off: disables revenants even when lootRarity is true', () => {
  fresh();
  setPref('revenantMode', 'off');
  const me = makePlayer('char-off');
  assert.equal(R.revenantOn(), false);
  assert.equal(R.revenantCandidate(makeFoe()), false);
  assert.equal(R.revenantDeed(me, makeFoe(), 'slew', { now: 100, rolls: () => 0 }), null);
});
