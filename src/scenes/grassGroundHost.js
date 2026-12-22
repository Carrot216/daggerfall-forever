// @ts-check
// The grass's ground on the world's side: each frame's near ring (the stride-1 pixels the grass stands on: every one
// on the snow lane, none in winter off it) with their translations, gathered once a frame and only when a cell asks,
// and the ground law's answers over it (render/grassGround.js). The field's placer cuts each cell's job from the same
// frame; the page refuses what the snow and the jungle floor cover when the cell lands.
import { grassGroundReads, grassPageRefusal } from '../render/grassGround.js';
import { cellPieces } from '../render/grassPlaceJob.js';
import { createGrassPlacer } from '../render/grassPlaceClient.js';

/**
 * The grass's ground for the world: each frame's near ring, the ground law over it and the field's placer.
 * @param {GrassGroundWorld} world
 */
export function createGrassGroundHost({ built, translationOf, size, winter, sea, tables, snowCover, jungleFloor, clearing, makeWorker, search }) {
  /** @type {?any[]} */
  let nearMemo = null;
  /** @type {?Array<{ p: any, t: number[], grass?: Set<number> }>} */
  let piecesMemo = null;
  /** @type {?{ x: number, z: number, r: number } | undefined} */
  let clearingMemo;
  /** @type {?ReturnType<typeof grassGroundReads>} */
  let readsMemo = null;
  const nearPieces = () => (nearMemo ??= [...built.values()].filter((p) => p._stride === 1 && p.tilemapBytes && (snowCover.on || p.season !== winter)));
  const framePieces = () => (piecesMemo ??= nearPieces().map((p) => ({ p, t: translationOf(p), grass: tables.grassRecords.get(p.groundArchive) })));
  const frameClearing = () => (clearingMemo === undefined ? (clearingMemo = clearing() ?? null) : clearingMemo);
  const frameReads = () => (readsMemo ??= grassGroundReads({ pieces: framePieces(), size, tables, sea, clearing: frameClearing(), jungleFloor, snowCover }));
  const placer = createGrassPlacer({
    inputOf: (place) => {
      const pieces = framePieces();
      const ref = pieces[0] ?? null;
      return { place, pieces: cellPieces(pieces, ref, size, place), ref, size, sea, clearing: frameClearing(), tables };
    },
    refuses: grassPageRefusal({ jungleFloor, snowCover }),
    makeWorker,
    search,
  });
  return {
    /** A new frame: the near ring and its answers gathered again when a cell next asks. */
    newFrame() {
      nearMemo = null;
      piecesMemo = null;
      clearingMemo = undefined;
      readsMemo = null;
    },
    nearPieces,
    /** @param {number} x @param {number} z @param {boolean} [floor] the jungle floor's records */
    keep: (x, z, floor = false) => frameReads().keep(x, z, floor),
    /** @param {number} x @param {number} z */
    ground: (x, z) => frameReads().ground(x, z),
    /** @param {number} x @param {number} z */
    slope: (x, z) => frameReads().slope(x, z),
    placer,
  };
}

/**
 * The world the grass's ground reads: the streamed pixels, a pixel's translation now, TERRAIN_SIZE, the season no grass
 * grows in off the snow lane, the sea, tables, snow, jungle floor and clearing; `makeWorker`, `search` the tests' seams.
 * @typedef {{ built: { values: () => Iterable<any> }, translationOf: (p: any) => number[], size: number, winter: any,
 *   sea: number, tables: import('../render/grassGround.js').GrassTables, makeWorker?: () => any, search?: string,
 *   snowCover: { on: boolean, buries: (p: any, lx: number, lz: number, y: number) => boolean },
 *   jungleFloor: ?{ claims: (x: number, z: number) => boolean }, clearing: () => ?{ x: number, z: number, r: number } }} GrassGroundWorld
 */
