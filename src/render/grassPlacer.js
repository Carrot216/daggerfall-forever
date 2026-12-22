// @ts-check
// The grass's placement law: a cell's blades from its own seed and the ground's answers about each candidate. Pure (no
// GL, no DOM), so the page and the grass worker place the same bytes. labGrass.js re-exports it.

/**
 * The lab's field: `density` blades over the square `densitySpan` either side, `height` its blade scale, `range` the
 * draw's fade end, `span` the half-side a cell is held out to (a whole number of cells), `seed` the field's.
 * @type {Readonly<{ density: number, height: number, range: number, span: number, densitySpan: number, seed: number }>}
 */
export const LAB_GRASS = Object.freeze({ density: 1200000, height: 38, range: 300, span: 315, densitySpan: 210, seed: 0x2f6e2b1 });
/** The square cells the field's grid is cut into, m: each is seeded from its own coordinates and owns one slot. */
export const GRASS_CELL = 30;

/**
 * One cell's seed, from its coordinates: a patch of ground grows the same blades whoever looks.
 * @param {number} cx
 * @param {number} cz
 * @param {number} [seed]
 * @returns {number}
 */
export function grassCellSeed(cx, cz, seed = LAB_GRASS.seed) {
  let h = (seed ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (cx * 0x85ebca6b | 0), 0xc2b2ae35) >>> 0;
  h = Math.imul(h ^ (cz * 0x27d4eb2f | 0), 0x165667b1) >>> 0;
  h ^= h >>> 15;
  return (h || 1) >>> 0;
}

/**
 * The patch a blade stands in: two octaves of the prelude's value noise, ~18 m and ~59 m across, sampled off the
 * lattice corners so no corner reads 0. Its hashes are written out in the loop so no call returns a boxed number in
 * the placer's hot loop; labGrass.js grassVnoise is the same arithmetic in its plain form.
 * @param {number} x
 * @param {number} z
 * @returns {number}
 */
export function grassClump(x, z) {
  let sum = 0;
  for (let o = 0; o < 2; o++) {
    const vx = o === 0 ? x * 0.055 + 0.317 : x * 0.017 + 0.531, vz = o === 0 ? z * 0.055 + 0.713 : z * 0.017 + 0.279;
    const ix = Math.floor(vx), iz = Math.floor(vz);
    let fx = vx - ix, fz = vz - iz;
    fx = fx * fx * (3 - 2 * fx); fz = fz * fz * (3 - 2 * fz);
    let a = 0, b = 0, c = 0, d = 0;
    for (let k = 0; k < 4; k++) {   // grassHash at (ix, iz), (ix + 1, iz), (ix, iz + 1), (ix + 1, iz + 1)
      let px = (ix + (k & 1)) * 123.34, pz = (iz + (k >> 1)) * 456.21;
      px -= Math.floor(px); pz -= Math.floor(pz);
      const dd = px * (px + 45.32) + pz * (pz + 45.32);
      px += dd; pz += dd;
      const pp = px * pz, h = pp - Math.floor(pp);
      if (k === 0) a = h; else if (k === 1) b = h; else if (k === 2) c = h; else d = h;
    }
    const v = (a + (b - a) * fx) + ((c + (d - c) * fx) - (a + (b - a) * fx)) * fz;
    sum = o === 0 ? v * 0.66 : sum + v * 0.34;
  }
  return sum;
}
/**
 * The tint lane: the blade's own random pulled 0.55 of the way to its patch.
 * @param {number} rnd
 * @param {number} x
 * @param {number} z
 * @returns {number}
 */
export const bakedTint = (rnd, x, z) => Math.max(0, Math.min(1, rnd + (grassClump(x, z) - rnd) * 0.55));

/**
 * One cell's blades, padded to `perCell` with zero-height blades so the slot is always full: beginGrassCell and
 * stepGrassCell run end to end. `originX`, `originZ` are where the field's cell (0, 0) stands in the scene.
 * @param {number} cx
 * @param {number} cz
 * @param {any} opts beginGrassCell's and stepGrassCell's options
 */
export function placeLabGrassCell(cx, cz, opts) {
  const st = beginGrassCell(cx, cz, opts);
  stepGrassCell(st, st.perCell, opts);
  return { inst: st.inst, inst2: st.inst2, rootY: st.rootY, ground: st.ground, slope: st.slope, count: st.count, perCell: st.perCell };
}

/**
 * A cell's placement state before its first candidate: the xorshift word, the candidate index and the blades kept, so
 * the loop can stop after any candidate and go on later with nothing lost. `reuse` is a spent cell's state whose arrays
 * are placed into again, zeroed first, so a cell begun on it holds the bytes a new one would.
 * @param {number} cx
 * @param {number} cz
 * @param {{ perCell: number, seed?: number, cell?: number, originX?: number, originZ?: number, reuse?: any }} options
 */
export function beginGrassCell(cx, cz, { perCell, seed = LAB_GRASS.seed, cell = GRASS_CELL, originX = 0, originZ = 0, reuse = null }) {
  const again = reuse && reuse.perCell === perCell;
  if (again) { reuse.inst.fill(0); reuse.inst2.fill(0); reuse.rootY.fill(0); reuse.ground.fill(0); reuse.slope.fill(0); }
  return {
    cx, cz, cell, originX, originZ, perCell,
    s: grassCellSeed(cx, cz, seed),   // the xorshift word
    i: 0,                             // the next candidate
    n: 0,                             // the blades that stood so far
    count: 0,                         // writeSlot's name for n
    inst: again ? reuse.inst : new Float32Array(perCell * 4), inst2: again ? reuse.inst2 : new Float32Array(perCell * 4),
    rootY: again ? reuse.rootY : new Float32Array(perCell), ground: again ? reuse.ground : new Float32Array(perCell * 3),
    slope: again ? reuse.slope : new Float32Array(perCell * 2),   // the ground normal's x and z under each root (0, 0: level)
  };
}

/** stepGrassCell's xorshift word while a slice runs: a typed slot, so no step of it boxes a number. */
const _xs = new Uint32Array(1);
/**
 * `budget` more candidates of a begun cell; true once the last is placed. `keep(x, z)` is the root's height or null,
 * `ground` the colour under it, `slope` the ground's normal. A blade is placed in the field's frame, asked in the scene's.
 * @param {any} st beginGrassCell's state, moved on in place
 * @param {number} budget
 * @param {{ keep: (x: number, z: number) => any, ground?: any, slope?: any, height?: number }} reads
 * @returns {boolean}
 */
export function stepGrassCell(st, budget, { keep, ground = null, slope = null, height = LAB_GRASS.height }) {
  const { inst, inst2, rootY, cell, originX, originZ } = st;
  const groundCol = st.ground;
  _xs[0] = st.s;
  const rnd = () => { let s = _xs[0]; s ^= s << 13; s ^= s >>> 17; s ^= s << 5; s >>>= 0; _xs[0] = s; return s / 4294967296; };
  const ox = st.cx * cell, oz = st.cz * cell;
  let n = st.n;
  const end = Math.min(st.perCell, st.i + budget);
  for (let i = st.i; i < end; i++) {
    const px = rnd() * cell, pz = rnd() * cell;
    const a = rnd() * 6.283, rr = rnd() * rnd() * 0.55;
    const fx = ox + px + Math.cos(a) * rr, fz = oz + pz + Math.sin(a) * rr;   // in the field's frame
    const x = fx + originX, z = fz + originZ;   // in the scene's
    const h = (0.22 + rnd() * 0.42) * (height / 34);
    const phase = rnd() * 6.283;
    const lx = (rnd() - 0.5) * 0.5, lz = (rnd() - 0.5) * 0.5;
    const tRnd = rnd();   // the lab's tint random, drawn here so the stream is the lab's
    const w = 0.052 + rnd() * 0.055;
    const y = keep(x, z);
    if (y === null || y === undefined) continue;
    const tint = bakedTint(tRnd, fx, fz);   // only for a blade that stands, and in the field's frame, which no shift moves
    inst[n * 4] = x; inst[n * 4 + 1] = z; inst[n * 4 + 2] = h; inst[n * 4 + 3] = phase;
    inst2[n * 4] = lx; inst2[n * 4 + 1] = lz; inst2[n * 4 + 2] = tint; inst2[n * 4 + 3] = w;
    rootY[n] = y;
    const gc = ground ? ground(x, z) : null;
    groundCol[n * 3] = gc ? gc[0] : 0.10; groundCol[n * 3 + 1] = gc ? gc[1] : 0.145; groundCol[n * 3 + 2] = gc ? gc[2] : 0.065;
    const gn = slope ? slope(x, z) : null;
    st.slope[n * 2] = gn ? gn[0] : 0; st.slope[n * 2 + 1] = gn ? gn[2] : 0;
    n++;
  }
  st.s = _xs[0]; st.i = end; st.n = n; st.count = n;
  return end >= st.perCell;   // the pad: height 0 draws nothing (the vertex stage collapses h=0)
}
