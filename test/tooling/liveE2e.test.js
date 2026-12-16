import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CLEAN_PROBE_PREFS,
  PREFS_STORAGE_KEY,
  QUIET_WORLD_PREFS,
  SCENE_PRESETS,
  buildInitPrefs,
  buildPresetUrl,
  createCheckLedger,
  parseBindingToPlaywright,
  parseHealthPair,
} from '../../tools/lib/liveE2e.mjs';

test('SCENE_PRESETS exposes all expected scene presets', () => {
  for (const name of ['sandbox', 'dungeon', 'dungeon-live', 'testroom', 'interior']) {
    assert.ok(SCENE_PRESETS[name], `Missing preset: ${name}`);
    assert.equal(typeof SCENE_PRESETS[name].path, 'string');
    assert.ok(SCENE_PRESETS[name].params && typeof SCENE_PRESETS[name].params === 'object');
  }
});

test('buildPresetUrl formats flags, strips false/null overrides, and normalizes baseUrl', () => {
  const sandboxUrl = buildPresetUrl('http://127.0.0.1:5173/', 'sandbox');
  assert.ok(sandboxUrl.startsWith('http://127.0.0.1:5173/play/?'));
  assert.ok(sandboxUrl.includes('world&'));
  assert.ok(sandboxUrl.includes('nofoes&'));
  assert.ok(sandboxUrl.includes('loc=Arkbridge'));

  const customUrl = buildPresetUrl('http://127.0.0.1:5173', 'testroom', {
    test: 'god',
    nofoes: false,
    grass: null,
    region: 'Wayrest',
  });
  assert.ok(customUrl.includes('test=god'));
  assert.ok(customUrl.includes('region=Wayrest'));
  assert.ok(!customUrl.includes('nofoes'));
  assert.ok(!customUrl.includes('grass'));

  assert.throws(() => buildPresetUrl('http://127.0.0.1:5173', 'unknown-preset'), /Unknown scene preset/);
});

test('buildInitPrefs disables tutorials and videos, supports quietWorld, and applies overrides', () => {
  assert.equal(PREFS_STORAGE_KEY, 'dagger.ui.v1');
  const clean = buildInitPrefs();
  assert.equal(clean._rev, 2);
  assert.equal(clean.tutorialPopups, false);
  assert.equal(clean.skipStartVideo, true);
  assert.equal(clean.languageOffered, true);
  assert.equal(clean.livingUrban, undefined);
  assert.deepEqual(clean, CLEAN_PROBE_PREFS);

  const quiet = buildInitPrefs({ quietWorld: true, prefs: { tutorialPopups: true, customKey: 42 } });
  assert.equal(quiet.offlineStarfall, QUIET_WORLD_PREFS.offlineStarfall);
  assert.equal(quiet.livingUrban, 0);
  assert.equal(quiet.livingWilderness, 0);
  assert.equal(quiet.ambientLife, false);
  assert.equal(quiet.tutorialPopups, true);
  assert.equal(quiet.customKey, 42);
});

test('parseBindingToPlaywright handles keys, mouse buttons, combos, and empty values', () => {
  assert.equal(parseBindingToPlaywright(null), null);
  assert.equal(parseBindingToPlaywright(''), null);
  assert.deepEqual(parseBindingToPlaywright('F9'), { kind: 'key', key: 'F9', modifiers: [] });
  assert.deepEqual(parseBindingToPlaywright('Mouse0'), { kind: 'mouse', button: 'left' });
  assert.deepEqual(parseBindingToPlaywright('Mouse1'), { kind: 'mouse', button: 'middle' });
  assert.deepEqual(parseBindingToPlaywright('Mouse2'), { kind: 'mouse', button: 'right' });
  assert.deepEqual(parseBindingToPlaywright('ShiftLeft+F11'), {
    kind: 'key',
    key: 'F11',
    modifiers: ['ShiftLeft'],
  });
  assert.deepEqual(parseBindingToPlaywright('ControlLeft+ShiftLeft+KeyS'), {
    kind: 'key',
    key: 'KeyS',
    modifiers: ['ControlLeft', 'ShiftLeft'],
  });
});

test('parseHealthPair and createCheckLedger track pass/fail counts accurately', async () => {
  assert.deepEqual(parseHealthPair('120 / 250'), { text: '120 / 250', health: 120, maxHealth: 250 });
  assert.deepEqual(parseHealthPair('invalid'), { text: 'invalid', health: null, maxHealth: null });

  const ledger = createCheckLedger();
  assert.equal(ledger.check('first', true, 'ok'), true);
  assert.equal(await ledger.checkOrDiag(null, 'second', false, 'boom'), false);
  const sum = ledger.summary();
  assert.equal(sum.total, 2);
  assert.equal(sum.passed, 1);
  assert.equal(sum.failed, 1);
  assert.equal(sum.failures[0].label, 'second');
});
