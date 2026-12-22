// @ts-check
// Grass cells placed on a worker thread (grassPlaceWorker.js), and on the page's thread where the shared job client
// falls back: no worker, `?grassthread=off`, a failed job. `?grassthread=verify` places every cell on both threads and
// counts the cells that differ. A job carries a pixel's ground only when the worker lacks it or it changed (a new
// array, or an invalidate over it), and an archive's tables the same way. The worker holds GRASS_PIXELS_HELD pixels
// at most and forgets the ones the page names. A cell's arrays move to the worker and back, and are used again.
import { createJobClient } from '../systems/threads/jobClient.js';
import { PUDDLE_RECORDS } from '../world/puddleMask.js';
import { pieceKey } from './grassGround.js';
import { placeGrassCellJob, grassCellArrays, grassCellBuffers, keepGrassBlades } from './grassPlaceJob.js';

/** The pixels the worker holds at most: the four a cell can touch, and the ring around them the eye walks into. */
export const GRASS_PIXELS_HELD = 16;
/** @typedef {import('./grassPlaceJob.js').GrassCellJob} GrassJobInput a cell's job as the page holds it */
/** Spare cell arrays kept for the next jobs: the cells a field keeps out and the ones landed and not yet written. */
const SPARE_ARRAYS = 12;
/**
 * A placed cell come back, with the pieces its blades' `pieceOf` names.
 * @typedef {{ placed: import('./grassPlaceJob.js').GrassCellArrays & { count: number }, pieces: any[] }} GrassLanding
 */
/** The fields of a pixel the ground law reads: a held copy is sent again when any of them is a new value. */
const PIXEL_FIELDS = Object.freeze([
  'groundArchive',
  'tilemapBytes',
  'samples',
  'groundNormals',
  'paths',
  'ecoGround',
  'wodSite',
]);

/**
 * createGrassPlacer's options: `inputOf` cuts a cell's job from the frame the page stands in; `refuses` is what the
 * page refuses of a blade the job kept (grassGround.js grassPageRefusal); the rest are the job client's seams.
 * @typedef {{ inputOf: (place: import('./grassPlaceJob.js').GrassCellPlace) => GrassJobInput,
 *   refuses: (x: number, z: number, y: number, piece: any) => boolean, makeWorker?: () => any, search?: string,
 *   log?: { warn: Function }, timer?: ?((callback: () => void, ms: number) => any), clearTimer?: ?((handle: any) => void) }} GrassPlacerOptions
 */

/** The one place the worker's URL is spelled, as Vite bundles it. */
function defaultWorker() {
  return new Worker(new URL('./grassPlaceWorker.js', import.meta.url), { type: 'module' });
}

/**
 * A copy of a typed array alone: structured clone would copy the whole buffer a view stands on.
 * @param {any} array
 */
const ownCopy = (array) => (ArrayBuffer.isView(array) ? /** @type {any} */ (array).slice() : array);

/**
 * A pixel's ground as the worker holds it: the fields the ground law reads, nothing else of the pixel.
 * @param {any} p the page's pixel
 */
function pixelCopy(p) {
  const site = p.wodSite;
  return {
    px: p.px,
    py: p.py,
    groundArchive: p.groundArchive,
    tilemapBytes: ownCopy(p.tilemapBytes),
    samples: ownCopy(p.samples),
    groundNormals: ownCopy(p.groundNormals ?? null),
    paths: ownCopy(p.paths ?? null),
    ecoGround: p.ecoGround ? [...p.ecoGround] : null,
    wodSite: site ? { xMin: site.xMin, xMax: site.xMax, yMin: site.yMin, yMax: site.yMax } : null,
  };
}

/**
 * The puddle records' marked layers of an archive, the only ones the ground law reads, copied alone.
 * @param {any[] | undefined} layers
 */
function puddleLayersCopy(layers) {
  if (!layers) return layers;
  const out = [];
  for (const record of PUDDLE_RECORDS) {
    const layer = layers[record];
    if (!layer) continue;
    const bytes = new Uint8Array(layer.colors.buffer, layer.colors.byteOffset, layer.width * layer.height * 4);
    out[record] = { width: layer.width, height: layer.height, colors: bytes.slice() };
  }
  return out;
}

/**
 * A placer for a grass field (labGrass.js createGrassField's `placer`): cells placed as jobs, on the worker when there
 * is one.
 * @param {GrassPlacerOptions} options
 */
export function createGrassPlacer({
  inputOf,
  refuses,
  makeWorker = defaultWorker,
  search,
  log = console,
  timer,
  clearTimer,
}) {
  /** What the worker holds of each pixel, by pieceKey, oldest use first: the values sent, and its square's corner. */
  const heldPixels = new Map();
  /** The tables the worker holds of each archive: the page's values when they were sent. */
  const heldArchives = new Map();
  /** @type {number[]} the pixels the worker is to let go with the next job */
  let forgetNext = [];
  let clearNext = false;
  let pageAnswersSeen = 0,
    deathsSeen = 0;
  /** @type {any[]} */
  const spares = [];

  const takeArrays = (/** @type {number} */ perCell) => {
    const at = spares.findIndex((arrays) => arrays.perCell === perCell);
    return at >= 0 ? spares.splice(at, 1)[0] : grassCellArrays(perCell);
  };
  const forgetAll = () => {
    heldPixels.clear();
    heldArchives.clear();
    forgetNext = [];
    clearNext = true;
  };
  const pieceMessage = (/** @type {{ p: any, t: number[] }} */ { p, t }, /** @type {number} */ size) => {
    const key = pieceKey(p.px, p.py);
    const held = heldPixels.get(key);
    const isHeld =
      !!held && !held.dirty && held.p === p && PIXEL_FIELDS.every((field) => held.values[field] === p[field]);
    heldPixels.delete(key); // back in at the end: the newest use
    heldPixels.set(key, {
      p,
      values: Object.fromEntries(PIXEL_FIELDS.map((field) => [field, p[field]])),
      x: t[0],
      z: t[2],
      size,
      dirty: false,
    });
    return isHeld ? { key, t } : { key, t, pixel: pixelCopy(p) };
  };
  const archiveMessages = (/** @type {GrassJobInput} */ input) => {
    const archives = new Set();
    for (const { p } of input.pieces) {
      archives.add(p.groundArchive);
      for (const archive of p.ecoGround ?? []) archives.add(archive);
    }
    const out = [];
    const { grassRecords, groundPuddles, groundMeanColour } = input.tables;
    for (const archive of archives) {
      const grass = grassRecords.get(archive),
        puddles = groundPuddles.get(archive),
        means = groundMeanColour.get(archive);
      const held = heldArchives.get(archive);
      if (held && held.grass === grass && held.puddles === puddles && held.means === means) continue;
      heldArchives.set(archive, { grass, puddles, means });
      out.push({ archive, grass, puddles: puddleLayersCopy(puddles), means });
    }
    return out;
  };
  /** @type {any} */
  let jobs = null;
  const messageOf = (/** @type {string} */ _kind, /** @type {GrassJobInput} */ input) => {
    // a job the page made while a worker stood (a failure, a death's orphans) may have left the worker short
    const { answeredHere, deaths } = jobs.counts;
    if (answeredHere !== pageAnswersSeen || deaths !== deathsSeen) {
      pageAnswersSeen = answeredHere;
      deathsSeen = deaths;
      forgetAll();
    }
    const pieces = input.pieces.map((piece) => pieceMessage(piece, input.size));
    const named = new Set(pieces.map((piece) => piece.key));
    for (const key of heldPixels.keys()) {
      if (heldPixels.size <= GRASS_PIXELS_HELD) break;
      if (named.has(key)) continue;
      heldPixels.delete(key);
      forgetNext.push(key);
    }
    const { ref, clearing } = input;
    const arrays = takeArrays(input.place.perCell);
    const message = {
      place: input.place,
      size: input.size,
      sea: input.sea,
      clearing: clearing && { x: clearing.x, z: clearing.z, r: clearing.r },
      ref: ref && { px: ref.p.px, py: ref.p.py, t: ref.t },
      pieces,
      archives: archiveMessages(input),
      forget: forgetNext,
      clear: clearNext,
      arrays,
    };
    forgetNext = [];
    clearNext = false;
    return { message, transfer: grassCellBuffers(arrays) };
  };
  jobs = createJobClient({
    name: 'grass',
    makeWorker,
    runHere: (_kind, input) => placeGrassCellJob({ ...input, arrays: takeArrays(input.place.perCell) }),
    messageOf,
    search,
    log,
    timer,
    clearTimer,
  });

  return {
    /** Whether a worker takes the cells now. */
    get onWorker() {
      return jobs.onWorker;
    },
    /** Jobs answered on the worker and here, verify mismatches, worker deaths. */
    get counts() {
      return jobs.counts;
    },
    /**
     * A cell placed as a job.
     * @param {import('./grassPlaceJob.js').GrassCellPlace} place
     * @returns {Promise<GrassLanding>}
     */
    place(place) {
      const input = inputOf(place);
      return jobs.run('place', input).then((placed) => ({ placed, pieces: input.pieces }));
    },
    /**
     * A landed cell as the page would have placed it: the blades the page refuses taken out.
     * @param {GrassLanding} landing
     */
    finish(landing) {
      return keepGrassBlades(landing.placed, landing.pieces, refuses);
    },
    /**
     * A landed cell's arrays, written or let go, kept for a later job.
     * @param {GrassLanding} landing
     */
    recycle(landing) {
      if (spares.length < SPARE_ARRAYS) spares.push(landing.placed);
    },
    /**
     * The ground under a scene rect changed: each held pixel it meets is sent again with its next job.
     * @param {number} x0 @param {number} z0 @param {number} x1 @param {number} z1
     */
    invalidate(x0, z0, x1, z1) {
      for (const held of heldPixels.values()) {
        if (held.x <= x1 && held.x + held.size >= x0 && held.z <= z1 && held.z + held.size >= z0) held.dirty = true;
      }
    },
    /**
     * The floating origin moved by `offset`: the held pixels' squares move with the scene.
     * @param {number[]} offset
     */
    shiftOrigin(offset) {
      for (const held of heldPixels.values()) {
        held.x += offset[0];
        held.z += offset[2];
      }
    },
    /** The worker let go; every later cell is placed on the page's thread. */
    dispose() {
      jobs.dispose();
    },
  };
}
