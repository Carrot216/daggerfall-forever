import '../../modsOff.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import * as HB from '../../../src/systems/quickslots.js';
import { TEMPLATES } from '../../../src/systems/useItem.js';
import { setItemFields, mintCondition } from '../../../src/systems/item/itemTemplates.js';
import { getPref, setPref, _resetForTests } from '../../../src/systems/uiPrefs.js';
import { FEATURES, checkFeature } from '../../../src/systems/features.js';
import { whereIs } from '../../../src/ui/settings/settingsMap.js';
import {
  DEFAULT_BINDINGS, ACTIONS, PORT_ACTIONS, ACTION_GROUPS,
  createBindings, resetDefaults, getBinding, actionForCode, setBinding, adoptHotbarFlipKey,
} from '../../../src/systems/inputActions.js';
import { createModeWheel, MODE_WHEEL_REVEAL_MS, MODE_WHEEL_REVEAL_PX } from '../../../src/ui/modeWheel.js';
import {
  hotbarCount, hotbarStacked, hotbarChordMode, secondaryHotbarPage,
} from '../../../src/ui/enhanced/enhancedHotbar.js';

const item = (group, t, extra = {}) => mintCondition(setItemFields({ group, templateIndex: t, ...extra }));

test('MULTI-HB model: per-bar uniqueness, cross-bar swaps, single-pass hotbarViews, and hotbarPressAt preserves activeHotbarPage', () => {
  HB.clearQuickslots();
  assert.equal(HB.HOTBAR_MAX_BARS, 4);
  assert.equal(HB.activeHotbarPage(), 0);

  const potion = item('UselessItems1', TEMPLATES.Glass_Bottle ?? 81, { potionRecipeKey: 4242, stackCount: 3 });
  const torch = item('UselessItems2', TEMPLATES.Torch);
  const ent = { items: [potion, torch], spells: [{ index: 11, name: 'Heal' }] };

  const pEntry = HB.hotbarEntryForItem(potion);
  const tEntry = HB.hotbarEntryForItem(torch);
  const sEntry = HB.hotbarEntryForSpell(ent.spells[0]);

  // Same item can live on Bar 0 and Bar 1 simultaneously (per-bar uniqueness, not global)
  assert.equal(HB.setHotbarSlotAt(0, 0, pEntry), true);
  assert.equal(HB.setHotbarSlotAt(1, 0, pEntry), true);
  assert.equal(HB.hotbarEntryAt(0, 0)?.name, pEntry.name);
  assert.equal(HB.hotbarEntryAt(1, 0)?.name, pEntry.name);

  // Moving same item within Bar 0 clears its old slot on Bar 0 but leaves Bar 1 untouched
  assert.equal(HB.setHotbarSlotAt(0, 3, pEntry), true);
  assert.equal(HB.hotbarEntryAt(0, 0), null);
  assert.equal(HB.hotbarEntryAt(0, 3)?.name, pEntry.name);
  assert.equal(HB.hotbarEntryAt(1, 0)?.name, pEntry.name);

  // Cross-bar swap moves torch from Bar 1 slot 2 to Bar 0 slot 3, and potion back to Bar 1 slot 2 (deduping Bar 1 slot 0!)
  assert.equal(HB.setHotbarSlotAt(1, 2, tEntry), true);
  HB.swapHotbarSlotsAt(0, 3, 1, 2);
  assert.equal(HB.hotbarEntryAt(0, 3)?.name, tEntry.name);
  assert.equal(HB.hotbarEntryAt(1, 2)?.name, pEntry.name);
  assert.equal(HB.hotbarEntryAt(1, 0), null, 'cross-bar move enforces uniqueness on destination bar');

  // Single-pass hotbarViews resolves both pages at once
  assert.equal(HB.setHotbarSlotAt(1, 5, sEntry), true);
  const views = HB.hotbarViews(ent, [0, 1]);
  assert.equal(views.get(0)[3].name, tEntry.name);
  assert.equal(views.get(1)[2].count, 3);
  assert.equal(views.get(1)[5].type, 'spell');

  // hotbarPressAt on page 1 does NOT mutate activeHotbarPage
  let used = 0;
  const res = HB.hotbarPressAt(1, 2, {
    entity: ent,
    doors: {
      quickUse: () => {
        used++;
        return true;
      },
    },
  });
  assert.equal(res.kind, 'used');
  assert.equal(used, 1);
  assert.equal(HB.activeHotbarPage(), 0);

  // cycleHotbarPage wraps cleanly
  assert.equal(HB.cycleHotbarPage(1, 3), 1);
  assert.equal(HB.cycleHotbarPage(1, 3), 2);
  assert.equal(HB.cycleHotbarPage(1, 3), 0);
  assert.equal(HB.cycleHotbarPage(-1, 3), 2);
  HB.clearQuickslots();
});

test('MULTI-HB save/restore: omits extra fields when empty, round-trips multi-bar + active page, and clears on reset', () => {
  HB.clearQuickslots();
  const torch = item('UselessItems2', TEMPLATES.Torch);
  HB.setHotbarSlotAt(0, 0, HB.hotbarEntryForItem(torch));

  // Backwards compatibility: only Bar 0 filled & active 0 -> no hotbarPages or hotbarActive
  const legacyLike = HB.quickslotSaveData();
  assert.equal('hotbarPages' in legacyLike, false);
  assert.equal('hotbarActive' in legacyLike, false);

  // Fill Bar 1 & Bar 3 and switch active page to 2
  const spellEntry = HB.hotbarEntryForSpell({ index: 7, name: 'Fireball' });
  HB.setHotbarSlotAt(1, 4, spellEntry);
  HB.setHotbarSlotAt(3, 9, HB.hotbarEntryForItem(torch));
  HB.setActiveHotbarPage(2, 4);

  const saved = HB.quickslotSaveData();
  assert.equal(saved.hotbarActive, 2);
  assert.equal(Array.isArray(saved.hotbarPages), true);
  assert.equal(saved.hotbarPages[0][4].name, 'Fireball');
  assert.equal(saved.hotbarPages[2][9].name, HB.hotbarEntryForItem(torch).name);

  HB.clearQuickslots();
  assert.equal(HB.activeHotbarPage(), 0);
  assert.equal(HB.hotbarEntryAt(1, 4), null);

  HB.restoreQuickslotSaveData(saved);
  assert.equal(HB.activeHotbarPage(), 2);
  assert.equal(HB.hotbarEntryAt(1, 4)?.name, 'Fireball');
  assert.equal(HB.hotbarEntryAt(3, 9)?.name, HB.hotbarEntryForItem(torch).name);
  HB.clearQuickslots();
});

test('MULTI-HB settings contract: registered in Interface > HUD, valid checkFeature, stacked 2 bars by default', () => {
  _resetForTests();
  for (const id of ['dff-hotbar-bars', 'dff-hotbar-layout', 'dff-hotbar-chord']) {
    const loc = whereIs(`feat:${id}`);
    assert.equal(loc?.tab?.id, 'interface');
    assert.equal(loc?.section?.id, 'hud');
    const entry = FEATURES.find((f) => f.id === id);
    assert.ok(entry, `${id} exists in FEATURES`);
    assert.deepEqual(checkFeature(entry), []);
  }
  assert.equal(getPref('hotbarBars'), 2);
  assert.equal(getPref('hotbarLayout'), 'stacked');
  assert.equal(getPref('hotbarChord'), 'alt');
  assert.equal(hotbarCount(), 2);
  assert.equal(hotbarStacked(), true);
  assert.equal(hotbarChordMode(), 'alt');
  assert.equal(secondaryHotbarPage(), 1);

  setPref('hotbarBars', 4);
  setPref('hotbarLayout', 'paged');
  setPref('hotbarChord', 'shift');
  assert.equal(hotbarCount(), 4);
  assert.equal(hotbarStacked(), false);
  assert.equal(hotbarChordMode(), 'shift');
  _resetForTests();
});

test('MULTI-HB keybindings: HotbarFlip on CapsLock, HotbarPrev/Next on -/=, HotbarModifier unbound, offline migration safe', () => {
  for (const a of ['HotbarFlip', 'HotbarPrev', 'HotbarNext', 'HotbarModifier']) {
    assert.ok(ACTIONS.includes(a));
    assert.ok(PORT_ACTIONS.includes(a));
    assert.ok(ACTION_GROUPS.find((g) => g.title === 'Quickslots and hotbar').rows.some((r) => r.action === a));
  }
  const store = createBindings();
  resetDefaults(store);
  assert.equal(actionForCode(store, 'CapsLock'), 'HotbarFlip');
  assert.equal(actionForCode(store, 'Minus'), 'HotbarPrev');
  assert.equal(actionForCode(store, 'Equal'), 'HotbarNext');
  assert.equal(getBinding(store, 'HotbarModifier'), null);
  assert.equal(DEFAULT_BINDINGS.some(([c, a]) => c === 'CapsLock' && a === 'HotbarFlip'), true);

  // Migration from old CapsLock -> PvpFlag
  const old = createBindings();
  resetDefaults(old);
  old.primary.delete('CapsLock');
  old.primary.set('CapsLock', 'PvpFlag');
  old.primary.delete('HotbarFlip');
  assert.equal(adoptHotbarFlipKey(old), true);
  assert.equal(actionForCode(old, 'CapsLock'), 'HotbarFlip');

  // Custom CapsLock binding is preserved
  const custom = createBindings();
  resetDefaults(custom);
  setBinding(custom, 'CapsLock', 'TravelView', true);
  assert.equal(adoptHotbarFlipKey(custom), false);
  assert.equal(actionForCode(custom, 'CapsLock'), 'TravelView');
});

test('MULTI-HB ModeWheel reveal delay: Alt+digit cancels before reveal; flick >= 6px or timer reveals cleanly', () => {
  assert.equal(MODE_WHEEL_REVEAL_MS, 130);
  assert.equal(MODE_WHEEL_REVEAL_PX, 6);
  let timerFn = null;
  let cleared = false;
  const fakeWin = {
    addEventListener() {},
    setTimeout(fn) {
      timerFn = fn;
      return 99;
    },
    clearTimeout() {
      cleared = true;
    },
  };
  const fakeRoot = {
    className: '',
    style: {},
    setAttribute() {},
    append() {},
  };
  const fakeDoc = {
    defaultView: fakeWin,
    body: { append() {} },
    createElement: () => ({ ...fakeRoot, style: {} }),
  };
  const w = createModeWheel(fakeDoc);
  const picked = [];
  w.press({ code: 'AltLeft' }, (m) => picked.push(m));
  assert.equal(w.isOpen(), true);
  // Cancelled by chord before timer or flick -> never picked
  w.cancel();
  assert.equal(cleared, true);
  assert.equal(w.isOpen(), false);
  assert.deepEqual(picked, []);

  // Re-open and let timer fire -> still works normally
  w.press({ code: 'AltLeft' }, (m) => picked.push(m));
  assert.equal(typeof timerFn, 'function');
  timerFn();
  w.look(0, -40);
  w.release({ code: 'AltLeft' });
  assert.deepEqual(picked, ['dialogue']);
});

test('MULTI-HB localization: all 22 keys present across all 26 locales with {0} parity', () => {
  const keys = [
    'features.dffHotbarBars.title', 'features.dffHotbarBars.note',
    'features.dffHotbarBars.b1', 'features.dffHotbarBars.b2', 'features.dffHotbarBars.b3', 'features.dffHotbarBars.b4',
    'features.dffHotbarLayout.title', 'features.dffHotbarLayout.note',
    'features.dffHotbarLayout.stacked', 'features.dffHotbarLayout.paged',
    'features.dffHotbarChord.title', 'features.dffHotbarChord.note',
    'features.dffHotbarChord.alt', 'features.dffHotbarChord.shift', 'features.dffHotbarChord.ctrl',
    'features.dffHotbarChord.custom', 'features.dffHotbarChord.off',
    'input.action.hotbarFlip', 'input.action.hotbarPrev', 'input.action.hotbarNext', 'input.action.hotbarModifier',
    'hotbar.pageCaption',
  ];
  const localesDir = new URL('../../../locales/', import.meta.url);
  const langs = readdirSync(localesDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
  assert.equal(langs.length, 26);
  for (const lang of langs) {
    const csv = readFileSync(new URL(`../../../locales/${lang}/Port_Strings.csv`, import.meta.url), 'utf8');
    for (const k of keys) {
      assert.ok(csv.includes(`"${k}",`), `${lang} missing ${k}`);
    }
    const line = csv.split(/\r?\n/).find((l) => l.startsWith('"hotbar.pageCaption",'));
    assert.ok(line && line.includes('{0}'), `${lang} hotbar.pageCaption missing {0}`);
  }
});
