'use strict';
// What a page of the main app may be granted. Chromium asks two questions: the request (a prompt) and the check
// (permissions.query, Notification.permission). Both get one answer here. The game page gets the permissions the game
// uses and nothing more. Every other page gets nothing: the launcher, a tool page of another origin, a frame of
// another site.

/**
 * The permissions the game uses: the mouse held in the window, fullscreen, MIDI music out, copy and paste in character
 * creation, and the system's Save As dialog. Electron asks a MIDI request as midiSysex even when the page asks
 * without system-exclusive messages, and checks it as midi.
 */
const GAME_PERMISSIONS = Object.freeze(['pointerLock', 'fullscreen', 'midi', 'midiSysex', 'clipboard-read', 'clipboard-sanitized-write', 'fileSystem']);

/**
 * The game page's origin: dagger://game, or the dev server's while DAGGER_DEV_URL drives the app.
 * The private-server bridge answers this origin alone, too.
 * @param {string | undefined} [devUrl]
 * @returns {string}
 */
function gameOrigin(devUrl = process.env.DAGGER_DEV_URL) {
  try {
    if (devUrl) return new URL(devUrl).origin;
  } catch {
    /* not an address: the app's own game */
  }
  return 'dagger://game';
}

/**
 * An address's origin, scheme://host[:port] in lower case, or '' when it has none. Node's URL gives a custom
 * scheme's origin as "null", so dagger:// is read here by hand.
 * @param {unknown} address a page's address, or an origin
 * @returns {string}
 */
function originOf(address) {
  const match = /^([a-z][a-z0-9+.-]*:\/\/[^/?#]*)/i.exec(String(address ?? ''));
  return match ? match[1].toLowerCase() : '';
}

/**
 * Whether the page or frame at `address` may have `permission`.
 * @param {string} permission Electron's name for it, such as 'pointerLock'
 * @param {unknown} address the asking page's or frame's address, or its origin
 * @param {string} [game] the game page's origin
 * @returns {boolean}
 */
function grants(permission, address, game = gameOrigin()) {
  return GAME_PERMISSIONS.includes(permission) && originOf(address) === game;
}

module.exports = { GAME_PERMISSIONS, gameOrigin, originOf, grants };
