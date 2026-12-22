// @ts-check
// One grass cell placed as a job, on the grass worker or on the page's thread: the same placement law (grassPlacer.js)
// over the same ground law (grassGround.js), so either thread places the same bytes. The worker leaves out the snow
// and the jungle floor, which the page holds; it records where each kept blade stands, in doubles, so the page can
// refuse what those cover when the cell lands (keepGrassBlades) and the cell is the one the page would have placed.
import { movedAnswer } from '../systems/threads/jobServer.js';
import { placeLabGrassCell } from './grassPlacer.js';
import { grassGroundReads } from './grassGround.js';

/**
 * A cell's place on the field's grid: beginGrassCell's options and the blade height.
 * @typedef {{ cx: number, cz: number, perCell: number, seed: number, cell: number, originX: number, originZ: number,
 *   height: number }} GrassCellPlace
 */
const WHERE_STRIDE = 3; // a kept blade's place in the scene as the job keeps it: x, z and root height, unrounded

/**
 * A cell's job: its place, its pieces (cellPieces) and the reference piece, the tables, the sea and the clearing.
 * @typedef {{ place: GrassCellPlace, pieces: Array<{ p: any, t: number[], grass?: Set<number> }>, size: number,
 *   ref: ?{ p: { px: number, py: number }, t: number[] }, sea: number, clearing: ?{ x: number, z: number, r: number },
 *   tables: import('./grassGround.js').GrassTables, arrays?: ?GrassCellArrays }} GrassCellJob
 */
const CELL_REACH_M = 1; // metres past a cell's square a candidate may stand: a blade's offset from its tuft is under 0.55

/**
 * New arrays for one cell, zeroed: the placer's (grassPlacer.js beginGrassCell) and the job's own, `where` each kept
 * blade's x, z and root height unrounded and `pieceOf` its piece, an index into the job's pieces.
 * @param {number} perCell
 */
export function grassCellArrays(perCell) {
  return {
    perCell,
    inst: new Float32Array(perCell * 4),
    inst2: new Float32Array(perCell * 4),
    rootY: new Float32Array(perCell),
    ground: new Float32Array(perCell * 3),
    slope: new Float32Array(perCell * 2),
    where: new Float64Array(perCell * WHERE_STRIDE),
    pieceOf: new Uint16Array(perCell),
  };
}
/** @typedef {ReturnType<typeof grassCellArrays>} GrassCellArrays */

/**
 * The buffers of a cell's arrays, for a move between threads.
 * @param {GrassCellArrays} arrays
 * @returns {ArrayBuffer[]}
 */
export function grassCellBuffers(arrays) {
  const { inst, inst2, rootY, ground, slope, where, pieceOf } = arrays;
  return [inst, inst2, rootY, ground, slope, where, pieceOf].map((array) => /** @type {ArrayBuffer} */ (array.buffer));
}

/**
 * The pieces a cell's candidates can fall on: those the frame's index names over the square widened by CELL_REACH_M.
 * @template {{ p: { px: number, py: number }, t: number[] }} Piece
 * @param {Piece[]} pieces the frame's near pieces
 * @param {?{ p: { px: number, py: number }, t: number[] }} ref the frame's reference piece
 * @param {number} size TERRAIN_SIZE
 * @param {GrassCellPlace} place
 */
export function cellPieces(pieces, ref, size, { cx, cz, cell, originX, originZ }) {
  if (!ref) return [];
  const x0 = originX + cx * cell - CELL_REACH_M,
    x1 = originX + (cx + 1) * cell + CELL_REACH_M;
  const z0 = originZ + cz * cell - CELL_REACH_M,
    z1 = originZ + (cz + 1) * cell + CELL_REACH_M;
  const pxLow = ref.p.px + Math.floor((x0 - ref.t[0]) / size),
    pxHigh = ref.p.px + Math.floor((x1 - ref.t[0]) / size);
  const pyLow = ref.p.py - Math.floor((z1 - ref.t[2]) / size),
    pyHigh = ref.p.py - Math.floor((z0 - ref.t[2]) / size);
  return pieces.filter(({ p }) => p.px >= pxLow && p.px <= pxHigh && p.py >= pyLow && p.py <= pyHigh);
}

/**
 * Places one cell from a job: the field's placement over the ground law without the snow and the jungle floor. Into
 * `job.arrays` when handed (zeroed first), else new ones.
 * @param {GrassCellJob} job
 * @returns {GrassCellArrays & { count: number }}
 */
export function placeGrassCellJob({ place, pieces, ref, size, sea, clearing, tables, arrays = null }) {
  const { cx, cz, perCell, seed, cell, originX, originZ, height } = place;
  const into = arrays && arrays.perCell === perCell ? arrays : grassCellArrays(perCell);
  into.where.fill(0);
  into.pieceOf.fill(0);
  const reads = grassGroundReads({ pieces, ref: ref ?? undefined, size, tables, sea, clearing });
  const { where, pieceOf } = into;
  let kept = 0;
  const keep = (/** @type {number} */ x, /** @type {number} */ z) => {
    const y = reads.keep(x, z);
    if (y === null || y === undefined) return y;
    where[kept * WHERE_STRIDE] = x;
    where[kept * WHERE_STRIDE + 1] = z;
    where[kept * WHERE_STRIDE + 2] = y;
    pieceOf[kept] = pieces.indexOf(reads.pieceAt(x, z));
    kept++;
    return y;
  };
  const placed = placeLabGrassCell(cx, cz, {
    keep,
    ground: reads.ground,
    slope: reads.slope,
    perCell,
    height,
    seed,
    cell,
    originX,
    originZ,
    reuse: into,
  });
  return { ...into, count: placed.count };
}

/**
 * A landed cell with the blades the page refuses taken out, the rest closed up in order and the tail zeroed: the
 * arrays the page's own placement would have filled. Rewrites the cell's arrays in place; they are the field's.
 * @param {GrassCellArrays & { count: number }} placed
 * @param {any[]} pieces the job's pieces, by `pieceOf`
 * @param {(x: number, z: number, y: number, piece: any) => boolean} refuses
 * @returns {GrassCellArrays & { count: number }}
 */
export function keepGrassBlades(placed, pieces, refuses) {
  const { inst, inst2, rootY, ground, slope, where, pieceOf, count } = placed;
  let kept = 0;
  for (let i = 0; i < count; i++) {
    const x = where[i * WHERE_STRIDE],
      z = where[i * WHERE_STRIDE + 1],
      y = where[i * WHERE_STRIDE + 2];
    if (refuses(x, z, y, pieces[pieceOf[i]])) continue;
    if (kept !== i) {
      for (let k = 0; k < 4; k++) {
        inst[kept * 4 + k] = inst[i * 4 + k];
        inst2[kept * 4 + k] = inst2[i * 4 + k];
      }
      for (let k = 0; k < 3; k++) {
        ground[kept * 3 + k] = ground[i * 3 + k];
        where[kept * WHERE_STRIDE + k] = where[i * WHERE_STRIDE + k];
      }
      slope[kept * 2] = slope[i * 2];
      slope[kept * 2 + 1] = slope[i * 2 + 1];
      rootY[kept] = rootY[i];
      pieceOf[kept] = pieceOf[i];
    }
    kept++;
  }
  if (kept < count) {
    inst.fill(0, kept * 4, count * 4);
    inst2.fill(0, kept * 4, count * 4);
    rootY.fill(0, kept, count);
    ground.fill(0, kept * 3, count * 3);
    slope.fill(0, kept * 2, count * 2);
    where.fill(0, kept * WHERE_STRIDE, count * WHERE_STRIDE);
    pieceOf.fill(0, kept, count);
  }
  placed.count = kept;
  return placed;
}

/**
 * The worker's side: the pixels and tables the page has sent, kept until the page says to forget them, and each job
 * placed over them. A job naming a pixel the worker does not hold throws, and the page places that cell itself.
 * @returns {{ place: (message: any) => any }}
 */
export function createGrassPlaceServer() {
  /** Pixels by the key the page gives them (its pieceKey): px, py, groundArchive, tilemapBytes, samples, groundNormals, paths, ecoGround, wodSite. */
  const pixels = new Map();
  const tables = { grassRecords: new Map(), groundPuddles: new Map(), groundMeanColour: new Map() };
  return {
    place(message) {
      if (message.clear) {
        pixels.clear();
        for (const table of Object.values(tables)) table.clear();
      }
      for (const key of message.forget) pixels.delete(key);
      for (const { archive, grass, puddles, means } of message.archives) {
        tables.grassRecords.set(archive, grass);
        tables.groundPuddles.set(archive, puddles);
        tables.groundMeanColour.set(archive, means);
      }
      const pieces = message.pieces.map(({ key, t, pixel }) => {
        if (pixel) pixels.set(key, pixel);
        const p = pixels.get(key);
        if (!p) throw new Error(`grass worker: pixel ${key} is not held`);
        return { p, t, grass: tables.grassRecords.get(p.groundArchive) };
      });
      const ref = message.ref && { p: { px: message.ref.px, py: message.ref.py }, t: message.ref.t };
      const placed = placeGrassCellJob({ ...message, pieces, ref, tables });
      return movedAnswer(placed, grassCellBuffers(placed));
    },
  };
}
