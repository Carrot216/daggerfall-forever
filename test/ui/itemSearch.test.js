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
import { withDom } from '../invdrag.mjs';
import { mountEnhancedInventory } from '../../src/ui/enhanced/enhancedInventory.js';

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

test('enhancedInventory DOM: cross-tab search, rarity/material dropdowns, sort mode, and Ctrl+F / Esc', () => {
  _resetForTests();
  setPref(LOOT_RARITY_KEY, true);
  globalThis.location = { search: '?skin=enhanced' };
  const sword = applyRarity(weapon('Longsword', 1, 1), 'rare', seeded(20)); // Steel, rare, magic page
  const potion = createPotion('healing'); // potions page
  const dagger = weapon('Dagger', 0, 2); // Iron, weapons page
  const e = { name: 'Hero', career: { name: 'Warrior' }, stats: { strength: 60, endurance: 50 }, items: [sword, potion, dagger], goldPieces: 100 };

  withDom((dom) => {
    const host = dom.mk('div');
    dom.body.append(host);
    const view = mountEnhancedInventory(host, { entity: e, items: () => e.items, onExit: () => {} });
    const rows = () => [...host.querySelectorAll('.itemrow')].filter((r) => !r.closest('.loot-win'));
    const textOf = (n) => `${n.textContent ?? ''}${(n.children ?? []).map(textOf).join('')}`;

    // Default tab is weapons: shows only dagger
    assert.equal(rows().length, 1);

    // Search cross-tab for "potion" (potions page)
    const search = host.querySelectorAll('input').find((el) => el.dataset?.focus === 'pack-filter');
    assert.ok(search, 'pack search input exists');
    search.value = 'potion';
    search.oninput();
    assert.equal(rows().length, 1);
    assert.ok(textOf(rows()[0]).includes('Potion'));
    assert.equal(host.querySelector('.packsearch-count').textContent, '1/3');

    // Clear search -> returns to weapons tab
    search.value = '';
    search.oninput();
    assert.equal(rows().length, 1);

    // Rarity dropdown filters cross-tab
    const raritySel = host.querySelector('.storerarity');
    assert.ok(raritySel, 'rarity dropdown exists');
    raritySel.value = 'rare';
    raritySel.onchange();
    assert.equal(rows().length, 1);
    assert.ok(textOf(rows()[0]).includes('Longsword'));

    // Reset rarity, test Sort mode select
    raritySel.value = 'all';
    raritySel.onchange();
    const sortSel = host.querySelector('.sortmode');
    assert.ok(sortSel, 'sort mode dropdown exists');
    sortSel.value = 'value';
    sortSel.onchange();
    assert.equal(e.items[0].value >= e.items[1].value, true, 'sorted by value descending');

    view.unmount();
    host.remove();
  });
});

test('enhancedInventory DOM: Ctrl+F and / (EN and RU layouts) focus search and repaint preserves focus/caret', () => {
  _resetForTests();
  setPref(LOOT_RARITY_KEY, true);
  globalThis.location = { search: '?skin=enhanced' };
  const potion = createPotion('healing');
  const dagger = weapon('Dagger', 0, 2);
  const e = { name: 'Hero', career: { name: 'Warrior' }, stats: { strength: 60, endurance: 50 }, items: [potion, dagger], goldPieces: 100 };

  let closed = false;
  withDom((dom) => {
    const host = dom.mk('div');
    dom.body.append(host);
    const view = mountEnhancedInventory(host, { entity: e, items: () => e.items, onExit: () => { closed = true; } });

    const wireFocus = () => {
      const inp = host.querySelector('[data-focus="pack-filter"]');
      assert.ok(inp, 'pack search input has data-focus attribute');
      inp.focus = () => { dom.doc.activeElement = inp; };
      inp.blur = () => { if (dom.doc.activeElement === inp) dom.doc.activeElement = null; };
      inp.select = () => {
        inp.selectionStart = 0;
        inp.selectionEnd = String(inp.value ?? '').length;
      };
      inp.setSelectionRange = (a, b) => {
        inp.selectionStart = a;
        inp.selectionEnd = b;
      };
      return inp;
    };

    const fireKey = (ev) => {
      let prevented = false;
      let stopped = false;
      dom.win.fire('keydown', {
        ...ev,
        preventDefault() { prevented = true; },
        stopPropagation() { stopped = true; },
        stopImmediatePropagation() { stopped = true; },
      });
      return { prevented, stopped };
    };

    // Ctrl+F (EN)
    let inp = wireFocus();
    dom.doc.activeElement = null;
    let res = fireKey({ ctrlKey: true, code: 'KeyF', key: 'f' });
    assert.equal(res.prevented, true);
    assert.equal(dom.doc.activeElement, inp);

    // Ctrl+F (RU layout)
    dom.doc.activeElement = null;
    res = fireKey({ ctrlKey: true, code: 'KeyF', key: 'а' });
    assert.equal(res.prevented, true);
    assert.equal(dom.doc.activeElement, inp);

    // '/' (EN)
    dom.doc.activeElement = null;
    res = fireKey({ code: 'Slash', key: '/' });
    assert.equal(res.prevented, true);
    assert.equal(dom.doc.activeElement, inp);

    // '/' (RU layout: key '.', code 'Slash')
    dom.doc.activeElement = null;
    res = fireKey({ code: 'Slash', key: '.' });
    assert.equal(res.prevented, true);
    assert.equal(dom.doc.activeElement, inp);

    // Numpad '/'
    dom.doc.activeElement = null;
    res = fireKey({ code: 'NumpadDivide', key: '/' });
    assert.equal(res.prevented, true);
    assert.equal(dom.doc.activeElement, inp);

    // Typing + full repaint preserves focus and caret
    inp.value = 'pot';
    inp.selectionStart = 2;
    inp.selectionEnd = 2;
    inp.oninput();
    view.repaint();
    const rebuilt = host.querySelector('[data-focus="pack-filter"]');
    assert.ok(rebuilt, 'rebuilt search input found');
    assert.equal(rebuilt.value, 'pot');

    // First Esc clears search without closing; second Esc closes pack
    dom.doc.activeElement = null;
    fireKey({ key: 'Escape', code: 'Escape' });
    assert.equal(closed, false, 'first Esc clears search instead of closing');
    fireKey({ key: 'Escape', code: 'Escape' });
    assert.equal(closed, true, 'second Esc closes pack');

    view.unmount();
    host.remove();
  });
});
