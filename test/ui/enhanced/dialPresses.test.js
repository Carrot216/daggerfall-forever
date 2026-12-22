// The dial keeps its own presses. Every host reads the mouse on the window: a press that bubbled out of the dial was
// held as Activate, and its release opened the chest or the talk window under the crosshair, behind the menu.
import '../../chargenDom.mjs';
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { byClass } from '../../chargenDom.mjs';
import { createBindings, resetDefaults } from '../../../src/systems/inputActions.js';
import { activateFrame, createActivateGate } from '../../../src/systems/activateGate.js';
import { held, mouseCode, setBindings } from '../../../src/ui/input.js';
import { openPixelDial } from '../../../src/ui/pixelDial.js';
import { closeTopOverlay } from '../../../src/ui/enhanced/enhancedOverlays.js';

globalThis.window ??= globalThis; // the overlay stack listens on the window, which is the fake DOM's global

const LEFT_BUTTON = 0;
const RIGHT_BUTTON = 2;

/** A host's own reading of the mouse: the held buttons its window listeners keep, and the activate gate they feed. */
function fakeHost() {
  const heldKeys = new Set();
  const gate = createActivateGate();
  let swings = 0;
  return {
    swings: () => swings,
    heldKeys,
    hears(type, button) {
      if (type === 'mousedown') {
        heldKeys.add(mouseCode(button));
        if (button === RIGHT_BUTTON) swings++;
      }
      if (type === 'mouseup') heldKeys.delete(mouseCode(button));
    },
    /** One frame of the game: whether it cast the readied spell or activated what is under the crosshair. */
    frame: (hasReadySpell = false) =>
      activateFrame(gate, { down: held(heldKeys, 'ActivateCenterObject'), hasReadySpell }),
  };
}

/** Sends an event up the page from `target`, as a browser does, and on to the host unless a node on the way keeps it. */
function send(host, target, type, button) {
  let isStopped = false;
  const event = {
    type,
    button,
    target,
    preventDefault() {},
    stopPropagation() {
      isStopped = true;
    },
  };
  for (let node = target; node && !isStopped; node = node.parentNode) node.dispatch?.(type, event);
  if (!isStopped) host.hears(type, button);
}

/** A whole click with a frame of the game after each half: what the world did with it. */
function clickThrough(host, target, { button = LEFT_BUTTON, hasReadySpell = false } = {}) {
  send(host, target, 'pointerdown', button);
  send(host, target, 'mousedown', button);
  const pressFrame = host.frame(hasReadySpell);
  send(host, target, 'mouseup', button);
  const releaseFrame = host.frame(hasReadySpell);
  send(host, target, 'click', button);
  return { cast: pressFrame.cast, activate: releaseFrame.activate };
}

const page = () => globalThis.document.body;
const dial = () => byClass(page(), 'px-dial')[0] ?? null;

beforeEach(() => {
  const store = createBindings();
  resetDefaults(store);
  setBindings(store);
});
afterEach(() => {
  while (closeTopOverlay()); // the dial of the test before is put away, or the next raise would only close it
  setBindings(null);
});

/** Raises the dial with one door, and answers the list of doors opened. */
function raiseDial() {
  const opened = [];
  openPixelDial([{ dir: 'n', label: 'Skills', open: () => opened.push('skills') }]);
  return opened;
}

test('a click on the world activates: the fake host hears what a host hears', () => {
  assert.deepEqual(clickThrough(fakeHost(), page()), { cast: false, activate: true });
});

test('a click between the dial\'s doors never activates the world behind it, and the dial stands', () => {
  const opened = raiseDial();
  const host = fakeHost();
  for (const spot of ['px-rose', 'px-knot-core'])
    assert.deepEqual(clickThrough(host, byClass(page(), spot)[0]), { cast: false, activate: false }, spot);
  assert.ok(dial(), 'the dial is still up');
  assert.deepEqual(opened, []);
});

test('a click on the scrim closes the dial and does nothing else', () => {
  raiseDial();
  assert.deepEqual(clickThrough(fakeHost(), dial()), { cast: false, activate: false });
  assert.equal(dial(), null);
});

test('a click on a door opens it, and the world hears nothing', () => {
  const opened = raiseDial();
  assert.deepEqual(clickThrough(fakeHost(), byClass(page(), 'px-arm')[0]), { cast: false, activate: false });
  assert.deepEqual(opened, ['skills']);
});

test('a readied spell is not cast and the weapon is not swung by a press on the dial', () => {
  raiseDial();
  const host = fakeHost();
  const rose = byClass(page(), 'px-rose')[0];
  assert.equal(clickThrough(host, rose, { hasReadySpell: true }).cast, false);
  clickThrough(host, rose, { button: RIGHT_BUTTON });
  assert.equal(host.swings(), 0);
});

test('a button held since before the dial rose is let go over it, never left held in the host', () => {
  const host = fakeHost();
  send(host, page(), 'mousedown', RIGHT_BUTTON);
  raiseDial();
  send(host, byClass(page(), 'px-rose')[0], 'mouseup', RIGHT_BUTTON);
  assert.equal(host.heldKeys.size, 0);
});
