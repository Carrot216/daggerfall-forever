// @ts-check
// A press on a panel of the page is the panel's own. Every host reads the mouse on the window: its swing, its held
// buttons and the activation they fire. A press that bubbles out of a panel therefore also acts on the world behind it.

/** The press events a panel keeps. A release is not among them: a button pressed on the world and let go over a panel
 *  must still reach the host, or the host holds that button down for good. */
const PRESS_EVENTS = Object.freeze(['pointerdown', 'mousedown', 'click', 'touchstart', 'wheel', 'contextmenu']);

/**
 * Keeps every press on a panel from the host behind it: never a swing, a cast, a look or an activation in the world.
 * The panel's own listeners, on the node and on everything inside it, still hear them.
 * @param {EventTarget} node the panel's outermost element
 */
export function swallowPresses(node) {
  for (const type of PRESS_EVENTS) node.addEventListener(type, (event) => event.stopPropagation());
}
