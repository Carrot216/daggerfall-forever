// The lanes past the Bay off the page's thread, without the game's files: the ship feed waits for the worker's books
// and makes the Bay's itself, the page's side asks one list at a time and keeps an answer only for the picture and the
// ports it was asked under, the worker installs a picture only where it moves, and the worker reads no page module.
// The same on the player's ARENA2: laneworker_parity.test.js.
import '../../modsOff.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createLaneShips, LANE_MAKING_MS } from '../../../src/scenes/naval/laneShips.js';
import { createWorldLanesAhead, WORKER_LANE_NETS } from '../../../src/scenes/naval/worldLanesClient.js';
import { worldLanesHandlers } from '../../../src/scenes/naval/worldLanesWorker.js';
import { createWorldLanes } from '../../../src/scenes/naval/worldLanes.js';
import { tamrielLandVersion, tamrielTrace } from '../../../src/world/tamriel/tamrielLand.js';
import { tamrielFit } from '../../../src/world/tamriel/tamrielFrame.js';
import { StreamingWorldState } from '../../../src/world/streamingWorld.js';
import { inProcessWorker, settle } from '../../inProcessWorker.mjs';
import { graph } from '../../importGraph.mjs';
import { freshFeed, someLanes, sameList } from './freshLanes.mjs';

/** What making a piece costs the first time, as the clock sees it (ms): more than a frame's share. */
const PIECE_MS = LANE_MAKING_MS * 2.5;

/**
 * A lane book whose books and ways cost PIECE_MS of `clock` the first time each is made; `made` the pieces made so far.
 * `madeElsewhere` stands pieces up at no cost, as a worker's answer kept does.
 * @param {{ lane: any, way: any }[]} lanes @param {{ t: number }} clock
 */
function costlyBook(lanes, clock) {
  /** @type {any[]} */ const made = [];
  /** @type {Set<any>} */ const standing = new Set();
  const pay = (/** @type {any} */ piece) => {
    if (standing.has(piece)) return;
    standing.add(piece);
    made.push(piece);
    clock.t += PIECE_MS;
  };
  const byLane = new Map(lanes.map(({ lane, way }) => [lane, way]));
  const list = lanes.map(({ lane }) => lane);
  return {
    made,
    madeElsewhere: (/** @type {any[]} */ pieces) => pieces.forEach((piece) => standing.add(piece)),
    bay: () => (pay('bay'), []),
    beyond: () => (pay('beyond'), []),
    cross: () => (pay('cross'), []),
    all: () => {
      pay('bay');
      pay('beyond');
      pay('cross');
      return list;
    },
    near: (/** @type {any} */ lane, /** @type {{ x: number, y: number }} */ at) =>
      [lane.a, lane.b].some((end) => Math.hypot(end.px - at.x, end.py - at.y) < 60),
    way: (/** @type {any} */ lane) => (pay(lane), byLane.get(lane) ?? null),
  };
}

test("THE FEED WAITS FOR THE WORKER'S BOOKS: while the worker makes what lies past the Bay the feed makes the Bay's book and nothing of the worker's; once its answer is kept the list is handed over, the one a feed making it all at once hands over (mutants: the worker's books made on the page; the list handed while the worker is asked again)", () => {
  assert.deepEqual([...WORKER_LANE_NETS], ['beyond', 'cross']);
  const clock = { t: 10000 };
  const book = costlyBook(someLanes(), clock);
  const spot = { x: 205, y: 210 };
  const state = new StreamingWorldState();
  state.init(spot.x, spot.y);
  /** @type {any[][]} */ const handed = [];
  let answered = false;
  const ahead = { makes: (/** @type {string} */ net) => WORKER_LANE_NETS.includes(net), ready: () => answered };
  const deps = { lanes: book, here: () => spot, clock: () => 1.7e12, ready: () => true, state, now: () => clock.t };
  const feed = createLaneShips({
    ...deps,
    ahead,
    naval: () => ({ enabled: true, liners: (list) => handed.push(list) }),
  });
  for (let frame = 0; frame < 20; frame++) feed.step();
  assert.deepEqual(book.made, ['bay'], "the Bay's book alone, while the worker makes the rest");
  assert.equal(handed.length, 0, 'no list while the worker is at work');
  const pastBay = someLanes()
    .filter(({ lane }) => lane.a.px > 1000)
    .map(({ lane }) => lane);
  book.madeElsewhere(['beyond', 'cross', ...pastBay]);
  answered = true;
  feed.step();
  answered = false; // the ports moved under the walk: asked again
  for (let frame = 0; frame < 20; frame++) feed.step();
  assert.equal(handed.length, 0, 'no list while asked again');
  answered = true;
  for (let frame = 0; frame < 40 && !handed.length; frame++) feed.step();
  assert.equal(handed.length, 1, 'handed over once the answer is kept');
  assert.ok(!book.made.includes('beyond') && !book.made.includes('cross'), "the worker's books never made here");
  /** @type {any[]|null} */ let freshList = null;
  freshFeed({ ...deps, naval: () => ({ enabled: true, liners: (list) => (freshList = list) }) })();
  sameList(handed[0], /** @type {any[]} */ (freshList), 'the list a feed making it all at once hands over');
});

/** A page's lane book the ahead reads, as a fake: `unmade` whether a list would make anything past the Bay. */
function fakeBook() {
  const book = {
    unmade: true,
    /** @type {any[]} */ kept: [],
    madeHere: 0,
    bayPorts: () => [{ id: 7, name: 'Daggerfall' }],
    pastBayUnmade: () => book.unmade,
    makePastBay: (/** @type {any} */ here) => {
      book.madeHere++;
      return { beyond: [{ key: 'here', at: here }], cross: [], beyondWays: [], crossWays: [] };
    },
    keepPastBay: (/** @type {any} */ made, /** @type {any} */ madeFor) => {
      book.kept.push({ made, madeFor });
      book.unmade = false;
      return true;
    },
  };
  return book;
}

/** A worker's handlers as a fake, counting the states posted and answering the lanes job with `answer`. */
function fakeHandlers(
  answer = (/** @type {any} */ here) => ({
    beyond: [{ key: 'worker', at: here }],
    cross: [],
    beyondWays: [],
    crossWays: [],
  }),
) {
  const seen = {
    world: 0,
    tamriel: 0,
    ports: /** @type {string[]} */ ([]),
    jobs: 0,
    bayPorts: /** @type {any} */ (null),
  };
  return {
    seen,
    states: {
      world: (/** @type {any} */ world) => {
        seen.world++;
        seen.bayPorts = world.bayPorts;
      },
      tamriel: () => seen.tamriel++,
      ports: (/** @type {any} */ posted) => seen.ports.push(posted.version),
    },
    jobs: {
      lanes: ({ here }) => {
        seen.jobs++;
        return answer(here);
      },
    },
  };
}

/** The ahead over `book` and `handlers`, its ports at `portsAt.version`. */
function aheadOver(
  book,
  handlers,
  { search = '', makeWorker = () => inProcessWorker(handlers), log = { warn() {} } } = {},
) {
  const portsAt = { version: 'ports-1' };
  const ahead = createWorldLanesAhead({
    lanes: /** @type {any} */ (book),
    ports: { list: () => [{ id: 3000, name: 'Vivec' }], version: () => portsAt.version },
    world: () => ({
      woodsBytes: new Uint8Array(4),
      climatePak: { buffer: new Uint8Array(4) },
      tamriel: true,
      ether: true,
    }),
    makeWorker,
    search,
    log,
    timer: null,
  });
  return { ahead, portsAt };
}

test('THE PAGE ASKS ONE LIST AT A TIME: asked each frame while the worker is at work, the job is posted once, the world once, the picture and the ports where they moved; the answer is kept for the picture and the ports it was asked under (mutants: a job each frame; the world posted with each ask)', async () => {
  const book = fakeBook();
  const handlers = fakeHandlers();
  const { ahead, portsAt } = aheadOver(book, handlers);
  const here = { x: 3000, y: 900 };
  for (let frame = 0; frame < 5; frame++) assert.equal(ahead.ready(here), false, `frame ${frame}: waiting`);
  await settle();
  assert.equal(handlers.seen.jobs, 1, 'one job');
  assert.equal(ahead.ready(here), true, 'ready once the answer is kept');
  assert.equal(book.kept.length, 1);
  assert.deepEqual(book.kept[0].made.beyond, [{ key: 'worker', at: here }], "the worker's answer kept");
  assert.equal(book.kept[0].madeFor.version, 'ports-1');
  assert.equal(book.kept[0].madeFor.trace, tamrielTrace());
  assert.deepEqual(handlers.seen.bayPorts, book.bayPorts(), "the Bay's ports handed over with the world");
  portsAt.version = 'ports-2';
  book.unmade = true;
  assert.equal(ahead.ready(here), false);
  await settle();
  assert.equal(ahead.ready(here), true);
  assert.deepEqual(
    {
      world: handlers.seen.world,
      tamriel: handlers.seen.tamriel,
      ports: handlers.seen.ports,
      jobs: handlers.seen.jobs,
    },
    { world: 1, tamriel: 1, ports: ['ports-1', 'ports-2'], jobs: 2 },
    'the world and the picture once, the ports where they moved',
  );
  assert.equal(book.madeHere, 0, 'nothing made on the page');
  assert.equal(ahead.client.counts.answeredOnWorker, 2);
});

test('WITH NO WORKER THE PAGE MAKES IT: no Worker to be made, ?lanesthread=off and a list with nothing left to make are ready at once and post nothing - the feed makes the lanes a piece a frame as before (mutant: no worker waited for)', () => {
  for (const [why, options] of [
    ['no Worker', { makeWorker: () => null }],
    ['?lanesthread=off', { search: '?lanesthread=off' }],
  ]) {
    const book = fakeBook();
    const handlers = fakeHandlers();
    const { ahead } = aheadOver(book, handlers, /** @type {any} */ (options));
    assert.equal(ahead.ready({ x: 3000, y: 900 }), true, why);
    assert.equal(handlers.seen.world + handlers.seen.jobs, 0, `${why}: nothing posted`);
    assert.equal(book.madeHere, 0, `${why}: the feed makes it, not the ahead`);
  }
  const book = fakeBook();
  book.unmade = false;
  const handlers = fakeHandlers();
  const { ahead } = aheadOver(book, handlers);
  assert.equal(ahead.ready({ x: 3000, y: 900 }), true, 'nothing left to make');
  assert.equal(handlers.seen.jobs, 0);
});

test('A JOB THE WORKER REFUSES IS MADE ON THE PAGE AND KEPT; ONE THE PAGE CANNOT MAKE EITHER LEAVES THE LANES TO THE FEED - warned once, never asked again (mutant: a refused ask asked every frame)', async () => {
  const book = fakeBook();
  const refusing = fakeHandlers(() => {
    throw new Error('refused');
  });
  const { ahead } = aheadOver(book, refusing);
  const here = { x: 3000, y: 900 };
  assert.equal(ahead.ready(here), false);
  for (let turn = 0; turn < 5; turn++) await settle();
  assert.equal(ahead.ready(here), true);
  assert.equal(book.madeHere, 1, 'made on the page');
  assert.deepEqual(book.kept[0].made.beyond, [{ key: 'here', at: here }], "the page's answer kept");
  const failing = fakeBook();
  failing.makePastBay = () => {
    throw new Error('no ground');
  };
  const warned = [];
  const second = aheadOver(
    failing,
    fakeHandlers(() => {
      throw new Error('refused');
    }),
    { log: { warn: (...args) => warned.push(args) } },
  );
  assert.equal(second.ahead.ready(here), false);
  for (let turn = 0; turn < 5; turn++) await settle();
  assert.equal(second.ahead.ready(here), true, 'the feed makes them');
  assert.equal(second.ahead.ready(here), true);
  assert.ok(
    warned.some(([line]) => String(line).startsWith('[lanes]')),
    'warned',
  );
  assert.equal(failing.kept.length, 0);
});

test("THE PAGE KEEPS AN ANSWER ONLY FOR THE PICTURE AND THE PORTS IT WAS ASKED UNDER: one asked before the ports moved is dropped and the list asked again; a kept answer's books are read without making them again, and a way the page made already stays its own (mutants: a stale answer kept; the page's own way replaced)", () => {
  const portsAt = { version: 'ports-1', listed: 0 };
  const book = createWorldLanes({
    mapDict: () => null,
    maps: /** @type {any} */ ({ getClimateIndex: () => 0, getRegion: () => null }),
    portIds: [],
    ports: /** @type {any} */ ({ list: () => (portsAt.listed++, []), version: () => portsAt.version }),
    bayOpen: () => false,
    bayOpenNative: () => false,
    water: () => false,
    beyond: () => true,
    kernel: null,
    bayPortsOf: () => null,
  });
  const end = (/** @type {number} */ id, /** @type {number} */ px) => ({
    id,
    name: `port ${id}`,
    px,
    py: 800,
    road: { x: px, y: 800 },
  });
  const lane = { key: '1-2', a: end(1, 2000), b: end(2, 2100) };
  const way = {
    pts: [
      { x: 1, z: 2 },
      { x: 3, z: 4 },
    ],
    len: 100,
    chainPx: 3,
  };
  const made = { beyond: [lane], cross: [], beyondWays: [['1-2', way]], crossWays: [] };
  const here = { x: 2050, y: 800 };
  portsAt.version = 'ports-2';
  assert.equal(
    book.keepPastBay(made, { trace: tamrielTrace(), version: 'ports-1' }),
    false,
    'asked before the ports moved',
  );
  assert.equal(book.pastBayUnmade(here), true, 'still to make: asked again');
  assert.equal(book.keepPastBay(made, { trace: tamrielTrace(), version: 'ports-2' }), true);
  assert.equal(book.pastBayUnmade(here), false, 'nothing left to make');
  assert.deepEqual(book.beyond(), [lane]);
  assert.deepEqual(book.way(lane), way);
  assert.equal(portsAt.listed, 0, 'the books read, not made again');
  const other = { ...way, len: 999 };
  book.keepPastBay({ ...made, beyondWays: [['1-2', other]] }, { trace: tamrielTrace(), version: 'ports-2' });
  assert.deepEqual(book.way(lane), way, 'the way made first stays');
  portsAt.version = 'ports-3';
  assert.equal(book.pastBayUnmade(here), true, 'the ports moved: to make again');
});

test('THE WORKER INSTALLS A PICTURE ONLY WHERE IT MOVES: a picture posted where none stands is installed, the same posted again moves nothing, another is installed; a list asked of it before its world is refused (mutant: every posted picture installed)', () => {
  const handlers = worldLanesHandlers();
  assert.throws(() => handlers.jobs.lanes({ here: { x: 0, y: 0 } }), /handed no world/);
  const cells = (/** @type {number} */ fill) => new Uint8Array(8).fill(fill);
  const picture = { w: 4, h: 2, land: cells(1), province: cells(3), relief: null };
  const fit = { ox: 12, oy: 34, ppu: 5 };
  const before = tamrielLandVersion();
  handlers.states.tamriel(structuredClone({ trace: picture, fit }));
  assert.equal(tamrielLandVersion(), before + 1, 'installed');
  assert.deepEqual([...tamrielTrace().land], [...picture.land]);
  assert.deepEqual({ ...tamrielFit() }, fit);
  handlers.states.tamriel(structuredClone({ trace: picture, fit }));
  assert.equal(tamrielLandVersion(), before + 1, 'the same picture: nothing moved');
  handlers.states.tamriel(structuredClone({ trace: { ...picture, land: cells(0) }, fit }));
  assert.equal(tamrielLandVersion(), before + 2, 'another picture: installed');
  handlers.states.tamriel(structuredClone({ trace: { ...picture, land: cells(0) }, fit: { ...fit, ppu: 6 } }));
  assert.equal(tamrielFit().ppu, 6, 'another fit: installed');
});

test("THE LANES' WORKER IS ITS OWN MODULE GRAPH: spelled as Vite bundles a worker, it reads no page module - no interface, no renderer, of the scenes only the lanes' book", () => {
  const client = readFileSync(new URL('../../../src/scenes/naval/worldLanesClient.js', import.meta.url), 'utf8');
  assert.match(client, /new Worker\(new URL\('\.\/worldLanesWorker\.js', import\.meta\.url\), \{ type: 'module' \}\)/);
  const files = graph('src/scenes/naval/worldLanesWorker.js');
  assert.deepEqual(
    files.filter((file) => /^src\/(ui|render)\//.test(file)),
    [],
    'no interface or renderer module',
  );
  assert.deepEqual(
    files.filter((file) => file.startsWith('src/scenes/')).sort(),
    ['src/scenes/naval/worldLanes.js', 'src/scenes/naval/worldLanesWorker.js'],
    "of the scenes, the lanes' book alone",
  );
});
