import '../modsOff.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withDom } from '../invdrag.mjs';
import { FEATURES, checkFeature } from '../../src/systems/features.js';
import { whereIs } from '../../src/ui/settings/settingsMap.js';
import { _resetForTests, getPref, setPref } from '../../src/systems/uiPrefs.js';
import { drawEnhancedHud, destroyEnhancedHud, computeGearHudWarnings } from '../../src/ui/enhanced/enhancedHud.js';
import { mountHotbarDock, drawEnhancedHotbar, detachHotbarDock } from '../../src/ui/enhanced/enhancedHotbar.js';
import { setHotbarSlot, clearQuickslots, hotbarEntryForSpell } from '../../src/systems/quickslots.js';
import { hotbarSlotTip } from '../../src/ui/hud/statusTips.js';
import { createWeapon } from '../../src/combat/enemyEquipment.js';
import { ITEM_TEMPLATES } from '../../src/systems/item/itemTemplates.js';
import { equipItem } from '../../src/systems/equip.js';
import { setValue } from '../../src/systems/settings/settings.js';

const idx = (name) => ITEM_TEMPLATES.find((t) => t.name === name).index;
const seeded = (s) => () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };

test('feat:dff-hud-clock satisfies dff-settings-contract and toggles clock visibility', () => {
  _resetForTests();
  const entry = FEATURES.find((f) => f.id === 'dff-hud-clock');
  assert.ok(entry, 'feat:dff-hud-clock declared in FEATURES');
  assert.deepEqual(checkFeature(entry), [], 'checkFeature passes');
  const loc = whereIs('feat:dff-hud-clock');
  assert.equal(loc.tab.id, 'interface');
  assert.equal(loc.section.id, 'hud');
  assert.equal(getPref('dffHudClock'), true, 'enabled by default');

  globalThis.location = { search: '?skin=enhanced' };
  withDom((dom) => {
    const e = { name: 'Hero', health: 50, maxHealth: 50, magicka: 50, maxMagicka: 50, fatigue: 100, stats: { strength: 50, endurance: 50 }, items: [] };
    drawEnhancedHud(e, 0, 0, {});
    const clock = dom.body.querySelector('.hud-clock');
    assert.ok(clock, 'clock element created');
    assert.notEqual(clock.style.display, 'none', 'clock visible when pref is true');

    setPref('dffHudClock', false);
    drawEnhancedHud(e, 0, 0, {});
    assert.equal(clock.style.display, 'none', 'clock hidden when pref is false');
    destroyEnhancedHud();
  });
});

test('computeGearHudWarnings: encumbrance thresholds and equipped-only wear warnings', () => {
  const sword = { ...createWeapon(idx('Longsword'), 0, seeded(1)), currentCondition: 10, maxCondition: 1000 }; // 1%
  const brokenPack = { ...createWeapon(idx('Dagger'), 0, seeded(2)), currentCondition: 0, maxCondition: 500 }; // in pack, NOT equipped
  const heavyJunk = { name: 'Lead', weightInKg: 90 };
  const e = {
    stats: { strength: 60 }, // max encumbrance = 90 kg
    items: [sword, brokenPack],
    equipTable: new Array(27).fill(null),
  };

  // Below 85% weight, nothing equipped -> no warnings
  let w = computeGearHudWarnings(e);
  assert.equal(w.encumbrance, null);
  assert.equal(w.wornGear, null);

  // Equip damaged sword -> warn; unequipped brokenPack does NOT trigger broken danger
  equipItem(e, sword);
  w = computeGearHudWarnings(e);
  assert.ok(w.wornGear && w.wornGear.level === 'warn', 'equipped 1% sword triggers warn');

  // Heavy load (85-99%) -> warn; >=100% -> danger
  e.items.push({ ...heavyJunk, weightInKg: 75 });
  w = computeGearHudWarnings(e);
  assert.ok(w.encumbrance && w.encumbrance.level === 'warn');

  e.items.push({ ...heavyJunk, weightInKg: 30 });
  w = computeGearHudWarnings(e);
  assert.ok(w.encumbrance && w.encumbrance.level === 'danger');
});

test('enhancedHud: arrow counter shows when unsheathed bow held and hides otherwise', () => {
  _resetForTests();
  setValue('GUI', 'EnableArrowCounter', true);
  globalThis.location = { search: '?skin=enhanced' };
  const bow = createWeapon(idx('Long Bow'), 0, seeded(3));
  const arrows = { group: 'Weapons', templateIndex: idx('Arrow'), stackCount: 17, weightInKg: 0.1 };

  withDom((dom) => {
    const e = { name: 'Archer', health: 50, maxHealth: 50, magicka: 50, maxMagicka: 50, fatigue: 100, stats: { strength: 50, endurance: 50 }, items: [bow, arrows], equipTable: new Array(27).fill(null) };
    equipItem(e, bow);

    // Sheathed -> hidden
    drawEnhancedHud(e, 0, 0, { weaponSheathed: true });
    const node = dom.body.querySelector('.hud-arrows');
    assert.ok(node);
    assert.equal(node.style.display, 'none');

    // Unsheathed -> shows 17
    drawEnhancedHud(e, 0, 0, { weaponSheathed: false });
    assert.notEqual(node.style.display, 'none');
    assert.equal(dom.body.querySelector('.hud-arrowtext').textContent, '17');
    destroyEnhancedHud();
  });
});

test('enhancedHotbar: spell slot shows cast cost, dims when unaffordable, and builds hotbarSlotTip', () => {
  _resetForTests();
  clearQuickslots();
  setPref('quickbarStyle', 'hotbar');
  globalThis.location = { search: '?skin=enhanced' };

  const spell = {
    index: 10,
    name: 'Spark',
    rangeType: 2,
    element: 3,
    effects: [{ type: 4, subType: 0, magnitudeBaseLow: 5, magnitudeBaseHigh: 10, magnitudeLevelBase: 1, magnitudeLevelHigh: 2, magnitudePerLevel: 1 }],
  };
  const e = {
    name: 'Mage',
    isPlayer: true,
    magicka: 100,
    maxMagicka: 100,
    skills: { 22: 50 },
    spells: [spell],
    items: [],
  };

  setHotbarSlot(0, hotbarEntryForSpell(spell));
  withDom((dom) => {
    const dock = dom.mk('div');
    dom.body.append(dock);
    mountHotbarDock(dock);

    drawEnhancedHotbar(e, { hidden: false, paused: false });
    const slot0 = dock.querySelector('.hb-slot');
    assert.ok(slot0);
    const countEl = slot0.querySelector('.hb-count');
    assert.ok(Number(countEl.textContent) > 0, 'spell cost shown in slot corner');
    assert.equal(slot0.classList.contains('hb-short'), false, 'affordable with 100 magicka');

    e.magicka = 0;
    drawEnhancedHotbar(e, { hidden: false, paused: false });
    assert.equal(slot0.classList.contains('hb-short'), true, 'dimmed when magicka is insufficient');

    const tip = hotbarSlotTip({ type: 'spell', name: 'Spark', spell, rangeType: 2, element: 3 }, e);
    assert.equal(tip.title, 'Spark');
    assert.ok(tip.meta.includes('SP'));

    detachHotbarDock();
  });
  clearQuickslots();
});
