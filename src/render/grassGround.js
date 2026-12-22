// @ts-check
// The ground's answers to the grass about one point of the near ring: whether a blade may stand there and at what
// height (keep), the mean colour of the tile under it (ground) and the drawn ground's normal (slope). Pure, so the page
// and the grass worker (grassPlaceJob.js) give the same answers from the same pixels.
import { TERRAIN_TILE_DIM, surfaceNormalAt, walkGroundAt } from '../world/terrain/terrainSurface.js';
import { waterCorners, WATER_DRAW_MASK_TABLE } from '../world/water/waterCorners.js';
import { puddleWetAt, PUDDLE_RECORDS } from '../world/puddleMask.js';
import { ecotoneOwner } from '../world/ecotone.js';

/**
 * A map pixel's key as a number: px * 65536 + py is one value for each pixel of any map under 32768 pixels a side, and
 * builds no string for the per-blade lookup.
 * @param {number} px
 * @param {number} py
 * @returns {number}
 */
export const pieceKey = (px, py) => px * 65536 + py;

/**
 * The piece under a point by arithmetic: a translation is a whole number of `size` from the reference piece's, so one
 * floor and one Map read find it. A worker reckons from the page's reference: an edge point falls alike on both.
 * @param {Array<{ p: { px: number, py: number }, t: number[] }>} pieces the near pixels with their translations
 * @param {number} size TERRAIN_SIZE
 * @param {{ p: { px: number, py: number }, t: number[] }} [ref] the piece the floors are reckoned from
 * @returns {(x: number, z: number) => any} the piece holding (x, z), or null
 */
export function pieceIndex(pieces, size, ref = pieces[0]) {
  if (!pieces.length) return () => null;
  const byKey = new Map();
  for (const piece of pieces) byKey.set(pieceKey(piece.p.px, piece.p.py), piece);
  return (x, z) => {
    const px = ref.p.px + Math.floor((x - ref.t[0]) / size);
    const py = ref.p.py - Math.floor((z - ref.t[2]) / size);   // z runs the other way: t[2] = -(py - origin) * size + c
    return byKey.get(pieceKey(px, py)) ?? null;
  };
}

/**
 * The ground archive owning a border pixel's local point (metres): the climate its ground border gives it (ecotoneOwner
 * over the pixel's 3x3 `ecoGround`), so a blade grows, and takes its colour, where its ground is drawn from.
 * @param {{ px: number, py: number, ecoGround: any[] }} p the pixel
 * @param {number} x
 * @param {number} z
 * @returns {any} the archive
 */
export function borderGround(p, x, z) {
  const g = p.ecoGround;
  const [dx, dz] = ecotoneOwner(p.px, p.py, x, z, (ax, az) => g[(az + 1) * 3 + ax + 1]);
  return g[(dz + 1) * 3 + dx + 1];
}

/** The tables the ground sets fill once an archive, each by archive (puddles: the records' marked layers).
 * @typedef {object} GrassTables
 * @property {Map<any, Set<number>>} grassRecords
 * @property {Map<any, Set<number>>} [floorRecords]
 * @property {Map<any, any[]>} groundPuddles
 * @property {Map<any, number[][]>} groundMeanColour
 */

/** No snow on the ground: the worker's, which leaves the snow to the page. */
const NO_SNOW = Object.freeze({ on: false, buries: () => false });

/**
 * The ground's answers over one frame's near ring. The jungle floor and the snow are optional: the worker places
 * without them and the page refuses what they cover when the cell lands (grassPlaceJob.js keepGrassBlades).
 * @param {GrassFrame} frame
 */
export function grassGroundReads({ pieces, ref = pieces[0], size, tables, sea, clearing, jungleFloor = null, snowCover = NO_SNOW }) {
  const { grassRecords, floorRecords = new Map(), groundPuddles, groundMeanColour } = tables;
  const pieceAt = pieceIndex(pieces, size, ref);
  /** The slope's answer, one array for every blade: the placer copies it before it asks again. */
  const normalScratch = [0, 1, 0];
  /**
   * The root's height in the scene where a blade may stand, else null. `floor` asks for the jungle floor's records
   * (grass and dirt) in place of the meadow's, and lets the floor's own points through.
   * @param {number} x
   * @param {number} z
   * @param {boolean} [floor]
   * @returns {?number}
   */
  const keep = (x, z, floor = false) => {
    const hit = pieceAt(x, z);
    if (!hit) return null;
    const { p, t, grass } = hit;
    const lx = x - t[0]; const lz = z - t[2];
    const tx = Math.floor(lx / 6.4); const tz = Math.floor(lz / 6.4);
    const ti = tz * TERRAIN_TILE_DIM + tx;
    const byte = p.tilemapBytes[ti];
    const rec = byte >> 2;
    const ga = p.ecoGround ? borderGround(p, lx, lz) : p.groundArchive;   // at a climate border, the climate under the root
    const g = ga === p.groundArchive ? grass : grassRecords.get(ga);
    if (rec === 0 || !(floor ? floorRecords.get(ga) : g)?.has(rec) || (!floor && jungleFloor?.claims(x, z))) return null;
    // A track across grass writes the records a natural dirt-grass edge writes, so only the road painter's own mask
    // tells a path from a field's edge.
    if (p.paths?.[ti]) return null;
    if (p.wodSite && tx >= p.wodSite.xMin && tx < p.wodSite.xMax && tz >= p.wodSite.yMin && tz < p.wodSite.yMax) return null;
    if (clearing && (x - clearing.x) * (x - clearing.x) + (z - clearing.z) * (z - clearing.z) <= clearing.r * clearing.r) return null;
    // A shore record is mostly grass by texel, so a tile with any water corner is refused, but for a puddle record,
    // which is wet only where its own art is water.
    if (waterCorners(byte, WATER_DRAW_MASK_TABLE)) {
      const puddle = PUDDLE_RECORDS.includes(rec) ? groundPuddles.get(ga)?.[rec] : null;
      if (!puddle || puddleWetAt(puddle, byte, lx / 6.4 - tx, lz / 6.4 - tz)) return null;
    }
    // the drawn ground's height, the walker's and every plant's (walkGroundAt), not a bilinear patch over the samples
    const h = walkGroundAt(p.samples, lx, lz);
    if (h <= sea) return null;
    if (snowCover.on && snowCover.buries(p, lx, lz, h + t[1])) return null;
    return h + t[1];
  };
  /**
   * The mean colour of the tile keep let a blade stand on, from the same lookup.
   * @param {number} x
   * @param {number} z
   * @returns {?number[]}
   */
  const ground = (x, z) => {
    const hit = pieceAt(x, z);
    if (!hit) return null;
    const { p, t } = hit;
    const lx = x - t[0]; const lz = z - t[2];
    const tx = Math.floor(lx / 6.4); const tz = Math.floor(lz / 6.4);
    const rec = p.tilemapBytes[tz * TERRAIN_TILE_DIM + tx] >> 2;
    return groundMeanColour.get(p.ecoGround ? borderGround(p, lx, lz) : p.groundArchive)?.[rec] ?? null;
  };
  /**
   * The drawn ground's normal under a blade (the near grid's vertex normals over the root's triangle), so a field on
   * a hillside is lit as the hillside is.
   * @param {number} x
   * @param {number} z
   * @returns {?(number[]|Float32Array)}
   */
  const slope = (x, z) => {
    const hit = pieceAt(x, z);
    if (!hit?.p.groundNormals) return null;
    const { p, t } = hit;
    return surfaceNormalAt(p.groundNormals, x - t[0], z - t[2], normalScratch);
  };
  return { pieceAt, keep, ground, slope };
}

/**
 * The checks of keep the worker leaves to the page, of a blade the rest of keep let stand: the jungle floor's claim and
 * the snow, at the blade's unrounded place and root height. keep refuses what the worker's keep and this refuse together.
 * @param {object} page
 * @param {?{ claims: (x: number, z: number) => boolean }} [page.jungleFloor]
 * @param {{ on: boolean, buries: (p: any, lx: number, lz: number, y: number) => boolean }} [page.snowCover]
 * @returns {(x: number, z: number, y: number, piece: { p: any, t: number[] }) => boolean}
 */
export function grassPageRefusal({ jungleFloor = null, snowCover = NO_SNOW }) {
  return (x, z, y, piece) => !!jungleFloor?.claims(x, z) || (snowCover.on && snowCover.buries(piece.p, x - piece.t[0], z - piece.t[2], y));
}

/**
 * One frame's near ring: the stride-1 pixels with their translations and their archive's grass records, the reference
 * piece, TERRAIN_SIZE, the tables, the sea plane (no blade at or under it), the clearing, the jungle floor and the snow.
 * @typedef {{ pieces: Array<{ p: any, t: number[], grass?: Set<number> }>, size: number, tables: GrassTables,
 *   ref?: { p: { px: number, py: number }, t: number[] }, sea: number, clearing: ?{ x: number, z: number, r: number },
 *   jungleFloor?: ?{ claims: (x: number, z: number) => boolean },
 *   snowCover?: { on: boolean, buries: (p: any, lx: number, lz: number, y: number) => boolean } }} GrassFrame
 */
