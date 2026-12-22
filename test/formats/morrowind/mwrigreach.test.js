// @ts-check
// How far a rig can reach, off its bones' lengths (src/formats/morrowind/mwRigReach.js), and the longest value a key group
// can give (mwKeys.js longestSample): both are limits, so what is tested is that nothing sampled ever passes them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KEY_TYPE } from '../../../src/formats/morrowind/mwNifFile.js';
import { longestSample, sampleKeyGroup } from '../../../src/formats/morrowind/mwKeys.js';
import { sampleTrack } from '../../../src/formats/morrowind/mwAnim.js';
import { GRAPH_ROOT, poseSkeleton, skeletonSpaceMatrices, skinBatch } from '../../../src/formats/morrowind/mwSkin.js';
import { placeAtBone } from '../../../src/formats/morrowind/mwFirstPerson.js';
import { rigReachBound } from '../../../src/formats/morrowind/mwRigReach.js';

const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];
/** What a limit may fall short by and still be one: single-precision vertices against double-precision sums. */
const ROUNDING = 1e-3;

/** A repeatable stream of numbers in 0..1. @param {number} seed */
function randomStream(seed) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

/** The longest value sampled across a group's whole span. @param {any} group @param {number} dim */
function longestSampled(group, dim) {
  let longest = 0;
  for (let step = 0; step <= 400; step++) {
    const value = sampleKeyGroup(group, dim, (step / 400) * group.keys.at(-1).time);
    longest = Math.max(longest, dim === 1 ? Math.abs(value) : Math.hypot(...value));
  }
  return longest;
}

test('a key group\'s longest value: no time between its keys gives a longer one, whichever way it is interpolated', () => {
  const random = randomStream(7);
  const vector = (size) => [0, 1, 2].map(() => (random() - 0.5) * size);
  for (let round = 0; round < 40; round++) {
    for (const type of [KEY_TYPE.linear, KEY_TYPE.quadratic, KEY_TYPE.tbc, KEY_TYPE.constant]) {
      const keys = [0, 1, 2.5, 3].map((time) => ({ time, value: vector(20), inTan: vector(60), outTan: vector(60), tbc: vector(2) }));
      const group = { type, keys };
      assert.ok(longestSample(group, 3) >= longestSampled(group, 3) - 1e-9, `type ${type}, round ${round}`);
    }
  }
});

test('a key group\'s longest value: a curve that overshoots its keys is measured past them, straight keys at them', () => {
  const still = [0, 0, 0];
  const overshoot = { type: KEY_TYPE.quadratic, keys: [
    { time: 0, value: [10, 0, 0], inTan: still, outTan: [60, 0, 0] },
    { time: 1, value: [10, 0, 0], inTan: [-60, 0, 0], outTan: still },
  ] };
  assert.ok(longestSampled(overshoot, 3) > 20, 'the fixture does overshoot');
  assert.ok(longestSample(overshoot, 3) >= longestSampled(overshoot, 3));
  const straight = { type: KEY_TYPE.linear, keys: [{ time: 0, value: [3, 4, 0] }, { time: 1, value: [0, 0, 2] }] };
  assert.equal(longestSample(straight, 3), 5);
  assert.equal(longestSample({ type: KEY_TYPE.linear, keys: [{ time: 0, value: -2 }, { time: 1, value: 1 }] }, 1), 2, 'a number by its size');
  assert.equal(longestSample({ type: KEY_TYPE.linear, keys: [] }, 3), 0);
  assert.equal(longestSample(null, 3), 0);
});

/** A chain of bones under a root, with a camera off the second, every bone turned, moved and scaled by its keys. */
function randomRig(seed) {
  const random = randomStream(seed);
  const spread = (size) => (random() - 0.5) * size;
  const rest = () => ({ rotation: Float32Array.from(IDENTITY), translation: [spread(8), spread(8), spread(8)], scale: 1 });
  const nodes = new Map([[0, { name: 'Root', parent: -1, rest: rest() }], [1, { name: 'Spine', parent: 0, rest: rest() }],
    [2, { name: 'Arm', parent: 1, rest: rest() }], [3, { name: 'Hand', parent: 2, rest: rest() }], [4, { name: 'Camera', parent: 1, rest: rest() }]]);
  const turn = () => { const q = [spread(2), spread(2), spread(2), spread(2)]; const length = Math.hypot(...q); return q.map((part) => part / length); };
  const times = [0, 1, 2, 3];
  const tracks = new Map(['root', 'spine', 'arm', 'hand', 'camera'].map((name) => [name, {
    rotationType: KEY_TYPE.linear,
    rotationKeys: times.map((time) => ({ time, value: turn() })),
    translations: { type: KEY_TYPE.quadratic, keys: times.map((time) => ({ time, value: [spread(20), spread(20), spread(20)], inTan: [spread(30), spread(30), spread(30)], outTan: [spread(30), spread(30), spread(30)] })) },
    scales: { type: KEY_TYPE.linear, keys: name === 'arm' ? times.map((time) => ({ time, value: 1 + random() })) : [] },
  }]));
  const vertices = (count) => Float32Array.from({ length: count * 3 }, () => spread(12));
  const invBind = () => ({ a: IDENTITY, t: [spread(6), spread(6), spread(6)] });
  const count = 12;
  const everyVertex = Array.from({ length: count }, (_, index) => index);
  const skinned = { kind: 'skinned', batch: {
    positions: vertices(count),
    skin: {
      transform: { rotation: IDENTITY, translation: [spread(4), 0, 0], scale: 1.2 },
      shapeTransform: { rotation: IDENTITY, translation: [0, spread(4), 0], scale: 1 },
      skeletonRoot: GRAPH_ROOT, rootBone: GRAPH_ROOT,
      // weights that sum past one, and a bone the skeleton has not got
      bones: [{ ref: 2, invBind: invBind(), indices: everyVertex, weights: everyVertex.map(() => 0.7) },
        { ref: 3, invBind: invBind(), indices: everyVertex, weights: everyVertex.map(() => 0.5) },
        { ref: null, invBind: invBind(), indices: [0], weights: [0.3] }],
    },
  } };
  const rigid = { kind: 'rigid', attachRef: 3, source: vertices(count), boneOffset: [spread(10), 0, 0], mirrored: true };
  return { assembly: { skeleton: { nodes, byName: new Map() }, pieces: [skinned, rigid] }, tracks, cameraRef: 4 };
}

/** The farthest vertex from the live camera over a rig's whole clip. */
function farthestPosed({ assembly: { skeleton, pieces }, tracks, cameraRef }) {
  let farthest = 0;
  for (let time = 0; time <= 3; time += 0.05) {
    const pose = poseSkeleton(skeleton, tracks, sampleTrack, time, {});
    const mats = skeletonSpaceMatrices(skeleton, pose, GRAPH_ROOT);
    const eye = mats.get(cameraRef).t;
    for (const piece of pieces) {
      const positions = new Float32Array((piece.source ?? piece.batch.positions).length);
      if (piece.kind === 'skinned') skinBatch(piece.batch, skeleton, pose, mats, positions, null);
      else placeAtBone(piece.source, mats.get(piece.attachRef), piece.mirrored, positions, piece.boneOffset);
      for (let i = 0; i < positions.length; i += 3) {
        farthest = Math.max(farthest, Math.hypot(positions[i] - eye[0], positions[i + 1] - eye[1], positions[i + 2] - eye[2]));
      }
    }
  }
  return farthest;
}

test('a rig\'s reach: no vertex of any pose passes it - bones turned, moved on curves and scaled, skins and fixed parts alike', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const rig = randomRig(seed);
    const bound = rigReachBound(rig.assembly, [rig.tracks], rig.cameraRef);
    const farthest = farthestPosed(rig);
    assert.ok(bound >= farthest - ROUNDING, `seed ${seed}: ${farthest} passes ${bound}`);
    assert.ok(Number.isFinite(bound));
  }
});

test('a rig\'s reach: straight bones are met exactly, and every source\'s clips count, not the first\'s alone', () => {
  const rest = (translation) => ({ rotation: IDENTITY, translation, scale: 1 });
  const nodes = new Map([[0, { name: 'Root', parent: -1, rest: rest([0, 0, 0]) }], [1, { name: 'Camera', parent: 0, rest: rest([-2, 0, 0]) }], [2, { name: 'Hand', parent: 0, rest: rest([10, 0, 0]) }]]);
  const pieces = [{ kind: 'rigid', attachRef: 2, source: Float32Array.of(5, 0, 0), boneOffset: null }];
  const assembly = { skeleton: { nodes }, pieces };
  assert.equal(rigReachBound(assembly, [new Map()], 1), 17, 'the hand\'s ten, the blade\'s five and the eye\'s two');
  const moved = (x) => new Map([['hand', { translations: { type: KEY_TYPE.linear, keys: [{ time: 0, value: [x, 0, 0] }] }, scales: { type: KEY_TYPE.linear, keys: [] } }]]);
  assert.equal(rigReachBound(assembly, [moved(4), moved(30)], 1), 37);
});
