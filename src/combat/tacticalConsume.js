// @ts-check
// TACTICAL-CONSUMABLES: Optional real-time anti-abuse for combat consumables (potions, food, water, RRI bandages).
// When `prefs.tacticalConsumables` is true and the player is in combat, using a standard consumable closes the
// inventory, lowers first-person hands, slows on-foot movement, locks attacks/blocks/spells, and commits the item
// after 1.3s of live unpaused gameplay time. Special bottles (Elixir of Unlife, ES Relics, quest items) remain instant.

import { getPref } from '../systems/uiPrefs.js';
import { t } from '../systems/textManager.js';
import { potionBundleForItem } from '../systems/potions.js';
import { ELIXIR_OF_UNLIFE_KEY, HEAL_SPELL_POINTS_KEY } from '../systems/potionRecipes.js';
import { isPotion } from '../systems/item/itemKinds.js';
import { isFood, isWaterskin, waterIn, DRINK_KG, foodStage, FOOD_STAGE } from '../systems/survival/food.js';
import { BANDAGE_TEMPLATE } from '../systems/roleplayRealismItems/rriRealism.js';
import { rriModule } from '../systems/roleplayRealismItems/rriItems.js';
import { knockedDown, playerStaggerLocked } from '../systems/blowEffects.js';
import { kickFx, techniqueMotion } from './technique/techniqueFx.js';
import { prefersReducedMotion } from '../systems/hitFlash.js';
import { crosshairCentreY } from '../ui/hud/hudCrosshair.js';
import { SOUND } from '../systems/soundClips.js';

export const TACTICAL_CONSUME_DURATION_S = 1.3;
export const TACTICAL_CONSUME_SPEED_MULT = 0.55;
export const TACTICAL_CONSUME_HARM_TAIL_MS = 3000;
export const TACTICAL_CONSUME_HANDS_DIP = 0.55;

const HAND_EASE_S = 0.15;
const FLASH_DECAY_S = 0.35;
const PULSE_1_S = 0.42;
const PULSE_2_S = 0.86;
const MAX_STEP_DT = 0.1;

// Preallocated RGB tuples for zero-GC classification and HUD rendering
const COL_HEALTH = Object.freeze([0.88, 0.22, 0.22]);
const COL_MAGICKA = Object.freeze([0.25, 0.52, 0.96]);
const COL_CURE = Object.freeze([0.24, 0.78, 0.42]);
const COL_BUFF = Object.freeze([0.76, 0.48, 0.92]);
const COL_FOOD = Object.freeze([0.92, 0.64, 0.24]);
const COL_DRINK = Object.freeze([0.28, 0.72, 0.94]);
const COL_BANDAGE = Object.freeze([0.92, 0.88, 0.82]);
const COL_POISON = Object.freeze([0.32, 0.86, 0.24]);

const _bgCol = [0.06, 0.06, 0.08, 0.78];
const _borderCol = [0.78, 0.75, 0.68, 0.85];
const _fillCol = [0, 0, 0, 0.95];
const _iconCol = [0, 0, 0, 0.95];
const _flashRgba = [0, 0, 0, 0];

// Procedural 7x9 pixel glyphs: [xStart, width] spans per row (zero textures required)
const GLYPH_BOTTLE = Object.freeze([
  [[2, 3]],
  [[2, 3]],
  [[1, 5]],
  [[0, 7]],
  [[0, 7]],
  [[0, 7]],
  [[0, 7]],
  [[1, 5]],
]);

const GLYPH_CROSS = Object.freeze([
  [[2, 3]],
  [[2, 3]],
  [[0, 7]],
  [[0, 7]],
  [[0, 7]],
  [[2, 3]],
  [[2, 3]],
  [],
]);

const GLYPH_FOOD = Object.freeze([
  [[2, 3]],
  [[1, 5]],
  [[0, 7]],
  [[0, 7]],
  [[0, 7]],
  [[1, 5]],
  [[2, 3]],
  [],
]);

/** @type {{ inCombat?: (() => boolean) | null, isClimbing?: (() => boolean) | null, audio?: any, say?: ((msg: string) => void) | null }} */
let _host = {};

/** @type {{ item: any, collection: any[] | null, cls: { kind: string, sub: string, color: readonly number[] }, commit: (() => any) | null, elapsed: number, duration: number, pulseStage: number, name: string, audio: any, say: ((msg: string) => void) | null } | null} */
let _active = null;
let _dip = 0;
let _flashAlpha = 0;
/** @type {readonly number[]} */
let _flashColor = COL_HEALTH;

/** Whether the Real-Time Combat Consumables toggle is enabled. */
export const tacticalConsumablesOn = () => getPref('tacticalConsumables') === true;

/** Whether a tactical consumable channel is currently in progress. */
export const isTacticalConsuming = () => _active !== null;

/** Movement speed multiplier during tactical consumption (1 when inactive). */
export const tacticalConsumeSpeedMult = () => (_active ? TACTICAL_CONSUME_SPEED_MULT : 1);

/** First-person hands dip in screen heights (0..0.55) to lower weapons/arms cleanly. */
export const tacticalConsumeHandsDip = () => _dip;

/**
 * Classify an item for tactical real-time consumption.
 * Returns null for non-consumables, exempt special bottles/relics, or items that immediately refuse.
 * @param {any} item
 * @returns {{ kind: 'potion'|'food'|'drink'|'bandage', sub: string, color: readonly number[] } | null}
 */
export function classifyTacticalConsumable(item, { potionRefused = false } = {}) {
  if (!item || typeof item !== 'object') return null;
  if (item.questItem || item.esArtifact || item.artifact) return null;

  if (isPotion(item)) {
    if (item.potionRecipeKey === ELIXIR_OF_UNLIFE_KEY) return null;
    if (potionRefused) return null;
    if (item.alch?.kind === 'poison') {
      return { kind: 'potion', sub: 'poison', color: COL_POISON };
    }
    const effects = potionBundleForItem(item)?.effects ?? [];
    const primary = effects[0];
    let sub = 'buff';
    let color = COL_BUFF;
    if (primary) {
      if (primary.type === 10 && primary.subType === 8) {
        sub = 'health';
        color = COL_HEALTH;
      } else if (primary.key === HEAL_SPELL_POINTS_KEY) {
        sub = 'magicka';
        color = COL_MAGICKA;
      } else if (
        (primary.type === 10 && primary.subType === 9) ||
        (primary.type === 3 && (primary.subType === 0 || primary.subType === 1))
      ) {
        sub = 'cure';
        color = COL_CURE;
      }
    }
    return { kind: 'potion', sub, color };
  }

  if (
    item.templateIndex === BANDAGE_TEMPLATE &&
    (item.group === 'UselessItems2' || item.group == null) &&
    rriModule('bandaging')
  ) {
    return { kind: 'bandage', sub: 'bandage', color: COL_BANDAGE };
  }

  if (isWaterskin(item)) {
    if (waterIn(item) < DRINK_KG) return null;
    return { kind: 'drink', sub: 'drink', color: COL_DRINK };
  }

  if (isFood(item)) {
    if (foodStage(item) >= FOOD_STAGE.Putrid) return null;
    return { kind: 'food', sub: 'food', color: COL_FOOD };
  }

  return null;
}

/** Register active scene host callbacks for combat/climbing/audio/HUD text. */
export function setTacticalConsumeHost(host = {}) {
  _host = host ?? {};
}

function playCue(audio, kind, stage) {
  const play = audio?.playOneShot;
  if (typeof play !== 'function') return;
  try {
    if (stage === 'start') {
      play.call(audio, SOUND.EquipLeather, 0.28, 1.25);
    } else if (stage === 'pulse1' || stage === 'pulse2') {
      const pitchBase = stage === 'pulse1' ? 1.0 : 0.92;
      if (kind === 'potion' || kind === 'drink') {
        play.call(audio, SOUND.SplashLarge, 0.14, 1.75 * pitchBase);
      } else if (kind === 'bandage') {
        play.call(audio, SOUND.EquipLeather, 0.22, 1.1 * pitchBase);
      } else {
        play.call(audio, SOUND.SwingLowPitch, 0.16, 0.72 * pitchBase);
      }
    } else if (stage === 'finish') {
      if (kind === 'bandage') {
        play.call(audio, SOUND.EquipLeather, 0.36, 0.95);
      } else if (kind === 'drink') {
        play.call(audio, SOUND.SplashLarge, 0.18, 1.5);
      } else if (kind === 'food') {
        play.call(audio, SOUND.SwingLowPitch, 0.2, 0.8);
      }
    } else if (stage === 'cancel') {
      play.call(audio, SOUND.SwingLowPitch, 0.2, 0.6);
    }
  } catch {
    /* ignore audio errors in headless or partial stubs */
  }
}

function nodCamera(stage) {
  if (prefersReducedMotion()) return;
  const m = techniqueMotion();
  if (!(m > 0)) return;
  const pitch = stage === 0 ? 1.1 : 1.35;
  const roll = stage === 0 ? 0.65 : -0.55;
  kickFx({ pitch, roll }, null, 0.7 * m);
}

/**
 * Attempt to begin a tactical real-time consumable channel from `useItem`.
 * Returns null if the toggle is off, the player is out of combat, or the item is exempt/refused.
 * @param {any} item
 * @param {any[] | null} collection
 * @param {{ commit?: (() => any) | null, hostOverride?: any, name?: string, potionRefused?: boolean }} [opts]
 */
export function tryStartTacticalConsume(
  item,
  collection,
  { commit = null, hostOverride = null, name = '', potionRefused = false } = {},
) {
  if (!tacticalConsumablesOn()) return null;
  const cls = classifyTacticalConsumable(item, { potionRefused });
  if (!cls) return null;

  const host = hostOverride ?? _host;
  let inCombat = false;
  try {
    inCombat = !!host?.inCombat?.();
  } catch {
    inCombat = false;
  }
  if (!inCombat) return null;

  if (_active) {
    return {
      kind: 'refused',
      refused: true,
      text: t('tacticalConsume.busy', 'Your hands are already busy.'),
    };
  }

  let climbing = false;
  try {
    climbing = !!host?.isClimbing?.();
  } catch {
    climbing = false;
  }
  if (climbing) {
    return {
      kind: 'refused',
      refused: true,
      text: t('tacticalConsume.climbing', 'You cannot use that while climbing.'),
    };
  }

  _active = {
    item,
    collection: Array.isArray(collection) ? collection : null,
    cls,
    commit,
    elapsed: 0,
    duration: TACTICAL_CONSUME_DURATION_S,
    pulseStage: 0,
    name: name ?? '',
    audio: host?.audio ?? null,
    say: host?.say ?? null,
  };

  playCue(_active.audio, cls.kind, 'start');
  if (!prefersReducedMotion()) {
    const m = techniqueMotion();
    if (m > 0) kickFx({ pitch: -0.7 }, null, 0.55 * m);
  }

  return {
    kind: 'consuming',
    consumeKind: cls.kind,
    closesWindow: true,
    popToHUD: true,
  };
}

/**
 * Cancel an active consumable channel without consuming the item.
 * @param {{ interrupted?: boolean, say?: ((msg: string) => void) | null }} [opts]
 */
export function cancelTacticalConsume({ interrupted = false, say = null } = {}) {
  if (!_active) return false;
  const audio = _active.audio;
  const sayFn = say ?? _active.say;
  _active = null;
  if (interrupted) {
    playCue(audio, 'potion', 'cancel');
    sayFn?.(t('tacticalConsume.interrupted', 'Interrupted!'));
  }
  return true;
}

/** Hard reset (scene transition, save load, or test cleanup). */
export function resetTacticalConsume({ clearHost = false } = {}) {
  _active = null;
  _dip = 0;
  _flashAlpha = 0;
  _flashColor = COL_HEALTH;
  if (clearHost) _host = {};
}

/**
 * Step the tactical consumable timer in live unpaused gameplay time.
 * @param {number} rawDt
 * @param {{ paused?: boolean, entity?: any, paralyzed?: boolean, inCombat?: (() => boolean) | null, isClimbing?: (() => boolean) | null, audio?: any, say?: ((msg: string) => void) | null }} [ctx]
 */
export function stepTacticalConsume(
  rawDt,
  { paused = false, entity = null, paralyzed = false, inCombat = null, isClimbing = null, audio = null, say = null } = {},
) {
  if (inCombat || isClimbing || audio || say) {
    _host = {
      inCombat: inCombat ?? _host.inCombat ?? null,
      isClimbing: isClimbing ?? _host.isClimbing ?? null,
      audio: audio ?? _host.audio ?? null,
      say: say ?? _host.say ?? null,
    };
  }

  if (paused || !(rawDt > 0)) return;
  const dt = Math.min(MAX_STEP_DT, rawDt);

  if (_flashAlpha > 0) {
    _flashAlpha = Math.max(0, _flashAlpha - (0.22 / FLASH_DECAY_S) * dt);
  }

  if (!_active) {
    if (_dip > 0) {
      _dip = Math.max(0, _dip - (TACTICAL_CONSUME_HANDS_DIP / HAND_EASE_S) * dt);
    }
    return;
  }

  if (!tacticalConsumablesOn()) {
    cancelTacticalConsume();
    return;
  }

  const dead = !!entity && !(entity.health > 0);
  const climbing = !!(isClimbing ?? _host.isClimbing)?.();
  if (dead || paralyzed || knockedDown() || playerStaggerLocked() || climbing) {
    cancelTacticalConsume({ interrupted: !dead, say: say ?? _active.say });
    return;
  }

  _active.elapsed += dt;
  const left = _active.duration - _active.elapsed;

  // Smooth hand dip: lower over first 0.15s, hold, then begin raising over last 0.15s
  const targetDip = left <= HAND_EASE_S ? TACTICAL_CONSUME_HANDS_DIP * Math.max(0, left / HAND_EASE_S) : TACTICAL_CONSUME_HANDS_DIP;
  if (_dip < targetDip) {
    _dip = Math.min(targetDip, _dip + (TACTICAL_CONSUME_HANDS_DIP / HAND_EASE_S) * dt);
  } else {
    _dip = Math.max(targetDip, _dip - (TACTICAL_CONSUME_HANDS_DIP / HAND_EASE_S) * dt);
  }

  if (_active.pulseStage === 0 && _active.elapsed >= PULSE_1_S) {
    _active.pulseStage = 1;
    playCue(_active.audio ?? _host.audio, _active.cls.kind, 'pulse1');
    nodCamera(0);
  } else if (_active.pulseStage === 1 && _active.elapsed >= PULSE_2_S) {
    _active.pulseStage = 2;
    playCue(_active.audio ?? _host.audio, _active.cls.kind, 'pulse2');
    nodCamera(1);
  }

  if (_active.elapsed >= _active.duration) {
    const act = _active;
    _active = null;
    if (act.collection && !act.collection.includes(act.item)) return;
    const res = act.commit?.();
    if (!res?.refused) {
      _flashColor = act.cls.color;
      _flashAlpha = 0.22;
      playCue(act.audio ?? _host.audio, act.cls.kind, 'finish');
    }
    const sayFn = act.say ?? _host.say;
    if (res?.text) {
      sayFn?.(res.text);
    } else if (res?.kind === 'bandaged' && res.healed > 0) {
      sayFn?.(t('tacticalConsume.bandaged', 'You bandage your wounds.'));
    }
  }
}

/**
 * Draw the zero-art progress bar, procedural pixel glyph, and completion edge tint on the HUD.
 */
export function drawTacticalConsumeHud(renderer, canvas, { cursorActive = false, largeHudHeight = 0, scale = 1 } = {}) {
  if (!renderer?.drawScreenQuad || !canvas || cursorActive) return;
  if (!_active && _flashAlpha <= 0.005) return;

  const w = Number(canvas.width) || 320;
  const h = Number(canvas.height) || 200;

  if (_flashAlpha > 0.005) {
    _flashRgba[0] = _flashColor[0];
    _flashRgba[1] = _flashColor[1];
    _flashRgba[2] = _flashColor[2];
    _flashRgba[3] = _flashAlpha;
    const edge = Math.max(4, Math.round(Math.min(w, h) * 0.038));
    renderer.drawScreenQuad(null, { x: 0, y: 0, w, h: edge }, undefined, _flashRgba);
    renderer.drawScreenQuad(null, { x: 0, y: h - edge, w, h: edge }, undefined, _flashRgba);
    renderer.drawScreenQuad(null, { x: 0, y: edge, w: edge, h: h - edge * 2 }, undefined, _flashRgba);
    renderer.drawScreenQuad(null, { x: w - edge, y: edge, w: edge, h: h - edge * 2 }, undefined, _flashRgba);
  }

  if (!_active) return;

  const s = Math.max(0.75, Number(scale) || 1);
  const progress = Math.max(0, Math.min(1, _active.elapsed / _active.duration));
  const barW = Math.round(76 * s);
  const barH = Math.max(6, Math.round(8 * s));
  const px = Math.max(1, Math.round(s));
  const iconGap = Math.round(5 * s);
  const iconW = 7 * px;
  const totalW = iconW + iconGap + barW;

  const cx = Math.round(w * 0.5);
  const cy = Math.round(crosshairCentreY(h, largeHudHeight) + 28 * s);
  const startX = Math.round(cx - totalW * 0.5);

  const col = _active.cls.color;
  _iconCol[0] = col[0];
  _iconCol[1] = col[1];
  _iconCol[2] = col[2];
  _iconCol[3] = 0.95;

  const glyph =
    _active.cls.kind === 'bandage' ? GLYPH_CROSS : _active.cls.kind === 'food' ? GLYPH_FOOD : GLYPH_BOTTLE;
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
    _fillCol[0] = col[0];
    _fillCol[1] = col[1];
    _fillCol[2] = col[2];
    _fillCol[3] = 0.95;
    renderer.drawScreenQuad(null, { x: barX, y: barY, w: fillW, h: barH }, undefined, _fillCol);
  }
}

/** Diagnostic snapshot for QA console commands and tests. */
export function tacticalConsumeDebugState() {
  let inCombat = false;
  try {
    inCombat = !!_host?.inCombat?.();
  } catch {
    inCombat = false;
  }
  return {
    enabled: tacticalConsumablesOn(),
    inCombat,
    active: _active !== null,
    kind: _active?.cls.kind ?? null,
    sub: _active?.cls.sub ?? null,
    elapsed: _active ? Number(_active.elapsed.toFixed(3)) : 0,
    duration: _active?.duration ?? TACTICAL_CONSUME_DURATION_S,
    handsDip: Number(_dip.toFixed(3)),
    speedMult: tacticalConsumeSpeedMult(),
  };
}
