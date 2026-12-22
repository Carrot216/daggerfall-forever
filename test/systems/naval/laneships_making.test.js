// @ts-check
// The lanes' feed makes what its list reads - the lane books and each way in reach - a piece a frame, LANE_MAKING_MS
// of each frame, so a game's first frames never wait on all of it; the list is handed over once every piece stands, and
// it is the list a feed that made it all at once hands over.
import '../../modsOff.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLaneShips, LANE_LIST_MS, LANE_MAKING_MS } from '../../../src/scenes/naval/laneShips.js';
import { StreamingWorldState } from '../../../src/world/streamingWorld.js';
import { freshFeed, someLanes, sameList } from './freshLanes.mjs';

/** What making a piece costs the first time, as the clock sees it (ms): more than a frame's share. */
const PIECE_MS = LANE_MAKING_MS * 2.5;

/**
 * A lane book whose books and ways cost PIECE_MS of `clock` the first time each is made, as the world's do, and
 * nothing after. `made` the pieces made so far, in order.
 * @param {{ lane: any, way: any }[]} lanes @param {{ t: number }} clock
 */
function costlyBook(lanes, clock) {
  /** @type {any[]} */ const made = [];
  const pay = (/** @type {any} */ piece) => {
    if (made.includes(piece)) return;
    made.push(piece);
    clock.t += PIECE_MS;
  };
  const byLane = new Map(lanes.map(({ lane, way }) => [lane, way]));
  let list = lanes.map(({ lane }) => lane);
  return {
    made,
    /** The lanes of now, as another array: `first` at its head, as the world's lanes are made again when its ports move. */
    lanes: () => list,
    moveLanes: (/** @type {any[]} */ first) => (list = [...first, ...list.filter((lane) => !first.includes(lane))]),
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

/** A feed over `book` about `spot`, and a feed that keeps nothing over the same book, both reading `clock`. */
function feedsOver(book, spot, clock) {
  const state = new StreamingWorldState();
  state.init(spot.x, spot.y);
  /** @type {any[][]} */ const handed = [];
  /** @type {any[]|null} */ let freshList = null;
  const deps = { lanes: book, here: () => spot, clock: () => 1.7e12, ready: () => true, state, now: () => clock.t };
  const feed = createLaneShips({ ...deps, naval: () => ({ enabled: true, liners: (list) => handed.push(list) }) });
  const fresh = freshFeed({ ...deps, naval: () => ({ enabled: true, liners: (list) => (freshList = list) }) });
  return { feed, handed, freshList: () => (fresh(), freshList) };
}

test('THE FIRST LIST IS MADE A PIECE A FRAME: each frame makes one costly piece at the most, none is handed over until every piece stands, and then it is the list a feed making it all at once hands over (mutants: the share unread; the list handed before its pieces stand)', () => {
  const clock = { t: 10000 };
  const book = costlyBook(someLanes(), clock);
  const spot = { x: 205, y: 210 };
  const { feed, handed, freshList } = feedsOver(book, spot, clock);
  const inReach = someLanes().filter(({ lane }) => book.near(lane, spot)).length;
  assert.ok(inReach > 1, 'lanes in reach');
  let frames = 0;
  while (!handed.length) {
    const before = book.made.length;
    feed.step();
    frames += 1;
    assert.ok(book.made.length - before <= 1, `frame ${frames}: one costly piece at the most`);
    assert.ok(frames <= 3 + inReach + 1, 'every piece made, a frame each');
  }
  assert.deepEqual(book.made.slice(0, 3), ['bay', 'beyond', 'cross'], 'the books first, the Bay\'s the first');
  assert.equal(book.made.length, 3 + inReach, 'each way in reach made');
  assert.ok(frames >= 3 + inReach, 'never two costly pieces in a frame');
  sameList(handed[0], /** @type {any[]} */ (freshList()), 'the list a feed making it all at once hands over');
});

test('A LIST WHOSE PIECES STAND IS HANDED OVER IN ITS FRAME: the next list, two seconds on, waits on nothing; within two seconds no list is begun (mutant: the making begun every frame)', () => {
  const clock = { t: 10000 };
  const book = costlyBook(someLanes(), clock);
  const { feed, handed } = feedsOver(book, { x: 205, y: 210 }, clock);
  while (!handed.length) feed.step();
  const made = book.made.length;
  feed.step();
  assert.equal(handed.length, 1, 'within two seconds: none');
  clock.t += LANE_LIST_MS;
  feed.step();
  assert.equal(handed.length, 2, 'two seconds on: at once');
  assert.equal(book.made.length, made, 'nothing made again');
});

test('THE LANES MOVED UNDER THE MAKING: each lane is asked again of the new list, and the list handed over holds every lane in reach (mutant: the walk kept its place in the old list, and the list made the rest in one frame)', () => {
  const clock = { t: 10000 };
  const book = costlyBook(someLanes(), clock);
  const spot = { x: 205, y: 210 };
  const { feed, handed, freshList } = feedsOver(book, spot, clock);
  const steps = () => {
    const before = book.made.length;
    feed.step();
    assert.ok(book.made.length - before <= 1, 'one costly piece a frame at the most');
  };
  for (let frame = 0; frame < 5 && !handed.length; frame++) steps();
  const unmade = book.lanes().filter((lane) => book.near(lane, spot) && !book.made.includes(lane));
  assert.ok(book.made.length > 4 && unmade.length >= 2 && !handed.length, 'moved while the ways are being made');
  book.moveLanes(unmade);
  while (!handed.length) steps();
  sameList(handed[0], /** @type {any[]} */ (freshList()), 'every lane in reach');
});

test('A BOOK WITH NO SEPARATE LANE BOOKS IS READ AS A WHOLE: a fake of `all`, `near` and `way` alone still hands its list over', () => {
  const lanes = someLanes();
  const byLane = new Map(lanes.map(({ lane, way }) => [lane, way]));
  const book = { all: () => lanes.map(({ lane }) => lane), near: () => true, way: (/** @type {any} */ lane) => byLane.get(lane) };
  const { feed, handed } = feedsOver(book, { x: 205, y: 210 }, { t: 10000 });
  feed.step();
  assert.equal(handed.length, 1);
  assert.ok(handed[0].length > 0, 'ships about');
});
