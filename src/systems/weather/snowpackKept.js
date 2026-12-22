// @ts-check
// A boot works out the snow about the player from the snow year's start: a year of the weather at every point of the
// window (snowpack.js), seconds on a slow machine. A point's packs at a step are the same at every launch, so the
// window's packs are kept in one derived-store record, and a point made again starts from its kept step. The key holds
// the code's pin and whether the sky's calendar runs. The record holds a stamp of the map the weather's births read
// about the window, checked before any kept pack is used. A point is used only where its air and its ground's top read
// as they did when it was kept.

import { SNOWPACK, cornerField, latticeKey, REACH_PAD, WET_TYPES } from './snowpack.js';
import { birthGroundAt, searchReach, SYSTEM_TYPES } from './weatherMap.js';
import { airGround } from './airTemperature.js';
import { skyCalendarOn } from '../skyCalendar.js';
import { TERRAIN_SIZE } from '../../world/terrain/terrainSampler.js';
import { fnv1a, derivedValueStore, keepAnswer, firstVisitPin } from '../firstVisit/firstVisitStore.js';

/** The cache's scope: one record, the last written. */
export const SNOWPACK_SCOPE = 'fv-snow:';
/** How long after the window stands the record is written: a boot's settle and its first frames come moments apart. */
const SAVE_AFTER_MS = 2000;
/** The least time between two writes while the window stays put (its packs move a step every three game hours). */
const SAVE_EVERY_MS = 30000;
/** The map's stamp reads one pixel in this many each way: its climates lie in regions tens of pixels across. */
const SAMPLE_STEP_PX = 8;

/** @typedef {{ origin: number, step: number, empty: boolean, ceil: number, air: string, swe: Float32Array, prev: Float32Array }} KeptPoint
 *  a point's year, its step and its two packs, with the ground top and the air it was worked out under */
/** @typedef {{ sky: boolean, centre: number[], region: string, points: Map<number, KeptPoint> }} KeptRecord */

/** The record's key: the pin of the lattice's code and whether the sky's calendar runs (online it sets the air). */
export const snowpackKey = () =>
  `${SNOWPACK_SCOPE}${firstVisitPin('snowpack')}:${skyCalendarOn() ? 'sky' : 'event'}`;

/**
 * How far from a kept centre (map pixels) a wet system that rains on the kept points can be born: the systems walk's
 * reach (weatherMap.js searchReach) past the discs' pad and the kept ring, and a node of births past that.
 * @param {number} keepRadius lattice steps @param {number} spacing map pixels a lattice step
 */
export function regionHalfPixels(keepRadius, spacing) {
  const ringMetres = Math.SQRT2 * keepRadius * spacing * TERRAIN_SIZE;
  const metres = Math.max(
    ...WET_TYPES.map((type) => searchReach(type, REACH_PAD + ringMetres) + SYSTEM_TYPES[type].node[0]),
  );
  return Math.ceil(metres / TERRAIN_SIZE);
}

/**
 * A stamp of what the weather's births read of the map (weatherMap.js birthGroundAt: the climate and its ash) over the
 * square `halfPixels` about lattice point (ci, cj), one pixel in SAMPLE_STEP_PX each way.
 * @param {(px: number, py: number) => number} climateAt @param {number} ci @param {number} cj
 * @param {number} spacing @param {number} halfPixels
 */
export function regionStamp(climateAt, ci, cj, spacing, halfPixels) {
  const side = Math.floor((2 * halfPixels) / SAMPLE_STEP_PX) + 1;
  const samples = new Float64Array(2 * side * side);
  const ground = [0, 0];
  let k = 0;
  for (let row = 0; row < side; row++) {
    for (let column = 0; column < side; column++) {
      const px = ci * spacing - halfPixels + column * SAMPLE_STEP_PX;
      const py = cj * spacing - halfPixels + row * SAMPLE_STEP_PX;
      const [x, z] = cornerField(px + 0.5, py + 0.5);
      birthGroundAt(climateAt, x, z, ground);
      samples[k++] = ground[0];
      samples[k++] = ground[1];
    }
  }
  return `${halfPixels}:${side}:${fnv1a(new Uint8Array(samples.buffer)).toString(36)}`;
}

/** A point's air numbers as text (airTemperature.js airParamsAt): each number's text reads back to it exactly. */
const airTextOf = (/** @type {Record<string, number>} */ air) =>
  Object.entries(air)
    .map(([name, value]) => `${name}=${value}`)
    .join(',');

/** A lattice point as kept: copies of its packs, never the arrays the lattice goes on stepping. @param {any} point
 *  @returns {KeptPoint} */
export function packPoint(point) {
  return {
    origin: point.origin,
    step: point.step,
    empty: point.empty,
    ceil: point.ceil,
    air: airTextOf(point.p),
    swe: point.swe.slice(),
    prev: point.prev.slice(),
  };
}

/**
 * Set a newly made point (snowpack.js SnowpackLattice point) to its kept packs, when they are of its year, its levels,
 * its ground's top and its air, and `minute` is not behind the earlier of them (the lattice's own rule for a point it
 * keeps). Answers whether it did.
 * @param {any} point @param {KeptPoint} kept @param {number} minute
 */
export function restorePoint(point, kept, minute) {
  if (kept.origin !== point.origin || kept.ceil !== point.ceil) return false;
  if (kept.swe.length !== point.n || kept.prev.length !== point.n || kept.air !== airTextOf(point.p)) return false;
  if (minute < kept.step - SNOWPACK.stepMinutes) return false;
  point.swe.set(kept.swe);
  point.prev.set(kept.prev);
  point.step = kept.step;
  point.empty = kept.empty;
  point.spin = null;
  return true;
}

const isKeptPoint = (/** @type {any} */ kept) =>
  Number.isFinite(kept?.origin) &&
  Number.isFinite(kept.step) &&
  Number.isFinite(kept.ceil) &&
  typeof kept.empty === 'boolean' &&
  typeof kept.air === 'string' &&
  kept.swe instanceof Float32Array &&
  kept.prev instanceof Float32Array;
const isRecord = (/** @type {any} */ value) =>
  typeof value?.sky === 'boolean' &&
  Array.isArray(value.centre) &&
  value.centre.length === 2 &&
  value.centre.every(Number.isInteger) &&
  typeof value.region === 'string' &&
  value.points instanceof Map &&
  [...value.points.values()].every(isKeptPoint);

/**
 * The snow host's keeper (scenes/snowCoverHost.js): `load()` reads the record once, `restore` is the lattice's hook
 * (snowpack.js SnowpackLattice), and `stood(lattice, centre)` writes the points about `centre` a little after the window
 * stands. Without a store (node) it keeps nothing.
 * @param {{ climateAt: (px: number, py: number) => number, spacing: number, keepRadius: number, store?: any,
 *   now?: () => number }} options
 */
export function createSnowpackKeeper({ climateAt, spacing, keepRadius, store = derivedValueStore(), now = Date.now }) {
  const halfPixels = regionHalfPixels(keepRadius, spacing);
  /** @type {KeptRecord | null} */
  let record = null;
  /** @type {Promise<boolean> | null} */
  let loading = null;
  /** the air ground's version the record's region was last checked under, and whether it matched */
  let checkedVersion = /** @type {any} */ (Symbol('unchecked'));
  let regionMatches = false;
  /** the region stamp last worked out for a save: its centre and version, and the stamp */
  let savedRegion = { ci: NaN, cj: NaN, version: /** @type {any} */ (null), stamp: '' };
  let timer = /** @type {any} */ (null);
  let lastWrite = { at: -Infinity, ci: NaN, cj: NaN, signature: '' };
  /** @type {any} */
  let latestLattice = null;
  let latestCentre = [NaN, NaN];

  const regionNow = (/** @type {number} */ ci, /** @type {number} */ cj) => {
    const version = airGround()?.version?.();
    if (savedRegion.ci !== ci || savedRegion.cj !== cj || savedRegion.version !== version)
      savedRegion = { ci, cj, version, stamp: regionStamp(climateAt, ci, cj, spacing, halfPixels) };
    return savedRegion.stamp;
  };

  /** The record of the points about the latest centre, or null when none of them moved since the last write. */
  const recordNow = () => {
    const lattice = latestLattice;
    const [ci, cj] = latestCentre;
    lattice.fresh(); // points made on a ground that has since moved are let go, never kept
    const near = [...lattice.points.values()].filter(
      (point) => !point.spin && Math.abs(point.i - ci) <= keepRadius && Math.abs(point.j - cj) <= keepRadius,
    );
    const signature = `${ci},${cj}:${near.length}:${near.reduce((sum, point) => sum + point.step, 0)}`;
    if (!near.length || signature === lastWrite.signature) {
      lastWrite.at = now();
      return null;
    }
    lastWrite = { at: now(), ci, cj, signature };
    const points = new Map(near.map((point) => [latticeKey(point.i, point.j), packPoint(point)]));
    return { sky: skyCalendarOn(), centre: [ci, cj], region: regionNow(ci, cj), points };
  };

  const write = () => {
    timer = null;
    const value = recordNow();
    if (value) keepAnswer(store, snowpackKey(), value, SNOWPACK_SCOPE);
  };

  return {
    /** Read the record for this launch's key, once. Answers whether one was found. */
    load() {
      loading ??= (async () => {
        const hit = store ? await store.get(snowpackKey()) : null;
        record = isRecord(hit) ? hit : null;
        return record !== null;
      })();
      return loading;
    },
    /** The lattice's hook: a newly made point set to its kept packs. @param {any} point @param {number} minute */
    restore(point, minute) {
      if (!record || record.sky !== skyCalendarOn()) return false;
      const kept = record.points.get(latticeKey(point.i, point.j));
      if (!kept) return false;
      const version = airGround()?.version?.();
      if (version !== checkedVersion) {
        checkedVersion = version;
        regionMatches = record.region === regionStamp(climateAt, record.centre[0], record.centre[1], spacing, halfPixels);
      }
      return regionMatches && restorePoint(point, kept, minute);
    },
    /** The window about lattice point `centre` stands: its points are written a little later. @param {any} lattice
     *  @param {number[]} centre */
    stood(lattice, centre) {
      latestLattice = lattice;
      latestCentre = centre;
      if (!store || timer) return;
      const moved = centre[0] !== lastWrite.ci || centre[1] !== lastWrite.cj;
      const wait = moved ? SAVE_AFTER_MS : Math.max(SAVE_AFTER_MS, lastWrite.at + SAVE_EVERY_MS - now());
      timer = setTimeout(write, wait);
    },
    /** Tests: write what stands now, and answer when it is stored. */
    async flush() {
      if (timer) clearTimeout(timer);
      timer = null;
      const value = latestLattice && store ? recordNow() : null;
      if (value) await keepAnswer(store, snowpackKey(), value, SNOWPACK_SCOPE);
    },
  };
}
