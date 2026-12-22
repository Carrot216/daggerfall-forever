// The grass placed on a worker (render/grassPlaceClient.js, grassPlaceJob.js, grassGround.js, scenes/grassGroundHost.js):
// a cell the worker places and the page finishes is the cell the page places itself, byte for byte - over Daggerfall's
// own ground and over a ring that holds every refusal the ground law has; a field fills the same cells either way; a
// shift or an invalidate lets a cell's job go; a pixel's ground crosses to the worker once, and again only when it
// changed. The worker is test/inProcessWorker.mjs: the real job server, every message structured-cloned both ways.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { inProcessWorker, settle } from '../inProcessWorker.mjs';
import { grassGroundReads, grassPageRefusal, pieceKey } from '../../src/render/grassGround.js';
import { createGrassPlaceServer } from '../../src/render/grassPlaceJob.js';
import { GRASS_PIXELS_HELD } from '../../src/render/grassPlaceClient.js';
import { createGrassGroundHost } from '../../src/scenes/grassGroundHost.js';
import { createGrassField, placeLabGrassCell, grassPerCell, GRASS_CELL, LAB_GRASS } from '../../src/render/labGrass.js';
import { TERRAIN_TILE_DIM } from '../../src/world/terrain/terrainSurface.js';
import {
  TERRAIN_SIZE,
  HEIGHTMAP_DIMENSION,
  SCALED_OCEAN_ELEVATION,
  STREAMING_TERRAIN_SCALE,
} from '../../src/world/terrain/terrainSampler.js';
import { PUDDLE_RECORDS, markPuddleWater } from '../../src/world/puddleMask.js';

const ARENA2 = process.env.ARENA2_PATH;
const SEA = SCALED_OCEAN_ELEVATION * STREAMING_TERRAIN_SCALE + 0.5;
const PER_CELL = grassPerCell();
/** A floating origin's compensation: no whole number of anything, as the scene's is. */
const COMP = [3.37, -12.25, -5.81];
/** The field's grid origin, a crossing or two after the field was made. */
const GRID = [0.4, -0.9];

/** A hash-like integer of a tile, so the ring's records are scattered and fixed. */
const mix = (a, b, c) => Math.imul((a * 73856093) ^ (b * 19349663) ^ (c * 83492791), 2654435761) >>> 0;

/** The tables of two ground archives: grass, shore and puddle records grass in the first, a sparser set in the second,
 *  each record its own mean colour, and each puddle record's layer wet in a disc of its own (the pass's alpha). */
function syntheticTables() {
  const layer = (record) => {
    const side = 16,
      colors = new Uint8Array(side * side * 4);
    for (let y = 0; y < side; y++)
      for (let x = 0; x < side; x++)
        colors[(y * side + x) * 4 + 3] = (x - 5 - (record % 6)) ** 2 + (y - 9) ** 2 < 30 ? 255 : 0;
    return { width: side, height: side, colors };
  };
  const puddles = [];
  for (const record of PUDDLE_RECORDS) puddles[record] = layer(record);
  const means = (shift) =>
    Array.from({ length: 56 }, (_, record) => [0.1 + record * 0.01 + shift, 0.3 - record * 0.002, 0.05 + shift]);
  return {
    grassRecords: new Map([
      [302, new Set([2, 10, 11, 20, 21, 22, 49, ...PUDDLE_RECORDS])],
      [2, new Set([2, 3, 10, 8])],
    ]),
    floorRecords: new Map([
      [302, new Set([2, 3, 10])],
      [2, new Set([2, 3])],
    ]),
    groundPuddles: new Map([
      [302, puddles],
      [2, puddles.map((l) => l && { ...l })],
    ]),
    groundMeanColour: new Map([
      [302, means(0)],
      [2, means(0.2)],
    ]),
  };
}

/** A 3x3 ring of stride-1 pixels around (200, 150) holding every refusal: grass and other records, whole water, shore
 *  and puddle tiles at every turn, a road, a painted track, a World of Daggerfall site, climate borders, ground under
 *  the sea, and a pixel drawn at a stride (no normals). */
function syntheticPixels() {
  const H = HEIGHTMAP_DIMENSION,
    pixels = [];
  const records = [2, 2, 2, 10, 11, 3, 0, 20, 21, 22, 49, 46, ...PUDDLE_RECORDS];
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      const px = 200 + dx,
        py = 150 + dy;
      const samples = new Float32Array(H * H);
      for (let x = 0; x < H; x++)
        for (let z = 0; z < H; z++)
          samples[x * H + z] = 0.035 + 0.03 * Math.sin((px * 128 + x) * 0.05) * Math.cos((py * 128 + z) * 0.04);
      const tilemapBytes = new Uint8Array(TERRAIN_TILE_DIM * TERRAIN_TILE_DIM);
      for (let i = 0; i < tilemapBytes.length; i++) {
        const h = mix(px, py, i);
        tilemapBytes[i] = (records[h % records.length] << 2) | ((h >>> 8) & 3);
      }
      let groundNormals = new Float32Array(H * H * 3);
      for (let i = 0; i < H * H; i++) {
        const nx = 0.3 * Math.sin(i * 0.011),
          nz = 0.2 * Math.cos(i * 0.007);
        const l = Math.hypot(nx, 1, nz);
        groundNormals.set([nx / l, 1 / l, nz / l], i * 3);
      }
      if (dx === 1 && dy === 1) groundNormals = null;
      const paths =
        dx === 0 && dy === 0
          ? new Uint8Array(TERRAIN_TILE_DIM * TERRAIN_TILE_DIM).map((_, i) =>
              Math.abs((i % 128) - (i >> 7)) < 3 ? 1 : 0,
            )
          : null;
      const wodSite = dx === 1 && dy === 0 ? { xMin: 40, xMax: 70, yMin: 30, yMax: 60 } : null;
      const ecoGround = dx === -1 ? [302, 2, 302, 2, 302, 302, 302, 2, 2] : null;
      pixels.push({
        px,
        py,
        _stride: 1,
        season: 0,
        groundArchive: dx === -1 && dy === 0 ? 2 : 302,
        samples,
        tilemapBytes,
        groundNormals,
        paths,
        wodSite,
        ecoGround,
      });
    }
  return pixels;
}

/** Daggerfall's own ground: the woodlands ring the field's walk probe builds (WOODS.WLD through the world's terrain
 *  kernel, TEXTURE.302's grass records, means and marked puddles), with a painted track, a site and a border added. */
async function realPixels() {
  const { realGround, woodlandsStart } = await import('../../tools/grassMoveProbe.mjs');
  const world = realGround(ARENA2);
  const start = woodlandsStart(world);
  const pixels = [];
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      const p = world.pixel(start.px + dx, start.py + dy);
      pixels.push({ ...p, season: 0, groundArchive: 302, paths: null, wodSite: null, ecoGround: null });
    }
  pixels[4].paths = new Uint8Array(TERRAIN_TILE_DIM * TERRAIN_TILE_DIM).map((_, i) =>
    (i % 128) + (i >> 7) > 120 && (i % 128) + (i >> 7) < 126 ? 1 : 0,
  );
  pixels[5].wodSite = { xMin: 0, xMax: 20, yMin: 50, yMax: 80 };
  pixels[3].ecoGround = [302, 2, 302, 2, 302, 302, 302, 2, 2];
  const synthetic = syntheticTables();
  const tables = {
    grassRecords: new Map([
      [302, world.grass],
      [2, synthetic.grassRecords.get(2)],
    ]),
    floorRecords: synthetic.floorRecords,
    groundPuddles: new Map([
      [302, markPuddleWater(world.layers)],
      [2, synthetic.groundPuddles.get(2)],
    ]),
    groundMeanColour: new Map([
      [302, world.means],
      [2, synthetic.groundMeanColour.get(2)],
    ]),
  };
  return { pixels, tables, centre: [start.px, start.py] };
}

/** The world around a ring: its pixels by key, their translations at a compensation the test moves, the snow and
 *  the jungle floor the page holds, and the rite's burned earth over a pixel corner. */
function worldOf({ pixels, tables, centre = [200, 150] }) {
  const built = new Map(pixels.map((p) => [`${p.px},${p.py}`, p]));
  const comp = [...COMP];
  const translationOf = (p) => [
    (p.px - centre[0]) * TERRAIN_SIZE + comp[0],
    comp[1],
    -(p.py - centre[1]) * TERRAIN_SIZE + comp[2],
  ];
  const snowCover = {
    on: true,
    buries: (p, lx, lz, y) => (Math.floor(lx / 9) + Math.floor(lz / 7) + p.px) % 4 === 0 && y < 900,
  };
  const jungleFloor = { claims: (x, z) => Math.sin(x * 0.031) + Math.cos(z * 0.027) > 1.3 };
  const clearing = { x: comp[0] + 5, z: comp[2] + 10, r: 25 };
  const host = (options = {}) =>
    createGrassGroundHost({
      built,
      translationOf,
      size: TERRAIN_SIZE,
      winter: 3,
      sea: SEA,
      tables,
      snowCover,
      jungleFloor,
      clearing: () => clearing,
      makeWorker: () => inProcessWorker({ jobs: createGrassPlaceServer() }),
      ...options,
    });
  return { built, comp, translationOf, snowCover, jungleFloor, clearing, tables, host };
}

/** A cell's bytes as a renderer is handed them: its count and every array, whole (the tail's zeros too). */
function cellHash(placed) {
  const hash = createHash('sha256');
  hash.update(String(placed.count));
  for (const array of [placed.inst, placed.inst2, placed.rootY, placed.ground, placed.slope])
    hash.update(new Uint8Array(array.buffer, array.byteOffset, array.byteLength));
  return hash.digest('hex');
}

/** The cells around the ring's centre corner and its far corners: across pixel edges, through the clearing. */
function cellsAcross(corner) {
  const cells = [];
  for (const [ox, oz] of [
    [0, 0],
    [TERRAIN_SIZE, 0],
    [0, -TERRAIN_SIZE],
    [-TERRAIN_SIZE, TERRAIN_SIZE],
  ]) {
    const cx0 = Math.floor((corner[0] + ox - GRID[0]) / GRASS_CELL),
      cz0 = Math.floor((corner[1] + oz - GRID[1]) / GRASS_CELL);
    for (let cz = cz0 - 2; cz <= cz0 + 1; cz++) for (let cx = cx0 - 2; cx <= cx0 + 1; cx++) cells.push([cx, cz]);
  }
  return cells;
}

/** Each cell placed by the page (the field's own call over the host's whole law) and by the worker (posted, landed,
 *  finished), with the counts that say the worker placed them. */
async function placeBoth(world, cells, hostOptions = {}) {
  const host = world.host(hostOptions);
  host.newFrame();
  const place = (cx, cz) => ({
    cx,
    cz,
    perCell: PER_CELL,
    seed: LAB_GRASS.seed,
    cell: GRASS_CELL,
    originX: GRID[0],
    originZ: GRID[1],
    height: LAB_GRASS.height,
  });
  const page = cells.map(([cx, cz]) =>
    placeLabGrassCell(cx, cz, {
      keep: host.keep,
      ground: host.ground,
      slope: host.slope,
      perCell: PER_CELL,
      height: LAB_GRASS.height,
      seed: LAB_GRASS.seed,
      cell: GRASS_CELL,
      originX: GRID[0],
      originZ: GRID[1],
    }),
  );
  const landings = await Promise.all(cells.map(([cx, cz]) => host.placer.place(place(cx, cz))));
  const refusedOnPage = landings.reduce((n, landing) => n + landing.placed.count, 0);
  const worker = landings.map((landing) => host.placer.finish(landing));
  return { host, page, worker, refusedOnPage: refusedOnPage - worker.reduce((n, placed) => n + placed.count, 0) };
}

function assertSameCells({ host, page, worker, refusedOnPage }, cells, label) {
  const differ = cells.filter((_, i) => cellHash(page[i]) !== cellHash(worker[i]));
  assert.deepEqual(differ, [], `${label}: every cell the worker placed is the page's, byte for byte`);
  const blades = page.reduce((n, placed) => n + placed.count, 0);
  assert.ok(blades > cells.length * 100, `${label}: the cells hold blades (${blades})`);
  assert.ok(
    refusedOnPage > 50,
    `${label}: the page refused blades the worker kept - the snow and the jungle floor (${refusedOnPage})`,
  );
  assert.equal(host.placer.counts.answeredOnWorker, cells.length, `${label}: the worker placed every cell`);
  assert.equal(host.placer.counts.answeredHere, 0);
}

test("GRASS-THREAD the law splits without a seam: keep is the worker's keep and the page's refusal between them, point for point - the snow and the jungle floor alone left to the page (mutant: a refusal dropped)", () => {
  const world = worldOf({ pixels: syntheticPixels(), tables: syntheticTables() });
  const pieces = [...world.built.values()].map((p) => ({
    p,
    t: world.translationOf(p),
    grass: world.tables.grassRecords.get(p.groundArchive),
  }));
  const frame = { pieces, size: TERRAIN_SIZE, tables: world.tables, sea: SEA, clearing: world.clearing };
  const whole = grassGroundReads({ ...frame, jungleFloor: world.jungleFloor, snowCover: world.snowCover });
  const workers = grassGroundReads(frame);
  const refuses = grassPageRefusal({ jungleFloor: world.jungleFloor, snowCover: world.snowCover });
  let kept = 0,
    refused = 0,
    none = 0;
  for (let i = 0; i < 200000; i++) {
    const x = COMP[0] + (mix(i, 1, 2) / 2 ** 32 - 0.5) * 1.6 * TERRAIN_SIZE,
      z = COMP[2] + (mix(i, 3, 4) / 2 ** 32 - 0.5) * 1.6 * TERRAIN_SIZE;
    const y = workers.keep(x, z);
    const piece = workers.pieceAt(x, z);
    const split = y === null ? null : refuses(x, z, y, piece) ? null : y;
    assert.equal(whole.keep(x, z), split, `(${x}, ${z})`);
    if (y === null) none++;
    else if (split === null) refused++;
    else kept++;
  }
  assert.ok(
    kept > 10000 && refused > 1000 && none > 10000,
    `kept ${kept}, refused on the page ${refused}, refused by the worker's law ${none}`,
  );
});

test("GRASS-THREAD a cell the worker places and the page finishes is the page's own cell, byte for byte - across pixel edges and climate borders, through the clearing, the track, the site, the puddles and the sea (mutants: the tail kept; a blade's colour not closed up; the reach of a cell's pieces cut)", async () => {
  const world = worldOf({ pixels: syntheticPixels(), tables: syntheticTables() });
  const cells = cellsAcross([COMP[0], COMP[2]]);
  assertSameCells(await placeBoth(world, cells), cells, 'the synthetic ring');
  // the verify mode places every cell on both threads and counts none apart
  const verified = await placeBoth(world, cells.slice(0, 8), { search: '?grassthread=verify' });
  assert.equal(verified.host.placer.counts.mismatches, 0);
  assert.equal(verified.host.placer.counts.answeredOnWorker, 8);
});

test(
  "GRASS-THREAD over Daggerfall's own ground the worker's cells are the page's, byte for byte (needs ARENA2)",
  { skip: !ARENA2 },
  async () => {
    const ring = await realPixels();
    const world = worldOf(ring);
    const cells = cellsAcross([COMP[0], COMP[2]]);
    assertSameCells(await placeBoth(world, cells), cells, 'the woodlands');
  },
);

/** A renderer that keeps each slot's bytes as written: the field's door to the GPU, recorded. */
function recordingRenderer() {
  const slots = new Map();
  return {
    slots,
    writes: 0,
    allocSlots() {},
    shiftSlots() {},
    clearSlot(slot) {
      slots.delete(slot);
    },
    writeSlot(slot, placed) {
      this.writes++;
      slots.set(slot, cellHash(placed));
    },
  };
}
const cellsOf = (field, renderer) =>
  new Map([...field.live].map(([key, held]) => [key, renderer.slots.get(held.slot)]));

/** Frames until the field has nothing missing, each a new frame of the host's and a turn for the worker's answers. */
async function fillField(field, host, eye) {
  for (let frame = 0; frame < 3000; frame++) {
    host.newFrame();
    const missing = field.update(eye[0], eye[1]);
    await settle();
    if (missing === 0) return frame;
  }
  throw new Error('the field never filled');
}

test('GRASS-THREAD a field placing on the worker fills the cells a field placing on the page fills, each with the same bytes, writing nearest first and keeping few jobs out (mutant: a landed cell never written)', async () => {
  const world = worldOf({ pixels: syntheticPixels(), tables: syntheticTables() });
  const eye = [COMP[0] + 12, COMP[2] - 7];
  const pageHost = world.host({ search: '?grassthread=off' });
  assert.equal(pageHost.placer.onWorker, false, '?grassthread=off keeps the cells on the page');
  const pageRenderer = recordingRenderer();
  const pageField = createGrassField(pageRenderer, {
    keep: pageHost.keep,
    ground: pageHost.ground,
    slope: pageHost.slope,
    range: 120,
    span: 150,
    placer: pageHost.placer,
  });
  await fillField(pageField, pageHost, eye);
  const host = world.host();
  const renderer = recordingRenderer();
  const field = createGrassField(renderer, {
    keep: host.keep,
    ground: host.ground,
    slope: host.slope,
    range: 120,
    span: 150,
    placer: host.placer,
  });
  host.newFrame();
  field.update(eye[0], eye[1]);
  assert.equal(renderer.writes, 0, 'the first frame posts and writes nothing');
  assert.equal(field.pending, null, 'no cell is placed a slice at a time on the page');
  await fillField(field, host, eye);
  const pageCells = cellsOf(pageField, pageRenderer),
    cells = cellsOf(field, renderer);
  assert.ok(cells.size > 40, `${cells.size} cells`);
  assert.deepEqual([...cells.keys()].sort(), [...pageCells.keys()].sort(), 'the same cells');
  assert.deepEqual(
    [...cells].filter(([key, hash]) => pageCells.get(key) !== hash).map(([key]) => key),
    [],
    'each with the same bytes',
  );
  assert.equal(host.placer.counts.answeredOnWorker, cells.size, 'every cell placed once, on the worker');
});

test("GRASS-THREAD a shift or an invalidate lets a cell's job go: no answer placed before it is written after it, and the field ends as a page field over the world as it is (mutants: a shift keeps the jobs; an invalidate keeps them; the ground not sent again)", async () => {
  const world = worldOf({ pixels: syntheticPixels(), tables: syntheticTables() });
  const host = world.host();
  const renderer = recordingRenderer();
  const field = createGrassField(renderer, {
    keep: host.keep,
    ground: host.ground,
    slope: host.slope,
    range: 120,
    span: 150,
    placer: host.placer,
  });
  const eye = [COMP[0] - 20, COMP[2] + 15];
  host.newFrame();
  field.update(eye[0], eye[1]); // jobs out over the pixel under the eye
  // that pixel is published again over different ground while its cells' jobs are out, and their answers land
  const underEye = world.built.get('199,150');
  underEye.tilemapBytes = new Uint8Array(underEye.tilemapBytes.length).map((_, i) =>
    mix(i, 7, 9) % 3 === 0 ? 3 << 2 : 2 << 2,
  );
  const t = world.translationOf(underEye);
  field.invalidate(t[0], t[2], t[0] + TERRAIN_SIZE, t[2] + TERRAIN_SIZE);
  await settle();
  host.newFrame();
  field.update(eye[0], eye[1]); // what landed is written, and the cells still missing go out again
  // the floating origin moves while those are out: every translation, the eye and the field's grid with it
  const offset = [-819.2, 0, 819.2];
  for (let k = 0; k < 3; k++) world.comp[k] += offset[k];
  field.shiftOrigin(offset);
  const shifted = [eye[0] + offset[0], eye[1] + offset[2]];
  await fillField(field, host, shifted);
  // the page's own field over the world as it now stands, its grid where the moved field's is
  const pageHost = world.host({ search: '?grassthread=off' });
  const pageRenderer = recordingRenderer();
  const pageField = createGrassField(pageRenderer, {
    keep: pageHost.keep,
    ground: pageHost.ground,
    slope: pageHost.slope,
    range: 120,
    span: 150,
  });
  pageField.shiftOrigin(offset);
  await fillField(pageField, pageHost, shifted);
  const pageCells = cellsOf(pageField, pageRenderer),
    cells = cellsOf(field, renderer);
  assert.deepEqual([...cells.keys()].sort(), [...pageCells.keys()].sort(), 'the same cells');
  assert.deepEqual(
    [...cells].filter(([key, hash]) => pageCells.get(key) !== hash).map(([key]) => key),
    [],
    'each placed in the new frame, over the new ground',
  );
});

test("GRASS-THREAD a pixel's ground crosses once: again only after an invalidate over it or a new array, the worker holds a bounded few, and a job the page made in its stead sends everything again (mutants: the dirty mark ignored; an identity unchecked; the page's answers unseen)", async () => {
  const world = worldOf({ pixels: syntheticPixels(), tables: syntheticTables() });
  let worker = null,
    failNext = false;
  const server = createGrassPlaceServer();
  const host = world.host({
    makeWorker: () =>
      (worker = inProcessWorker({
        jobs: {
          place: (message) => {
            if (failNext) {
              failNext = false;
              throw new Error('a worker that cannot');
            }
            return server.place(message);
          },
        },
      })),
  });
  host.newFrame();
  const place = (cx, cz) => ({
    cx,
    cz,
    perCell: 200,
    seed: LAB_GRASS.seed,
    cell: GRASS_CELL,
    originX: GRID[0],
    originZ: GRID[1],
    height: LAB_GRASS.height,
  });
  const centreKey = pieceKey(200, 150);
  const sent = () =>
    worker.posted
      .at(-1)
      .input.pieces.filter((piece) => piece.pixel)
      .map((piece) => piece.key);
  const inside = [
    Math.floor((COMP[0] + 600 - GRID[0]) / GRASS_CELL),
    Math.floor((COMP[2] + 200 - GRID[1]) / GRASS_CELL),
  ];
  const onWorker = cellHash(host.placer.finish(await host.placer.place(place(...inside))));
  assert.deepEqual(sent(), [centreKey], 'the first job carries its pixel');
  assert.equal(worker.posted.at(-1).input.archives.length, 1, "and its archive's tables");
  await host.placer.place(place(inside[0] + 1, inside[1]));
  assert.deepEqual(sent(), [], 'the next over it carries none');
  assert.deepEqual(worker.posted.at(-1).input.archives, [], 'nor the tables');
  const t = world.translationOf(world.built.get('200,150'));
  host.placer.invalidate(t[0] + 10, t[2] + 10, t[0] + 20, t[2] + 20);
  await host.placer.place(place(...inside));
  assert.deepEqual(sent(), [centreKey], 'an invalidate over it sends it again');
  world.built.get('200,150').samples = new Float32Array(world.built.get('200,150').samples);
  host.newFrame();
  await host.placer.place(place(...inside));
  assert.deepEqual(sent(), [centreKey], 'and so does a new array');
  // a job the page made in the worker's stead may have left the worker short: the next sends everything again
  failNext = true;
  const fallback = host.placer.finish(await host.placer.place(place(...inside)));
  assert.equal(host.placer.counts.answeredHere, 1, 'the failed job was placed on the page');
  assert.ok(
    fallback.count > 20 && cellHash(fallback) === onWorker,
    `the cell the worker placed, ${fallback.count} blades`,
  );
  await host.placer.place(place(...inside));
  assert.equal(worker.posted.at(-1).input.clear, true, 'the worker is told to let go of all it held');
  assert.deepEqual(sent(), [centreKey], 'and is sent the pixel again');
  // many pixels: the page names the ones the worker lets go, and never leaves it holding more than its bound
  const far = [];
  for (let py = 140; py < 146; py++)
    for (let px = 190; px < 194; px++) {
      const p = { ...world.built.get('200,150'), px, py };
      world.built.set(`${px},${py}`, p);
      far.push(p);
    }
  host.newFrame();
  const held = new Set([centreKey]);
  for (const p of far) {
    const tp = world.translationOf(p);
    await host.placer.place(
      place(Math.floor((tp[0] + 400 - GRID[0]) / GRASS_CELL), Math.floor((tp[2] + 400 - GRID[1]) / GRASS_CELL)),
    );
    const message = worker.posted.at(-1).input;
    for (const key of message.forget) held.delete(key);
    for (const piece of message.pieces) held.add(piece.key);
    assert.ok(held.size <= GRASS_PIXELS_HELD, `the worker holds ${held.size}`);
  }
  assert.equal(host.placer.counts.answeredHere, 1, 'and every one of those jobs the worker could place');
});
