// The bands a cautious traveller slipped past: each walks back to its wander and waits for the traveller to leave its
// sight before it may notice them again (src/systems/travel/bandTrailLost.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBandTrailLost, BAND_REJOIN_M } from '../../../src/systems/travel/bandTrailLost.js';
import { BAND_CHASE_MPS } from '../../../src/systems/travel/travelBands.js';
import { NATIVE_PER_M } from '../../../src/systems/travel/travelDungeons.js';

const band = { id: 'b3.4.9' };
const metres = (zMetres) => ({ x: 0, z: zMetres * NATIVE_PER_M });

test('a band that lost the trail walks back from where it caught the traveller, at the chase\'s pace and the journey\'s scale, till it is on its wander again', () => {
  let wanderPlace = metres(100);
  const trailLost = createBandTrailLost({ wanderPlaceOf: () => wanderPlace });
  assert.equal(trailLost.placeOf(band.id), null, 'a band nobody slipped past walks its own wander');
  const caughtAt = metres(10);
  trailLost.lose(band, caughtAt);
  caughtAt.z = 0;
  assert.deepEqual(trailLost.placeOf(band.id), metres(10), 'its own copy of the place: the chase\'s record can change under it');
  trailLost.step(1, 1);
  assert.equal(trailLost.placeOf(band.id).z / NATIVE_PER_M, 10 + BAND_CHASE_MPS, 'a second at x1: the chase\'s pace');
  trailLost.step(0.5, 10);
  assert.equal(trailLost.placeOf(band.id).z / NATIVE_PER_M, 10 + BAND_CHASE_MPS * 6, 'half a second at x10: five seconds of walking');
  wanderPlace = metres(10 + BAND_CHASE_MPS * 6 + BAND_REJOIN_M + 1);
  trailLost.step(0.1, 1);
  assert.notEqual(trailLost.placeOf(band.id), null, 'its wander moved on: still walking');
  trailLost.step(0.5, 1);
  assert.equal(trailLost.placeOf(band.id), null, `within ${BAND_REJOIN_M} m of its wander: on it again`);
});

test('a band that lost the trail may not notice the traveller till they have been out of its sight; then it notices as any band', () => {
  const trailLost = createBandTrailLost({ wanderPlaceOf: () => metres(0) });
  assert.equal(trailLost.mayNotice(band.id, 10, 320), true, 'a band nobody slipped past may notice');
  trailLost.lose(band, metres(10));
  assert.equal(trailLost.mayNotice(band.id, 10, 320), false, 'beside it');
  assert.equal(trailLost.mayNotice(band.id, 320, 320), false, 'at the edge of its sight');
  assert.equal(trailLost.mayNotice(band.id, 321, 320), false, 'past its sight: nothing to notice this frame');
  assert.equal(trailLost.mayNotice(band.id, 200, 320), true, 'back within it: it may notice again');
});

test('a host\'s lives and loads clear what it keeps: prune keeps the bands it answers for, clear forgets every band', () => {
  const trailLost = createBandTrailLost({ wanderPlaceOf: () => metres(0) });
  const other = { id: 'b3.4.10' };
  trailLost.lose(band, metres(50));
  trailLost.lose(other, metres(50));
  trailLost.prune((id) => id === other.id);
  assert.deepEqual([trailLost.placeOf(band.id), trailLost.mayNotice(band.id, 10, 320)], [null, true], 'the pruned band is forgotten');
  assert.deepEqual([trailLost.placeOf(other.id), trailLost.mayNotice(other.id, 10, 320)], [metres(50), false], 'the kept one is not');
  trailLost.clear();
  assert.deepEqual([trailLost.placeOf(other.id), trailLost.mayNotice(other.id, 10, 320)], [null, true], 'cleared');
});
