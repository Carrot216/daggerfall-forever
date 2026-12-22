// @ts-check
// ═══════════════════════════════════════════════════════════════════
// OFFLINE CHAPTER SIMULATION (Daggerfall Forever — Phase 2)
//
// Pure simulation engine for weekly `Turning`, background NPC guild
// Merit, 4-week Season rollover, the 5 canonical Season events
// (`calm`, `schism`, `succession`, `crackdown`, `rivalry`), doctrine
// outcomes, hall closures, and chronicle entries.
// Reuses canonical laws from `src/net/npcChapterLaw.js` and
// `src/net/chapterEvents.js` with zero shadow formulas.
// ═══════════════════════════════════════════════════════════════════

import { gateHash } from '../net/gate/gateLaw.js';
import { REGION_NAMES } from '../formats/mapsTables.js';
import { getPref } from './uiPrefs.js';
import {
  STRENGTH_START,
  STRENGTH_MIN,
  STRENGTH_MAX,
  STRENGTH_TARGET,
  strengthAfter,
  failingWeekAfter,
  strengthSeasonEnd,
  chapterBandOf,
  chapterEventOk,
  chapterDoctrineOk,
  chapterFocusOk,
  chapterRivalsOf,
  chapterRivalPick,
  chapterEventWeights,
  chapterEventOf,
  schismDoctrinesOf,
  schismWinner,
  successionHeir,
  rivalryEnd,
  crackdownShuts,
  hallPosterName,
  hallHidden,
  SUCCESSION_CANDIDATES,
  SUCCESSION_TURNING,
  CHAPTER_ASCENDANT_FROM,
  drawOf,
  chapterBackOk,
} from '../net/npcChapterLaw.js';
import { chapterCandidateName } from '../net/chapterEvents.js';

export const OFFLINE_WEEKS_PER_SEASON = 4;
export const SEASON_LENGTH_WEEKS = Object.freeze({ week: 1, month: 4, quarter: 12, year: 48 });
export const OFFLINE_STIPEND_BASE = Object.freeze({ officer: 250, master: 500 });
const NPC_MERIT_SALT = 0x71b3;
const NPC_SPLIT_SALT = 0x71b9;
const SUCCESSION_NPC_SALT = 0x50cc;

/** Current configured Season length in in-game weeks (`1 | 4 | 12 | 48`, default `4`). */
export function offlineWeeksPerSeason() {
  const key = String(getPref('offlineChapterSeasonLength') ?? 'month');
  return SEASON_LENGTH_WEEKS[/** @type {keyof typeof SEASON_LENGTH_WEEKS} */ (key)] ?? OFFLINE_WEEKS_PER_SEASON;
}

/**
 * Weekly gold stipend for a player holding a council chair (`officer` or `master`).
 * High Master (`master` in an `Ascendant` chapter >= 90) receives 1.5x (750 gold).
 * @param {string|null|undefined} seat
 * @param {number} strength
 */
export function offlineSeatStipendGold(seat, strength) {
  if (seat !== 'officer' && seat !== 'master') return 0;
  const base = OFFLINE_STIPEND_BASE[seat];
  const s = Number(strength) || 0;
  const mult = s >= CHAPTER_ASCENDANT_FROM ? 1.5 : s >= 70 ? 1.25 : 1.0;
  return Math.round(base * mult);
}

/**
 * @typedef {{
 *   faction: number,
 *   region: number,
 *   strength: number,
 *   season: number,
 *   event: 'calm'|'schism'|'succession'|'crackdown'|'rivalry',
 *   rival: number|null,
 *   sides: string[]|null,
 *   heir: number|null,
 *   doctrine: string|null,
 *   shut: boolean,
 *   backed: number|null,
 *   playerSeat: 'officer'|'master'|null,
 *   focus: string|null,
 *   patron: boolean,
 *   patronNext: boolean,
 *   seasonMerit: number,
 *   seasonBackMerit: [number, number],
 *   weekMerit: number,
 *   lastWeek: number,
 * }} ChapterState
 */

/**
 * @typedef {{
 *   season: number,
 *   week: number,
 *   region: number,
 *   faction: number,
 *   kind: string,
 *   text: string,
 * }} ChapterChronicleEntry
 */

/** Season number (0-indexed) for a given 0-indexed game week. */
export function offlineSeasonOfWeek(week, weeksPerSeason = offlineWeeksPerSeason()) {
  const wps = Math.max(1, Math.trunc(Number(weeksPerSeason) || OFFLINE_WEEKS_PER_SEASON));
  return Math.floor(Math.max(0, Math.trunc(Number(week) || 0)) / wps);
}

/** Position within the current Season (`0..wps-1`). */
export function offlineWeekInSeason(week, weeksPerSeason = offlineWeeksPerSeason()) {
  const wps = Math.max(1, Math.trunc(Number(weeksPerSeason) || OFFLINE_WEEKS_PER_SEASON));
  const w = Math.max(0, Math.trunc(Number(week) || 0));
  return ((w % wps) + wps) % wps;
}

const capFirst = (/** @type {string} */ s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/** Safe display name for a guild faction in chronicle entries. */
function guildLabel(faction) {
  return hallHidden(faction) ? 'a shadowy guild' : `the ${hallPosterName(faction) ?? 'guild'}`;
}

/** Safe display name for a region in chronicle entries. */
function regionLabel(region) {
  return REGION_NAMES[region] ?? `Region ${region}`;
}

/**
 * Create a fresh chapter record starting at Steady (Strength 50) in Calm.
 * @param {number} faction
 * @param {number} region
 * @param {number} [season]
 * @returns {ChapterState}
 */
export function createChapterRecord(faction, region, season = 0) {
  return {
    faction,
    region,
    strength: STRENGTH_START,
    season: Math.max(0, Math.trunc(Number(season) || 0)),
    event: 'calm',
    rival: null,
    sides: null,
    heir: null,
    doctrine: null,
    shut: false,
    backed: null,
    playerSeat: null,
    focus: null,
    patron: false,
    patronNext: false,
    seasonMerit: 0,
    seasonBackMerit: [0, 0],
    weekMerit: 0,
    lastWeek: -1,
  };
}

/**
 * Validate and clamp a persisted chapter record.
 * @param {any} raw
 * @param {number} faction
 * @param {number} region
 * @returns {ChapterState}
 */
export function sanitizeChapterRecord(raw, faction, region) {
  const base = createChapterRecord(faction, region, 0);
  if (!raw || typeof raw !== 'object') return base;
  const strength = Number.isFinite(Number(raw.strength))
    ? Math.max(STRENGTH_MIN, Math.min(STRENGTH_MAX, Math.round(Number(raw.strength))))
    : STRENGTH_START;
  const event = chapterEventOk(raw.event) ? /** @type {ChapterState['event']} */ (raw.event) : 'calm';
  const sides =
    event === 'schism' &&
    Array.isArray(raw.sides) &&
    raw.sides.length === 2 &&
    raw.sides.every(chapterDoctrineOk)
      ? [String(raw.sides[0]), String(raw.sides[1])]
      : null;
  const sbm = Array.isArray(raw.seasonBackMerit) && raw.seasonBackMerit.length === 2
    ? /** @type {[number, number]} */ ([
        Math.max(0, Math.floor(Number(raw.seasonBackMerit[0]) || 0)),
        Math.max(0, Math.floor(Number(raw.seasonBackMerit[1]) || 0)),
      ])
    : /** @type {[number, number]} */ ([0, 0]);
  return {
    faction,
    region,
    strength,
    season: Number.isSafeInteger(raw.season) && raw.season >= 0 ? raw.season : 0,
    event,
    rival: event === 'rivalry' && Number.isInteger(raw.rival) ? raw.rival : null,
    sides,
    heir: event === 'succession' && chapterBackOk('succession', raw.heir) ? raw.heir : null,
    doctrine: chapterDoctrineOk(raw.doctrine) ? String(raw.doctrine) : null,
    shut: raw.shut === true,
    backed: chapterBackOk(event, raw.backed) ? raw.backed : null,
    playerSeat: raw.playerSeat === 'master' || raw.playerSeat === 'officer' ? raw.playerSeat : null,
    focus: chapterFocusOk(faction, raw.focus) ? String(raw.focus) : null,
    patron: raw.patron === true,
    patronNext: raw.patronNext === true,
    seasonMerit: Math.max(0, Math.floor(Number(raw.seasonMerit) || 0)),
    seasonBackMerit: sbm,
    weekMerit: Math.max(0, Math.floor(Number(raw.weekMerit) || 0)),
    lastWeek: Number.isSafeInteger(raw.lastWeek) ? raw.lastWeek : -1,
  };
}

/**
 * Deterministic background NPC Merit for a chapter in a given game week.
 * Keeps Tamriel's chapters alive (quiet weeks 0..40, steady 60..120, surge 130..210)
 * while letting player Merit (100..600/week) decisively steer any chapter.
 * @param {number} faction
 * @param {number} region
 * @param {number} week
 */
export function npcWeeklyMerit(faction, region, week) {
  const h = gateHash(NPC_MERIT_SALT, week, faction, region);
  const bucket = h % 100;
  const jitter = (h >>> 8) % 100;
  if (bucket < 30) {
    // Quiet week: 0..40 Merit (chapters can slip downward if unsupported)
    return Math.floor((jitter / 100) * 41);
  }
  if (bucket < 80) {
    // Steady week: 60..120 Merit
    return 60 + Math.floor((jitter / 100) * 61);
  }
  // Surge week: 130..210 Merit
  return 130 + Math.floor((jitter / 100) * 81);
}

/**
 * Deterministic split of NPC Merit between Schism sides 0 and 1.
 * @param {number} faction
 * @param {number} region
 * @param {number} week
 * @param {number} totalNpcMerit
 * @returns {[number, number]}
 */
export function npcSideMeritSplit(faction, region, week, totalNpcMerit) {
  const m = Math.max(0, Math.floor(Number(totalNpcMerit) || 0));
  if (m === 0) return [0, 0];
  const h = gateHash(NPC_SPLIT_SALT, week, faction, region);
  const sharePct = 30 + (h % 41); // 30%..70%
  const side0 = Math.floor((m * sharePct) / 100);
  return [side0, m - side0];
}

/**
 * Draw the next Season's event for a chapter using canonical weights and rival pairs.
 * @param {number} nextSeason
 * @param {ChapterState} chapter
 * @param {Map<number, ChapterState>} regionChapters
 * @param {string} [preResetBand]
 * @returns {{ event: ChapterState['event'], rival: number|null, sides: string[]|null }}
 */
export function drawChapterSeasonEvent(nextSeason, chapter, regionChapters, preResetBand = 'steady') {
  const possibleRivals = chapterRivalsOf(chapter.faction)
    .map((fid) => regionChapters.get(fid))
    .filter((rc) => !!rc)
    .map((rc) => ({ faction: /** @type {ChapterState} */ (rc).faction, strength: /** @type {ChapterState} */ (rc).strength }));
  const rival = chapterRivalPick(possibleRivals);
  const rivalChapter = rival !== null ? regionChapters.get(rival) ?? null : null;
  const rivalBand = rivalChapter ? chapterBandOf(rivalChapter.strength).band : null;

  const weights = chapterEventWeights({
    faction: chapter.faction,
    band: preResetBand,
    masters: 0,
    rivalBand,
    curfew: false,
  });
  let event = /** @type {ChapterState['event']} */ (chapterEventOf(nextSeason, chapter.faction, chapter.region, weights));
  /** @type {string[]|null} */
  let sides = null;
  /** @type {number|null} */
  let pickedRival = null;

  if (event === 'schism') {
    const drawn = schismDoctrinesOf(nextSeason, chapter.faction, chapter.region);
    if (drawn.length === 2) sides = drawn;
    else event = 'calm';
  } else if (event === 'rivalry') {
    if (rival !== null) pickedRival = rival;
    else event = 'calm';
  }

  return { event, rival: pickedRival, sides };
}

/**
 * Step all chapters in a single region through one weekly `Turning`.
 * If the closing week ends a 4-week Season, resolves Rivalry swings, Schism doctrines,
 * Crackdown closures, Succession heirs, soft Strength reset, and draws new Season events.
 * @param {Map<number, ChapterState>} regionChapters
 * @param {number} week
 * @param {Map<number, number>} [playerMeritByFaction]
 * @param {Set<number>} [memberFactions]
 * @returns {{ events: ChapterChronicleEntry[], stipendGold: number }}
 */
export function stepRegionChaptersWeek(regionChapters, week, playerMeritByFaction = new Map(), memberFactions = new Set()) {
  /** @type {ChapterChronicleEntry[]} */
  const events = [];
  let stipendGold = 0;
  if (!regionChapters.size) return { events, stipendGold };

  const wps = offlineWeeksPerSeason();
  const seasonClosing = offlineSeasonOfWeek(week, wps);
  const seasonNext = offlineSeasonOfWeek(week + 1, wps);
  const weekInSeason = offlineWeekInSeason(week, wps);
  const seasonEnding = seasonNext > seasonClosing;
  const succTurn = Math.min(SUCCESSION_TURNING - 1, Math.max(0, wps - 1));

  // 1. Apply weekly Merit & Strength steps.
  for (const c of regionChapters.values()) {
    const pMerit = Math.max(0, Math.floor(Number(playerMeritByFaction.get(c.faction)) || 0));
    const nMerit = npcWeeklyMerit(c.faction, c.region, week);
    const totalMerit = pMerit + nMerit;

    const prevStrength = c.strength;
    const prevBand = chapterBandOf(prevStrength);
    let nextStrength = strengthAfter(prevStrength, totalMerit, STRENGTH_TARGET);
    nextStrength = failingWeekAfter(prevStrength, nextStrength, totalMerit, STRENGTH_TARGET);

    c.strength = nextStrength;
    c.weekMerit = totalMerit;
    c.seasonMerit += totalMerit;
    c.lastWeek = week;
    // Focus holds for the week it was chosen.
    c.focus = null;

    // Council seat evaluation for player-member guilds.
    if (memberFactions.has(c.faction)) {
      const prevSeat = c.playerSeat;
      /** @type {'officer'|'master'|null} */
      let nextSeat = prevSeat;
      if (pMerit >= 400) nextSeat = 'master';
      else if (pMerit >= 200) nextSeat = 'officer';
      else if (pMerit >= 100) nextSeat = prevSeat === 'master' ? 'officer' : prevSeat;
      else nextSeat = null;

      if (nextSeat !== prevSeat) {
        c.playerSeat = nextSeat;
        if (!hallHidden(c.faction)) {
          const line =
            nextSeat === 'master'
              ? `You took the Master's chair of ${guildLabel(c.faction)} in ${regionLabel(c.region)}.`
              : nextSeat === 'officer'
                ? `You hold a council chair of ${guildLabel(c.faction)} in ${regionLabel(c.region)}.`
                : `You stepped down from your chair of ${guildLabel(c.faction)} in ${regionLabel(c.region)}.`;
          events.push({ season: seasonClosing, week, region: c.region, faction: c.faction, kind: 'seat', text: line });
        }
      }
      if (c.playerSeat && !c.shut) {
        const pay = offlineSeatStipendGold(c.playerSeat, c.strength);
        if (pay > 0) {
          stipendGold += pay;
          if (!hallHidden(c.faction)) {
            events.push({
              season: seasonClosing,
              week,
              region: c.region,
              faction: c.faction,
              kind: 'stipend',
              text: `${capFirst(guildLabel(c.faction))} in ${regionLabel(c.region)} issued a ${pay} gold stipend.`,
            });
          }
        }
      }
    } else if (c.playerSeat) {
      c.playerSeat = null;
    }

    if (c.event === 'schism') {
      const [ns0, ns1] = npcSideMeritSplit(c.faction, c.region, week, nMerit);
      c.seasonBackMerit[0] += ns0;
      c.seasonBackMerit[1] += ns1;
      if (c.backed === 0 || c.backed === 1) {
        c.seasonBackMerit[c.backed] += pMerit;
      }
    }

    // 3rd Turning of Season (or final week of 1-week Season) resolves Succession heir.
    if (c.event === 'succession' && c.heir === null && weekInSeason >= succTurn) {
      const npcPick = drawOf(gateHash(SUCCESSION_NPC_SALT, c.season, c.faction, c.region), SUCCESSION_CANDIDATES);
      c.heir = successionHeir(null, c.backed !== null ? c.backed : npcPick);
      if (!hallHidden(c.faction)) {
        const heirName = chapterCandidateName(c.season, c.faction, c.region, c.heir);
        events.push({
          season: seasonClosing,
          week,
          region: c.region,
          faction: c.faction,
          kind: 'succession',
          text: `${heirName} became the new head of ${guildLabel(c.faction)} in ${regionLabel(c.region)}.`,
        });
      }
    }

    const nextBand = chapterBandOf(nextStrength);
    if (nextBand.band !== prevBand.band && !hallHidden(c.faction)) {
      const dir = nextStrength > prevStrength ? 'rose' : 'fell';
      events.push({
        season: seasonClosing,
        week,
        region: c.region,
        faction: c.faction,
        kind: 'band',
        text: `${capFirst(guildLabel(c.faction))} in ${regionLabel(c.region)} ${dir} to ${nextBand.name} (Strength ${nextStrength}).`,
      });
    }
  }

  // 2. End of 4-week Season rollover.
  if (seasonEnding) {
    /** @type {Set<string>} */
    const settledPairs = new Set();
    /** @type {Map<number, string>} */
    const preResetBands = new Map();
    for (const c of regionChapters.values()) {
      preResetBands.set(c.faction, chapterBandOf(c.strength).band);
    }

    // Resolve Rivalries once per pair.
    for (const c of regionChapters.values()) {
      if (c.event !== 'rivalry' || c.rival === null) continue;
      const other = regionChapters.get(c.rival);
      if (!other) continue;
      const pairKey = [Math.min(c.faction, other.faction), Math.max(c.faction, other.faction)].join(':');
      if (settledPairs.has(pairKey)) continue;
      settledPairs.add(pairKey);

      const res = rivalryEnd([c.strength, other.strength], [c.seasonMerit, other.seasonMerit]);
      c.strength = res.a;
      other.strength = res.b;
      if (!hallHidden(c.faction) && res.won !== null) {
        const winner = res.won === 'a' ? c : other;
        const loser = res.won === 'a' ? other : c;
        events.push({
          season: seasonClosing,
          week,
          region: c.region,
          faction: winner.faction,
          kind: 'rivalry',
          text: `${capFirst(guildLabel(winner.faction))} won its rivalry against ${guildLabel(loser.faction)} in ${regionLabel(c.region)}.`,
        });
      }
    }

    // Snapshot pre-reset chapter strengths so rival event weights are independent of Map iteration order.
    const preResetMap = new Map();
    for (const [fid, ch] of regionChapters.entries()) {
      preResetMap.set(fid, { ...ch });
    }

    // Resolve Schism, Crackdown, Succession, soft reset, and draw next Season's events.
    for (const c of regionChapters.values()) {
      /** @type {string|null} */
      let nextDoctrine = null;
      let nextShut = false;

      if (c.event === 'schism' && c.sides) {
        const win = schismWinner(c.seasonBackMerit, c.backed);
        nextDoctrine = win !== null ? c.sides[win] : null;
        if (!hallHidden(c.faction) && nextDoctrine) {
          events.push({
            season: seasonClosing,
            week,
            region: c.region,
            faction: c.faction,
            kind: 'schism',
            text: `${capFirst(guildLabel(c.faction))} in ${regionLabel(c.region)} settled its schism and holds to a new doctrine (${nextDoctrine}).`,
          });
        }
      } else if (c.event === 'crackdown') {
        nextShut = crackdownShuts(c.strength);
        if (!hallHidden(c.faction)) {
          events.push({
            season: seasonClosing,
            week,
            region: c.region,
            faction: c.faction,
            kind: 'crackdown',
            text: nextShut
              ? `The watch shut the halls of ${guildLabel(c.faction)} in ${regionLabel(c.region)} for the Season.`
              : `${capFirst(guildLabel(c.faction))} in ${regionLabel(c.region)} weathered the crackdown.`,
          });
        }
      } else if (c.event === 'succession' && c.heir === null) {
        const npcPick = drawOf(gateHash(SUCCESSION_NPC_SALT, c.season, c.faction, c.region), SUCCESSION_CANDIDATES);
        c.heir = successionHeir(null, c.backed !== null ? c.backed : npcPick);
      }

      // Soft reset toward 50 at Season end.
      c.strength = strengthSeasonEnd(c.strength);
      c.season = seasonNext;
      c.doctrine = nextDoctrine;
      c.shut = nextShut;
      c.backed = null;
      c.heir = null;
      c.seasonMerit = 0;
      c.seasonBackMerit = [0, 0];
      const hadPatron = c.patron;
      c.patron = c.patronNext === true;
      c.patronNext = false;
      if (hadPatron && !c.patron && !hallHidden(c.faction)) {
        events.push({
          season: seasonClosing,
          week,
          region: c.region,
          faction: c.faction,
          kind: 'patron',
          text: `Your patronage of ${guildLabel(c.faction)} in ${regionLabel(c.region)} concluded with the Season.`,
        });
      }

      const drawn = drawChapterSeasonEvent(seasonNext, c, preResetMap, preResetBands.get(c.faction) ?? 'steady');
      c.event = drawn.event;
      c.rival = drawn.rival;
      c.sides = drawn.sides;
      if (!hallHidden(c.faction) && drawn.event !== 'calm') {
        events.push({
          season: seasonNext,
          week: week + 1,
          region: c.region,
          faction: c.faction,
          kind: 'event',
          text: `Season ${seasonNext + 1}: ${guildLabel(c.faction)} in ${regionLabel(c.region)} enters a ${drawn.event}.`,
        });
      }
    }
  }

  return { events, stipendGold };
}
