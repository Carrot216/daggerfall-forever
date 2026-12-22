// @ts-check
// The snow's packs kept across launches (src/systems/weather/snowpackKept.js): a point set to its kept packs and stepped
// on stands exactly where a point worked out from the snow year's start stands, prev and all, in whatever company it
// steps. A kept point is refused for another year, another ground top, another air or a clock set behind it; a record
// is refused for a map that reads otherwise about its centre, or for the other clock.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SnowpackLattice, SNOWPACK, yearOriginOf, latticeKey } from '../../../src/systems/weather/snowpack.js';
import {
  createSnowpackKeeper,
  packPoint,
  restorePoint,
  regionHalfPixels,
  snowpackKey,
  SNOWPACK_SCOPE,
} from '../../../src/systems/weather/snowpackKept.js';
import { setAirGround } from '../../../src/systems/weather/airTemperature.js';
import { setSkyCalendar } from '../../../src/systems/skyCalendar.js';
import { createSnowCoverHost } from '../../../src/scenes/snowCoverHost.js';
import { CLIMATES } from '../../../src/formats/mapsFile.js';
import { storeOf, keysOf } from '../../derivedStoreFake.mjs';

const STEP = SNOWPACK.stepMinutes;
const woods = () => CLIMATES.Woodlands;
/** A ramp of ground tops, so some points hold their snow while their neighbours melt out. */
const rampTop = (/** @type {number} */ px) => 100 + (px % 11) * 150;
/** A hundred days into a snow year (its origin the midsummer of day 200): the autumn's first snows laid and melted. */
const AUTUMN = (406 * 360 + 300) * 1440;
/** Twelve days on, the same snow year. */
const LATER = AUTUMN + 12 * 1440;
/** The lattice points of a side x side window from (i0, j0) at `minute`. @param {SnowpackLattice} lattice */
const windowOf = (lattice, minute, side = 4, i0 = 50, j0 = 60) => {
  const points = [];
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) points.push(lattice.point(i0 + i, j0 + j, minute));
  return points;
};
/** A restore hook over kept points by lattice key. @param {Map<number, any>} kept */
const restoreFrom = (kept) => (/** @type {any} */ point, /** @type {number} */ minute) => {
  const hit = kept.get(latticeKey(point.i, point.j));
  return !!hit && restorePoint(point, hit, minute);
};
/** Every point's packs, step and bareness the same, bit for bit. @param {any[]} actual @param {any[]} expected */
function assertSamePacks(actual, expected, what) {
  assert.equal(actual.length, expected.length);
  for (let q = 0; q < expected.length; q++) {
    const a = actual[q];
    const e = expected[q];
    assert.equal(a.step, e.step, `${what}: point ${q}'s step`);
    assert.equal(a.empty, e.empty, `${what}: point ${q}'s bareness`);
    for (let level = 0; level < e.n; level++) {
      assert.ok(
        Object.is(a.swe[level], e.swe[level]) && Object.is(a.prev[level], e.prev[level]),
        `${what}: point ${q}, level ${level}: swe ${a.swe[level]}/${e.swe[level]}, prev ${a.prev[level]}/${e.prev[level]}`,
      );
    }
  }
}

test('a point steps the same packs, the step before included, alone or with its neighbours: a quiet step leaves a bare point\'s step before bare, as a stepped one does (mutants: a quiet step leaves the step before as it was)', () => {
  setAirGround({ climateAt: woods, groundAt: () => 0, topAt: rampTop });
  try {
    const origin = yearOriginOf(AUTUMN);
    const together = new SnowpackLattice({ climateAt: woods });
    const apart = new SnowpackLattice({ climateAt: woods });
    const all = windowOf(together, origin);
    const split = windowOf(apart, origin);
    let melted = 0;
    for (let k = 0; k <= 600; k++) {
      const minute = origin + k * STEP;
      together.advance(all, minute);
      for (const point of split) apart.advance([point], minute);
      assertSamePacks(split, all, `step ${k}`);
      melted += all.filter((point) => point.empty && point.prev.some((value) => value > 0)).length;
    }
    assert.ok(melted > 0, 'points melted out on the way');
    assert.ok(apart.stepsSkipped > together.stepsSkipped, 'alone, a bare point skipped steps the whole window ran');
  } finally {
    setAirGround(null);
  }
});

test('a window set to its kept packs and stepped on stands where the window worked out from the year\'s start stands, with a column made new beside it (mutants: a kept pack read shifted; the kept step dropped)', () => {
  setAirGround({ climateAt: woods, groundAt: () => 0, topAt: rampTop });
  try {
    const before = new SnowpackLattice({ climateAt: woods });
    const stood = windowOf(before, AUTUMN);
    before.advance(stood, AUTUMN);
    const kept = new Map(stood.map((point) => [latticeKey(point.i, point.j), packPoint(point)]));
    for (const key of [...kept.keys()]) if (Math.floor(key / 16384) - 8192 === 50) kept.delete(key); // the window walked a column
    let restored = 0;
    const hook = restoreFrom(kept);
    const returning = new SnowpackLattice({
      climateAt: woods,
      restore: (point, minute) => {
        const done = hook(point, minute);
        if (done) restored++;
        return done;
      },
    });
    const fresh = new SnowpackLattice({ climateAt: woods });
    const back = windowOf(returning, LATER);
    const whole = windowOf(fresh, LATER);
    assert.equal(restored, 12, 'every kept point set to its packs, the new column made from the start');
    returning.advance(back, LATER);
    fresh.advance(whole, LATER);
    assertSamePacks(back, whole, 'kept then stepped');
  } finally {
    setAirGround(null);
  }
});

test('a kept point is refused for another snow year, another ground top, another air, or a clock set behind its packs (mutants: the year unread; the top unread; the air unread; the clock rule loosened)', () => {
  setAirGround({ climateAt: woods, groundAt: () => 0, topAt: rampTop });
  try {
    const lattice = new SnowpackLattice({ climateAt: woods });
    const point = lattice.point(52, 62, AUTUMN);
    lattice.advance([point], AUTUMN);
    const kept = packPoint(point);
    const madeAt = (/** @type {number} */ minute) => new SnowpackLattice({ climateAt: woods }).point(52, 62, minute);
    assert.equal(restorePoint(madeAt(LATER), kept, LATER), true, 'the same year, ahead of the packs');
    assert.equal(restorePoint(madeAt(AUTUMN + 300 * 1440), kept, AUTUMN + 300 * 1440), false, 'the next snow year');
    assert.equal(restorePoint(madeAt(AUTUMN - 3 * STEP), kept, AUTUMN - 3 * STEP), false, 'a clock set behind its packs');
    assert.equal(restorePoint(madeAt(kept.step - STEP), kept, kept.step - STEP), true, 'inside its two packs');
    setAirGround({ climateAt: woods, groundAt: () => 0, topAt: (px) => rampTop(px) + 5 });
    assert.equal(restorePoint(madeAt(LATER), kept, LATER), false, 'another ground top');
    setAirGround({ climateAt: woods, groundAt: () => 40, topAt: rampTop });
    assert.equal(restorePoint(madeAt(LATER), kept, LATER), false, 'another air');
  } finally {
    setAirGround(null);
  }
});

test('the keeper writes the points about the window\'s centre once they stand, a later launch reads them back, and nothing is written again until a point moves (mutants: every point kept; the record never read)', async () => {
  setAirGround({ climateAt: woods, groundAt: () => 0, topAt: rampTop });
  try {
    const store = storeOf();
    let writes = 0;
    const counted = { ...store, set: (/** @type {string} */ key, /** @type {any} */ value) => (writes++, store.set(key, value)) };
    const first = createSnowpackKeeper({ climateAt: woods, spacing: 2, keepRadius: 1, store: counted });
    assert.equal(await first.load(), false, 'nothing kept yet');
    const before = new SnowpackLattice({ climateAt: woods, restore: first.restore });
    const points = windowOf(before, AUTUMN, 5, 49, 59);
    before.advance(points, AUTUMN);
    first.stood(before, [51, 61]);
    await first.flush();
    assert.deepEqual(keysOf(store, SNOWPACK_SCOPE), [snowpackKey()]);
    const record = store.m.get(snowpackKey());
    assert.equal(record.points.size, 9, 'the points within the kept radius of the centre');
    assert.ok(record.points.has(latticeKey(50, 60)) && !record.points.has(latticeKey(49, 59)));
    first.stood(before, [51, 61]);
    await first.flush();
    assert.equal(writes, 1, 'nothing moved: no second write');

    const second = createSnowpackKeeper({ climateAt: woods, spacing: 2, keepRadius: 1, store });
    assert.equal(await second.load(), true);
    const returning = new SnowpackLattice({ climateAt: woods, restore: second.restore });
    const fresh = new SnowpackLattice({ climateAt: woods });
    const back = windowOf(returning, LATER, 3, 50, 60);
    const whole = windowOf(fresh, LATER, 3, 50, 60);
    assert.ok(back.every((point) => point.step === AUTUMN), 'every point set to its kept step');
    returning.advance(back, LATER);
    fresh.advance(whole, LATER);
    assertSamePacks(back, whole, 'read back and stepped');
  } finally {
    setAirGround(null);
  }
});

test('a record is refused where the map the weather is born on reads otherwise about its centre, and its key is the clock\'s: online the sky\'s calendar has a record of its own (mutants: the region unread; the clock out of the key)', async () => {
  setAirGround({ climateAt: woods, groundAt: () => 0, topAt: rampTop });
  try {
    const store = storeOf();
    const first = createSnowpackKeeper({ climateAt: woods, spacing: 2, keepRadius: 1, store });
    await first.load();
    const before = new SnowpackLattice({ climateAt: woods, restore: first.restore });
    before.advance(windowOf(before, AUTUMN, 3, 50, 60), AUTUMN);
    first.stood(before, [51, 61]);
    await first.flush();
    // a mountain range a few pixels across, near the far edge of the births' reach east of the centre (pixel 102, 122):
    // past the systems' own reach, inside the node of births beyond it
    const half = regionHalfPixels(1, 2);
    assert.ok(half > 500, `the births' reach: ${half} pixels`);
    const rangeX = 102 + half - 20;
    const ranged = (/** @type {number} */ px, /** @type {number} */ py) =>
      Math.abs(px - rangeX) < 12 && Math.abs(py - 122) < 12 ? CLIMATES.Mountain : CLIMATES.Woodlands;
    const moved = createSnowpackKeeper({ climateAt: ranged, spacing: 2, keepRadius: 1, store });
    assert.equal(await moved.load(), true);
    const point = new SnowpackLattice({ climateAt: ranged, restore: moved.restore }).point(51, 61, LATER);
    assert.equal(point.step, point.origin, 'another map: made from the year\'s start');
    const same = createSnowpackKeeper({ climateAt: woods, spacing: 2, keepRadius: 1, store });
    await same.load();
    assert.equal(new SnowpackLattice({ climateAt: woods, restore: same.restore }).point(51, 61, LATER).step, AUTUMN, 'the same map: kept');
    const offline = snowpackKey();
    setSkyCalendar(true);
    try {
      assert.notEqual(snowpackKey(), offline, 'online, the sky\'s key');
      const online = createSnowpackKeeper({ climateAt: woods, spacing: 2, keepRadius: 1, store });
      assert.equal(await online.load(), false, 'the offline record is not the sky\'s');
    } finally {
      setSkyCalendar(false);
    }
  } finally {
    setAirGround(null);
  }
});

test('the snow host keeps its window: a host after a launch that wrote its packs settles on them, reads the lines a host working from the year\'s start reads, and steps far less', async () => {
  setAirGround({ climateAt: woods, groundAt: () => 0, topAt: rampTop });
  try {
    const store = storeOf();
    const hostAt = (/** @type {number} */ minute, /** @type {any} */ keptStore) => {
      const state = { compensation: [0, 0, 0], mapOrigin: { x: 200, y: 100 }, current: { x: 200, y: 100 } };
      return createSnowCoverHost({
        renderer: { tileArrays: new Map() },
        climateAt: woods,
        mapHeight: 500,
        stateOf: () => state,
        builtOf: () => new Map(),
        owns: () => true,
        markReskin: () => {},
        markRebuild: () => {},
        now: () => minute,
        place: () => ({ px: 200, py: 100 }),
        keptStore,
      });
    };
    const breather = { left: () => Infinity, breathe: async () => {} };
    const first = hostAt(AUTUMN, store);
    await first.settle(breather);
    await first._keeper.flush();
    assert.equal(keysOf(store, SNOWPACK_SCOPE).length, 1, 'the window written');
    const returning = hostAt(LATER, store);
    const fresh = hostAt(LATER, null);
    await returning.settle(breather);
    await fresh.settle(breather);
    const lines = (/** @type {any} */ host) =>
      [...host._lines.entries()].map(([key, line]) => [key, [...line.target], [...line.build]]);
    assert.deepEqual(lines(returning), lines(fresh), 'the same snowlines');
    const work = (/** @type {any} */ host) => host._lattice.stepsRun + host._lattice.spinsRun;
    assert.ok(work(returning) * 4 < work(fresh), `steps: ${work(returning)} against ${work(fresh)}`);
    await returning._keeper.flush();
  } finally {
    setAirGround(null);
  }
});
