// @ts-check
// The stream's view-first build order (src/world/streamOrder.js): the ring underfoot first, then the pixels the player
// faces, then the rest, each nearest first, with every pixel of the grid still built. The host path is run on the real
// StreamingWorldState, so the scene's and the map's directions are pinned together.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isPixelInView, sortViewFirst, createStreamOrder, STREAM_NEAR_RING, STREAM_VIEW_MARGIN_RAD } from '../../src/world/streamOrder.js';
import { horizontalHalfView } from '../../src/player/cameraView.js';
import { StreamingWorldState, nearestFirstFrom } from '../../src/world/streamingWorld.js';
import { TERRAIN_SIZE } from '../../src/world/terrain/terrainSampler.js';

const DEGREE = Math.PI / 180;
/** Daggerfall's default vertical field of view, and the width of the view it gives on a 16:9 screen with the margin. */
const DEFAULT_VERTICAL_FOV = 65 * DEGREE;
const WIDE_SCREEN = 16 / 9;
const DEFAULT_HALF_WIDTH = horizontalHalfView(DEFAULT_VERTICAL_FOV, WIDE_SCREEN) + STREAM_VIEW_MARGIN_RAD;
/** The default land view's radius: an 11 by 11 grid. */
const LAND_VIEW = 5;

/** A view from the middle of pixel (x, y), facing along the map's (facingX, facingY): x east, y south. */
function viewFrom(x, y, facingX, facingY, halfWidth = DEFAULT_HALF_WIDTH) {
  const length = Math.hypot(facingX, facingY);
  return { currentX: x, currentY: y, eyeX: x + 0.5, eyeY: y + 0.5, facingX: facingX / length, facingY: facingY / length, halfWidth };
}

/** The grid round (x, y) as the stream lists it: every pixel within `radius`, nearest first. */
function gridAround(x, y, radius) {
  const grid = [];
  for (let py = y - radius; py <= y + radius; py++) for (let px = x - radius; px <= x + radius; px++) grid.push({ px, py });
  return grid.sort(nearestFirstFrom({ x, y }));
}

const ringOf = (view, entry) => Math.max(Math.abs(entry.px - view.currentX), Math.abs(entry.py - view.currentY));
const keyText = (entry) => `${entry.px},${entry.py}`;

/** Asserts the order's promises for a queue sorted under `view`. */
function assertViewFirst(sorted, original, view) {
  assert.deepEqual(sorted.map(keyText).sort(), original.map(keyText).sort(), 'every pixel of the grid is still built, once');
  const nearCount = original.filter((entry) => ringOf(view, entry) <= STREAM_NEAR_RING).length;
  assert.deepEqual(sorted[0], { px: view.currentX, py: view.currentY }, "the player's own pixel first");
  assert.ok(sorted.slice(0, nearCount).every((entry) => ringOf(view, entry) <= STREAM_NEAR_RING), 'then the ring underfoot, whatever the view');
  const rest = sorted.slice(nearCount);
  const firstOutOfView = rest.findIndex((entry) => !isPixelInView(view, entry.px, entry.py));
  assert.ok(firstOutOfView > 0, 'some pixels are in view and some are not');
  assert.ok(rest.slice(firstOutOfView).every((entry) => !isPixelInView(view, entry.px, entry.py)), 'every pixel in view comes before every pixel out of it');
  for (const tier of [rest.slice(0, firstOutOfView), rest.slice(firstOutOfView)]) {
    for (let i = 1; i < tier.length; i++) assert.ok(ringOf(view, tier[i]) >= ringOf(view, tier[i - 1]), 'nearest first within a tier');
  }
  return rest[0];
}

test('a view is half the screen across: 65 degrees up and down on a 16:9 screen is 97 across, a square screen 65', () => {
  assert.ok(Math.abs((2 * horizontalHalfView(DEFAULT_VERTICAL_FOV, WIDE_SCREEN)) / DEGREE - 97.1) < 0.05);
  assert.ok(Math.abs((2 * horizontalHalfView(DEFAULT_VERTICAL_FOV, 1)) / DEGREE - 65) < 1e-9);
});

test('a pixel is in view when any of it lies within the view, the pixel underfoot always (mutants: the bounding circle dropped, the facing turned)', () => {
  const north = viewFrom(100, 100, 0, -1, 45 * DEGREE);
  assert.equal(isPixelInView(north, 100, 96), true, 'straight ahead');
  assert.equal(isPixelInView(north, 100, 104), false, 'behind');
  assert.equal(isPixelInView(north, 104, 100), false, 'due east, a right angle off');
  assert.equal(isPixelInView(north, 100, 100), true, 'the pixel underfoot');
  // (103, 96)'s middle lies 36.9 degrees off north, five pixels out, so its bounding circle reaches 8.1 degrees nearer
  assert.equal(isPixelInView(viewFrom(100, 100, 0, -1, 30 * DEGREE), 103, 96), true, 'its middle past the edge, its side within');
  assert.equal(isPixelInView(viewFrom(100, 100, 0, -1, 25 * DEGREE), 103, 96), false, 'wholly past the edge');
});

test('the default grid sorted facing north: the ring underfoot, then the land ahead, then the rest, each nearest first', () => {
  const view = viewFrom(100, 100, 0, -1);
  const grid = gridAround(100, 100, LAND_VIEW);
  const queue = grid.slice();
  sortViewFirst(queue, view, new Float64Array(256));
  const firstPastTheRing = assertViewFirst(queue, grid, view);
  assert.deepEqual(firstPastTheRing, { px: 100, py: 98 }, 'the nearest pixel ahead comes next');
  const inView = queue.filter((entry) => ringOf(view, entry) > STREAM_NEAR_RING && isPixelInView(view, entry.px, entry.py));
  assert.ok(inView.length < 0.5 * grid.length, `${inView.length} of ${grid.length} in view: most of the grid is out of it`);
});

test('past the Bay the order is the same: a grid east of the map, facing east', () => {
  const view = viewFrom(1340, 610, 1, 0);
  const grid = gridAround(1340, 610, LAND_VIEW);
  const queue = grid.slice();
  sortViewFirst(queue, view, new Float64Array(256));
  assert.deepEqual(assertViewFirst(queue, grid, view), { px: 1342, py: 610 });
});

test('entries of the same place keep their order, and a queue longer than the keys is sorted in a larger store', () => {
  const view = viewFrom(100, 100, 0, -1);
  const first = { px: 100, py: 97 };
  const second = { px: 100, py: 97 };
  const queue = [first, { px: 100, py: 103 }, second, ...gridAround(100, 100, LAND_VIEW)];
  const smallKeys = new Float64Array(4);
  const keys = sortViewFirst(queue, view, smallKeys);
  assert.notEqual(keys, smallKeys);
  assert.ok(keys.length >= queue.length);
  assert.ok(queue.indexOf(first) < queue.indexOf(second), 'a stable sort');
  assert.ok(queue.indexOf(second) < queue.findIndex((entry) => entry.px === 100 && entry.py === 103), 'the pixel ahead before the one behind');
});

/** The host path: a land view 5 grid entered at (100, 100), the camera in the middle of the pixel it stands on. */
function hostAt({ yaw, overworld = false }) {
  const state = new StreamingWorldState(LAND_VIEW);
  const queue = state.init(100, 100);
  const cam = { pos: [TERRAIN_SIZE / 2, 0, TERRAIN_SIZE / 2], yaw };
  const streamOrder = createStreamOrder({
    state,
    cam,
    terrainSize: TERRAIN_SIZE,
    verticalFieldOfView: () => DEFAULT_VERTICAL_FOV,
    worldAspect: (width, height) => width / height,
    isOverworld: () => overworld,
  });
  return { state, queue, cam, streamOrder };
}

/** The first pixel the queue builds past the ring underfoot. */
const firstPastTheRing = (queue, current) => queue.find((entry) => Math.max(Math.abs(entry.px - current.x), Math.abs(entry.py - current.y)) > STREAM_NEAR_RING);

test("the host's camera turns the order: yaw 0 faces the scene's +z, the map's north, and a quarter turn faces east (mutants: the scene's z read along the map's y)", () => {
  const facings = [
    [0, { px: 100, py: 98 }],
    [Math.PI, { px: 100, py: 102 }],
    [Math.PI / 2, { px: 102, py: 100 }],
    [-Math.PI / 2, { px: 98, py: 100 }],
  ];
  for (const [yaw, wanted] of facings) {
    const { state, queue, streamOrder } = hostAt({ yaw });
    streamOrder.order(queue, 1600, 900);
    assert.deepEqual(queue[0], { px: 100, py: 100 }, `yaw ${yaw}: the pixel underfoot first`);
    assert.deepEqual(firstPastTheRing(queue, state.current), wanted, `yaw ${yaw}`);
  }
});

test('after a crossing the eye is read in the new pixel, under the moved origin', () => {
  const { state, queue, cam, streamOrder } = hostAt({ yaw: 0 });
  cam.pos = [TERRAIN_SIZE * 1.5, 0, TERRAIN_SIZE / 2];
  const crossing = state.update(cam.pos);
  assert.deepEqual(crossing.current, { x: 101, y: 100 });
  cam.pos = [cam.pos[0] + crossing.offset[0], 0, cam.pos[2] + crossing.offset[2]];
  queue.push(...crossing.load);
  streamOrder.order(queue, 1600, 900);
  assert.deepEqual(queue[0], { px: 101, py: 100 }, 'the new pixel underfoot first');
  assert.deepEqual(firstPastTheRing(queue, state.current), { px: 101, py: 98 }, 'then the land ahead of the new pixel');
});

test('under the Overworld the queue keeps its nearest-first order', () => {
  const { queue, streamOrder } = hostAt({ yaw: 0, overworld: true });
  const before = queue.map(keyText);
  streamOrder.order(queue, 1600, 900);
  assert.deepEqual(queue.map(keyText), before);
});
