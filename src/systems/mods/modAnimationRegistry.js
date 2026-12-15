// @ts-check
// DFF MOD ANIMATION REGISTRY (Phase B — Mod API v2.x)
//
// Stores mod-registered .kf animation sources, group overrides, and active overlay
// playbacks independently of fpArm rig rebuilds, with zero circular imports.

import { parseNif } from '../../formats/morrowind/mwNifFile.js';
import {
  collectTextKeys,
  normalizeTextKeys,
  parseAnimGroups,
  extractTracks,
  resetClip,
  advanceClip,
} from '../../formats/morrowind/mwAnim.js';
import { accumRootRef, trackBinding } from '../../formats/morrowind/mwSkin.js';

const VALID_TARGETS = new Set(['thirdPerson', 'firstPerson', 'both']);
const VALID_LAYERS = new Set(['full', 'upper', 'lower']);

/** @type {Map<string, any>} */
const _sources = new Map();

/** @type {Map<string, any>} */
const _overrides = new Map();

/** @type {Map<number, any>} */
const _overlays = new Map();

/** @type {WeakMap<object, WeakMap<object, { ok: boolean, accumRoot: any }>>} */
let _skelValidationCache = new WeakMap();

let _version = 0;
let _overlaySeq = 0;

/** @type {(() => any) | null} */
let _rigStateGetter = null;

function targetMatches(entryTarget, wantedTarget) {
  return entryTarget === 'both' || entryTarget === wantedTarget;
}

function normalizeTarget(target) {
  const t = typeof target === 'string' && target.trim() ? target.trim() : 'thirdPerson';
  return VALID_TARGETS.has(t) ? t : null;
}

/**
 * Parse raw .kf bytes (Uint8Array or ArrayBuffer) using DFF's native mwNifFile + mwAnim pipeline.
 * Never throws; returns `{ ok: true, name, keys, groups, groupSet, trackMap }` or `{ ok: false, error }`.
 * @param {Uint8Array|ArrayBuffer|ArrayBufferView} bytes
 * @param {string} [name='custom.kf']
 */
export function parseKfBytes(bytes, name = 'custom.kf') {
  try {
    let u8 = null;
    if (bytes instanceof Uint8Array) {
      u8 = bytes;
    } else if (bytes instanceof ArrayBuffer) {
      u8 = new Uint8Array(bytes);
    } else if (ArrayBuffer.isView(bytes)) {
      const view = /** @type {ArrayBufferView} */ (bytes);
      u8 = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
    }

    if (!u8 || u8.byteLength === 0) {
      return { ok: false, error: 'Animation bytes must be a non-empty Uint8Array or ArrayBuffer.' };
    }

    const nif = parseNif(u8);
    if (!nif || !Array.isArray(nif.records) || nif.records.length === 0) {
      return { ok: false, error: 'Invalid or empty NIF/KF archive.' };
    }

    const rawKeys = collectTextKeys(nif);
    const keys = normalizeTextKeys(rawKeys);
    if (!Array.isArray(keys) || keys.length === 0) {
      return { ok: false, error: 'KF contains no NiTextKeyExtraData text keys.' };
    }

    const groupMap = parseAnimGroups(keys);
    const groups = Array.from(new Set(Array.from(groupMap.keys()).map((g) => String(g).toLowerCase()))).filter(Boolean);
    if (groups.length === 0) {
      return { ok: false, error: 'KF contains no playable start/stop animation groups.' };
    }

    const trackMap = extractTracks(nif);
    if (!(trackMap instanceof Map) || trackMap.size === 0) {
      return { ok: false, error: 'KF contains no bone keyframe tracks.' };
    }

    return {
      ok: true,
      name: String(name || 'custom.kf'),
      keys,
      groups,
      groupSet: new Set(groups),
      trackMap,
    };
  } catch (err) {
    return { ok: false, error: err?.message ?? String(err) };
  }
}

/**
 * Register a .kf animation source owned by a mod.
 * @param {string} modId
 * @param {string} sourceId
 * @param {Uint8Array|ArrayBuffer|Record<string, any>} bytesOrParsed
 * @param {{ target?: 'thirdPerson'|'firstPerson'|'both', priority?: number, origin?: 'plugin'|'data' }} [opts]
 */
export function registerModAnimSource(modId, sourceId, bytesOrParsed, opts = {}) {
  if (!modId || typeof sourceId !== 'string' || !sourceId.trim()) {
    return { ok: false, error: 'Valid modId and sourceId are required.' };
  }
  const cleanId = sourceId.trim();
  const target = normalizeTarget(opts?.target ?? 'thirdPerson');
  if (!target) {
    return { ok: false, error: `Invalid target "${opts?.target}". Expected thirdPerson, firstPerson, or both.` };
  }
  const origin = opts?.origin === 'data' ? 'data' : 'plugin';
  const priority = Number.isFinite(Number(opts?.priority)) ? Number(opts.priority) : 100;

  let parsed = null;
  if (bytesOrParsed instanceof Uint8Array || bytesOrParsed instanceof ArrayBuffer || ArrayBuffer.isView(bytesOrParsed)) {
    parsed = parseKfBytes(bytesOrParsed, `${modId}:${cleanId}`);
    if (!parsed.ok) return parsed;
  } else if (
    bytesOrParsed &&
    typeof bytesOrParsed === 'object' &&
    Array.isArray(bytesOrParsed.keys) &&
    Array.isArray(bytesOrParsed.groups) &&
    bytesOrParsed.trackMap instanceof Map
  ) {
    const groups = Array.from(new Set(bytesOrParsed.groups.map((g) => String(g).toLowerCase()))).filter(Boolean);
    if (groups.length === 0 || bytesOrParsed.trackMap.size === 0) {
      return { ok: false, error: 'Parsed animation source has no valid groups or tracks.' };
    }
    parsed = {
      ok: true,
      name: String(bytesOrParsed.name || `${modId}:${cleanId}`),
      keys: bytesOrParsed.keys,
      groups,
      groupSet: new Set(groups),
      trackMap: bytesOrParsed.trackMap,
    };
  } else {
    return { ok: false, error: 'Expected Uint8Array, ArrayBuffer, or parsed KF object.' };
  }

  const key = `${origin}:${modId}:${cleanId}`;
  const fullId = `${modId}:${cleanId}`;
  _sources.set(key, {
    key,
    modId,
    sourceId: cleanId,
    fullId,
    target,
    priority,
    origin,
    name: parsed.name,
    keys: parsed.keys,
    groups: parsed.groups,
    groupSet: parsed.groupSet,
    trackMap: parsed.trackMap,
  });

  _skelValidationCache = new WeakMap();
  _version++;
  return { ok: true, id: cleanId, fullId, groups: [...parsed.groups] };
}

/**
 * Unregister a mod animation source.
 */
export function unregisterModAnimSource(modId, sourceId, { origin = 'plugin' } = {}) {
  if (!modId || !sourceId) return false;
  const key = `${origin}:${modId}:${String(sourceId).trim()}`;
  const deleted = _sources.delete(key);
  if (deleted) {
    _skelValidationCache = new WeakMap();
    _version++;
  }
  return deleted;
}

/**
 * Look up a registered animation source by modId and sourceId (supports `modId:sourceId` fullId too).
 */
export function getModAnimSource(modId, sourceId) {
  if (!sourceId || typeof sourceId !== 'string') return null;
  const clean = sourceId.trim();
  if (!clean) return null;

  if (modId) {
    const p = _sources.get(`plugin:${modId}:${clean}`);
    if (p) return p;
    const d = _sources.get(`data:${modId}:${clean}`);
    if (d) return d;
  }

  if (clean.includes(':')) {
    for (const src of _sources.values()) {
      if (src.fullId === clean) return src;
    }
  }

  let match = null;
  for (const src of _sources.values()) {
    if (src.sourceId === clean) {
      if (match) return null;
      match = src;
    }
  }
  return match;
}

/**
 * List metadata of registered mod animation sources.
 */
export function listModAnimSources(modId = null) {
  const out = [];
  for (const src of _sources.values()) {
    if (modId && src.modId !== modId) continue;
    out.push({
      modId: src.modId,
      sourceId: src.sourceId,
      fullId: src.fullId,
      target: src.target,
      priority: src.priority,
      origin: src.origin,
      groups: [...src.groups],
    });
  }
  return out;
}

/**
 * Register a group override mapping a native animation group to a mod source + group.
 * @param {string} modId
 * @param {Record<string, any>} [opts]
 */
export function setModAnimOverride(modId, opts = {}) {
  if (!modId || !opts || typeof opts !== 'object') {
    return { ok: false, error: 'Invalid override options.' };
  }
  const nativeGroup = typeof opts.nativeGroup === 'string' ? opts.nativeGroup.trim().toLowerCase() : '';
  const sourceId = typeof opts.sourceId === 'string' ? opts.sourceId.trim() : '';
  const group = typeof opts.group === 'string' ? opts.group.trim().toLowerCase() : nativeGroup;
  const target = normalizeTarget(opts.target ?? 'thirdPerson');
  if (!nativeGroup || !sourceId || !group) {
    return { ok: false, error: 'nativeGroup, sourceId, and group are required.' };
  }
  if (!target) {
    return { ok: false, error: `Invalid target "${opts.target}".` };
  }
  const origin = opts.origin === 'data' ? 'data' : 'plugin';
  const priority = Number.isFinite(Number(opts.priority)) ? Number(opts.priority) : 100;
  const key = `${origin}:${modId}:${target}:${nativeGroup}`;

  _overrides.set(key, {
    key,
    modId,
    nativeGroup,
    sourceId,
    group,
    target,
    priority,
    origin,
  });
  _version++;
  return { ok: true };
}

/**
 * Clear a mod's group override.
 */
export function clearModAnimOverride(modId, nativeGroup, { target = 'thirdPerson', origin = 'plugin' } = {}) {
  if (!modId || !nativeGroup) return false;
  const key = `${origin}:${modId}:${target}:${String(nativeGroup).trim().toLowerCase()}`;
  const deleted = _overrides.delete(key);
  if (deleted) _version++;
  return deleted;
}

/**
 * List active group overrides (all or scoped to modId).
 */
export function getModAnimOverrides(modId = null) {
  const out = [];
  for (const ov of _overrides.values()) {
    if (modId && ov.modId !== modId) continue;
    out.push({
      modId: ov.modId,
      nativeGroup: ov.nativeGroup,
      sourceId: ov.sourceId,
      group: ov.group,
      target: ov.target,
      priority: ov.priority,
      origin: ov.origin,
    });
  }
  return out;
}

/**
 * Start a custom animation overlay (full, upper, or lower body).
 * @param {string} modId
 * @param {Record<string, any>} [opts]
 */
export function playModAnimOverlay(modId, opts = {}) {
  if (!modId || !opts || typeof opts !== 'object') {
    return { ok: false, error: 'Invalid overlay options.' };
  }
  const sourceId = typeof opts.sourceId === 'string' ? opts.sourceId.trim() : '';
  const group = typeof opts.group === 'string' ? opts.group.trim().toLowerCase() : '';
  const target = normalizeTarget(opts.target ?? 'thirdPerson');
  const layer = typeof opts.layer === 'string' ? opts.layer.trim() : 'full';
  const looping = opts.looping !== false;
  const priority = Number.isFinite(Number(opts.priority)) ? Number(opts.priority) : 100;
  const startMarker = typeof opts.startMarker === 'string' && opts.startMarker.trim() ? opts.startMarker.trim() : 'start';
  const stopMarker = typeof opts.stopMarker === 'string' && opts.stopMarker.trim() ? opts.stopMarker.trim() : 'stop';
  const rawSpeed = Number(opts.speed ?? 1);
  const speed = Number.isFinite(rawSpeed) && rawSpeed > 0 ? Math.max(0.05, Math.min(10, rawSpeed)) : 1;

  if (!sourceId || !group) {
    return { ok: false, error: 'sourceId and group are required.' };
  }
  if (!target) {
    return { ok: false, error: `Invalid target "${opts.target}".` };
  }
  if (!VALID_LAYERS.has(layer)) {
    return { ok: false, error: `Invalid layer "${layer}". Expected full, upper, or lower.` };
  }

  const isNative = sourceId === 'native';
  let clip = null;
  let source = null;

  if (!isNative) {
    source = getModAnimSource(modId, sourceId);
    if (!source) {
      return { ok: false, error: `Animation source "${sourceId}" not found.` };
    }
    clip = resetClip(source.keys, group, {
      loopFallback: true,
      loopCount: looping ? Infinity : 0,
      start: startMarker,
      stop: stopMarker,
    });
    if (!clip || !clip.ok) {
      return { ok: false, error: clip?.reason || `Animation group "${group}" not found.` };
    }
  }

  const id = ++_overlaySeq;
  _overlays.set(id, {
    id,
    modId,
    sourceId,
    isNative,
    source,
    resolvedSource: source,
    group,
    target,
    layer,
    looping,
    priority,
    startMarker,
    stopMarker,
    speed,
    clip,
  });
  _version++;

  return {
    ok: true,
    id,
    group,
    startTime: clip?.startTime ?? 0,
    stopTime: clip?.stopTime ?? 0,
  };
}

/**
 * Stop an active overlay by handle ID.
 */
export function stopModAnimOverlay(modId, overlayId) {
  const ov = _overlays.get(overlayId);
  if (!ov) return false;
  if (modId != null && ov.modId !== modId) return false;
  _overlays.delete(overlayId);
  _version++;
  return true;
}

/**
 * Stop all active overlays owned by a mod.
 */
export function stopAllModAnimOverlays(modId) {
  let count = 0;
  for (const [id, ov] of _overlays.entries()) {
    if (ov.modId === modId) {
      _overlays.delete(id);
      count++;
    }
  }
  if (count > 0) _version++;
  return count;
}

/**
 * List active overlays (optionally filtered by target).
 */
export function getActiveModAnimOverlays(target = null) {
  const out = [];
  for (const ov of _overlays.values()) {
    if (target && !targetMatches(ov.target, target)) continue;
    out.push({
      id: ov.id,
      modId: ov.modId,
      sourceId: ov.sourceId,
      group: ov.group,
      target: ov.target,
      layer: ov.layer,
      looping: ov.looping,
      priority: ov.priority,
    });
  }
  return out;
}

/**
 * Remove all animation registrations owned by a mod.
 */
export function clearModAnimationsForMod(modId, { origin = 'plugin' } = {}) {
  let changed = false;
  for (const [key, src] of _sources.entries()) {
    if (src.modId === modId && (origin === 'all' || src.origin === origin)) {
      _sources.delete(key);
      changed = true;
    }
  }
  for (const [key, ov] of _overrides.entries()) {
    if (ov.modId === modId && (origin === 'all' || ov.origin === origin)) {
      _overrides.delete(key);
      changed = true;
    }
  }
  if (origin === 'plugin' || origin === 'all') {
    for (const [id, ov] of _overlays.entries()) {
      if (ov.modId === modId) {
        _overlays.delete(id);
        changed = true;
      }
    }
  }
  if (changed) {
    _skelValidationCache = new WeakMap();
    _version++;
  }
}

/**
 * Remove all data-driven animation registrations (used by modDataSync on resync).
 */
export function clearDataModAnimations() {
  let changed = false;
  for (const [key, src] of _sources.entries()) {
    if (src.origin === 'data') {
      _sources.delete(key);
      changed = true;
    }
  }
  for (const [key, ov] of _overrides.entries()) {
    if (ov.origin === 'data') {
      _overrides.delete(key);
      changed = true;
    }
  }
  if (changed) {
    _skelValidationCache = new WeakMap();
    _version++;
  }
}

export function hasModAnimationData() {
  return _sources.size > 0 || _overrides.size > 0 || _overlays.size > 0;
}

export function hasActiveModOverlays() {
  return _overlays.size > 0;
}

export function getModAnimationVersion() {
  return _version;
}

/**
 * Validate and memoize whether a parsed trackMap binds to a live skeleton.
 * @param {any} skeleton
 * @param {any} source
 * @returns {{ ok: boolean, accumRoot: any }}
 */
export function validateSourceForSkeleton(skeleton, source) {
  if (!skeleton || !source?.trackMap) return { ok: false, accumRoot: null };
  let perSkel = _skelValidationCache.get(skeleton);
  if (!perSkel) {
    perSkel = new WeakMap();
    _skelValidationCache.set(skeleton, perSkel);
  }
  const cached = perSkel.get(source);
  if (cached) return cached;

  let res = { ok: false, accumRoot: null };
  try {
    const binding = trackBinding(skeleton, source.trackMap);
    const ok = Boolean(binding && Array.isArray(binding.matched) && binding.matched.length > 0);
    const accumRoot = ok ? accumRootRef(skeleton, source.trackMap) : null;
    res = { ok, accumRoot };
  } catch {
    res = { ok: false, accumRoot: null };
  }
  perSkel.set(source, res);
  return res;
}

/**
 * Resolve an overridden or mod-provided animation clip for fpArm.
 * Returns `{ source, state }` or `null` to fall back to native sources.
 */
export function resolveModAnimPick(target, group, skeleton, opts = {}, _nativeSources = null) {
  if (!group || !skeleton || (_overrides.size === 0 && _sources.size === 0)) return null;
  const wantGroup = String(group).toLowerCase();

  // 1. Explicit group overrides (descending priority)
  const matchingOverrides = [];
  for (const ov of _overrides.values()) {
    if (ov.nativeGroup === wantGroup && targetMatches(ov.target, target)) {
      matchingOverrides.push(ov);
    }
  }
  if (matchingOverrides.length > 1) {
    matchingOverrides.sort((a, b) => b.priority - a.priority);
  }

  for (const ov of matchingOverrides) {
    const src = getModAnimSource(ov.modId, ov.sourceId);
    if (!src || !targetMatches(src.target, target)) continue;
    const check = validateSourceForSkeleton(skeleton, src);
    if (!check.ok) continue;
    const state = resetClip(src.keys, ov.group, opts);
    if (state && state.ok) {
      return {
        source: { ...src, accumRoot: check.accumRoot },
        state,
      };
    }
  }

  // 2. Extra registered sources containing the requested group (descending priority)
  const matchingSources = [];
  for (const src of _sources.values()) {
    if (targetMatches(src.target, target) && src.groupSet.has(wantGroup)) {
      matchingSources.push(src);
    }
  }
  if (matchingSources.length > 1) {
    matchingSources.sort((a, b) => b.priority - a.priority);
  }

  for (const src of matchingSources) {
    const check = validateSourceForSkeleton(skeleton, src);
    if (!check.ok) continue;
    const state = resetClip(src.keys, wantGroup, opts);
    if (state && state.ok) {
      return {
        source: { ...src, accumRoot: check.accumRoot },
        state,
      };
    }
  }

  return null;
}

/**
 * Check whether any mod override or extra source provides the given group for `target`.
 */
export function hasModAnimationGroup(target, group) {
  if (!group || (_overrides.size === 0 && _sources.size === 0)) return false;
  const wantGroup = String(group).toLowerCase();
  for (const ov of _overrides.values()) {
    if (ov.nativeGroup === wantGroup && targetMatches(ov.target, target)) {
      const src = getModAnimSource(ov.modId, ov.sourceId);
      if (src && targetMatches(src.target, target) && src.groupSet.has(ov.group)) {
        return true;
      }
    }
  }
  for (const src of _sources.values()) {
    if (targetMatches(src.target, target) && src.groupSet.has(wantGroup)) {
      return true;
    }
  }
  return false;
}

/**
 * Advance active mod overlays for the current frame and return the winning overlay pose descriptor, or null.
 */
export function stepAndSelectModOverlay(target, dt, skeleton, nativeSources = null) {
  if (_overlays.size === 0) return null;
  const stepDt = Number.isFinite(dt) && dt > 0 ? dt : 0;

  /** @type {any[]} */
  const candidates = [];

  for (const [id, ov] of [..._overlays.entries()]) {
    if (!targetMatches(ov.target, target)) continue;

    if (ov.isNative && !ov.clip && Array.isArray(nativeSources)) {
      for (const ns of nativeSources) {
        if (!ns || !Array.isArray(ns.keys)) continue;
        const st = resetClip(ns.keys, ov.group, {
          loopFallback: true,
          loopCount: ov.looping ? Infinity : 0,
          start: ov.startMarker,
          stop: ov.stopMarker,
        });
        if (st && st.ok) {
          ov.resolvedSource = ns;
          ov.clip = st;
          break;
        }
      }
    }

    const src = ov.resolvedSource;
    if (!src || !ov.clip) continue;

    if (stepDt > 0) {
      advanceClip(ov.clip, src.keys, stepDt * ov.speed, null);
    }

    if (!ov.looping && ov.clip.playing === false) {
      _overlays.delete(id);
      _version++;
      continue;
    }

    if (skeleton && !ov.isNative) {
      const check = validateSourceForSkeleton(skeleton, src);
      if (!check.ok) continue;
      if (Number.isFinite(ov.clip.time)) {
        candidates.push({ ov, src, accumRoot: check.accumRoot });
      }
    } else if (skeleton && Number.isFinite(ov.clip.time)) {
      candidates.push({ ov, src, accumRoot: src.accumRoot ?? null });
    }
  }

  if (candidates.length === 0) return null;
  if (candidates.length > 1) {
    candidates.sort((a, b) => b.ov.priority - a.ov.priority);
  }

  const win = candidates[0];
  return {
    id: win.ov.id,
    layer: win.ov.layer,
    time: win.ov.clip.time,
    trackMap: win.src.trackMap,
    accumRoot: win.accumRoot,
  };
}

/**
 * Bind read-only live rig state getter from fpArm.js.
 * @param {() => any} fn
 */
export function bindModAnimRigStateGetter(fn) {
  _rigStateGetter = typeof fn === 'function' ? fn : null;
}

/**
 * Read-only live rig state snapshot for mods (`api.animations.getState()`).
 */
export function getModAnimRigState() {
  if (!_rigStateGetter) {
    return {
      ready: false,
      viewMode: null,
      thirdActive: false,
      activeGroup: null,
      attackType: null,
      upperName: null,
      nativeGroups: { firstPerson: [], thirdPerson: [] },
    };
  }
  try {
    return _rigStateGetter();
  } catch {
    return {
      ready: false,
      viewMode: null,
      thirdActive: false,
      activeGroup: null,
      attackType: null,
      upperName: null,
      nativeGroups: { firstPerson: [], thirdPerson: [] },
    };
  }
}

/**
 * Reset registry state (for unit tests).
 */
export function _resetModAnimationRegistry() {
  _sources.clear();
  _overrides.clear();
  _overlays.clear();
  _skelValidationCache = new WeakMap();
  _version = 0;
  _overlaySeq = 0;
}
