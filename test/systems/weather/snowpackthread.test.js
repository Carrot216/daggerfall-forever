// The snowpack's worker: a window integrated there holds, point for point and bit for bit, the packs the page's own
// steps make, budgeted or not; the host answers the same lines either way; a worker that cannot take a job sends the
// host back to its own budgeted steps.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { SnowpackLattice, SNOWPACK, yearOriginOf } from '../../../src/systems/weather/snowpack.js';
import { setAirGround } from '../../../src/systems/weather/airTemperature.js';
import { createSnowpackJobs, composedClimateIndex, pointStands } from '../../../src/systems/weather/snowpackJobs.js';
import { createSnowpackThread } from '../../../src/systems/weather/snowpackThread.js';
import { createSnowCoverHost } from '../../../src/scenes/snowCoverHost.js';
import { CLIMATES } from '../../../src/formats/mapsFile.js';
import { PAK_WIDTH, PAK_HEIGHT } from '../../../src/formats/pakFile.js';
import { inProcessWorker, settle } from '../../inProcessWorker.mjs';

const quietLog = { warn: () => {} };
const STRIPES = [
  CLIMATES.Woodlands,
  CLIMATES.Mountain,
  CLIMATES.MountainWoods,
  CLIMATES.HauntedWoodlands,
  CLIMATES.Swamp,
];
/** A CLIMATE.PAK of climate stripes eight pixels wide, so the weather's births differ across the window. */
function stripedClimateBytes() {
  const bytes = new Uint8Array(PAK_WIDTH * PAK_HEIGHT);
  for (let y = 0; y < PAK_HEIGHT; y++)
    for (let x = 0; x < PAK_WIDTH; x++) bytes[y * PAK_WIDTH + x] = STRIPES[Math.floor(x / 8) % STRIPES.length];
  return bytes;
}
const climateMap = { pak: { buffer: stripedClimateBytes() }, tamrielLand: false, ether: false };
const climateAt = composedClimateIndex({ climateBytes: climateMap.pak.buffer, tamrielLand: false, ether: false });
/** A ground whose summits keep snow through the summer, so a first visit spins the year before. */
const groundOf = () => ({ climateAt, groundAt: () => 0, topAt: (px, py) => 300 + ((px * 7 + py * 3) % 13) * 260 });
/** Late in a snow year: months of history to integrate. */
const T = (406 * 360 + 300) * 1440 + 600;
const S = SNOWPACK.stepMinutes;

/** The worker's own handlers, in-process. The sky and the land past the Bay are this process's globals already, so
 *  their state messages are taken and left alone here. */
const workerOfJobs = () => {
  const { jobs, states } = createSnowpackJobs();
  return inProcessWorker({ jobs, states: { climate: states.climate, sky: () => {}, tamriel: () => {} } });
};
const windowOf = (lattice, ci, cj, t, side = 4) => {
  const points = [];
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) points.push(lattice.point(ci + i, cj + j, t));
  return points;
};
const packsOf = (points) =>
  points.map((point) => ({
    step: point.step,
    empty: point.empty,
    swe: [...point.swe],
    prev: [...point.prev],
    spin: point.spin,
  }));
/** The thread's advance asked until the window stands (each answer lands on a later turn). */
async function advancedOnWorker(thread, points, t) {
  for (let turn = 0; turn < 50; turn++) {
    const stands = thread.advance(points, t);
    assert.notEqual(stands, null, 'the worker takes the job');
    if (stands) return;
    await settle();
  }
  assert.fail('the window never stood');
}

test("a first visit integrated on the worker holds the packs one unbudgeted page call makes, spin and all (mutants: a point's spin dropped; a pack copied back to the wrong point)", async () => {
  setAirGround(groundOf());
  try {
    const page = new SnowpackLattice({ climateAt, spacing: 2 });
    const pagePoints = windowOf(page, 60, 40, T);
    assert.ok(
      pagePoints.some((point) => point.spin),
      'a summit spins the year before',
    );
    assert.equal(page.advance(pagePoints, T), true);

    const lattice = new SnowpackLattice({ climateAt, spacing: 2 });
    const points = windowOf(lattice, 60, 40, T);
    const thread = createSnowpackThread({
      climateMap,
      spacing: 2,
      makeWorker: workerOfJobs,
      search: '',
      log: quietLog,
    });
    await advancedOnWorker(thread, points, T);
    assert.deepEqual(packsOf(points), packsOf(pagePoints));
    assert.ok(
      points.some((point) => point.swe.some((value) => value > 0)),
      'snow lay to compare',
    );
    assert.equal(thread.counts.answeredOnWorker, 1);
  } finally {
    setAirGround(null);
  }
});

test("the worker's packs are the page's budgeted ones too, through a window that moves and a clock that runs on (mutants: a point standing at its step sent again; the window's old points written after a move)", async () => {
  setAirGround(groundOf());
  try {
    const page = new SnowpackLattice({ climateAt, spacing: 2 });
    let tick = 0;
    const clock = () => tick++;
    const budgeted = (points, t) => {
      for (let calls = 0; !page.advance(points, t, 3, clock); calls++) assert.ok(calls < 1e6);
    };
    const lattice = new SnowpackLattice({ climateAt, spacing: 2 });
    const thread = createSnowpackThread({
      climateMap,
      spacing: 2,
      makeWorker: workerOfJobs,
      search: '',
      log: quietLog,
    });
    const stops = [
      [60, 40, T],
      [61, 40, T + 2 * S],
      [61, 41, T + 9 * S + 37],
    ];
    for (const [ci, cj, t] of stops) {
      const pagePoints = windowOf(page, ci, cj, t);
      budgeted(pagePoints, t);
      const points = windowOf(lattice, ci, cj, t);
      await advancedOnWorker(thread, points, t);
      assert.deepEqual(packsOf(points), packsOf(pagePoints), `the window at (${ci}, ${cj}) at minute ${t}`);
      assert.ok(points.every((point) => pointStands(point, t)));
    }
  } finally {
    setAirGround(null);
  }
});

test('a point made again while its job was out keeps its own packs (mutants: the answer written by key, not by the object posted)', async () => {
  setAirGround(groundOf());
  try {
    const lattice = new SnowpackLattice({ climateAt, spacing: 2 });
    const points = windowOf(lattice, 60, 40, T, 2);
    const thread = createSnowpackThread({
      climateMap,
      spacing: 2,
      makeWorker: workerOfJobs,
      search: '',
      log: quietLog,
    });
    assert.equal(thread.advance(points, T), false);
    const remade = lattice.point(60, 40, yearOriginOf(T) + 365 * 1440 + S);
    assert.notEqual(remade, points[0], 'a new snow year made the point again');
    const before = packsOf([remade]);
    await settle();
    assert.deepEqual(packsOf([remade]), before);
    assert.ok(points[1].step > yearOriginOf(T), 'the others were written');
  } finally {
    setAirGround(null);
  }
});

test('a job the worker refuses sends the host back to its own steps for good (advance answers null)', async () => {
  setAirGround(groundOf());
  try {
    const lattice = new SnowpackLattice({ climateAt, spacing: 2 });
    const points = windowOf(lattice, 60, 40, T, 2);
    const refusing = () =>
      inProcessWorker({
        jobs: {
          advance: () => {
            throw new Error('refused');
          },
        },
        states: { climate: () => {}, sky: () => {}, tamriel: () => {} },
      });
    const thread = createSnowpackThread({ climateMap, spacing: 2, makeWorker: refusing, search: '', log: quietLog });
    assert.equal(thread.advance(points, T), false);
    await settle();
    assert.equal(thread.advance(points, T), null);
    const none = createSnowpackThread({ climateMap, spacing: 2, makeWorker: () => null, search: '', log: quietLog });
    assert.equal(none.advance(points, T), null, 'no worker: the page steps');
    const off = createSnowpackThread({
      climateMap,
      spacing: 2,
      makeWorker: workerOfJobs,
      search: '?snowpackthread=off',
      log: quietLog,
    });
    assert.equal(off.advance(points, T), null, '?snowpackthread=off: the page steps');
  } finally {
    setAirGround(null);
  }
});

test("the verify mode answers with the page's own packs and finds the worker's the same", async () => {
  setAirGround(groundOf());
  try {
    const lattice = new SnowpackLattice({ climateAt, spacing: 2 });
    const points = windowOf(lattice, 60, 40, T, 3);
    const thread = createSnowpackThread({
      climateMap,
      spacing: 2,
      makeWorker: workerOfJobs,
      search: '?snowpackthread=verify',
      log: quietLog,
    });
    await advancedOnWorker(thread, points, T);
    assert.equal(thread.counts.mismatches, 0);
  } finally {
    setAirGround(null);
  }
});

test('a snow cover host handed the climate map reads the same lines off the worker as one that steps on the page', async () => {
  setAirGround(groundOf());
  try {
    const state = {
      compensation: [0, 0, 0],
      mapOrigin: { x: 120, y: 80 },
      current: { x: 120, y: 80 },
      pixelTranslation: (px, py, out = [0, 0, 0]) => {
        out[0] = (px - 120) * 819.2;
        out[1] = 0;
        out[2] = -(py - 80) * 819.2;
        return out;
      },
    };
    const hostOf = (handed) =>
      createSnowCoverHost({
        renderer: { tileArrays: new Map() },
        climateAt,
        mapHeight: 500,
        stateOf: () => state,
        builtOf: () => new Map(),
        owns: () => true,
        markReskin: () => {},
        markRebuild: () => {},
        now: () => T,
        place: () => ({ px: 120, py: 80 }),
        keptStore: null,
        ...(handed ? { climateMap, makeSnowpackWorker: workerOfJobs } : {}),
      });
    const page = hostOf(false);
    await page.settle({ left: () => Infinity, breathe: async () => {} });
    const threaded = hostOf(true);
    await threaded.settle({ left: () => 0, breathe: settle });
    const linesOf = (host) => [...host._lines.entries()].map(([key, line]) => [key, [...line.target], [...line.build]]);
    assert.deepEqual(linesOf(threaded), linesOf(page));
    assert.equal(threaded._lattice.stepsRun, 0, 'the page stepped nothing');
  } finally {
    setAirGround(null);
  }
});
