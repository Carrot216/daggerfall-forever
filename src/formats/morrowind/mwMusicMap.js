// Pure leaf module for classifying retail Morrowind Music/ tracks,
// shuffle-bag track selection without back-to-back repeats, and combat music hysteresis.

const VALID_MUSIC_EXT = /\.(mp3|ogg|wav)$/i;

export const BATTLE_EXIT_HYSTERESIS_MS = 7000;

/**
 * Classify attached `music/` keys into explore, battle, and special buckets.
 * @param {Iterable<string>} keys
 */
export function classifyMwMusicTracks(keys) {
  const explore = [];
  const battle = [];
  const special = { title: null, death: null, triumph: null };
  const all = [];

  for (const raw of keys ?? []) {
    const p = String(raw ?? '').replace(/\\/g, '/').toLowerCase();
    if (!p.startsWith('music/') || !VALID_MUSIC_EXT.test(p)) continue;
    all.push(p);
    if (p.startsWith('music/explore/')) {
      explore.push(p);
    } else if (p.startsWith('music/battle/')) {
      battle.push(p);
    } else if (p.startsWith('music/special/')) {
      const base = p.slice('music/special/'.length);
      if (base.includes('title')) special.title = p;
      else if (base.includes('death')) special.death = p;
      else if (base.includes('triumph')) special.triumph = p;
    }
  }

  explore.sort();
  battle.sort();
  all.sort();

  if (!special.title) {
    const exploreTitle = explore.find((p) => p.includes('title'));
    if (exploreTitle) special.title = exploreTitle;
  }

  return {
    explore: Object.freeze(explore),
    battle: Object.freeze(battle),
    special: Object.freeze(special),
    all: Object.freeze(all),
  };
}

/**
 * Pick the next track from `tracks`, excluding `failedSet` and avoiding `lastTrack` when possible.
 * @param {readonly string[]} tracks
 * @param {string|null} [lastTrack]
 * @param {Set<string>|null} [failedSet]
 * @param {() => number} [rolls]
 * @returns {string|null}
 */
export function pickNextMwTrack(tracks, lastTrack = null, failedSet = null, rolls = Math.random) {
  if (!tracks || tracks.length === 0) return null;
  const available = failedSet && failedSet.size > 0
    ? tracks.filter((t) => !failedSet.has(t))
    : tracks;
  if (available.length === 0) return null;
  if (available.length === 1) return available[0];
  const pool = lastTrack ? available.filter((t) => t !== lastTrack) : available;
  const pickFrom = pool.length > 0 ? pool : available;
  const idx = Math.min(pickFrom.length - 1, Math.max(0, Math.floor(rolls() * pickFrom.length)));
  return pickFrom[idx];
}

/**
 * Step the explore/battle music state with exit hysteresis so combat music
 * doesn't flicker off between swings or retreating foes.
 * @param {{ mode: 'explore'|'battle', lastCombatAt: number }} state
 * @param {{ inCombat: boolean, nowMs: number, battleHoldMs?: number }} input
 * @returns {{ mode: 'explore'|'battle', lastCombatAt: number }}
 */
export function stepCombatMusicState(state, { inCombat, nowMs, battleHoldMs = BATTLE_EXIT_HYSTERESIS_MS }) {
  const prev = state ?? { mode: 'explore', lastCombatAt: -Infinity };
  const t = Number.isFinite(nowMs) ? nowMs : 0;
  if (inCombat) {
    return { mode: 'battle', lastCombatAt: t };
  }
  if (prev.mode === 'battle' && (t - prev.lastCombatAt) < battleHoldMs) {
    return prev;
  }
  return { mode: 'explore', lastCombatAt: prev.lastCombatAt };
}
