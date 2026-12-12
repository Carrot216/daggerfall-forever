import '../modsOff.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { itemSearchHaystack, itemMatchesQuery, filterPackItems } from '../../src/systems/item/itemSearch.js';
import { createWeapon } from '../../src/combat/enemyEquipment.js';
import { applyRarity, LOOT_RARITY_KEY } from '../../src/systems/loot/lootRarity.js';
import { createPotion } from '../../src/systems/loot/loot.js';
import { setItemFields, ITEM_TEMPLATES } from '../../src/systems/item/itemTemplates.js';

import { setJunk } from '../../src/systems/item/itemJunk.js';
import { setLocked } from '../../src/systems/item/itemLock.js';
import { _resetForTests, setPref } from '../../src/systems/uiPrefs.js';

const idx = (name) => ITEM_TEMPLATES.find((t) => t.name === name).index;
const seeded = (s) => () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
const weapon = (name, material, seed = 1) => createWeapon(idx(name), material, seeded(seed));

test('itemSearch: multi-token AND search matches name, visible material, rarity, and status tags', () => {
  _resetForTests();
  setPref(LOOT_RARITY_KEY, true);

  const daedric = applyRarity(weapon('Longsword', 9, 1), 'rare', seeded(2));
  setJunk(daedric, true);
  const iron = weapon('Dagger', 0, 3);
  setLocked(iron, true);
  const broken = { ...weapon('Mace', 1, 4), currentCondition: 0 };
  const questSword = { ...weapon('Claymore', 0, 5), questItem: true };

  assert.equal(itemMatchesQuery(daedric, 'daedric longsword'), true);
  assert.equal(itemMatchesQuery(daedric, 'rare magic'), true);
  assert.equal(itemMatchesQuery(daedric, 'junk'), true);
  assert.equal(itemMatchesQuery(daedric, 'daedric iron'), false);

  assert.equal(itemMatchesQuery(iron, 'locked dagger'), true);
  assert.equal(itemMatchesQuery(broken, 'broken steel'), true);
  assert.equal(itemMatchesQuery(questSword, 'quest claymore'), true);
  assert.equal(itemMatchesQuery(iron, '   '), true);
});

test('itemSearch: anti-spoiler guard hides unidentified enchantment powers and material', () => {
  _resetForTests();
  setPref(LOOT_RARITY_KEY, true);

  const base = weapon('Longsword', 9, 1);
  const unid = applyRarity({ ...base }, 'rare', seeded(2));
  unid.isIdentified = false;
  const hay = itemSearchHaystack(unid);
  assert.ok(hay.includes('unidentified'), 'unidentified tag is searchable');
  assert.equal(itemMatchesQuery(unid, 'unidentified'), true);

  // Identified magic item exposes its powers and material
  const idItem = applyRarity({ ...base }, 'rare', seeded(2));
  idItem.isIdentified = true;
  assert.equal(itemMatchesQuery(idItem, 'daedric'), true);
});

test('itemSearch: alchemy bottles and weapon coatings are searchable', () => {
  const alchBottle = setItemFields({
    ...createPotion('healing'),
    alch: {
      kind: 'potion',
      name: 'Elixir of Vigor',
      effects: [{ id: 'restore_health', mag: 15, dur: 0 }],
    },
  });
  assert.equal(itemMatchesQuery(alchBottle, 'vigor potion'), true);
  assert.equal(itemMatchesQuery(alchBottle, 'health'), true);

  const coated = {
    ...weapon('Dagger', 0, 7),
    alchPoison: {
      name: 'Viper Venom',
      remainingS: 45,
      effects: [{ id: 'damage_health', mag: 8, dur: 4 }],
    },
  };
  assert.equal(itemMatchesQuery(coated, 'viper coated'), true);
});

test('filterPackItems: combines query, rarity, and material filters', () => {
  _resetForTests();
  setPref(LOOT_RARITY_KEY, true);

  const a = applyRarity(weapon('Longsword', 1, 1), 'rare', seeded(10)); // Steel, rare
  const b = applyRarity(weapon('Dagger', 1, 2), 'magic', seeded(11)); // Steel, magic
  const c = applyRarity(weapon('Longsword', 0, 3), 'rare', seeded(12)); // Iron, rare

  const all = [a, b, c];
  assert.deepEqual(filterPackItems(all, { query: 'longsword', rarity: 'rare', material: 'Steel' }), [a]);
  assert.deepEqual(filterPackItems(all, { material: 'Steel' }), [a, b]);
  assert.deepEqual(filterPackItems(all, { rarity: 'rare' }), [a, c]);
  assert.deepEqual(filterPackItems(all, {}), all);
});
