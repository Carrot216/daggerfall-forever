// Stage 7: Regional & Tamriel-Wide Morrowind Soundtrack (Music/).
// Streams MP3s via <audio> + Blob URL (zero PCM RAM bloat, strict URL.revokeObjectURL cleanup)
// with strict mutual exclusion against MusicService (MIDI / AudioSongPlayer).

import { music, setExternalMusicDelegate, notifyMusicTrackChanged } from './music.js';
import { trackGain } from './song/songPlayer.js';
import { addPrefListener, getPref } from './uiPrefs.js';
import { isEnhanced } from './uiSkin.js';
import { isMorrowindRegion } from './mwBooks.js';
import {
  listMorrowindMedia,
  loadMorrowindMediaBlob,
  morrowindDataGeneration,
} from '../scenes/dataSource.js';
import {
  classifyMwMusicTracks,
  pickNextMwTrack,
  stepCombatMusicState,
} from '../formats/morrowind/mwMusicMap.js';

export const MW_MUSIC_MODES = Object.freeze(['off', 'morrowind', 'everywhere']);
export const MW_MUSIC_FADE_OUT_S = 1.5;
export const MW_MUSIC_FADE_IN_S = 1.0;

export function mwMusicMode() {
  if (!isEnhanced()) return 'off';
  const raw = getPref('mwMusic');
  if (raw === 'off' || raw === 'morrowind' || raw === 'everywhere') return raw;
  return 'everywhere';
}

export function mwMusicActiveInRegion(regionIndex = null) {
  const mode = mwMusicMode();
  if (mode === 'off') return false;
  if (mode === 'everywhere') return true;
  return isMorrowindRegion(regionIndex);
}

let _indexGen = -1;
let _indexPromise = null;
let _testPinned = false;
let _tracks = classifyMwMusicTracks([]);
const _failedKeys = new Set();

let _el = null;
let _blobUrl = null;
let _currentTrack = null;
let _currentCategory = null; // 'explore' | 'battle' | 'special'
let _isSpecialPlaying = false;
let _lastExplore = null;
let _lastBattle = null;
let _combatState = { mode: 'explore', lastCombatAt: -Infinity };
let _lastRegionIndex = null;
let _fadeLevel = 0;
let _fadeTimer = null;
let _fadingOut = false;
let _pendingGesture = false;
let _gestureHooked = false;
let _playSeq = 0;

// Injectable seams for headless Node unit tests
let _createAudioEl = () => (typeof globalThis.Audio === 'function' ? new globalThis.Audio() : null);
let _loadBlob = (key) => loadMorrowindMediaBlob(key);
let _createObjectUrl = (blob) => (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function' ? URL.createObjectURL(blob) : null);
let _revokeObjectUrl = (url) => {
  if (!url) return;
  try {
    if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(url);
  } catch { /* ignore */ }
};

let _mwMusicTrackObserver = null;
export function setMwMusicTrackObserver(fn) {
  _mwMusicTrackObserver = typeof fn === 'function' ? fn : null;
}

const nowMs = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());

function clearFadeTimer() {
  if (_fadeTimer !== null) {
    clearInterval(_fadeTimer);
    _fadeTimer = null;
  }
}

function applyVolume() {
  if (!_el) return;
  const g = Math.max(0, Math.min(1, _fadeLevel * trackGain()));
  try { _el.volume = g; } catch { /* ignore */ }
}

function releaseElement() {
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
  _revokeObjectUrl(url);
}

function resetPlaybackState() {
  _playSeq++;
  _pendingGesture = false;
  releaseElement();
  _currentTrack = null;
  _currentCategory = null;
  _isSpecialPlaying = false;
}

function syncGeneration() {
  if (_testPinned) return _indexGen;
  const gen = morrowindDataGeneration();
  if (_indexGen !== -1 && _indexGen !== gen) {
    resetPlaybackState();
    _tracks = classifyMwMusicTracks([]);
    _failedKeys.clear();
    _lastExplore = null;
    _lastBattle = null;
    _combatState = { mode: 'explore', lastCombatAt: -Infinity };
    _indexPromise = null;
    _indexGen = -1;
  }
  return gen;
}

function startFade(target, seconds, onDone = null) {
  clearFadeTimer();
  const tgt = Math.max(0, Math.min(1, target));
  if (!(seconds > 0) || !_el) {
    _fadeLevel = tgt;
    applyVolume();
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
    applyVolume();
    if (p >= 1) {
      clearFadeTimer();
      onDone?.();
    }
  }, 50);
}

function hookGestureResume() {
  if (_gestureHooked || typeof window === 'undefined') return;
  _gestureHooked = true;
  const resume = () => {
    if (!_pendingGesture || !_el) return;
    _pendingGesture = false;
    try {
      const p = _el.play?.();
      if (p && typeof p.catch === 'function') {
        p.catch(() => { _pendingGesture = true; });
      }
    } catch { /* ignore */ }
  };
  for (const ev of ['pointerdown', 'keydown', 'touchstart']) {
    window.addEventListener(ev, resume, { passive: true });
  }
}

async function playTrackKey(key, category, { fadeInS = MW_MUSIC_FADE_IN_S, isSpecial = false, onSpecialEnded = null } = {}) {
  const seq = ++_playSeq;
  music.stopBuiltInOnly();
  releaseElement();
  _currentTrack = key;
  _currentCategory = category;
  _isSpecialPlaying = isSpecial;

  let blob = null;
  try {
    blob = await _loadBlob(key);
  } catch {
    blob = null;
  }
  if (seq !== _playSeq) return false;
  if (!blob) {
    _failedKeys.add(key);
    _currentTrack = null;
    _currentCategory = null;
    _isSpecialPlaying = false;
    return false;
  }

  const url = _createObjectUrl(blob);
  const el = _createAudioEl();
  if (!url || !el) {
    _revokeObjectUrl(url);
    _currentTrack = null;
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
  applyVolume();

  el.onended = () => {
    if (seq !== _playSeq) return;
    releaseElement();
    _currentTrack = null;
    if (isSpecial) {
      _isSpecialPlaying = false;
      _currentCategory = null;
      onSpecialEnded?.();
      return;
    }
    if (mwMusicActiveInRegion(_lastRegionIndex)) {
      switchToCategory(_currentCategory === 'battle' ? 'battle' : 'explore', { forceImmediate: true });
    } else {
      _currentCategory = null;
    }
  };

  el.onerror = () => {
    if (seq !== _playSeq) return;
    _failedKeys.add(key);
    releaseElement();
    _currentTrack = null;
    _isSpecialPlaying = false;
    if (!isSpecial && mwMusicActiveInRegion(_lastRegionIndex)) {
      const next = pickNextMwTrack(category === 'battle' ? _tracks.battle : _tracks.explore, key, _failedKeys);
      if (next) playTrackKey(next, category, { fadeInS: 0.5 });
      else _currentCategory = null;
    } else {
      _currentCategory = null;
    }
  };

  hookGestureResume();
  try {
    const res = el.play?.();
    if (res && typeof res.catch === 'function') {
      res.catch((err) => {
        if (seq !== _playSeq) return;
        if (err?.name === 'NotAllowedError') {
          _pendingGesture = true;
        } else {
          _failedKeys.add(key);
          releaseElement();
          _currentTrack = null;
          _currentCategory = null;
          _isSpecialPlaying = false;
        }
      });
    }
  } catch {
    _pendingGesture = true;
  }

  startFade(1, fadeInS);
  notifyMusicTrackChanged({ source: 'morrowind', track: key, category });
  if (_mwMusicTrackObserver) {
    try { _mwMusicTrackObserver({ source: 'morrowind', track: key, category }); } catch { /* observer never breaks music */ }
  }
  return true;
}

export function switchToCategory(category, { forceImmediate = false, rolls = Math.random } = {}) {
  const cat = category === 'battle' && _tracks.battle.length > 0 ? 'battle' : 'explore';
  const pool = cat === 'battle' ? _tracks.battle : _tracks.explore;
  const last = cat === 'battle' ? _lastBattle : _lastExplore;
  const next = pickNextMwTrack(pool, last, _failedKeys, rolls);
  if (!next) return false;
  if (cat === 'battle') _lastBattle = next;
  else _lastExplore = next;

  if (!forceImmediate && _el) {
    _currentCategory = cat;
    startFade(0, MW_MUSIC_FADE_OUT_S, () => {
      if (mwMusicActiveInRegion(_lastRegionIndex) || _testPinned) {
        playTrackKey(next, cat, { fadeInS: MW_MUSIC_FADE_IN_S });
      }
    });
    return true;
  }

  void playTrackKey(next, cat, { fadeInS: MW_MUSIC_FADE_IN_S });
  return true;
}

/**
 * Lazily index all `music/` tracks from MW_STORE.
 */
export async function warmMwMusicIndex() {
  const gen = syncGeneration();
  if (_testPinned) return { count: _tracks.all.length };
  if (_indexGen === gen && _tracks.all.length > 0) return { count: _tracks.all.length };
  if (_indexPromise) return _indexPromise;

  _indexPromise = (async () => {
    try {
      const { music: musicKeys } = await listMorrowindMedia();
      if (morrowindDataGeneration() !== gen) return { count: 0 };
      _tracks = classifyMwMusicTracks(musicKeys);
      _indexGen = gen;
      return { count: _tracks.all.length };
    } catch {
      return { count: 0 };
    } finally {
      _indexPromise = null;
    }
  })();
  return _indexPromise;
}

/**
 * Called every frame by createMusicDirector() when default play/stop are used.
 * Returns true when Morrowind soundtrack owns playback (classic director skips),
 * or false when classic music should handle the frame.
 */
export function tickMwMusicFrame({ regionIndex = null, inCombat = false, nowMs: ts = nowMs() } = {}) {
  syncGeneration();
  _lastRegionIndex = regionIndex;
  if (_tracks.all.length === 0 || !mwMusicActiveInRegion(regionIndex)) {
    if (isMwMusicPlaying()) fadeOutMwMusic(0.8);
    return false;
  }
  if (_isSpecialPlaying) return true;

  _combatState = stepCombatMusicState(_combatState, { inCombat, nowMs: ts });
  const want = _combatState.mode === 'battle' && _tracks.battle.length > 0 ? 'battle' : 'explore';

  if (!_currentTrack || _currentCategory !== want) {
    switchToCategory(want, { forceImmediate: !_currentTrack });
  }
  return true;
}

/**
 * Play a special Morrowind track ('title' | 'death' | 'triumph').
 * Returns true if started/queued, false to let caller fall back to classic.
 */
export function playMwSpecialTrack(kind, { regionIndex = _lastRegionIndex } = {}) {
  syncGeneration();
  if (_tracks.all.length === 0) return false;
  const mode = mwMusicMode();
  if (mode === 'off') return false;
  if (kind === 'title' && mode !== 'everywhere') return false;
  if (kind !== 'title' && !mwMusicActiveInRegion(regionIndex)) return false;

  const key = _tracks.special[kind];
  if (!key || _failedKeys.has(key)) return false;

  void playTrackKey(key, 'special', {
    fadeInS: kind === 'triumph' ? 0.15 : 0.6,
    isSpecial: true,
    onSpecialEnded: () => {
      if (kind === 'triumph' && mwMusicActiveInRegion(_lastRegionIndex)) {
        switchToCategory(_combatState.mode, { forceImmediate: true });
      }
    },
  });
  return true;
}

export function nextMwTrack(category = null) {
  syncGeneration();
  if (_tracks.all.length === 0) return false;
  const cat = category ?? (_currentCategory === 'battle' ? 'battle' : 'explore');
  return switchToCategory(cat, { forceImmediate: true });
}

export function resyncMwMusicGain() {
  applyVolume();
}

export function fadeOutMwMusic(seconds = MW_MUSIC_FADE_OUT_S) {
  if (!_el && !_currentTrack) return;
  if (_fadingOut) return;
  _playSeq++;
  _isSpecialPlaying = false;
  _currentTrack = null;
  _currentCategory = null;
  if (!_el) return;
  _fadingOut = true;
  startFade(0, seconds, () => {
    releaseElement();
  });
}

export function stopMwMusic() {
  resetPlaybackState();
}

export function isMwMusicPlaying() {
  return Boolean(_el || _currentTrack);
}

export function mwMusicStatus() {
  syncGeneration();
  return {
    mode: mwMusicMode(),
    active: mwMusicActiveInRegion(_lastRegionIndex),
    playing: isMwMusicPlaying(),
    currentTrack: _currentTrack,
    category: _currentCategory,
    counts: {
      explore: _tracks.explore.length,
      battle: _tracks.battle.length,
      special: Number(Boolean(_tracks.special.title)) + Number(Boolean(_tracks.special.death)) + Number(Boolean(_tracks.special.triumph)),
      total: _tracks.all.length,
    },
    failed: _failedKeys.size,
  };
}

// ---- Test Hooks ----
export function setMwMusicTracksForTests(keys, { gen = 1, createAudio = null, loadBlob = null, createObjectUrl = null, revokeObjectUrl = null } = {}) {
  resetPlaybackState();
  _testPinned = true;
  _indexGen = gen;
  _failedKeys.clear();
  _lastExplore = null;
  _lastBattle = null;
  _combatState = { mode: 'explore', lastCombatAt: -Infinity };
  _tracks = classifyMwMusicTracks(keys);
  if (createAudio) _createAudioEl = createAudio;
  if (loadBlob) _loadBlob = loadBlob;
  if (createObjectUrl) _createObjectUrl = createObjectUrl;
  if (revokeObjectUrl) _revokeObjectUrl = revokeObjectUrl;
}

export function _resetMwMusicForTests() {
  _testPinned = false;
  _indexGen = -1;
  resetPlaybackState();
  _tracks = classifyMwMusicTracks([]);
  _failedKeys.clear();
  _lastExplore = null;
  _lastBattle = null;
  _combatState = { mode: 'explore', lastCombatAt: -Infinity };
  _lastRegionIndex = null;
  _createAudioEl = () => (typeof globalThis.Audio === 'function' ? new globalThis.Audio() : null);
  _loadBlob = (key) => loadMorrowindMediaBlob(key);
  _createObjectUrl = (blob) => (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function' ? URL.createObjectURL(blob) : null);
  _revokeObjectUrl = (url) => {
    if (!url) return;
    try {
      if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(url);
    } catch { /* ignore */ }
  };
}

// Register mutual-exclusion delegate on MusicService
setExternalMusicDelegate({
  resyncGain: resyncMwMusicGain,
  stop: stopMwMusic,
  fadeOut: fadeOutMwMusic,
  yieldToClassic: () => stopMwMusic(),
  isPlaying: isMwMusicPlaying,
});

// React live when player switches mwMusic or uiSkin in settings
addPrefListener((key) => {
  if (key !== 'mwMusic' && key !== 'uiSkin') return;
  if (!mwMusicActiveInRegion(_lastRegionIndex)) {
    fadeOutMwMusic(0.5);
  } else if (!isMwMusicPlaying() && _tracks.all.length > 0) {
    if (_lastRegionIndex === null && _tracks.special.title) {
      playMwSpecialTrack('title');
    } else {
      switchToCategory(_combatState.mode, { forceImmediate: true });
    }
  }
});
