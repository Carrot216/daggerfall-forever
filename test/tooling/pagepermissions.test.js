// The main app's page permissions (app/lib/pagePermissions.cjs): the game page gets the permissions the game uses and
// nothing more, and every other page or frame gets nothing. The names are the ones Electron 42 reports for the game's
// own calls: a MIDI request arrives as midiSysex and its check as midi.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { GAME_PERMISSIONS, gameOrigin, originOf, grants } = require('../../app/lib/pagePermissions.cjs');
const main = readFileSync(new URL('../../app/main.cjs', import.meta.url), 'utf8');

const GAME = 'dagger://game';
const THE_GAMES_OWN = ['pointerLock', 'fullscreen', 'midi', 'midiSysex', 'clipboard-read', 'clipboard-sanitized-write', 'fileSystem'];

test('the game page gets what the game uses: the pointer lock, fullscreen, MIDI, copy and paste, Save As', () => {
  assert.deepEqual([...GAME_PERMISSIONS].sort(), [...THE_GAMES_OWN].sort());
  for (const permission of THE_GAMES_OWN) {
    assert.equal(grants(permission, 'dagger://game/play/index.html', GAME), true, `${permission}, asked from the page`);
    assert.equal(grants(permission, 'dagger://game/', GAME), true, `${permission}, checked for its origin`);
  }
});

test('and nothing more: no camera, microphone, place, notification, external link or device', () => {
  const others = ['media', 'geolocation', 'notifications', 'openExternal', 'display-capture', 'idle-detection', 'window-management',
    'storage-access', 'top-level-storage-access', 'keyboardLock', 'automatic-fullscreen', 'deprecated-sync-clipboard-read', 'hid',
    'usb', 'serial', 'speaker-selection', 'mediaKeySystem', 'unknown', ''];
  for (const permission of others) assert.equal(grants(permission, 'dagger://game/play/index.html', GAME), false, permission);
});

test('every other page or frame gets nothing', () => {
  const others = ['dagger://launcher/index.html', 'dagger://launcher/', 'dagger://gamex/', 'dagger://game.example.com/',
    'dagger://x@game/', 'https://game/', 'https://example.com/', 'devtools://devtools/bundled/inspector.html', 'about:blank', 'null', '',
    null, undefined];
  for (const address of others) {
    for (const permission of THE_GAMES_OWN) assert.equal(grants(permission, address, GAME), false, `${permission} for ${address}`);
  }
});

test('the game page is dagger://game, or the dev server while DAGGER_DEV_URL drives the app', () => {
  assert.equal(gameOrigin(undefined), GAME);
  assert.equal(gameOrigin(''), GAME);
  assert.equal(gameOrigin('not an address'), GAME);
  assert.equal(gameOrigin('http://localhost:5173/play/'), 'http://localhost:5173');
  assert.equal(grants('pointerLock', 'http://localhost:5173/play/index.html', gameOrigin('http://localhost:5173/')), true);
  assert.equal(grants('pointerLock', 'http://localhost:5174/play/index.html', gameOrigin('http://localhost:5173/')), false, 'another port');
  assert.equal(grants('pointerLock', 'dagger://game/play/index.html', gameOrigin('http://localhost:5173/')), false, 'one game page at a time');
  assert.equal(originOf('DAGGER://Game/play/?x#y'), GAME, 'an origin in any case');
});

test('the shell asks the module both questions, the launcher fenced first, before the first window', () => {
  assert.match(main, /const \{ grants: grantsPermission(?:, gameOrigin)? \} = require\('\.\/lib\/pagePermissions\.cjs'\);/);
  const src = /const pageMay = (\(wc, permission, address\) => .*);\n/.exec(main)?.[1];
  assert.ok(src, 'one answer, for both questions');
  const launcherWc = { getURL: () => 'dagger://game/play/index.html' };
  const gameWc = { getURL: () => 'dagger://game/play/index.html' };
  const pageMay = new Function('isLauncherPage', 'grantsPermission', `return ${src};`)(
    (wc) => wc === launcherWc,
    (permission, address) => grants(permission, address, GAME),
  );
  assert.equal(pageMay(gameWc, 'pointerLock', 'dagger://game/play/index.html'), true);
  assert.equal(pageMay(gameWc, 'pointerLock', undefined), true, 'a request with no address reads its page\'s own');
  assert.equal(pageMay(launcherWc, 'pointerLock', 'dagger://game/play/index.html'), false, 'the launcher\'s window, wherever it stands');
  assert.equal(pageMay(gameWc, 'notifications', 'dagger://game/'), false);
  assert.match(main, /setPermissionRequestHandler\(\(wc, permission, callback, details\) => callback\(pageMay\(wc, permission, details\?\.requestingUrl\)\)\);/);
  assert.match(main, /setPermissionCheckHandler\(\(wc, permission, requestingOrigin\) => pageMay\(wc, permission, requestingOrigin\)\);/);
  const ready = main.slice(main.indexOf('app.whenReady().then(() => {'));
  assert.ok(ready.indexOf('setPermissionCheckHandler(') >= 0 && ready.indexOf('setPermissionCheckHandler(') < ready.indexOf('runLauncher();'), 'both stand before the first window');
});
