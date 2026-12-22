// @ts-check
// While the ground round the player or in view is owed, the build comes first (src/scenes/landFirst.js): the gate's
// word each frame, the stream's view of what is owed, the larger slice, the work held for the land (a town's people,
// the boats' preload, the roads of regions far from the player, each laid a frame apart once the land stands), the built
// map's revision and the host's wiring.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLandFirst, LAND_FIRST_LONGEST_WAIT_MS } from '../../src/scenes/landFirst.js';
import { createStreamOrder } from '../../src/world/streamOrder.js';
import { StreamingWorldState } from '../../src/world/streamingWorld.js';
import { tamrielFrameInBay } from '../../src/world/tamriel/tamrielFrame.js';
import { TERRAIN_SIZE } from '../../src/world/terrain/terrainSampler.js';
import * as buildBreather from '../../src/systems/buildBreather.js';
import { createTamrielRoadsHost, isRegionNearPlayer, ROADS_NEAR_REACH } from '../../src/scenes/tamrielRoadsHost.js';
import { rollSpec, REGION_APRON } from '../../src/world/tamrielRoads.js';
import { BuiltPixels } from '../../src/render/farRing.js';
import { HULL_NAMES } from '../../src/systems/comeSailAway/comeSailAwayHulls.js';
import { hostText } from '../hostText.mjs';
import { standInPool } from '../navalSea.mjs';

const DEFAULT_VERTICAL_FOV = (65 * Math.PI) / 180;
const SCREEN_WIDTH = 1280;
const SCREEN_HEIGHT = 720;
/** Daggerfall city's pixel, in the Bay, and one past the Bay's east edge. */
const IN_THE_BAY = { x: 207, y: 213 };
const PAST_THE_BAY = { x: 1342, y: 610 };

/** Whether a promise has settled once the queued callbacks have run. */
async function hasSettled(promise) {
  let settled = false;
  promise.then(() => {
    settled = true;
  });
  await new Promise((resolve) => setImmediate(resolve));
  return settled;
}

test('the gate: the land counts as owed until a frame says it stands; work waits for that frame, starts at once while none is owed, and waits again when land is owed again; the build comes first only once the world draws (mutants: the waiters never let go; let go while owed; the build first before the first frame)', async () => {
  const gate = createLandFirst({ setTimer: () => 'timer', clearTimer: () => {} });
  assert.equal(gate.isOwed, true, 'owed before the first frame: the boot builds the land first');
  assert.equal(gate.isBuildFirst, false, 'but the boot\'s loads keep the ordinary slice');
  const first = gate.whenLandStands();
  gate.frame(true);
  assert.equal(gate.isBuildFirst, true, 'the world drawing with land owed: the build first');
  assert.equal(await hasSettled(first), false, 'a frame with land owed: still waiting');
  gate.frame(false);
  assert.equal(gate.isOwed, false);
  assert.equal(gate.isBuildFirst, false);
  assert.equal(await hasSettled(first), true, 'the first frame with none owed lets it go');
  assert.equal(await hasSettled(gate.whenLandStands()), true, 'none owed: at once');
  gate.frame(true);
  const again = gate.whenLandStands();
  assert.equal(await hasSettled(again), false, 'owed again, as after a teleport: it waits again');
  gate.frame(false);
  assert.equal(await hasSettled(again), true);
});

test('the gate lets work go after its longest wait whatever is owed, and a frame that lets it go first clears that wait (mutant: no longest wait)', async () => {
  /** @type {Array<{ run: () => void, ms: number, cleared: boolean }>} */
  const timers = [];
  const gate = createLandFirst({
    setTimer: (run, ms) => timers.push({ run, ms, cleared: false }) - 1,
    clearTimer: (index) => {
      timers[/** @type {number} */ (index)].cleared = true;
    },
  });
  const held = gate.whenLandStands();
  const alsoHeld = gate.whenLandStands();
  assert.equal(timers.length, 1, 'one wait for the waiters together');
  assert.equal(timers[0].ms, LAND_FIRST_LONGEST_WAIT_MS);
  gate.frame(true);
  timers[0].run();
  assert.equal(await hasSettled(held), true, 'ground that never stands holds nothing for good');
  assert.equal(await hasSettled(alsoHeld), true);
  assert.equal(gate.isOwed, true, 'the land is still owed: the build keeps its larger slice');
  const next = gate.whenLandStands();
  gate.frame(false);
  assert.equal(await hasSettled(next), true);
  assert.equal(timers[1].cleared, true, 'its wait cleared');
});

/** The stream round (x, y) with the camera in its pixel's middle, facing `yaw` (0 the map's north), over the continent as
 *  the world host streams it, so a grid past the Bay has its pixels. */
function streamAt(x, y, yaw, isOverworld = false) {
  const state = new StreamingWorldState(5);
  const frameBefore = StreamingWorldState.frame;
  StreamingWorldState.frame = tamrielFrameInBay();
  const queue = state.init(x, y);
  StreamingWorldState.frame = frameBefore;
  const cam = { pos: [TERRAIN_SIZE / 2, 0, TERRAIN_SIZE / 2], yaw };
  const streamOrder = createStreamOrder({
    state,
    cam,
    terrainSize: TERRAIN_SIZE,
    verticalFieldOfView: () => DEFAULT_VERTICAL_FOV,
    worldAspect: (width, height) => width / height,
    isOverworld: () => isOverworld,
  });
  return { queue, streamOrder };
}

test('the land is owed while a pixel near the player or in view is queued or in hand, and stands once only pixels out of view are left, in the Bay and past it (mutants: the builds in hand unread; every pixel taken as in view)', () => {
  for (const { x, y } of [IN_THE_BAY, PAST_THE_BAY]) {
    const { queue, streamOrder } = streamAt(x, y, 0);
    const isOwed = (queued, inHand) => streamOrder.isLandOwed(queued, inHand, SCREEN_WIDTH, SCREEN_HEIGHT);
    assert.equal(queue.length, 121, `${x},${y}: the whole grid queued`);
    assert.equal(isOwed(queue, []), true, `${x},${y}: owed`);
    const behind = queue.filter((pixel) => pixel.py > y + 1);
    assert.ok(behind.length > 0, 'pixels south of the ring, behind a player facing north');
    assert.equal(isOwed(behind, []), false, 'only pixels behind the player left: the land in view stands');
    assert.equal(isOwed(behind, [{ px: x, py: y - 3 }]), true, 'a pixel ahead still in hand: owed');
    assert.equal(isOwed([], [{ px: x, py: y + 1 }]), true, 'the ring underfoot, even behind');
    assert.equal(isOwed([], []), false, 'nothing left: the land stands');
  }
  const { queue, streamOrder } = streamAt(IN_THE_BAY.x, IN_THE_BAY.y, 0, true);
  assert.equal(streamOrder.isLandOwed(queue, [], SCREEN_WIDTH, SCREEN_HEIGHT), false, 'under the Overworld the gate stands aside');
});

test('the slice while the land is owed is sized as under the Overworld and never less than BUILD_SLICE_LAND_OWED_MS; the Overworld and the land standing keep theirs (mutants: the floor the ordinary slice; the Overworld given the land\'s floor)', () => {
  const sixtyHertz = 1000 / 60;
  const slice = (frame) => buildBreather.frameFitBudget({ intervalMs: sixtyHertz, ...frame });
  assert.equal(slice({ busyMs: 8, landOwed: true }), buildBreather.BUILD_SLICE_OVERWORLD_MS, 'a light frame: up to the Overworld\'s most');
  assert.equal(slice({ busyMs: 34, landOwed: true }), buildBreather.BUILD_SLICE_LAND_OWED_MS, 'a slow machine\'s heavy frame: the floor');
  assert.equal(slice({ busyMs: NaN, landOwed: true }), buildBreather.BUILD_SLICE_LAND_OWED_MS, 'a NaN in is the floor out');
  assert.equal(slice({ busyMs: 34, overworld: true }), buildBreather.BUILD_SLICE_MS, 'the Overworld keeps its own floor');
  assert.equal(slice({ busyMs: 8, streamingMs: 5000 }), buildBreather.BUILD_SLICE_MS, 'the land standing: an old stream\'s slice, as before');
  assert.ok(buildBreather.BUILD_SLICE_LAND_OWED_MS > buildBreather.BUILD_SLICE_MS);
  assert.ok(buildBreather.BUILD_SLICE_LAND_OWED_MS < buildBreather.BUILD_SLICE_OVERWORLD_MS);
});

test('the built map\'s revision moves on every write, an entry replaced under its key too; its changes only when a key comes or goes (mutant: the revision moved only with the changes)', () => {
  const built = new BuiltPixels();
  const counts = () => [built.changes, built.revision];
  built.set('1,2', {});
  assert.deepEqual(counts(), [1, 1]);
  built.set('1,2', {});
  assert.deepEqual(counts(), [1, 2], 'an entry replaced under its key');
  built.delete('9,9');
  assert.deepEqual(counts(), [1, 2], 'nothing dropped, nothing moved');
  built.delete('1,2');
  assert.deepEqual(counts(), [2, 3]);
  built.clear();
  assert.deepEqual(counts(), [2, 3], 'an empty map cleared');
  built.set('3,4', {});
  built.clear();
  assert.deepEqual(counts(), [4, 5]);
});

test('a region near the player\'s pixel is its grid within ROADS_NEAR_REACH, on every side (mutant: the apron left out)', () => {
  const region = { gx: 900, gy: 400, core: { x1: 1900, y1: 600 } };
  const farEast = region.core.x1 + REGION_APRON;
  assert.equal(isRegionNearPlayer(region, { x: 1342, y: 610 }), true, 'inside the grid');
  assert.equal(isRegionNearPlayer(region, { x: region.gx - ROADS_NEAR_REACH, y: 500 }), true, 'at the reach west');
  assert.equal(isRegionNearPlayer(region, { x: region.gx - ROADS_NEAR_REACH - 1, y: 500 }), false, 'past it');
  assert.equal(isRegionNearPlayer(region, { x: farEast + ROADS_NEAR_REACH - 1, y: 500 }), true, 'the apron and the reach east');
  assert.equal(isRegionNearPlayer(region, { x: farEast + ROADS_NEAR_REACH, y: 500 }), false);
  assert.equal(isRegionNearPlayer(region, { x: 1342, y: region.core.y1 + REGION_APRON + ROADS_NEAR_REACH }), false, 'south');
});

test('while the land is owed a region far from the player waits to be laid and one near is laid at once; the far one counts as still to land, is laid once the player comes near, or one a frame once the land stands, and a new build lets the held ones go (mutants: nothing held; held for good; the held left out of what is pending; every held region in one frame)', async () => {
  /** @type {any[]} */
  const laid = [];
  /** @type {any[]} */
  const starts = [];
  const terrainGen = { addArenaRoads: (layer) => laid.push(layer), roads: () => null, hasRoads: false };
  const client = {
    start: (build) => {
      starts.push(build);
      return Promise.resolve();
    },
    near: () => {},
    pending: () => 0,
    dispose: () => {},
  };
  let pixels = { stood: [] };
  const standing = { pixels: () => pixels, towns: () => [], spec: () => rollSpec({ countryRates: new Map(), countryTemplates: new Map(), lairRates: new Map(), lairTemplates: new Map(), lairPools: new Map() }), capitals: () => false };
  const host = createTamrielRoadsHost({ terrainGen, woodsBytes: new Uint8Array(3), heightAt: () => 30, joinLand: () => true, onLanded: () => {}, standing, client, log: { log() {}, warn() {} } });
  host.frame(PAST_THE_BAY, true);
  assert.equal(starts.length, 1, 'the build starts');
  await new Promise((resolve) => setImmediate(resolve));
  const { regions, onRegion } = starts[0];
  const near = regions.find((region) => isRegionNearPlayer(region, PAST_THE_BAY));
  const far = regions.find((region) => !isRegionNearPlayer(region, PAST_THE_BAY) && region.core.x0 > 1000);
  assert.ok(near && far, 'a region round the player past the Bay, and one far past it');
  const layer = () => ({ roads: new Map([[1, 2]]), tracks: new Map() });
  const laidBefore = laid.length;
  onRegion(far, layer(), { cached: true });
  assert.equal(laid.length, laidBefore, 'the far region waits');
  assert.equal(host.pending(), 1, 'and counts as still to land');
  const inFar = [far.core.x0 + 10, far.core.y0 + 10, far.core.x0 + 11, far.core.y0 + 11];
  assert.equal(host.landedIn(...inFar), false, 'its land is not laid');
  onRegion(near, layer(), { cached: true });
  assert.equal(laid.length, laidBefore + 1, 'the near region is laid at once');
  host.frame(PAST_THE_BAY, true);
  assert.equal(laid.length, laidBefore + 1, 'the land still owed: the far one waits on');
  const besideFar = { x: far.core.x0 + 5, y: far.core.y0 + 5 };
  host.frame(besideFar, true);
  assert.equal(laid.length, laidBefore + 2, 'the player come near it: laid, the land owed or not');
  assert.equal(host.pending(), 0);
  const farFromBeside = regions.filter((region) => !isRegionNearPlayer(region, besideFar));
  onRegion(farFromBeside[0], layer(), { cached: true });
  onRegion(farFromBeside[1], layer(), { cached: true });
  assert.equal(host.pending(), 2);
  host.frame(besideFar, false);
  assert.equal(laid.length, laidBefore + 3, 'the land stands: one held region laid this frame');
  assert.equal(host.pending(), 1);
  host.frame(besideFar, false);
  assert.equal(laid.length, laidBefore + 4, 'and the next the next one');
  assert.equal(host.pending(), 0);
  onRegion(regions.find((region) => !isRegionNearPlayer(region, besideFar)), layer(), { cached: false, ms: 1 });
  host.frame(besideFar, true);
  pixels = { stood: [] };
  host.frame(besideFar, true);
  assert.equal(starts.length, 2, 'the places moved: a new build');
  const laidAtNewBuild = laid.length;
  host.frame(besideFar, false);
  assert.equal(laid.length, laidAtNewBuild, 'the last build\'s held region is never laid in the new one');
  assert.equal(host.pending(), 0);
});

test('the boats\' preload bakes each hull\'s deck, name boards and stem a frame apart, so no one frame holds them all (mutant: the decks in one frame)', async () => {
  let frameWaits = 0;
  const pool = standInPool({
    waitFrame: async () => {
      frameWaits++;
    },
  });
  assert.equal(await pool.preload(), true);
  assert.equal(frameWaits, HULL_NAMES.length * 3 + 1, 'a frame before each hull\'s three bakes, and one before the livery art');
});

test('the host wires the gate: its word each frame from the queue and the builds in hand, the larger slice, the boats\' preload after the land, the roads told (mutants: each wire dropped)', () => {
  const world = hostText('src/scenes/world.js');
  assert.match(world, /landFirst\.frame\(streamOrder\.isLandOwed\(queue, _building\.values\(\), canvas\.clientWidth, canvas\.clientHeight\)\);\n\s*pump\(\);/, 'each frame, before the pump');
  assert.match(world, /landOwed: landFirst\.isBuildFirst \}\)/, 'the slice asks it, once the world draws');
  assert.match(world, /landFirst\.whenLandStands\(\)\.then\(\(\) => csa\.preload\(\)\);/, 'the boats\' preload waits for the land');
  assert.match(world, /await csa\.loadHulls\(\);/, 'a load that restores boats asks for their hulls at once');
  assert.match(world, /_tamrielRoads\.frame\(state\.current, landFirst\.isOwed\)/, 'the roads past the Bay are told');
  assert.match(world, /made\.px = px; made\.py = py;/, 'a build in hand says its pixel');
});
