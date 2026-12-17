// @ts-check
// Zero-dependency leaf holding the active tactical spellcast movement multiplier
// so player/motor.js reads it without pulling spell/skill modules into enemyMotor.js's ESM graph.
let _mult = 1;

export const tacticalCastSpeedMult = () => _mult;

export function setTacticalCastSpeedMult(v) {
  _mult = Number.isFinite(v) && v > 0 ? Math.min(1, v) : 1;
}
