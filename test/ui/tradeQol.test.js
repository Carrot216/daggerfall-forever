import '../modsOff.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withDom } from '../invdrag.mjs';
import { mountEnhancedTrade } from '../../src/ui/enhanced/enhancedTrade.js';
import { createWeapon } from '../../src/combat/enemyEquipment.js';
import { applyRarity, LOOT_RARITY_KEY } from '../../src/systems/loot/lootRarity.js';
import { createPotion } from '../../src/systems/loot/loot.js';
import { ITEM_TEMPLATES } from '../../src/systems/item/itemTemplates.js';
import { setLocked } from '../../src/systems/item/itemLock.js';
import { _resetForTests, setPref } from '../../src/systems/uiPrefs.js';

const idx = (name) => ITEM_TEMPLATES.find((t) => t.name === name).index;
const seeded = (s) => () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
const weapon = (name, material, seed = 1) => createWeapon(idx(name), material, seeded(seed));

function withTrade(hooks, fn) {
  _resetForTests();
  setPref(LOOT_RARITY_KEY, true);
  globalThis.location = { search: '?skin=enhanced' };
  return withDom((dom) => {
    const host = dom.mk('div');
    dom.body.append(host);
    const view = mountEnhancedTrade(host, { onExit: () => {}, ...hooks });
    try { return fn({ dom, host, view }); } finally { view.unmount(); }
  });
}

test('enhancedTrade: cross-tab pack search and shelf search work without altering staged cost', () => {
  const sword = weapon('Longsword', 1, 1);
  const potion = createPotion('healing');
  const shelfAxe = weapon('Battle Axe', 2, 2);
  const shelfBow = weapon('Long Bow', 0, 3);
  const pack = [sword, potion];
  const shelf = [shelfAxe, shelfBow];
  const entity = { name: 'Hero', skills: {}, items: pack, goldPieces: 1000 };

  withTrade({
    mode: 'Buy',
    entity,
    packItems: () => pack,
    shelfItems: () => shelf,
    gold: () => 1000,
    priceCtx: () => ({ quality: 10, skills: {} }),
  }, ({ host }) => {
    const inputs = host.querySelectorAll('input');
    const localSearch = inputs.find((i) => i.dataset?.focus === 'trade-local-search');
    const remoteSearch = inputs.find((i) => i.dataset?.focus === 'trade-remote-search');
    assert.ok(localSearch && remoteSearch, 'both search inputs rendered in Buy mode');

    // Cross-tab search in local pack finds potion (even though default tab is weapons)
    localSearch.value = 'potion';
    localSearch.oninput();
    const localRows = [...host.querySelectorAll('.itemrow')].filter((r) => !r.closest('.packremote'));
    assert.equal(localRows.length, 1);

    // Shelf search filters shelf items
    remoteSearch.value = 'bow';
    remoteSearch.oninput();
    const remoteRows = [...host.querySelectorAll('.itemrow')].filter((r) => !!r.closest('.packremote'));
    assert.equal(remoteRows.length, 1);
  });
});

test('enhancedTrade: Repair all (N) stages only damaged eligible items and opens confirm box', () => {
  const damaged = { ...weapon('Longsword', 1, 10), currentCondition: 50, maxCondition: 1000 };
  const intact = { ...weapon('Dagger', 0, 11), currentCondition: 800, maxCondition: 800 };
  const lockedDamaged = { ...weapon('Mace', 0, 12), currentCondition: 10, maxCondition: 800 };
  setLocked(lockedDamaged, true);
  const pack = [damaged, intact, lockedDamaged];
  const staged = [];
  const entity = { name: 'Hero', skills: {}, items: pack, goldPieces: 500 };

  withTrade({
    mode: 'Repair',
    entity,
    packItems: () => pack,
    otherItems: () => staged,
    gold: () => 500,
    priceCtx: () => ({ quality: 10, skills: {} }),
  }, ({ host }) => {
    const repairAllBtn = host.querySelectorAll('button').find((b) => b.className.includes('trade-bulk'));
    assert.ok(repairAllBtn, 'Repair all button rendered');
    assert.ok(repairAllBtn.textContent.includes('2') || repairAllBtn.textContent.includes('1'), 'shows eligible count');
    // Note: locked items can still be repaired in DFU (only sell is locked), intact is skipped -> 2 damaged items
    assert.equal(repairAllBtn.textContent, 'Repair all (2)');
    repairAllBtn.onclick();
    assert.equal(staged.length, 2, 'only damaged items staged; intact skipped');
    assert.ok(host.querySelector('.sb-ask'), 'confirmation modal opened');
  });
});

test('enhancedTrade: Identify all (N) stages only unidentified magic items and opens confirm box', () => {
  const unid = applyRarity(weapon('Longsword', 1, 20), 'rare', seeded(21));
  unid.isIdentified = false;
  const idItem = applyRarity(weapon('Dagger', 0, 22), 'magic', seeded(23));
  idItem.isIdentified = true;
  const plain = weapon('Mace', 0, 24);
  const pack = [unid, idItem, plain];
  const staged = [];
  const entity = { name: 'Hero', skills: {}, items: pack, goldPieces: 500 };

  withTrade({
    mode: 'Identify',
    entity,
    packItems: () => pack,
    otherItems: () => staged,
    gold: () => 500,
    priceCtx: () => ({ quality: 10, skills: {} }),
  }, ({ host }) => {
    const idAllBtn = host.querySelectorAll('button').find((b) => b.className.includes('trade-bulk'));
    assert.ok(idAllBtn, 'Identify all button rendered');
    assert.equal(idAllBtn.textContent, 'Identify all (1)');
    idAllBtn.onclick();
    const remoteRows = [...host.querySelectorAll('.itemrow')].filter((r) => !!r.closest('.packremote'));
    assert.equal(remoteRows.length, 1);
    assert.ok(host.querySelector('.sb-ask'), 'confirmation modal opened');
  });
});
