// @ts-check
// Steering a leap under the Jump spell. The spell lets the keys set the way of any flight (AcrobatMotor.CheckAirControl),
// but a leap off a wall turns the camera round to face the way it flew: the Back that pushed off, still held, would fly
// the body straight back into the wall. So a leap keeps its launch until the player asks for another way, and is the
// spell's ordinary jump from there. Without the spell a leap is never steered.

/** Seconds the camera takes to come round to a leap's way (climbFeel.js pays the turn out over it). */
export const LEAP_TURN_S = 0.3;

/**
 * A leap's flight: `dir` is its level unit way, `seconds` its time under the spell so far, and `held` the movement keys
 * held since the launch, each -1, 0 or 1 (absent until the first step under the spell reads them).
 * @typedef {{ dir: number[], seconds?: number, held?: { forward: number, strafe: number } }} LeapFlight
 */

/** Forward held since the launch steers once the look is this far off the leap's way: 15 degrees, past a hand's wander. */
export const LEAP_STEER_LOOK_DOT = Math.cos((15 * Math.PI) / 180);

/** An axis counts as pressed past this throw: a stick pulled straight back always wanders a little sideways. */
export const LEAP_PRESS_THROW = 0.35;

/** An axis as a key: -1, 0 or 1. */
const pressOf = (/** @type {number} */ axis) => (Math.abs(axis) < LEAP_PRESS_THROW ? 0 : Math.sign(axis));

/**
 * The leap after one step under the Jump spell, or null once the player steers it. A key pressed since the launch steers
 * at once. Of the keys held since, only Forward does: once the camera has come round and the look leaves the leap's way.
 * @param {LeapFlight} flight
 * @param {{ forward?: number, strafe?: number }} input the step's movement axes, each -1..1
 * @param {number} yaw the way the player looks (forward is [sin, 0, cos])
 * @param {number} dt the step, in seconds
 */
export function leapUnlessSteered(flight, input, yaw, dt) {
  const forward = pressOf(input.forward ?? 0);
  const strafe = pressOf(input.strafe ?? 0);
  const held = flight.held ?? { forward, strafe };
  const isFreshlyPressed = (forward !== 0 && forward !== held.forward) || (strafe !== 0 && strafe !== held.strafe);
  if (isFreshlyPressed) return null;
  const seconds = (flight.seconds ?? 0) + dt;
  const lookDot = Math.sin(yaw) * flight.dir[0] + Math.cos(yaw) * flight.dir[2];
  if (forward > 0 && seconds > LEAP_TURN_S && lookDot < LEAP_STEER_LOOK_DOT) return null;
  return { ...flight, seconds, held: { forward, strafe } };
}
