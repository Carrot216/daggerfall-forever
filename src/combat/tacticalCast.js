// @ts-check
// TACTICAL-SPELLCASTING: Optional hold-to-cast pacing for the local player.
// Modes via `prefs.tacticalSpellcasting`:
//   - 'dfu':      Classic DFU (0.20s release, 0.28s end, no recovery cooldown, ignores Speed/castSpeed mods)
//   - 'standard': Standard DFF (default; current click-cast + 0.70s/rate recovery)
//   - 'light':    Tactical (Light) — hold-to-cast with HUD progress bar & dynamic cast time
//   - 'hard':     Tactical (Hard)  — heavier hold-to-cast with longer commitment & stronger slow
// Enemies are completely unaffected.

import { getPref } from '../systems/uiPrefs.js';
import { t } from '../systems/textManager.js';
import { liveStat } from '../systems/statMods.js';
import { SKILLS, skillValue, isSkillActive, governingStatForCustomSkill } from '../systems/skills.js';
import { SKILL_GOVERNING_STAT } from '../systems/chargenTooltips.js';
import { calculateCastCost, effectCost, castSchool, CAST_COST_FLOOR } from '../systems/spellcost.js';
import { isRealEffect } from '../systems/spell/effectKeys.js';
import { resolveCastPayment } from '../systems/spell/castPayment.js';
import { castSpeedModsPct } from '../systems/castSpeed.js';
import { knockedDown, playerStaggerLocked } from '../systems/blowEffects.js';
import { kickFx, techniqueMotion } from './technique/techniqueFx.js';
import { prefersReducedMotion } from '../systems/hitFlash.js';
import { crosshairCentreY } from '../ui/hud/hudCrosshair.js';
import { SOUND } from '../systems/soundClips.js';
import { isTacticalConsuming } from './tacticalConsume.js';
import { tacticalCastSpeedMult, setTacticalCastSpeedMult } from './tacticalCastSpeed.js';
export { tacticalCastSpeedMult };

export const TACTICAL_CAST_MODES = Object.freeze({
  DFU: 'dfu',
  STANDARD: 'standard',
  LIGHT: 'light',
  HARD: 'hard',
});

export const DEFAULT_TACTICAL_CAST_TUNING = Object.freeze({
  light: Object.freeze({
    baseS: 0.45,
    costScaleS: 0.55,
    costRefSp: 40,
    costExp: 0.65,
    costBasis: 'baseSp',
    skillPivot: 50,
    skillWeight: 0.35,
    skillMultMin: 0.55,
    skillMultMax: 1.35,
    attrPivot: 50,
    attrWeight: 0.20,
    attrMultMin: 0.75,
    attrMultMax: 1.25,
    speedWeight: 0,
    useCastSpeedMods: true,
    minCastS: 0.35,
    maxCastS: 2.20,
    postRecoverS: 0.25,
    moveSpeedMult: 0.80,
  }),
  hard: Object.freeze({
    baseS: 0.75,
    costScaleS: 1.05,
    costRefSp: 40,
    costExp: 0.70,
    costBasis: 'baseSp',
    skillPivot: 50,
    skillWeight: 0.40,
    skillMultMin: 0.50,
    skillMultMax: 1.45,
    attrPivot: 50,
    attrWeight: 0.25,
    attrMultMin: 0.70,
    attrMultMax: 1.30,
    speedWeight: 0,
    useCastSpeedMods: true,
    minCastS: 0.55,
    maxCastS: 3.60,
    postRecoverS: 0.45,
    moveSpeedMult: 0.60,
  }),
});

/** @type {{ light: Record<string, any>, hard: Record<string, any> }} */
const _tuning = {
  light: { ...DEFAULT_TACTICAL_CAST_TUNING.light },
  hard: { ...DEFAULT_TACTICAL_CAST_TUNING.hard },
};

const VALID_COST_BASIS = new Set(['baseSp', 'actualSp', 'hybrid']);
const MAX_STEP_DT = 0.1;
const FLASH_DECAY_S = 0.28;

// Preallocated RGB tuples for zero-GC HUD rendering (0=Fire, 1=Cold, 2=Poison, 3=Shock, 4=Magic)
const ELEM_COLORS = Object.freeze([
  Object.freeze([0.96, 0.42, 0.16]),
  Object.freeze([0.32, 0.74, 0.98]),
  Object.freeze([0.34, 0.86, 0.28]),
  Object.freeze([0.52, 0.66, 0.98]),
  Object.freeze([0.82, 0.44, 0.96]),
]);

const _bgCol = [0.06, 0.06, 0.08, 0.78];
const _borderCol = [0.78, 0.75, 0.68, 0.85];
const _fillCol = [0, 0, 0, 0.95];
const _iconCol = [0, 0, 0, 0.95];
const _flashRgba = [0, 0, 0, 0];

// Procedural 7x8 pixel glyphs: [xStart, width] spans per row (zero textures required)
const GLYPH_FIRE = Object.freeze([
  [[3, 1]],
  [[2, 3]],
  [[2, 3]],
  [[1, 5]],
  [[1, 5]],
  [[0, 7]],
  [[1, 5]],
  [[2, 3]],
]);

const GLYPH_COLD = Object.freeze([
  [[3, 1]],
  [[1, 1], [3, 1], [5, 1]],
  [[2, 3]],
  [[0, 7]],
  [[2, 3]],
  [[1, 1], [3, 1], [5, 1]],
  [[3, 1]],
  [],
]);

const GLYPH_POISON = Object.freeze([
  [[3, 1]],
  [[2, 3]],
  [[2, 3]],
  [[1, 5]],
  [[1, 5]],
  [[1, 5]],
  [[2, 3]],
  [],
]);

const GLYPH_SHOCK = Object.freeze([
  [[4, 2]],
  [[3, 2]],
  [[2, 3]],
  [[1, 5]],
  [[3, 3]],
  [[2, 2]],
  [[1, 2]],
  [[1, 1]],
]);

const GLYPH_MAGIC = Object.freeze([
  [[3, 1]],
  [[3, 1]],
  [[2, 3]],
  [[0, 7]],
  [[2, 3]],
  [[3, 1]],
  [[3, 1]],
  [],
]);

const ELEM_GLYPHS = Object.freeze([GLYPH_FIRE, GLYPH_COLD, GLYPH_POISON, GLYPH_SHOCK, GLYPH_MAGIC]);

/** @type {{ isSwingHeld?: (() => boolean) | null, isActionHeld?: ((action: string) => boolean) | null, isClimbing?: (() => boolean) | null, isModernMouseCombat?: (() => boolean) | null }} */
let _readers = {};
/** @type {(() => boolean) | null} */
let _hotbarHoldReader = null;
/** @type {boolean | null} */
let _testHold = null;

/** @type {{ spell: any, entity: any, element: number, trigger: string, commit: ((act: any) => any) | null, elapsed: number, duration: number, postRecoverS: number, moveSpeedMult: number, profile: any, audio: any, say: ((msg: string) => void) | null } | null} */
let _active = null;
let _flashAlpha = 0;
/** @type {readonly number[]} */
let _flashColor = ELEM_COLORS[4];

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function normElement(el) {
  const n = Number(el);
  return Number.isInteger(n) && n >= 0 && n <= 4 ? n : 4;
}

function resolveTuningBucket(mode = null) {
  const m = mode === 'hard' || mode === 'light' ? mode : tacticalCastMode() === 'hard' ? 'hard' : 'light';
  return m;
}

/** Current player casting pace mode ('dfu' | 'standard' | 'light' | 'hard'). */
export function tacticalCastMode() {
  const v = getPref('tacticalSpellcasting');
  if (v === TACTICAL_CAST_MODES.DFU || v === TACTICAL_CAST_MODES.STANDARD || v === TACTICAL_CAST_MODES.LIGHT || v === TACTICAL_CAST_MODES.HARD) {
    return v;
  }
  return TACTICAL_CAST_MODES.STANDARD;
}

export const isDfuCastMode = () => tacticalCastMode() === TACTICAL_CAST_MODES.DFU;
export const tacticalCastEnabled = () => {
  const m = tacticalCastMode();
  return m === TACTICAL_CAST_MODES.LIGHT || m === TACTICAL_CAST_MODES.HARD;
};

export function getTacticalCastTuning(mode = null) {
  return { ..._tuning[resolveTuningBucket(mode)] };
}

export function setTacticalCastTuning(key, value, mode = null) {
  const bucket = resolveTuningBucket(mode);
  const cfg = _tuning[bucket];
  if (!Object.prototype.hasOwnProperty.call(cfg, key)) {
    return { ok: false, error: `Unknown tuning key "${String(key)}".` };
  }
  if (key === 'costBasis') {
    const s = String(value);
    if (!VALID_COST_BASIS.has(s)) {
      return { ok: false, error: `costBasis must be one of: baseSp, actualSp, hybrid.` };
    }
    cfg.costBasis = s;
    return { ok: true, mode: bucket, key, value: s };
  }
  if (key === 'useCastSpeedMods') {
    const b = typeof value === 'boolean' ? value : String(value).toLowerCase() === 'true' || value === 1 || value === '1';
    cfg.useCastSpeedMods = b;
    return { ok: true, mode: bucket, key, value: b };
  }
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return { ok: false, error: `Value for "${key}" must be a finite number.` };
  }
  cfg[key] = num;
  if (cfg.minCastS > cfg.maxCastS) cfg.maxCastS = cfg.minCastS;
  return { ok: true, mode: bucket, key, value: num };
}

export function resetTacticalCastTuning(mode = null) {
  if (mode === 'light' || mode === 'hard') {
    _tuning[mode] = { ...DEFAULT_TACTICAL_CAST_TUNING[mode] };
    return;
  }
  _tuning.light = { ...DEFAULT_TACTICAL_CAST_TUNING.light };
  _tuning.hard = { ...DEFAULT_TACTICAL_CAST_TUNING.hard };
}

export function dumpTacticalCastTuning(mode = null) {
  if (mode === 'light' || mode === 'hard') {
    return JSON.stringify(_tuning[mode], null, 2);
  }
  return JSON.stringify({ light: _tuning.light, hard: _tuning.hard }, null, 2);
}

if (typeof globalThis !== 'undefined') {
  globalThis.__tacticalCastTuning = {
    get: getTacticalCastTuning,
    set: setTacticalCastTuning,
    reset: resetTacticalCastTuning,
    dump: dumpTacticalCastTuning,
  };
}

/** Determine the dominant magic skill for a spell record (classic + CSF + mod schools). */
export function dominantSpellSchool(spell, entity = null) {
  if (typeof spell?.customSchool === 'string' && isSkillActive(spell.customSchool)) {
    return spell.customSchool;
  }
  const effects = Array.isArray(spell?.effects) ? spell.effects : [];
  let bestEff = null;
  let bestGold = -1;
  for (const e of effects) {
    if (!isRealEffect(e)) continue;
    if (!bestEff) bestEff = e;
    const c = effectCost(e, () => 50, { online: false });
    if (c.gold > bestGold) {
      bestGold = c.gold;
      bestEff = e;
    }
  }
  if (bestEff) return castSchool(entity, spell, bestEff);
  return SKILLS.Destruction;
}

/** Canonical governing attribute ('willpower', 'intelligence', 'endurance', etc.) for a skill id. */
export function governingStatForSpellSkill(skillId) {
  if (typeof skillId === 'number') {
    return SKILL_GOVERNING_STAT[skillId] ?? 'willpower';
  }
  return governingStatForCustomSkill(skillId) ?? 'willpower';
}

function baseSpellCostSp(spell, actualRes) {
  const effects = Array.isArray(spell?.effects) ? spell.effects : [];
  if (effects.some((e) => e && e.type === 50 && (e.subType & 0xff) === 255)) return 250;
  if (effects.some((e) => e && e.type === 52 && (e.subType & 0xff) === 255)) return 500;
  if (Number.isFinite(spell?.baseCastingCost) && spell.baseCastingCost > 0) {
    return Math.max(CAST_COST_FLOOR, Math.round(spell.baseCastingCost));
  }
  if (spell?.pvpKitCost > 0) return Math.trunc(spell.pvpKitCost);
  if (spell?.minimumCastingCost) return CAST_COST_FLOOR;
  const gold = Number.isFinite(actualRes?.gold) ? actualRes.gold : 0;
  return Math.max(CAST_COST_FLOOR, Math.trunc((gold * (110 - 50)) / 400));
}

/** Compute dynamic cast time and full diagnostic breakdown for a spell & caster. */
export function computeTacticalCastProfile(spell, entity = null, modeOverride = null) {
  const bucket = resolveTuningBucket(modeOverride);
  const cfg = _tuning[bucket];
  const school = dominantSpellSchool(spell, entity);
  const skill = entity ? skillValue(entity, school) : 50;
  const governingStat = governingStatForSpellSkill(school);
  const attr = entity ? liveStat(entity, governingStat) : 50;

  const actualRes = spell ? calculateCastCost(spell, entity, { portMods: true }) : { gold: 0, sp: CAST_COST_FLOOR, freeCast: false };
  const rawNoFreeSp = actualRes.freeCast && spell
    ? calculateCastCost(spell, entity, { portMods: false }).sp
    : actualRes.sp;
  let actualSp = Math.max(CAST_COST_FLOOR, Number.isFinite(rawNoFreeSp) ? rawNoFreeSp : CAST_COST_FLOOR);
  if (spell && entity) {
    const pay = resolveCastPayment(entity, spell, rawNoFreeSp, { free: false, isFreeCast: false });
    if (Number.isFinite(pay?.health) && pay.health > actualSp) {
      actualSp = pay.health;
    }
  }
  const baseSp = spell ? baseSpellCostSp(spell, actualRes) : CAST_COST_FLOOR;
  const cost = cfg.costBasis === 'actualSp'
    ? actualSp
    : cfg.costBasis === 'hybrid'
      ? 0.5 * baseSp + 0.5 * actualSp
      : baseSp;

  const costAddS = cfg.costScaleS * Math.pow(Math.max(0, cost) / Math.max(1, cfg.costRefSp), cfg.costExp);
  const rawS = cfg.baseS + costAddS;

  const skillMult = clamp(1 - cfg.skillWeight * ((skill - cfg.skillPivot) / 100), cfg.skillMultMin, cfg.skillMultMax);
  const attrMult = clamp(1 - cfg.attrWeight * ((attr - cfg.attrPivot) / 100), cfg.attrMultMin, cfg.attrMultMax);

  const modsPct = cfg.useCastSpeedMods ? castSpeedModsPct(entity) : 0;
  const spd = entity ? liveStat(entity, 'speed') : 50;
  const speedPct = cfg.speedWeight ? cfg.speedWeight * ((spd - 50) / 200) * 100 : 0;
  const gearRate = clamp(1 + (modsPct + speedPct) / 100, 0.25, 3.0);

  const minS = Math.max(0.05, cfg.minCastS);
  const maxS = Math.max(minS, cfg.maxCastS);
  const durationS = clamp((rawS * skillMult * attrMult) / gearRate, minS, maxS);

  return {
    mode: bucket,
    durationS,
    postRecoverS: Math.max(0, cfg.postRecoverS),
    moveSpeedMult: clamp(cfg.moveSpeedMult, 0.1, 1.0),
    school,
    skill,
    governingStat,
    attr,
    cost,
    baseSp,
    actualSp,
    costBasis: cfg.costBasis,
    rawS,
    costAddS,
    skillMult,
    attrMult,
    gearRate,
    modsPct,
  };
}

/** Register live hold-state readers from the active scene host. */
export function setTacticalCastHoldReaders(readers = {}) {
  _readers = readers ?? {};
}

/** Register hotbar slot hold reader from enhancedHotbar. */
export function setHotbarHoldReader(fn) {
  _hotbarHoldReader = typeof fn === 'function' ? fn : null;
}

/** Test-only override for hold-button state (null clears override). */
export function setTacticalCastTestHold(v) {
  _testHold = v == null ? null : !!v;
}

/** Query whether the cast trigger for this channel is currently held down. */
export function isTacticalCastTriggerDown(trigger = 'any') {
  if (_testHold !== null) return _testHold;
  const swingDown = !!_readers.isSwingHeld?.();
  const actDown = !!_readers.isActionHeld?.('ActivateCenterObject') || (!!_readers.isModernMouseCombat?.() && swingDown);
  const recastDown = !!_readers.isActionHeld?.('RecastSpell');
  const hotbarDown = !!_hotbarHoldReader?.();
  if (trigger === 'swing') return swingDown;
  if (trigger === 'activate') return actDown;
  if (trigger === 'recast') return recastDown;
  if (trigger === 'hotbar') return hotbarDown;
  return swingDown || actDown || recastDown || hotbarDown;
}

export const isTacticalCasting = () => _active !== null;
export const tacticalCastProgress = () => (_active ? clamp(_active.elapsed / Math.max(0.01, _active.duration), 0, 1) : 0);
export const tacticalCastElement = () => (_active ? _active.element : -1);
export const tacticalCastSpell = () => (_active ? _active.spell : null);

/** Classic 2D spell hands windup frame (0..4) during channeling, or -1 when idle. */
export function tacticalCastFrameIndex() {
  if (!_active) return -1;
  return Math.min(4, Math.floor(tacticalCastProgress() * 5));
}

function playCastCue(audio, stage) {
  const play = audio?.playOneShot;
  if (typeof play !== 'function') return;
  try {
    if (stage === 'start') {
      play.call(audio, SOUND.EquipLeather, 0.16, 1.38);
    } else if (stage === 'cancel') {
      play.call(audio, SOUND.SwingLowPitch, 0.18, 0.65);
    }
  } catch {
    /* ignore audio errors in headless or partial stubs */
  }
}

/** @type {{ tacticalRelease?: boolean, postRecoverS?: number } | null} */
let _pendingReleaseOpts = null;

/** One-shot release animation options handed from hostMagic to weaponRig.castSpellAnim. */
export function setTacticalReleaseOpts(opts) {
  _pendingReleaseOpts = opts ?? null;
}

/** Consume one-shot release animation options inside weaponRig.castSpellAnim. */
export function takeTacticalReleaseOpts() {
  const o = _pendingReleaseOpts;
  _pendingReleaseOpts = null;
  return o;
}

/** Begin a hold-to-cast channel for the player.
 * @param {{ spell?: any, entity?: any, trigger?: string, commit?: ((act: any) => any) | null, audio?: any, say?: ((msg: string) => void) | null }} [opts]
 */
export function tryStartTacticalCast({ spell, entity = null, trigger = 'any', commit = null, audio = null, say = null } = {}) {
  if (!tacticalCastEnabled() || !spell) return false;
  if (_active || isTacticalConsuming() || knockedDown() || playerStaggerLocked()) return false;
  const profile = computeTacticalCastProfile(spell, entity);
  const element = normElement(spell.element);
  _active = {
    spell,
    entity,
    element,
    trigger,
    commit,
    elapsed: 0,
    duration: profile.durationS,
    postRecoverS: profile.postRecoverS,
    moveSpeedMult: profile.moveSpeedMult,
    profile,
    audio,
    say,
  };
  setTacticalCastSpeedMult(profile.moveSpeedMult);
  playCastCue(audio, 'start');
  if (!prefersReducedMotion()) {
    const m = techniqueMotion();
    if (m > 0) kickFx({ pitch: -0.45 }, null, 0.45 * m);
  }
  return true;
}

/** Cancel an active tactical cast channel without spending Magicka. */
export function cancelTacticalCast({ interrupted = false, say = null } = {}) {
  if (!_active) return false;
  const audio = _active.audio;
  const sayFn = say ?? _active.say;
  _active = null;
  setTacticalCastSpeedMult(1);
  if (interrupted) {
    playCastCue(audio, 'cancel');
    sayFn?.(t('tacticalCast.interrupted', 'Casting interrupted!'));
  }
  return true;
}

/** Hard reset (scene transition, save load, or test cleanup). */
export function resetTacticalCast({ clearReaders = false } = {}) {
  _active = null;
  setTacticalCastSpeedMult(1);
  _flashAlpha = 0;
  _flashColor = ELEM_COLORS[4];
  _testHold = null;
  _pendingReleaseOpts = null;
  if (clearReaders) {
    _readers = {};
    _hotbarHoldReader = null;
  }
}

/** Step the active tactical cast channel in live unpaused gameplay time. */
export function stepTacticalCast(
  rawDt,
  { paused = false, entity = null, paralyzed = false, climbing = null, silenced = false, holdDown = null, audio = null, say = null } = {},
) {
  if (paused) {
    if (_active) cancelTacticalCast({ interrupted: false });
    return;
  }
  if (!(rawDt > 0)) return;
  const dt = Math.min(MAX_STEP_DT, rawDt);

  if (_flashAlpha > 0) {
    _flashAlpha = Math.max(0, _flashAlpha - (0.18 / FLASH_DECAY_S) * dt);
  }

  if (!_active) return;

  if (!tacticalCastEnabled()) {
    cancelTacticalCast({ interrupted: false });
    return;
  }

  const dead = !!entity && !(entity.health > 0);
  const isClimb = climbing != null ? !!climbing : !!_readers.isClimbing?.();
  if (dead || paralyzed || knockedDown() || playerStaggerLocked() || isClimb || silenced || isTacticalConsuming()) {
    cancelTacticalCast({ interrupted: !dead, say: say ?? _active.say });
    return;
  }

  const heldNow = holdDown != null ? !!holdDown : isTacticalCastTriggerDown(_active.trigger);
  if (!heldNow) {
    cancelTacticalCast({ interrupted: false });
    return;
  }

  _active.elapsed += dt;
  if (_active.elapsed >= _active.duration) {
    const act = _active;
    _active = null;
    setTacticalCastSpeedMult(1);
    if (audio && !act.audio) act.audio = audio;
    const ok = act.commit?.(act);
    if (ok !== false) {
      _flashColor = ELEM_COLORS[act.element] ?? ELEM_COLORS[4];
      _flashAlpha = 0.18;
    }
  }
}

/** Draw zero-art progress bar, elemental pixel glyph, and completion edge tint on the HUD. */
export function drawTacticalCastHud(renderer, canvas, { cursorActive = false, largeHudHeight = 0, scale = 1 } = {}) {
  if (!renderer?.drawScreenQuad || !canvas || cursorActive) return;
  if (!_active && _flashAlpha <= 0.005) return;

  const w = Number(canvas.width) || 320;
  const h = Number(canvas.height) || 200;

  if (_flashAlpha > 0.005) {
    _flashRgba[0] = _flashColor[0];
    _flashRgba[1] = _flashColor[1];
    _flashRgba[2] = _flashColor[2];
    _flashRgba[3] = _flashAlpha;
    const edge = Math.max(4, Math.round(Math.min(w, h) * 0.032));
    renderer.drawScreenQuad(null, { x: 0, y: 0, w, h: edge }, undefined, _flashRgba);
    renderer.drawScreenQuad(null, { x: 0, y: h - edge, w, h: edge }, undefined, _flashRgba);
    renderer.drawScreenQuad(null, { x: 0, y: edge, w: edge, h: h - edge * 2 }, undefined, _flashRgba);
    renderer.drawScreenQuad(null, { x: w - edge, y: edge, w: edge, h: h - edge * 2 }, undefined, _flashRgba);
  }

  if (!_active) return;

  const s = Math.max(0.75, Number(scale) || 1);
  const progress = clamp(_active.elapsed / Math.max(0.01, _active.duration), 0, 1);
  const barW = Math.round(76 * s);
  const barH = Math.max(6, Math.round(8 * s));
  const px = Math.max(1, Math.round(s));
  const iconGap = Math.round(5 * s);
  const iconW = 7 * px;
  const totalW = iconW + iconGap + barW;

  const cx = Math.round(w * 0.5);
  const cy = Math.round(crosshairCentreY(h, largeHudHeight) + 28 * s);
  const startX = Math.round(cx - totalW * 0.5);

  const col = ELEM_COLORS[_active.element] ?? ELEM_COLORS[4];
  _iconCol[0] = col[0];
  _iconCol[1] = col[1];
  _iconCol[2] = col[2];
  _iconCol[3] = 0.95;

  const glyph = ELEM_GLYPHS[_active.element] ?? GLYPH_MAGIC;
  const iconY = Math.round(cy - 4 * px);
  for (let r = 0; r < glyph.length; r++) {
    const spans = glyph[r];
    for (let j = 0; j < spans.length; j++) {
      const span = spans[j];
      renderer.drawScreenQuad(
        null,
        { x: startX + span[0] * px, y: iconY + r * px, w: span[1] * px, h: px },
        undefined,
        _iconCol,
      );
    }
  }

  const barX = startX + iconW + iconGap;
  const barY = Math.round(cy - barH * 0.5);
  const pad = Math.max(1, Math.round(s));

  renderer.drawScreenQuad(null, { x: barX - pad, y: barY - pad, w: barW + pad * 2, h: barH + pad * 2 }, undefined, _borderCol);
  renderer.drawScreenQuad(null, { x: barX, y: barY, w: barW, h: barH }, undefined, _bgCol);

  const fillW = Math.round(barW * progress);
  if (fillW > 0) {
    const boost = progress >= 0.85 ? 0.14 : 0;
    _fillCol[0] = Math.min(1, col[0] + boost);
    _fillCol[1] = Math.min(1, col[1] + boost);
    _fillCol[2] = Math.min(1, col[2] + boost);
    _fillCol[3] = 0.95;
    renderer.drawScreenQuad(null, { x: barX, y: barY, w: fillW, h: barH }, undefined, _fillCol);
  }
}

/** Diagnostic snapshot for QA console commands and tests. */
export function tacticalCastDebugState(entity = null, spell = null) {
  const sp = spell ?? _active?.spell ?? null;
  const profile = sp ? computeTacticalCastProfile(sp, entity ?? _active?.entity ?? null) : null;
  return {
    mode: tacticalCastMode(),
    enabled: tacticalCastEnabled(),
    active: _active !== null,
    element: _active?.element ?? -1,
    elapsed: _active ? Number(_active.elapsed.toFixed(3)) : 0,
    duration: _active ? Number(_active.duration.toFixed(3)) : (profile ? Number(profile.durationS.toFixed(3)) : 0),
    progress: Number(tacticalCastProgress().toFixed(3)),
    speedMult: tacticalCastSpeedMult(),
    profile,
  };
}
