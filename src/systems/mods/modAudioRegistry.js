// @ts-check
// DFF MOD AUDIO REGISTRY (Mod API v2.3 — Pass 2)
//
// Zero-circular-import registry providing:
// 1. Priority-sorted DAGGER.SND clip overrides (one-shots & loops) with bounded LRU-64
//    decoded AudioBuffer cache and synchronous zero-double-play interception.
// 2. Cached custom sound handles (`registerSound` / `playCustom` / `play3dCustom`).
// 3. Streaming category music overrides (`<audio>` + Blob URL with URL.revokeObjectURL)
//    that cleanly yield Morrowind Music only for overridden categories.

import { SOUND } from '../soundClips.js';
import { trackGain } from '../song/songPlayer.js';

/** Runtime audio/music bridge late-bound by modPluginApi.js (or lazy import for data-only mods).
 *  Breaks the static cycle: itemTemplates -> modDataSync -> modAudioRegistry -> audio -> equip -> survival/items -> itemTemplates. */
let _rt = null;
/** @type {Promise<any>|null} */
let _rtLoading = null;

function localDecodableCopy(bytes) {
  if (!bytes?.buffer) return bytes;
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

/**
 * Bind engine audio/music primitives synchronously.
 * @param {{
 *   audio: any,
 *   decodableCopy?: Function,
 *   registerSoundInterceptor: Function,
 *   unregisterSoundInterceptor: Function,
 *   setLoopBufferOverride: Function,
 *   music: any,
 *   registerExternalMusicDelegate: Function,
 *   unregisterExternalMusicDelegate: Function,
 *   yieldExternalMusicExcept: Function,
 * }} bridge
 */
export function bindModAudioRuntime(bridge) {
  if (!bridge || typeof bridge !== 'object') return;
  _rt = bridge;
  syncAudioHooks();
  syncMusicDelegate();
}

function ensureModAudioRuntime() {
  if (_rt || _rtLoading) return;
  _rtLoading = Promise.all([import('../audio.js'), import('../music.js')])
    .then(([a, m]) => {
      if (!_rt) {
        bindModAudioRuntime({
          audio: a.audio,
          decodableCopy: a.decodableCopy,
          registerSoundInterceptor: a.registerSoundInterceptor,
          unregisterSoundInterceptor: a.unregisterSoundInterceptor,
          setLoopBufferOverride: a.setLoopBufferOverride,
          music: m.music,
          registerExternalMusicDelegate: m.registerExternalMusicDelegate,
          unregisterExternalMusicDelegate: m.unregisterExternalMusicDelegate,
          yieldExternalMusicExcept: m.yieldExternalMusicExcept,
        });
      }
    })
    .catch(() => {})
    .finally(() => { _rtLoading = null; });
}

export const MOD_AUDIO_CACHE_CAP = 64;
export const MAX_MOD_INFLIGHT_DECODES = 4;
export const MAX_MOD_PRELOAD_PER_MOD = 16;
export const MOD_MUSIC_CATEGORIES = Object.freeze([
  'explore',
  'battle',
  'dungeon',
  'tavern',
  'interior',
  'title',
  'death',
  'triumph',
]);

const MOD_INTERCEPTOR_ID = '__mod_audio';
const MOD_MUSIC_DELEGATE_ID = '__mod_music';
const MOD_MUSIC_FADE_IN_S = 1.0;
const MOD_MUSIC_FADE_OUT_S = 1.2;

/** @type {Map<string, any>} */
const _clipOverrides = new Map(); // `${origin}:${modId}:${targetKey}` -> override record
/** @type {Map<string, any>} */
const _customSounds = new Map(); // `${modId}:${soundId}` -> sound record
/** @type {Map<string, any>} */
const _musicCategories = new Map(); // `${origin}:${modId}:${category}` -> music category record

/** @type {Map<string, AudioBuffer>} */
const _decodedCache = new Map(); // cacheKey -> AudioBuffer (LRU order: oldest first)
/** @type {Map<string, Promise<AudioBuffer|null>>} */
const _inFlight = new Map();
/** @type {Set<string>} */
const _failedKeys = new Set();

let _batchDepth = 0;
let _hooksActive = false;
let _musicDelegateActive = false;
/** @type {((info: { source: string, track: string, category: string|null }) => void) | null} */
let _modMusicTrackObserver = null;

// Streaming category music runtime state
let _el = null;
let _blobUrl = null;
let _currentTrackId = null;
let _currentCategory = null;
let _isSpecialPlaying = false;
let _fadeLevel = 0;
let _fadeTimer = null;
let _fadingOut = false;
let _playSeq = 0;

// Injectable seams for headless unit tests
let _createAudioEl = () => (typeof globalThis.Audio === 'function' ? new globalThis.Audio() : null);
let _createObjectUrl = (blob) =>
  typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function' ? URL.createObjectURL(blob) : null;
let _revokeObjectUrl = (url) => {
  if (!url) return;
  try {
    if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(url);
  } catch { /* ignore */ }
};

/**
 * Set an observer notified whenever a mod streaming music track starts.
 * @param {((info: { source: string, track: string, category: string|null }) => void) | null} fn
 */
export function setModMusicTrackObserver(fn) {
  _modMusicTrackObserver = typeof fn === 'function' ? fn : null;
}

/**
 * Resolve a clip spec to `{ kind: 'index'|'id', key: number, targetKey: string }`, or null.
 * Accepts a `SOUND` enum name, a non-negative integer index, or `{ soundId: number }`.
 * @param {string|number|{ soundId?: number }} clipOrSpec
 */
export function resolveClipTarget(clipOrSpec) {
  if (typeof clipOrSpec === 'string') {
    const clean = clipOrSpec.trim();
    if (!clean) return null;
    if (Object.prototype.hasOwnProperty.call(SOUND, clean)) {
      const idx = SOUND[clean];
      if (Number.isInteger(idx) && idx >= 0) {
        return { kind: 'index', key: idx, targetKey: `idx:${idx}` };
      }
    }
    return null;
  }
  if (typeof clipOrSpec === 'number' && Number.isInteger(clipOrSpec) && clipOrSpec >= 0) {
    return { kind: 'index', key: clipOrSpec, targetKey: `idx:${clipOrSpec}` };
  }
  if (clipOrSpec && typeof clipOrSpec === 'object' && Number.isInteger(clipOrSpec.soundId) && clipOrSpec.soundId >= 0) {
    return { kind: 'id', key: clipOrSpec.soundId, targetKey: `id:${clipOrSpec.soundId}` };
  }
  return null;
}

function normalizeVariants(modId, bytesOrVariants) {
  const list = Array.isArray(bytesOrVariants) ? bytesOrVariants : [bytesOrVariants];
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (!item) continue;
    if (item instanceof Uint8Array || item instanceof ArrayBuffer || ArrayBuffer.isView(item)) {
      const copy = item instanceof Uint8Array ? item : new Uint8Array(item instanceof ArrayBuffer ? item : item.buffer);
      out.push({
        cacheKey: `${modId}:inline:${i}:${copy.byteLength}`,
        loadBytes: () => copy,
      });
    } else if (typeof item === 'function') {
      out.push({
        cacheKey: `${modId}:fn:${i}`,
        loadBytes: item,
      });
    } else if (typeof item === 'object' && typeof item.loadBytes === 'function') {
      out.push({
        cacheKey: `${modId}:${String(item.cacheKey || `v${i}`)}`,
        loadBytes: item.loadBytes,
      });
    }
  }
  return out;
}

function cachePut(key, buf) {
  if (_decodedCache.has(key)) _decodedCache.delete(key);
  while (_decodedCache.size >= MOD_AUDIO_CACHE_CAP) {
    const oldest = _decodedCache.keys().next().value;
    if (oldest === undefined) break;
    _decodedCache.delete(oldest);
  }
  _decodedCache.set(key, buf);
}

function cacheGet(key) {
  const buf = _decodedCache.get(key);
  if (!buf) return null;
  _decodedCache.delete(key);
  _decodedCache.set(key, buf);
  return buf;
}

function isCacheKeyReferenced(key) {
  for (const ov of _clipOverrides.values()) {
    for (const v of ov.variants) {
      if (v.cacheKey === key) return true;
    }
  }
  for (const s of _customSounds.values()) {
    if (s.cacheKey === key) return true;
  }
  return false;
}

function sweepOrphanedCache() {
  if (_batchDepth > 0) return;
  for (const key of [..._decodedCache.keys()]) {
    if (!isCacheKeyReferenced(key)) _decodedCache.delete(key);
  }
  for (const key of [..._failedKeys]) {
    if (!isCacheKeyReferenced(key)) _failedKeys.delete(key);
  }
}

async function warmVariant(audioEngine, variant) {
  if (!variant || !audioEngine?.ctx || typeof audioEngine.ctx.decodeAudioData !== 'function') return null;
  const key = variant.cacheKey;
  const hit = cacheGet(key);
  if (hit) return hit;
  if (_failedKeys.has(key)) return null;
  const existing = _inFlight.get(key);
  if (existing) return existing;
  if (_inFlight.size >= MAX_MOD_INFLIGHT_DECODES) return null;

  const task = (async () => {
    try {
      const raw = await variant.loadBytes();
      const bytes = raw instanceof Uint8Array
        ? raw
        : raw instanceof ArrayBuffer
          ? new Uint8Array(raw)
          : ArrayBuffer.isView(raw)
            ? new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength)
            : null;
      if (!bytes || bytes.byteLength === 0) {
        _failedKeys.add(key);
        return null;
      }
      const copyFn = _rt?.decodableCopy ?? localDecodableCopy;
      const buf = await audioEngine.ctx.decodeAudioData(copyFn(bytes));
      if (!buf || !Number.isFinite(buf.duration) || !(buf.duration > 0)) {
        _failedKeys.add(key);
        return null;
      }
      cachePut(key, buf);
      return buf;
    } catch {
      _failedKeys.add(key);
      return null;
    } finally {
      _inFlight.delete(key);
    }
  })();
  _inFlight.set(key, task);
  return task;
}

function pickOverrideFor(targetKey, { loopOnly = false } = {}) {
  let best = null;
  for (const ov of _clipOverrides.values()) {
    if (ov.targetKey !== targetKey) continue;
    if (loopOnly && !ov.loop) continue;
    if (!best || ov.priority > best.priority) best = ov;
  }
  return best;
}

function pickCachedVariant(audioEngine, ov, rolls = Math.random) {
  if (!ov?.variants?.length) return null;
  const cached = [];
  const uncached = [];
  for (const v of ov.variants) {
    if (_failedKeys.has(v.cacheKey)) continue;
    const buf = cacheGet(v.cacheKey);
    if (buf) cached.push(buf);
    else uncached.push(v);
  }
  if (cached.length === 0) {
    if (uncached.length > 0) {
      const pick = uncached[Math.floor(rolls() * uncached.length)];
      void warmVariant(audioEngine, pick);
    }
    return null;
  }
  // Opportunistically warm one more variant
  if (uncached.length > 0 && cached.length < ov.variants.length) {
    const pick = uncached[Math.floor(rolls() * uncached.length)];
    void warmVariant(audioEngine, pick);
  }
  return cached[Math.floor(rolls() * cached.length)];
}

/**
 * Synchronous zero-double-play interceptor registered at priority 100 when `_clipOverrides.size > 0`.
 */
function modClipInterceptor(audioEngine, req) {
  if (_clipOverrides.size === 0 || !req) return null;
  let targetKey = null;
  if (req.mode === '2d' || req.mode === '3d') {
    if (Number.isInteger(req.index) && req.index >= 0) targetKey = `idx:${req.index}`;
  } else if (req.mode === '2d-id' || req.mode === '3d-id') {
    if (Number.isInteger(req.id) && req.id >= 0) targetKey = `id:${req.id}`;
  }
  if (!targetKey) return null;

  const ov = pickOverrideFor(targetKey);
  if (!ov) return null;

  const buf = pickCachedVariant(audioEngine, ov);
  if (!buf) return null;

  const vol = (Number.isFinite(Number(req.volume)) ? Number(req.volume) : 1) * ov.volume;
  const pitch = (Number.isFinite(Number(req.opts?.pitch ?? req.pitch)) ? Number(req.opts?.pitch ?? req.pitch) : 1) * ov.pitch;

  if (req.mode === '3d' || req.mode === '3d-id') {
    return audioEngine.play3dDecodedBuffer(buf, req.pos, { ...(req.opts || {}), volume: vol, pitch }) ?? null;
  }
  return audioEngine.playDecodedBuffer(buf, { volume: vol, pitch }) ?? null;
}

/**
 * Synchronous loop buffer override called by `AudioEngine._buffer(index)`.
 */
function modLoopBufferResolver(audioEngine, index) {
  if (_clipOverrides.size === 0 || !Number.isInteger(index) || index < 0) return null;
  const ov = pickOverrideFor(`idx:${index}`, { loopOnly: true });
  if (!ov) return null;
  return pickCachedVariant(audioEngine, ov);
}

function syncAudioHooks() {
  const want = _clipOverrides.size > 0;
  if (want && !_hooksActive) {
    if (!_rt) {
      ensureModAudioRuntime();
      return;
    }
    _rt.registerSoundInterceptor(MOD_INTERCEPTOR_ID, modClipInterceptor, 100);
    _rt.setLoopBufferOverride(modLoopBufferResolver);
    _hooksActive = true;
  } else if (!want && _hooksActive) {
    if (_rt) {
      _rt.unregisterSoundInterceptor(MOD_INTERCEPTOR_ID);
      _rt.setLoopBufferOverride(null);
    }
    _hooksActive = false;
  }
}

function syncMusicDelegate() {
  const want = _musicCategories.size > 0;
  if (want && !_musicDelegateActive) {
    if (!_rt) {
      ensureModAudioRuntime();
      return;
    }
    _rt.registerExternalMusicDelegate(MOD_MUSIC_DELEGATE_ID, {
      resyncGain: () => applyMusicVolume(),
      stop: () => stopModMusic(),
      fadeOut: (s) => fadeOutModMusic(s),
      yieldToClassic: () => stopModMusic(),
      isPlaying: () => isModMusicPlaying(),
    });
    _musicDelegateActive = true;
  } else if (!want && _musicDelegateActive) {
    if (_rt) {
      _rt.unregisterExternalMusicDelegate(MOD_MUSIC_DELEGATE_ID);
    }
    _musicDelegateActive = false;
  }
}

/**
 * Begin a reload batch: defers LRU cache sweeping until `endModAudioBatch()`.
 */
export function beginModAudioBatch() {
  _batchDepth++;
}

/**
 * End a reload batch and sweep only unreferenced AudioBuffers.
 */
export function endModAudioBatch() {
  if (_batchDepth > 0) _batchDepth--;
  if (_batchDepth === 0) sweepOrphanedCache();
}

/**
 * Register a clip override for a classic DAGGER.SND sound.
 * @param {string} modId
 * @param {string|number|{ soundId?: number }} clipOrSpec
 * @param {any} bytesOrVariants
 * @param {{ priority?: number, volume?: number, pitch?: number, origin?: 'plugin'|'data', loop?: boolean, preload?: boolean }} [opts]
 */
export function registerModClipOverride(modId, clipOrSpec, bytesOrVariants, opts = {}) {
  if (!modId) return { ok: false, error: 'modId is required.' };
  const target = resolveClipTarget(clipOrSpec);
  if (!target) return { ok: false, error: `Unknown sound clip target: ${String(clipOrSpec)}` };
  const variants = normalizeVariants(modId, bytesOrVariants);
  if (variants.length === 0) return { ok: false, error: 'No valid audio variants provided.' };

  const origin = opts.origin === 'data' ? 'data' : 'plugin';
  const priority = Number.isFinite(Number(opts.priority)) ? Number(opts.priority) : 100;
  const volume = Number.isFinite(Number(opts.volume)) ? Math.max(0, Math.min(2, Number(opts.volume))) : 1;
  const pitch = Number.isFinite(Number(opts.pitch)) && Number(opts.pitch) > 0 ? Math.max(0.25, Math.min(4, Number(opts.pitch))) : 1;
  const loop = opts.loop !== false;
  const mapKey = `${origin}:${modId}:${target.targetKey}`;

  _clipOverrides.set(mapKey, {
    mapKey,
    modId,
    origin,
    targetKey: target.targetKey,
    kind: target.kind,
    key: target.key,
    variants,
    priority,
    volume,
    pitch,
    loop,
  });
  syncAudioHooks();

  const eng = _rt?.audio;
  if (opts.preload && eng?.ctx) {
    let warmed = 0;
    for (const v of variants) {
      if (warmed >= MAX_MOD_PRELOAD_PER_MOD) break;
      void warmVariant(eng, v);
      warmed++;
    }
  }
  return { ok: true, targetKey: target.targetKey };
}

/**
 * Remove a clip override registered by `modId`.
 */
export function clearModClipOverride(modId, clipOrSpec, { origin = 'plugin' } = {}) {
  const target = resolveClipTarget(clipOrSpec);
  if (!modId || !target) return false;
  const orig = origin === 'data' ? 'data' : 'plugin';
  const deleted = _clipOverrides.delete(`${orig}:${modId}:${target.targetKey}`);
  if (deleted) {
    syncAudioHooks();
    sweepOrphanedCache();
  }
  return deleted;
}

/**
 * Register a reusable cached custom sound handle (backed by LRU-64).
 */
export function registerModCustomSound(modId, soundId, source, opts = {}) {
  if (!modId || typeof soundId !== 'string' || !soundId.trim()) {
    return { ok: false, error: 'Valid modId and soundId are required.' };
  }
  const cleanId = soundId.trim();
  const variants = normalizeVariants(modId, source);
  if (variants.length === 0) return { ok: false, error: 'No valid audio source provided.' };
  const variant = variants[0];
  const cacheKey = opts.cacheKey ? `${modId}:${String(opts.cacheKey)}` : `${modId}:custom:${cleanId}`;
  const origin = opts.origin === 'data' ? 'data' : 'plugin';
  const volume = Number.isFinite(Number(opts.volume)) ? Math.max(0, Math.min(2, Number(opts.volume))) : 1;
  const pitch = Number.isFinite(Number(opts.pitch)) && Number(opts.pitch) > 0 ? Math.max(0.25, Math.min(4, Number(opts.pitch))) : 1;

  _customSounds.set(`${modId}:${cleanId}`, {
    modId,
    soundId: cleanId,
    origin,
    cacheKey,
    loadBytes: variant.loadBytes,
    volume,
    pitch,
  });
  return { ok: true, soundId: cleanId, cacheKey };
}

export function unregisterModCustomSound(modId, soundId) {
  if (!modId || !soundId) return false;
  const deleted = _customSounds.delete(`${modId}:${String(soundId).trim()}`);
  if (deleted) sweepOrphanedCache();
  return deleted;
}

export async function playModCustomSound(modId, soundId, opts = {}, audioEngine = _rt?.audio) {
  const rec = _customSounds.get(`${modId}:${String(soundId ?? '').trim()}`);
  if (!rec) return { ok: false, error: `Custom sound '${soundId}' not registered.` };
  if (!audioEngine?._ready?.()) return { ok: false, error: 'Audio context is not running' };
  let buf = cacheGet(rec.cacheKey);
  if (!buf) buf = await warmVariant(audioEngine, rec);
  if (!buf) return { ok: false, error: `Failed to decode custom sound '${soundId}'.` };
  const volume = (Number.isFinite(Number(opts.volume)) ? Number(opts.volume) : 1) * rec.volume;
  const pitch = (Number.isFinite(Number(opts.pitch)) ? Number(opts.pitch) : 1) * rec.pitch;
  const dur = audioEngine.playDecodedBuffer(buf, { ...opts, volume, pitch });
  return typeof dur === 'number' && dur > 0
    ? { ok: true, duration: dur }
    : { ok: false, error: 'Could not start playback.' };
}

export async function play3dModCustomSound(modId, soundId, pos, opts = {}, audioEngine = _rt?.audio) {
  const rec = _customSounds.get(`${modId}:${String(soundId ?? '').trim()}`);
  if (!rec) return { ok: false, error: `Custom sound '${soundId}' not registered.` };
  if (!audioEngine?._ready?.()) return { ok: false, error: 'Audio context is not running' };
  let buf = cacheGet(rec.cacheKey);
  if (!buf) buf = await warmVariant(audioEngine, rec);
  if (!buf) return { ok: false, error: `Failed to decode custom sound '${soundId}'.` };
  const volume = (Number.isFinite(Number(opts.volume)) ? Number(opts.volume) : 1) * rec.volume;
  const pitch = (Number.isFinite(Number(opts.pitch)) ? Number(opts.pitch) : 1) * rec.pitch;
  const dur = audioEngine.play3dDecodedBuffer(buf, pos, { ...opts, volume, pitch });
  return typeof dur === 'number' && dur > 0
    ? { ok: true, duration: dur }
    : { ok: false, error: 'Could not start 3D playback.' };
}

// ---- Streaming Category Music Overrides ----

function clearFadeTimer() {
  if (_fadeTimer !== null) {
    clearInterval(_fadeTimer);
    _fadeTimer = null;
  }
}

function applyMusicVolume() {
  if (!_el) return;
  const g = Math.max(0, Math.min(1, _fadeLevel * trackGain()));
  try { _el.volume = g; } catch { /* ignore */ }
}

function releaseMusicElement() {
  clearFadeTimer();
  _fadingOut = false;
  const el = _el;
  const url = _blobUrl;
  _el = null;
  _blobUrl = null;
  if (el) {
    try { el.onended = null; el.onerror = null; } catch { /* ignore */ }
    try { el.pause?.(); } catch { /* ignore */ }
    try { el.src = ''; } catch { /* ignore */ }
  }
  if (url) _revokeObjectUrl(url);
}

function startMusicFade(target, seconds, onDone = null) {
  clearFadeTimer();
  const tgt = Math.max(0, Math.min(1, target));
  if (!(seconds > 0) || !_el) {
    _fadeLevel = tgt;
    applyMusicVolume();
    onDone?.();
    return;
  }
  const start = _fadeLevel;
  const steps = Math.max(1, Math.round((seconds * 1000) / 50));
  let step = 0;
  _fadeTimer = setInterval(() => {
    step++;
    const p = Math.min(1, step / steps);
    _fadeLevel = start + (tgt - start) * p;
    applyMusicVolume();
    if (p >= 1) {
      clearFadeTimer();
      onDone?.();
    }
  }, 50);
}

function pickMusicCategoryEntry(category) {
  let best = null;
  for (const entry of _musicCategories.values()) {
    if (entry.category !== category) continue;
    if (!best || entry.priority > best.priority) best = entry;
  }
  return best;
}

export function hasModMusicCategoryOverride(category) {
  if (_musicCategories.size === 0) return false;
  return Boolean(pickMusicCategoryEntry(category));
}

export function registerModMusicCategory(modId, category, tracks, { priority = 100, origin = 'plugin' } = {}) {
  const cat = String(category ?? '').trim().toLowerCase();
  if (!modId || !MOD_MUSIC_CATEGORIES.includes(cat)) {
    return { ok: false, error: `Invalid music category: ${String(category)}` };
  }
  const arr = (Array.isArray(tracks) ? tracks : [tracks])
    .filter((t) => t && typeof t.loadBytes === 'function')
    .map((t, i) => ({
      id: String(t.id || `${modId}:${cat}:${i}`),
      mimeType: typeof t.mimeType === 'string' && t.mimeType ? t.mimeType : 'audio/ogg',
      loadBytes: t.loadBytes,
    }));
  if (arr.length === 0) return { ok: false, error: 'No valid music tracks provided.' };

  const orig = origin === 'data' ? 'data' : 'plugin';
  _musicCategories.set(`${orig}:${modId}:${cat}`, {
    modId,
    origin: orig,
    category: cat,
    priority: Number.isFinite(Number(priority)) ? Number(priority) : 100,
    tracks: arr,
  });
  syncMusicDelegate();
  return { ok: true, category: cat, count: arr.length };
}

export function clearModMusicCategory(modId, category, { origin = 'plugin' } = {}) {
  const cat = String(category ?? '').trim().toLowerCase();
  const orig = origin === 'data' ? 'data' : 'plugin';
  const deleted = _musicCategories.delete(`${orig}:${modId}:${cat}`);
  if (deleted) {
    if (_currentCategory === cat && !pickMusicCategoryEntry(cat)) stopModMusic();
    syncMusicDelegate();
  }
  return deleted;
}

async function playCategoryTrack(entry, track, { fadeInS = MOD_MUSIC_FADE_IN_S, isSpecial = false } = {}) {
  const seq = ++_playSeq;
  _rt?.music?.stopBuiltInOnly?.();
  _rt?.yieldExternalMusicExcept?.(MOD_MUSIC_DELEGATE_ID);
  releaseMusicElement();
  _currentTrackId = track.id;
  _currentCategory = entry.category;
  _isSpecialPlaying = isSpecial;

  let blob = null;
  try {
    const raw = await track.loadBytes();
    if (raw instanceof Blob) blob = raw;
    else if (raw instanceof Uint8Array || raw instanceof ArrayBuffer || ArrayBuffer.isView(raw)) {
      const part = /** @type {BlobPart} */ (localDecodableCopy(raw));
      blob = new Blob([part], { type: track.mimeType || 'audio/ogg' });
    }
  } catch {
    blob = null;
  }
  if (seq !== _playSeq) return false;
  if (!blob) {
    _currentTrackId = null;
    _currentCategory = null;
    _isSpecialPlaying = false;
    return false;
  }

  const url = _createObjectUrl(blob);
  const el = _createAudioEl();
  if (!url || !el) {
    if (url) _revokeObjectUrl(url);
    _currentTrackId = null;
    _currentCategory = null;
    _isSpecialPlaying = false;
    return false;
  }

  _blobUrl = url;
  _el = el;
  _fadeLevel = 0;
  el.loop = false;
  el.preload = 'auto';
  el.src = url;
  applyMusicVolume();

  el.onended = () => {
    if (seq !== _playSeq) return;
    releaseMusicElement();
    _currentTrackId = null;
    if (isSpecial) {
      _isSpecialPlaying = false;
      _currentCategory = null;
      return;
    }
    const nextEntry = pickMusicCategoryEntry(entry.category);
    if (nextEntry && nextEntry.tracks.length > 0) {
      const next = nextEntry.tracks[Math.floor(Math.random() * nextEntry.tracks.length)];
      void playCategoryTrack(nextEntry, next, { fadeInS: 0.5 });
    } else {
      _currentCategory = null;
    }
  };

  try {
    const p = el.play?.();
    if (p && typeof p.catch === 'function') p.catch(() => {});
  } catch { /* gesture blocked */ }

  startMusicFade(1, fadeInS);
  if (_modMusicTrackObserver) {
    try { _modMusicTrackObserver({ source: 'mod', track: track.id, category: entry.category }); } catch { /* ignore */ }
  }
  return true;
}

/**
 * Called every frame from `createMusicDirector` before `tickMwMusicFrame`.
 * Fast-path returns `false` immediately when no mod registers category music.
 */
export function tickModMusicFrame({ inCombat = false, environment = null } = {}) {
  if (_musicCategories.size === 0) return false;
  if (_isSpecialPlaying) return true;

  let want = null;
  if (inCombat && pickMusicCategoryEntry('battle')) {
    want = 'battle';
  } else if (environment === 'Dungeon' && pickMusicCategoryEntry('dungeon')) {
    want = 'dungeon';
  } else if (environment === 'Tavern' && pickMusicCategoryEntry('tavern')) {
    want = 'tavern';
  } else if ((environment === 'Interior' || environment === 'Shop') && pickMusicCategoryEntry('interior')) {
    want = 'interior';
  } else if (pickMusicCategoryEntry('explore')) {
    want = 'explore';
  }

  if (!want) {
    if (isModMusicPlaying()) fadeOutModMusic(0.6);
    return false;
  }

  if (!_currentTrackId || _currentCategory !== want) {
    const entry = pickMusicCategoryEntry(want);
    if (!entry || entry.tracks.length === 0) return false;
    const track = entry.tracks[Math.floor(Math.random() * entry.tracks.length)];
    void playCategoryTrack(entry, track, { fadeInS: MOD_MUSIC_FADE_IN_S });
  }
  return true;
}

export function playModSpecialTrack(kind) {
  if (_musicCategories.size === 0) return false;
  const entry = pickMusicCategoryEntry(kind);
  if (!entry || entry.tracks.length === 0) return false;
  const track = entry.tracks[Math.floor(Math.random() * entry.tracks.length)];
  void playCategoryTrack(entry, track, { fadeInS: kind === 'triumph' ? 0.15 : 0.6, isSpecial: true });
  return true;
}

export function fadeOutModMusic(seconds = MOD_MUSIC_FADE_OUT_S) {
  if (!_el && !_currentTrackId) return;
  if (_fadingOut) return;
  _playSeq++;
  _isSpecialPlaying = false;
  _currentTrackId = null;
  _currentCategory = null;
  if (!_el) return;
  _fadingOut = true;
  startMusicFade(0, seconds, () => releaseMusicElement());
}

export function stopModMusic() {
  _playSeq++;
  _isSpecialPlaying = false;
  _currentTrackId = null;
  _currentCategory = null;
  releaseMusicElement();
}

export function isModMusicPlaying() {
  return Boolean(_el || _currentTrackId);
}

/**
 * Clean up audio/music registrations owned by `modId`.
 */
export function clearModAudioForMod(modId, { origin = 'plugin' } = {}) {
  let clipChanged = false;
  let musicChanged = false;
  for (const [k, v] of _clipOverrides.entries()) {
    if (v.modId === modId && (origin === 'all' || v.origin === origin)) {
      _clipOverrides.delete(k);
      clipChanged = true;
    }
  }
  for (const [k, v] of _customSounds.entries()) {
    if (v.modId === modId && (origin === 'all' || v.origin === origin)) {
      _customSounds.delete(k);
    }
  }
  for (const [k, v] of _musicCategories.entries()) {
    if (v.modId === modId && (origin === 'all' || v.origin === origin)) {
      _musicCategories.delete(k);
      musicChanged = true;
    }
  }
  if (clipChanged) syncAudioHooks();
  if (musicChanged) {
    if (_currentCategory && !pickMusicCategoryEntry(_currentCategory)) stopModMusic();
    syncMusicDelegate();
  }
  sweepOrphanedCache();
}

export function clearDataModAudio() {
  let clipChanged = false;
  let musicChanged = false;
  for (const [k, v] of _clipOverrides.entries()) {
    if (v.origin === 'data') {
      _clipOverrides.delete(k);
      clipChanged = true;
    }
  }
  for (const [k, v] of _customSounds.entries()) {
    if (v.origin === 'data') _customSounds.delete(k);
  }
  for (const [k, v] of _musicCategories.entries()) {
    if (v.origin === 'data') {
      _musicCategories.delete(k);
      musicChanged = true;
    }
  }
  if (clipChanged) syncAudioHooks();
  if (musicChanged) {
    if (_currentCategory && !pickMusicCategoryEntry(_currentCategory)) stopModMusic();
    syncMusicDelegate();
  }
  sweepOrphanedCache();
}

export function seedModAudioBufferForTests(cacheKey, buf) {
  cachePut(cacheKey, buf);
}

export function setModMusicTestHooks({ createAudio = null, createObjectUrl = null, revokeObjectUrl = null } = {}) {
  if (createAudio) _createAudioEl = createAudio;
  if (createObjectUrl) _createObjectUrl = createObjectUrl;
  if (revokeObjectUrl) _revokeObjectUrl = revokeObjectUrl;
}

export function _resetModAudioRegistry() {
  _clipOverrides.clear();
  _customSounds.clear();
  _musicCategories.clear();
  _decodedCache.clear();
  _inFlight.clear();
  _failedKeys.clear();
  _batchDepth = 0;
  stopModMusic();
  syncAudioHooks();
  syncMusicDelegate();
  _createAudioEl = () => (typeof globalThis.Audio === 'function' ? new globalThis.Audio() : null);
  _createObjectUrl = (blob) =>
    typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function' ? URL.createObjectURL(blob) : null;
  _revokeObjectUrl = (url) => {
    if (!url) return;
    try {
      if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(url);
    } catch { /* ignore */ }
  };
}
