// @ts-check
// ═══════════════════════════════════════════════════════════════════
// SKYRIM-LIKE ALCHEMY — TIMED WEAPON POISONS (Daggerfall Forever)
//
// Timed weapon coatings (45..105s + Brewer/Potent) for melee weapons,
// bows, and boundConjured weapons (excluding Hand Wraps, ammo, guns).
// Dual Wield auto-selection on hotbar, zero-GC tick, Rest/Travel
// evaporation, WeakMap Per-Target ICD, and canonical strike listener.
// ═══════════════════════════════════════════════════════════════════

import { EQUIP_SLOTS, equipTableOf } from '../equip.js';
import { isHandWraps } from '../../characters/handWrapsIds.js';
import { isGunTemplate } from '../../characters/thunderlockIds.js';
import { isAmmunition } from '../item/itemTemplates.js';
import { registerPlayerStrikeListener } from '../../combat/formulas.js';
import { registerModSaveData } from '../modSaveData.js';
import { playerDoor } from '../playerDoor.js';
import { EFFECT_FLAGS, careerTolerance } from '../spellcast.js';
import { effectiveRaceTemplate } from '../racialOverhaulData.js';
import { MOBILE_TYPES } from '../../characters/mobile/mobileTypes.js';
import { t } from '../textManager.js';
import { alchemyEffectById, alchemyEffectName, buildAlchemyEffectEntry } from './alchemyEffects.js';

const REST_EVAPORATION_MIN = 10;

/** @type {WeakMap<object, Map<string, number>>} */
let _targetIcd = new WeakMap();
let _lastMinutes = null;

/** Test seam to reset ICD map & minute marker. */
export function _resetWeaponPoisonForTests() {
  _targetIcd = new WeakMap();
  _lastMinutes = null;
}

registerModSaveData('alchemyPoisonRuntime', {
  newSaveData: () => null,
  getSaveData: () => null,
  restoreSaveData: () => _resetWeaponPoisonForTests(),
  newGame: () => _resetWeaponPoisonForTests(),
});

/**
 * Whether a weapon item can receive an alchemical poison coating.
 * Excludes Hand Wraps, ammunition, and firearms; allows melee, bows, and boundConjured.
 * @param {any} item
 */
export function isPoisonableWeapon(item) {
  if (!item || typeof item !== 'object') return false;
  if (item.group !== 'Weapons') return false;
  if (isHandWraps(item)) return false;
  if (isAmmunition(item)) return false;
  if (isGunTemplate(item.templateIndex)) return false;
  return true;
}

/**
 * Return eligible equipped poisonable weapons for `entity` (`right` and/or `left`).
 * @param {any} entity
 * @returns {Array<{ slot: 'right'|'left', equipSlot: number, item: any }>}
 */
export function equippedPoisonableWeapons(entity) {
  const slots = equipTableOf(entity);
  if (!slots) return [];
  const out = [];
  const right = slots[EQUIP_SLOTS.RightHand] ?? null;
  if (isPoisonableWeapon(right)) out.push({ slot: 'right', equipSlot: EQUIP_SLOTS.RightHand, item: right });
  const left = slots[EQUIP_SLOTS.LeftHand] ?? null;
  if (left && left !== right && isPoisonableWeapon(left)) {
    out.push({ slot: 'left', equipSlot: EQUIP_SLOTS.LeftHand, item: left });
  }
  return out;
}

/**
 * Pick which equipped weapon to coat with poison.
 * Dual Wield priority: right unpoisoned -> left unpoisoned -> lowest remainingS.
 * @param {any} entity
 * @param {{ explicitTarget?: any }} [opts]
 */
export function pickPoisonTargetWeapon(entity, { explicitTarget = null } = {}) {
  const list = equippedPoisonableWeapons(entity);
  if (explicitTarget && isPoisonableWeapon(explicitTarget) && list.some((entry) => entry.item === explicitTarget)) {
    return explicitTarget;
  }
  if (list.length === 0) return null;
  if (list.length === 1) return list[0].item;

  const right = list[0].item;
  const left = list[1].item;
  if (!right.alchPoison) return right;
  if (!left.alchPoison) return left;
  const rRem = Number(right.alchPoison.remainingS) || 0;
  const lRem = Number(left.alchPoison.remainingS) || 0;
  return lRem < rRem ? left : right;
}

/**
 * Apply an alchemical poison bottle onto `weapon`.
 * Keeps depth <= 3 for LOOT_DEPTH_MAX safety.
 * @param {any} weapon
 * @param {any} poisonBottle
 */
export function applyPoisonToWeapon(weapon, poisonBottle) {
  if (!isPoisonableWeapon(weapon) || !poisonBottle?.alch || poisonBottle.alch.kind !== 'poison') return false;
  const durationS = Math.max(10, Math.trunc(Number(poisonBottle.alch.durationS) || 45));
  weapon.alchPoison = {
    name: String(poisonBottle.alch.name || 'Poison').slice(0, 120),
    remainingS: durationS,
    maxS: durationS,
    effects: (poisonBottle.alch.effects ?? []).map((e) => ({
      id: String(e.id),
      mag: Math.trunc(Number(e.mag) || 0),
      dur: Math.trunc(Number(e.dur) || 0),
      ...(Number.isInteger(e.chance) ? { chance: e.chance } : {}),
    })),
  };
  return true;
}

/**
 * Clear expired/evaporated poison coatings across equipped and carried weapons.
 * @param {any} entity
 */
export function clearAllWeaponPoisons(entity) {
  if (!entity) return;
  const slots = equipTableOf(entity);
  if (slots) {
    for (const s of [EQUIP_SLOTS.RightHand, EQUIP_SLOTS.LeftHand]) {
      if (slots[s]?.alchPoison) delete slots[s].alchPoison;
    }
  }
  if (Array.isArray(entity.items)) {
    for (const it of entity.items) {
      if (it?.alchPoison) delete it.alchPoison;
    }
  }
}

/**
 * Tick equipped weapon poison timers in real unpaused gameplay time.
 * Zero allocations on hot path; evaporates coatings on Rest/Fast Travel (>10 game mins jump).
 * @param {any} entity
 * @param {number} dt
 * @param {number | null} [currentGameMinutes]
 * @param {(msg: string) => void} [say]
 */
export function tickWeaponPoisons(entity, dt, currentGameMinutes = null, say = null) {
  if (!entity) return;
  if (Number.isFinite(currentGameMinutes)) {
    if (_lastMinutes !== null && currentGameMinutes - _lastMinutes > REST_EVAPORATION_MIN) {
      clearAllWeaponPoisons(entity);
    }
    _lastMinutes = currentGameMinutes;
  }
  if (!(dt > 0)) return;
  const slots = equipTableOf(entity);
  if (!slots) return;

  const r = slots[EQUIP_SLOTS.RightHand];
  if (r?.alchPoison) {
    r.alchPoison.remainingS -= dt;
    if (r.alchPoison.remainingS <= 0) {
      const name = r.alchPoison.name;
      delete r.alchPoison;
      say?.(t('alch.poison.expired', '{poison} has worn off.', { poison: name }));
    }
  }
  const l = slots[EQUIP_SLOTS.LeftHand];
  if (l && l !== r && l.alchPoison) {
    l.alchPoison.remainingS -= dt;
    if (l.alchPoison.remainingS <= 0) {
      const name = l.alchPoison.name;
      delete l.alchPoison;
      say?.(t('alch.poison.expired', '{poison} has worn off.', { poison: name }));
    }
  }
}

/**
 * Canonical check whether `target` is immune to alchemical weapon poisons
 * (covers undead, constructs, Morrowind Bestiary, Argonian/career Poison immunity).
 * @param {any} target
 */
export function isTargetImmuneToAlchemyPoison(target) {
  if (!target || typeof target !== 'object') return false;
  if (
    target.isUndead ||
    target.isConstruct ||
    target.isClockwork ||
    target.affinity === 'Undead' ||
    target.affinity === 'Construct' ||
    target.basics?.affinity === 'Undead' ||
    target.basics?.affinity === 'Construct'
  ) {
    return true;
  }
  const mid = target.mobileType ?? target.typeId;
  if (
    mid === MOBILE_TYPES.SkeletalWarrior ||
    mid === MOBILE_TYPES.Zombie ||
    mid === MOBILE_TYPES.Ghost ||
    mid === MOBILE_TYPES.Wraith ||
    mid === MOBILE_TYPES.Mummy ||
    mid === MOBILE_TYPES.Vampire ||
    mid === MOBILE_TYPES.VampireAncient ||
    mid === MOBILE_TYPES.Lich ||
    mid === MOBILE_TYPES.AncientLich ||
    mid === MOBILE_TYPES.IronAtronach ||
    mid === MOBILE_TYPES.FleshAtronach ||
    mid === MOBILE_TYPES.IceAtronach ||
    mid === MOBILE_TYPES.FireAtronach
  ) {
    return true;
  }
  if (careerTolerance(target.career ?? {}, EFFECT_FLAGS.Poison) === 'Immune') return true;
  const rt = target.raceTemplate ?? (target.isPlayer ? effectiveRaceTemplate(target) : null);
  if (((rt?.immunityFlags ?? 0) & EFFECT_FLAGS.Poison) !== 0) {
    const tol = careerTolerance(target.career ?? {}, EFFECT_FLAGS.Poison);
    return tol !== 'LowTolerance' && tol !== 'CriticalWeakness';
  }
  return false;
}

/**
 * Process a weapon poison strike against `target` with Per-Target ICD (by effectId).
 * @param {any} attacker
 * @param {any} target
 * @param {any} weapon
 * @param {{ nowMs?: number, castOnFoe?: (t: any, b: any, opts?: any) => any }} [opts]
 */
export function triggerWeaponPoisonStrike(attacker, target, weapon, { nowMs = Date.now(), castOnFoe = null } = {}) {
  if (!attacker?.isPlayer || attacker.peer || !target || target.isPlayer || !weapon?.alchPoison) return false;
  const poison = weapon.alchPoison;
  if (!(poison.remainingS > 0) || !Array.isArray(poison.effects) || poison.effects.length === 0) return false;
  if (isTargetImmuneToAlchemyPoison(target)) return false;

  let icdMap = _targetIcd.get(target);
  if (!icdMap) {
    icdMap = new Map();
    _targetIcd.set(target, icdMap);
  }

  const readyEffects = [];
  const triggeredIds = [];
  for (const e of poison.effects) {
    const def = alchemyEffectById(e.id);
    if (!def) continue;
    if (def.id === 'paralyze' && target.staffBoss) continue;
    const readyAt = icdMap.get(def.id) ?? 0;
    if (nowMs < readyAt) continue;
    readyEffects.push(buildAlchemyEffectEntry(def, e.mag, e.dur, e.chance));
    if (def.icdS && def.icdS > 0) {
      triggeredIds.push({ id: def.id, ms: def.icdS * 1000 });
    }
  }

  if (readyEffects.length === 0) return false;

  const bundle = {
    name: poison.name,
    rangeType: 1, // Touch / SingleTarget (enables savingThrow)
    element: 2, // ElementTypes.Poison -> EFFECT_FLAGS.Poison
    bundleType: 'poison',
    effects: readyEffects,
  };

  const castFn = castOnFoe ?? playerDoor()?.castOnFoe;
  if (typeof castFn === 'function') {
    /** @type {any} */
    const res = castFn(target, bundle, { poisonSave: true });
    for (const tEntry of triggeredIds) {
      if (tEntry.id === 'paralyze' && res != null && !(res.paralyzed > 0)) continue;
      icdMap.set(tEntry.id, nowMs + tEntry.ms);
    }
    return true;
  }
  return false;
}

// Register canonical strike listener once
registerPlayerStrikeListener('alchemyPoison', (attacker, target, damage, weapon) => {
  if (!(damage > 0) || !weapon?.alchPoison) return;
  triggerWeaponPoisonStrike(attacker, target, weapon);
});

/**
 * Compact HUD chip for enhancedHud.js (`0` or `1` chip) matching statusTiles({ modChips }) schema.
 * Shows single coated hand or compact Dual Poison chip with remaining seconds.
 * @param {any} entity
 */
export function weaponPoisonHudChips(entity) {
  const slots = equipTableOf(entity);
  if (!slots) return [];
  const r = slots[EQUIP_SLOTS.RightHand]?.alchPoison ?? null;
  const l = slots[EQUIP_SLOTS.LeftHand] !== slots[EQUIP_SLOTS.RightHand] ? (slots[EQUIP_SLOTS.LeftHand]?.alchPoison ?? null) : null;
  if (!r && !l) return [];

  const fmtEffects = (p) =>
    (p.effects ?? [])
      .map((e) => {
        const nm = alchemyEffectName(e.id);
        return e.mag > 0 ? `${nm} ${e.mag}` : nm;
      })
      .join(', ');

  const meta = t('alch.hud.meta', 'Weapon Poison');

  if (r && l) {
    const rSec = Math.max(1, Math.ceil(r.remainingS));
    const lSec = Math.max(1, Math.ceil(l.remainingS));
    const minSec = Math.min(rSec, lSec);
    const remStr = `R ${rSec}s · L ${lSec}s`;
    return [
      {
        key: 'mod:alchemy:poison',
        kind: 'buff',
        glyph: 'poison',
        name: t('alch.hud.dualPoison', 'Dual Poison'),
        foot: `${minSec}s`,
        blink: minSec <= 10,
        meta,
        lines: [
          `R: ${r.name} (${rSec}s) — ${fmtEffects(r)}`,
          `L: ${l.name} (${lSec}s) — ${fmtEffects(l)}`,
        ],
        tipFoot: t('alch.hud.remaining', '{t} remaining', { t: remStr }),
      },
    ];
  }

  const active = r ?? l;
  const hand = r ? 'R' : 'L';
  const sec = Math.max(1, Math.ceil(active.remainingS));
  return [
    {
      key: 'mod:alchemy:poison',
      kind: 'buff',
      glyph: 'poison',
      name: active.name,
      foot: `${sec}s`,
      blink: sec <= 10,
      meta,
      lines: [`${hand}: ${fmtEffects(active)}`],
      tipFoot: t('alch.hud.remaining', '{t} remaining', { t: `${sec}s` }),
    },
  ];
}
