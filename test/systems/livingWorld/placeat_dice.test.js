// @ts-check
// A place's walk back to its last counted death reads the dice alone in each cycle the character's turns do not name,
// and a slot with no hazard reads only the cycles its turns name, so a reading on a calendar twenty thousand cycles old
// builds no turn key a cycle. Each answer is the same as the walk through deathCounted, one cycle at a time.
import test from 'node:test';
import assert from 'node:assert/strict';
import { placeAt, deathCounted, hazardOf, roadHits, turnKey, VACANT_CYCLES } from '../../../src/systems/livingWorld/lives.js';

/** How far back the dice are searched for the cases. */
const DICE_CYCLES = 1200;
/** A cycle the calendar reaches, past twenty thousand. */
const OLD_CYCLE = 20857;

/** The place's last counted death before cycle `k`, walked back one cycle at a time: the law's reference reading. */
function walkedLastDeath(resident, k, turns) {
  for (let cycle = k - 1; cycle >= 0; cycle--) if (deathCounted(resident, cycle, turns)) return cycle;
  return null;
}

/** The walk's last death as placeAt answers it: the cycle the place stands empty since, or its holder's. */
const placeLastDeath = (place) => (place.vacant ? place.since : place.holder);

/** A small seeded stream, so each case is the same on every run. @param {number} seed */
function seededStream(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/** The cycles below DICE_CYCLES whose dice take a slot, turns aside. */
const diceCycles = (resident) => Array.from({ length: DICE_CYCLES }, (_, cycle) => cycle).filter((cycle) => roadHits(resident, cycle, {}));

/** A character's turns on cycles drawn by `someCycle`, over a few places, some of which share the place's prefix. */
function randomTurns(random, places, someCycle) {
  const turns = { spared: new Set(), fallen: new Set(), slain: new Map(), died: new Map(), killed: new Map() };
  const someKey = () => `${places[Math.floor(random() * places.length)]}@${someCycle()}`;
  for (let i = 0; i < 6; i++) {
    if (random() < 0.5) turns.spared.add(someKey());
    if (random() < 0.5) turns.fallen.add(someKey());
    if (random() < 0.4) turns.slain.set(someKey(), { t: Math.floor(random() * 10000) });
    if (random() < 0.3) turns.died.set(someKey(), { t: Math.floor(random() * 10000) });
    if (random() < 0.3) turns.killed.set(someKey(), { t: Math.floor(random() * 10000) });
  }
  return turns;
}

/** Turns that count each lookup of a key, around the turns they stand for. */
function countedTurns(turns) {
  const counter = { lookups: 0 };
  const counted = (kept) => ({
    has: (key) => (counter.lookups++, kept.has(key)),
    get: (key) => (counter.lookups++, kept.get?.(key)),
    keys: () => kept.keys(),
  });
  const wrapped = Object.fromEntries(Object.entries(turns).map(([name, kept]) => [name, counted(kept)]));
  return { turns: /** @type {any} */ (wrapped), counter };
}

test('every slot reads the same place as the walk back through every cycle, its turns around its dice', () => {
  const random = seededStream(7);
  for (const job of ['smith', 'courier', 'adventurer']) {
    for (const slot of [3, 11]) {
      const resident = { id: `L42.t${slot}`, town: 42, slot, job };
      const dice = diceCycles(resident);
      assert.equal(dice.length > 0, hazardOf(job) > 0, `${job}: the dice take the slot only with a hazard`);
      const nearDice = () => (dice.length ? dice[Math.floor(random() * dice.length)] + Math.floor(random() * 9) - 4 : 0);
      const someCycle = () => (random() < 0.7 ? nearDice() : Math.floor(random() * DICE_CYCLES));
      const places = [`L42.t${slot}`, `L42.t${slot}0`, `L42.t${slot}x`, `L4.t${slot}`, `L42.t${slot + 1}`];
      for (let round = 0; round < 40; round++) {
        const turns = randomTurns(random, places, someCycle);
        const cycles = [0, 1, 4, DICE_CYCLES, ...Array.from({ length: 8 }, () => someCycle() + Math.floor(random() * 5))];
        for (const k of cycles.filter((cycle) => cycle >= 0)) {
          const walked = walkedLastDeath(resident, k, turns);
          const place = placeAt(resident, k, turns);
          assert.equal(place.vacant, walked != null && k - walked <= VACANT_CYCLES, `${job} ${slot}, round ${round}, cycle ${k}: vacant`);
          assert.equal(placeLastDeath(place), walked, `${job} ${slot}, round ${round}, cycle ${k}: the last death`);
        }
      }
    }
  }
});

test('a dice death soon after another is no counted death, as the walk reads it', () => {
  const resident = Array.from({ length: 60 }, (_, slot) => ({ id: `L7.t${slot}`, town: 7, slot, job: 'adventurer' })).find((slotResident) => {
    const dice = diceCycles(slotResident);
    return dice.some((cycle, i) => i > 0 && cycle - dice[i - 1] <= VACANT_CYCLES);
  });
  assert.ok(resident, 'a slot whose dice take it twice within the empty cycles');
  const dice = diceCycles(resident);
  const second = dice.find((cycle, i) => i > 0 && cycle - dice[i - 1] <= VACANT_CYCLES);
  for (let k = second - 4; k <= second + 6; k++)
    assert.equal(placeLastDeath(placeAt(resident, k, {})), walkedLastDeath(resident, k, {}), `cycle ${k}`);
});

test('a slot with no hazard and no turns is the census own holder at once, however old the calendar', () => {
  const resident = { id: 'L9.t1~120', town: 9, slot: 1, job: 'smith' };
  const empty = { spared: new Set(), fallen: new Set(), slain: new Map(), died: new Map(), killed: new Map() };
  const started = performance.now();
  for (let slot = 0; slot < 200; slot++) {
    const place = placeAt({ ...resident, slot, id: `L9.t${slot}` }, OLD_CYCLE, empty);
    assert.deepEqual([place.vacant, place.holder, place.dies, place.diced], [false, null, false, false]);
  }
  assert.ok(performance.now() - started < 1000, 'two hundred slots read without a walk through the calendar');
});

test('a long walk back reads no turn key for a cycle the turns do not name', () => {
  for (const job of ['smith', 'courier']) {
    const resident = { id: 'L9.t4', town: 9, slot: 4, job };
    const other = turnKey({ id: 'L9.t5' }, OLD_CYCLE - 2);
    const { turns, counter } = countedTurns({ spared: new Set(), fallen: new Set([other]), slain: new Map([[other, { t: 1 }]]), died: new Map(), killed: new Map() });
    const place = placeAt(resident, OLD_CYCLE, turns);
    assert.equal(placeLastDeath(place), walkedLastDeath(resident, OLD_CYCLE, {}), `${job}: the walk's answer`);
    const walkedBack = OLD_CYCLE - (placeLastDeath(place) ?? 0);
    assert.ok(walkedBack > 20, `${job}: the walk reads more cycles than the last ones' keys`);
    assert.ok(counter.lookups <= 6 * (VACANT_CYCLES + 2), `${job}: ${counter.lookups} lookups for a walk of ${walkedBack} cycles`);
  }
});

test('a hand death or one fallen beside the player empties the place of a slot with no hazard, as the walk said', () => {
  const resident = { id: 'L9.t1~120', town: 9, slot: 1, job: 'smith' };
  const k = OLD_CYCLE;
  const slain = { slain: new Map([[turnKey(resident, k - 2), { t: 5 }]]) };
  assert.deepEqual([placeAt(resident, k, slain).vacant, placeAt(resident, k, slain).since], [true, k - 2]);
  const fallen = { fallen: new Set([turnKey(resident, k - 10)]) };
  assert.deepEqual([placeAt(resident, k, fallen).vacant, placeAt(resident, k, fallen).holder], [false, k - 10]);
  const later = { fallen: new Set([turnKey(resident, k)]), slain: new Map([[turnKey(resident, k + 4), { t: 1 }]]) };
  assert.equal(placeAt(resident, k, later).holder, null, 'a turn at or after the cycle is not a death before it');
  const spared = { spared: new Set([turnKey(resident, k - 1)]) };
  assert.equal(placeAt(resident, k, spared).holder, null, 'a spare is no death');
  const noMinute = { slain: new Map([[turnKey(resident, k - 6), /** @type {any} */ ({})]]) };
  assert.equal(placeAt(resident, k, noMinute).holder, null, 'a hand with no minute is no death, as the walk reads it');
});

test('a part cycle still walks back through every cycle', () => {
  const resident = { id: 'L7.t1', town: 7, slot: 1, job: 'adventurer' };
  const turns = { fallen: new Set([turnKey(resident, 36.5)]) };
  for (const k of [37.5, 40.5, 120.5])
    assert.equal(placeLastDeath(placeAt(resident, k, turns)), walkedLastDeath(resident, k, turns), `cycle ${k}`);
});
