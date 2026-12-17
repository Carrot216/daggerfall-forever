// Stage 6: Morrowind Audio Layer (Sound/Cr/, Sound/Fx/, Sound/Vo/).
// Guarantees:
// 1. Zero double-play: synchronous LRU-64 AudioBuffer cache check -> returns true (plays MW) or false (falls back to classic once while warming async).
// 2. Crash-proof: validates AudioContext state, finite 3D coords, blacklists failed decodes, ignores non-audio (.pk) files, resets cleanly on generation bump.
// 3. Zero boot RAM cost: lazy key-list index + on-demand Blob read & decode.

import { audio, decodableCopy, setSoundInterceptor } from './audio.js';
import { getPref } from './uiPrefs.js';
import { isEnhanced } from './uiSkin.js';
import {
  listMorrowindMedia,
  loadMorrowindMediaBlob,
  morrowindDataGeneration,
} from '../scenes/dataSource.js';
import {
  MW_CORE_PREWARM_SFX,
  buildMwVoBuckets,
  resolveMwCreatureKey,
  resolveMwSfxKey,
  resolveMwVoGender,
  resolveMwVoRaceCode,
} from '../formats/morrowind/mwAudioMap.js';

export const MW_AUDIO_CACHE_CAP = 64;
export const MAX_INFLIGHT_DECODES = 4;
const VALID_AUDIO_EXT = /\.(wav|mp3)$/i;
const MAX_WARMED_PER_VOICE_BUCKET = 4;

// Live preference readers (never cached at module load per dff-settings-contract)
export const mwCreatureSoundsOn = () => isEnhanced() && getPref('mwCreatureSounds') !== false;
export const mwSfxOn = () => isEnhanced() && getPref('mwSfx') !== false;
export const mwVoicesOn = () => isEnhanced() && getPref('mwVoices') !== false;

let _indexGen = -1;
let _indexPromise = null;
let _testPinnedGen = false;
let _soundSet = new Set();
let _voBuckets = new Map();
const _cache = new Map(); // key -> AudioBuffer (LRU order: oldest first)
const _inFlight = new Map(); // key -> Promise<AudioBuffer|null>
const _failedKeys = new Set();
const _cooldowns = new Map(); // bucketKey -> expiresAtMs

const nowMs = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());

function clearAllCaches() {
  _soundSet = new Set();
  _voBuckets = new Map();
  _cache.clear();
  _inFlight.clear();
  _failedKeys.clear();
  _cooldowns.clear();
  _indexPromise = null;
}

function syncGeneration() {
  if (_testPinnedGen) return _indexGen;
  const gen = morrowindDataGeneration();
  if (_indexGen !== -1 && _indexGen !== gen) {
    clearAllCaches();
    _indexGen = -1;
  }
  return gen;
}

function cachePut(key, buf) {
  if (_cache.has(key)) _cache.delete(key);
  while (_cache.size >= MW_AUDIO_CACHE_CAP) {
    const oldest = _cache.keys().next().value;
    if (oldest === undefined) break;
    _cache.delete(oldest);
  }
  _cache.set(key, buf);
}

function getCachedBuffer(key) {
  syncGeneration();
  const buf = _cache.get(key);
  if (!buf) return null;
  // Refresh LRU recency
  _cache.delete(key);
  _cache.set(key, buf);
  return buf;
}

function canSpeak(bucketKey, gapMs) {
  if (!(gapMs > 0)) return true;
  const t = nowMs();
  const until = _cooldowns.get(bucketKey);
  if (until !== undefined && t < until) return false;
  return true;
}

function markSpoke(bucketKey, gapMs) {
  if (!(gapMs > 0)) return;
  const t = nowMs();
  if (_cooldowns.size > 128) {
    for (const [k, exp] of _cooldowns) {
      if (exp <= t) _cooldowns.delete(k);
    }
  }
  _cooldowns.set(bucketKey, t + gapMs);
}

/**
 * Lazily index all Morrowind Sound/ files (.wav / .mp3) from MW_STORE and pre-warm core magic SFX.
 * Safe to call multiple times; idempotent per morrowindDataGeneration().
 */
export async function warmMwAudioIndex(audioEngine = audio) {
  const gen = syncGeneration();
  if (_testPinnedGen) return { sounds: _soundSet.size, buckets: _voBuckets.size };
  if (_indexGen === gen && _soundSet.size > 0) return { sounds: _soundSet.size, buckets: _voBuckets.size };
  if (_indexPromise) return _indexPromise;

  _indexPromise = (async () => {
    try {
      const { sounds } = await listMorrowindMedia();
      if (morrowindDataGeneration() !== gen) return { sounds: 0, buckets: 0 };
      const valid = [];
      for (const s of sounds ?? []) {
        const p = String(s).replace(/\\/g, '/').toLowerCase();
        if (p.startsWith('sound/') && VALID_AUDIO_EXT.test(p)) valid.push(p);
      }
      _soundSet = new Set(valid);
      _voBuckets = buildMwVoBuckets(valid);
      _indexGen = gen;

      // Staggered background pre-warm of core spell cast/hit WAVs so the first cast uses MW SFX
      if (audioEngine?.ctx && audioEngine.ctx.state !== 'closed' && mwSfxOn()) {
        prewarmCoreSfx(audioEngine).catch(() => {});
      }
      return { sounds: _soundSet.size, buckets: _voBuckets.size };
    } catch {
      return { sounds: 0, buckets: 0 };
    } finally {
      _indexPromise = null;
    }
  })();
  return _indexPromise;
}

async function prewarmCoreSfx(audioEngine) {
  const genAtStart = _indexGen;
  for (const key of MW_CORE_PREWARM_SFX) {
    if (_testPinnedGen || _indexGen !== genAtStart) return;
    if (!_soundSet.has(key) || _cache.has(key) || _failedKeys.has(key)) continue;
    await warmAudioKey(audioEngine, key);
  }
}

/**
 * Deduplicated async Blob load + decodeAudioData for a single Morrowind sound key.
 * Failures are blacklisted in `_failedKeys` and never throw.
 */
export function warmAudioKey(audioEngine, key) {
  syncGeneration();
  if (!key || !_soundSet.has(key) || _cache.has(key) || _failedKeys.has(key)) {
    return Promise.resolve(_cache.get(key) ?? null);
  }
  const existing = _inFlight.get(key);
  if (existing) return existing;
  if (_inFlight.size >= MAX_INFLIGHT_DECODES) return Promise.resolve(null);
  const ctx = audioEngine?.ctx;
  if (!ctx || ctx.state === 'closed' || typeof ctx.decodeAudioData !== 'function') {
    return Promise.resolve(null);
  }

  const genAtStart = _indexGen;
  const p = (async () => {
    try {
      const blob = await loadMorrowindMediaBlob(key);
      if (!blob) {
        _failedKeys.add(key);
        return null;
      }
      const ab = typeof blob.arrayBuffer === 'function' ? await blob.arrayBuffer() : blob;
      if (!ab || !(ab.byteLength > 0)) {
        _failedKeys.add(key);
        return null;
      }
      if (!_testPinnedGen && morrowindDataGeneration() !== genAtStart) return null;
      if (!audioEngine?.ctx || audioEngine.ctx.state === 'closed') return null;
      const decoded = await audioEngine.ctx.decodeAudioData(decodableCopy(ab));
      if (!decoded || !Number.isFinite(decoded.duration) || !(decoded.duration > 0)) {
        _failedKeys.add(key);
        return null;
      }
      if (!_testPinnedGen && morrowindDataGeneration() !== genAtStart) return null;
      cachePut(key, decoded);
      return decoded;
    } catch {
      _failedKeys.add(key);
      return null;
    } finally {
      _inFlight.delete(key);
    }
  })();

  _inFlight.set(key, p);
  return p;
}

/**
 * Synchronous creature sound hook called from hostCombat.playEnemyClip().
 * Returns true if Morrowind audio played (caller MUST skip classic clip), or false to fall back to classic.
 */
export function tryPlayMwCreatureSound(audioEngine, mobileType, kind, pos, volume = 1, opts = {}) {
  if (!audioEngine?._ready?.() || !mwCreatureSoundsOn() || _soundSet.size === 0) return false;
  const key = resolveMwCreatureKey(mobileType, kind, _soundSet);
  if (!key) return false;
  const buf = getCachedBuffer(key);
  if (!buf) {
    warmAudioKey(audioEngine, key);
    return false;
  }
  const dur = audioEngine.play3dDecodedBuffer(buf, pos, { ...opts, volume });
  return typeof dur === 'number' && dur > 0;
}

/**
 * Synchronous one-shot interceptor registered on AudioEngine.
 * Returns positive duration if Morrowind SFX played (classic skipped), or null to fall back to classic.
 */
export function mwSfxInterceptor(audioEngine, req) {
  if (!audioEngine?._ready?.() || !mwSfxOn() || _soundSet.size === 0) return null;
  const key = resolveMwSfxKey(req, _soundSet);
  if (!key) return null;
  const buf = getCachedBuffer(key);
  if (!buf) {
    warmAudioKey(audioEngine, key);
    return null;
  }
  if (req.mode === '2d' || req.mode === '2d-id') {
    const dur = audioEngine.playDecodedBuffer(buf, { volume: req.volume, pitch: req.pitch ?? 1 });
    return typeof dur === 'number' && dur > 0 ? dur : null;
  }
  if (req.mode === '3d' || req.mode === '3d-id') {
    const dur = audioEngine.play3dDecodedBuffer(buf, req.pos, { ...(req.opts ?? {}), volume: req.volume });
    return typeof dur === 'number' && dur > 0 ? dur : null;
  }
  return null;
}

function pickFromBucketCacheFirst(audioEngine, bucket, rolls = Math.random) {
  if (!bucket || bucket.length === 0) return null;
  const cached = [];
  const uncached = [];
  for (const key of bucket) {
    if (_failedKeys.has(key)) continue;
    const buf = getCachedBuffer(key);
    if (buf) cached.push({ key, buf });
    else uncached.push(key);
  }
  if (cached.length === 0) {
    // Cold bucket: warm up to 2 variants in background and fall back to classic this once
    const picks = Math.min(2, uncached.length);
    for (let i = 0; i < picks; i++) {
      const idx = Math.floor(rolls() * uncached.length);
      warmAudioKey(audioEngine, uncached[idx]);
    }
    return null;
  }
  // Opportunistically warm one more variant up to MAX_WARMED_PER_VOICE_BUCKET for variety
  if (cached.length < MAX_WARMED_PER_VOICE_BUCKET && uncached.length > 0) {
    const idx = Math.floor(rolls() * uncached.length);
    warmAudioKey(audioEngine, uncached[idx]);
  }
  const chosen = cached[Math.floor(rolls() * cached.length)];
  return chosen.buf;
}

/**
 * Synchronous combat/guard/Ordinator voice hook.
 * Returns true if Morrowind voice played (caller skips classic voice), or false to fall back.
 */
export function tryPlayMwVoice(audioEngine, voiceSpec, pos, volume = 1, opts = {}, rolls = Math.random) {
  if (!audioEngine?._ready?.() || !mwVoicesOn() || _voBuckets.size === 0 || !voiceSpec) return false;
  const kind = voiceSpec.kind === 'halt' ? 'halt' : (voiceSpec.kind === 'hit' ? 'hit' : 'attack');
  const actorId = voiceSpec.actorId ?? 'anon';
  const actorGap = kind === 'halt' ? 8000 : 3200;
  const globalGap = kind === 'halt' ? 4000 : (kind === 'hit' ? 900 : 1400);
  const actorKey = `actor:${actorId}:${kind}`;
  const globalKey = `global:combat:${kind}`;
  if (!canSpeak(actorKey, actorGap) || !canSpeak(globalKey, globalGap)) return false;

  let bucketKey;
  if (voiceSpec.isOrdinator) {
    bucketKey = kind === 'halt' ? 'ord:hello' : 'ord:attack';
  } else {
    const race = resolveMwVoRaceCode(voiceSpec.race);
    const gender = resolveMwVoGender(voiceSpec.gender);
    bucketKey = `${race}:${gender}:${kind === 'hit' ? 'hit' : 'attack'}`;
  }
  let bucket = _voBuckets.get(bucketKey);
  if ((!bucket || bucket.length === 0) && voiceSpec.isOrdinator) {
    bucket = _voBuckets.get('d:m:attack');
  }
  if (!bucket || bucket.length === 0) return false;

  const buf = pickFromBucketCacheFirst(audioEngine, bucket, rolls);
  if (!buf) return false;

  const dur = audioEngine.play3dDecodedBuffer(buf, pos, { ...opts, volume, pitch: 1 });
  if (typeof dur === 'number' && dur > 0) {
    markSpoke(actorKey, actorGap);
    markSpoke(globalKey, globalGap);
    return true;
  }
  return false;
}

/**
 * Play a racial NPC greeting when opening a town/guild conversation.
 * Uses a single interruptible channel ('mw:npc-greeting') so greetings never overlap.
 */
export function tryPlayMwNpcGreeting(audioEngine, { race, gender, npcId } = {}, rolls = Math.random) {
  if (!audioEngine?._ready?.() || !mwVoicesOn() || _voBuckets.size === 0) return false;
  const globalKey = 'global:npc-greeting';
  const npcKey = npcId != null && npcId !== '' ? `npc:${npcId}:hello` : null;
  if (!canSpeak(globalKey, 3500)) return false;
  if (npcKey && !canSpeak(npcKey, 15000)) return false;

  const bucketKey = `${resolveMwVoRaceCode(race)}:${resolveMwVoGender(gender)}:hello`;
  const bucket = _voBuckets.get(bucketKey);
  if (!bucket || bucket.length === 0) return false;

  const buf = pickFromBucketCacheFirst(audioEngine, bucket, rolls);
  if (!buf) return false;

  const dur = audioEngine.playDecodedBuffer(buf, {
    volume: 0.9,
    pitch: 1,
    channel: 'mw:npc-greeting',
    interrupt: true,
  });
  if (typeof dur === 'number' && dur > 0) {
    markSpoke(globalKey, 3500);
    if (npcKey) markSpoke(npcKey, 15000);
    return true;
  }
  return false;
}

/** Diagnostic snapshot for `mwaudio status`. */
export function mwAudioStatus() {
  syncGeneration();
  let cr = 0, fx = 0, vo = 0;
  for (const p of _soundSet) {
    if (p.startsWith('sound/cr/')) cr++;
    else if (p.startsWith('sound/fx/')) fx++;
    else if (p.startsWith('sound/vo/')) vo++;
  }
  return {
    enabled: {
      creatures: mwCreatureSoundsOn(),
      sfx: mwSfxOn(),
      voices: mwVoicesOn(),
    },
    indexed: _soundSet.size,
    cr,
    fx,
    vo,
    voBuckets: _voBuckets.size,
    cached: _cache.size,
    failed: _failedKeys.size,
    inFlight: _inFlight.size,
  };
}

// ---- Test Hooks ----
export function setMwAudioIndexForTests(keys, { gen = 1 } = {}) {
  clearAllCaches();
  _testPinnedGen = true;
  _indexGen = gen;
  const valid = [];
  for (const s of keys ?? []) {
    const p = String(s).replace(/\\/g, '/').toLowerCase();
    if (p.startsWith('sound/') && VALID_AUDIO_EXT.test(p)) valid.push(p);
  }
  _soundSet = new Set(valid);
  _voBuckets = buildMwVoBuckets(valid);
}

export function seedMwAudioBufferForTests(key, buf) {
  const p = String(key).replace(/\\/g, '/').toLowerCase();
  cachePut(p, buf);
}

export function _resetMwAudioForTests() {
  _testPinnedGen = false;
  _indexGen = -1;
  clearAllCaches();
}

// Register synchronous SFX interceptor on the singleton AudioEngine
setSoundInterceptor(mwSfxInterceptor);
