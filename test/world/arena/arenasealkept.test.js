// @ts-check
// The colosseum's sealed mesh is kept across launches: a launch with the record reads it back and does not seal, and
// the mesh it reads is the seal's own, byte for byte; a changed mesh is sealed afresh under a key of its own; a record
// that does not read as a sealed mesh is never used; and the record is the store's own copy.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildArenaModel, sealArenaSeams } from '../../../src/world/arena/arenaModel.js';
import {
  keptArenaSeal,
  arenaSealKey,
  meshStamp,
  isSealedMesh,
  ARENA_SEAL_SCOPE,
} from '../../../src/world/arena/arenaSealKept.js';
import { arenaDrawnModel, arenaDrawnModelSliced } from '../../../src/world/arena/arenaCity.js';
import { firstVisitPin } from '../../../src/systems/firstVisit/firstVisitStore.js';
import { storeOf, keysOf } from '../../derivedStoreFake.mjs';
import ARENA_MODEL_INDEX from '../../../vendor/daggerfall-arena/Models/864102.json' with { type: 'json' };

const ARENA_MODEL_BIN = new Uint8Array(
  readFileSync(new URL('../../../vendor/daggerfall-arena/Models/864102.bin', import.meta.url)),
);
/** The colosseum as built with no ARCH3D: the bundle's half, as every headless test builds it. */
const builtColosseum = () => buildArenaModel(ARENA_MODEL_INDEX, ARENA_MODEL_BIN, () => null);
/** The colosseum sealed in one piece, the answer every kept read must give. */
const sealedColosseum = sealArenaSeams(builtColosseum());
const MESH_ARRAYS = ['positions', 'normals', 'uvs', 'indices'];

/** A breather that counts its breaths: a launch that seals breathes hundreds of times, one that reads none. */
function countingBreather() {
  const breather = {
    breaths: 0,
    breathe: async () => {
      breather.breaths++;
    },
  };
  return breather;
}
/** The bytes of a typed array. @param {ArrayBufferView} array */
const bytesOf = (array) => Buffer.from(array.buffer, array.byteOffset, array.byteLength);
/** Asserts two meshes hold the same bytes in every array, the same submeshes and the same stats. */
function assertSameMesh(actual, expected, label) {
  for (const name of MESH_ARRAYS) assert.ok(bytesOf(actual[name]).equals(bytesOf(expected[name])), `${label}: ${name}`);
  assert.deepEqual(actual.subMeshes, expected.subMeshes, `${label}: submeshes`);
  assert.deepEqual(actual.stats, expected.stats, `${label}: stats`);
}
/** The keeper does not await its write: this lets a write and its sweep land. */
const writesLand = () => new Promise((resolve) => setImmediate(resolve));
/** A store that copies a value only a moment after it is handed it, as the player's store does. */
function lateCopyStore() {
  const store = storeOf();
  const copyNow = store.set;
  store.set = async (key, value) => {
    await writesLand();
    return copyNow(key, value);
  };
  return store;
}

test('a launch with the sealed mesh kept reads it back without sealing, and it is the seal\'s own mesh', async () => {
  const store = storeOf();
  const firstLaunch = countingBreather();
  const sealed = await keptArenaSeal(builtColosseum(), firstLaunch.breathe, store);
  assert.ok(firstLaunch.breaths > 100, `the first launch seals, a breath at a time: ${firstLaunch.breaths}`);
  assertSameMesh(sealed, sealedColosseum, 'the first launch');
  await writesLand();
  assert.deepEqual(keysOf(store, ARENA_SEAL_SCOPE), [arenaSealKey(builtColosseum())], 'one record, under the mesh\'s key');
  assert.ok(arenaSealKey(builtColosseum()).includes(firstVisitPin('arenaSeal')), 'the key holds the seal\'s pin');

  const nextLaunch = countingBreather();
  const kept = await keptArenaSeal(builtColosseum(), nextLaunch.breathe, store);
  assert.equal(nextLaunch.breaths, 0, 'the next launch does not seal');
  assertSameMesh(kept, sealedColosseum, 'the next launch');
});

test('a mesh changed in any array or submesh has a key of its own, is sealed afresh, and sweeps the old record', async () => {
  const mesh = builtColosseum();
  const stamp = meshStamp(mesh);
  for (const name of MESH_ARRAYS) {
    const changed = builtColosseum();
    changed[name][7] += 1;
    assert.notEqual(meshStamp(changed), stamp, `a changed ${name} changes the stamp`);
  }
  const moreSubMeshes = { ...mesh, subMeshes: [...mesh.subMeshes, { ...mesh.subMeshes[0] }] };
  assert.notEqual(meshStamp(moreSubMeshes), stamp, 'a changed submesh list changes the stamp');

  const store = storeOf();
  await keptArenaSeal(mesh, countingBreather().breathe, store);
  await writesLand();
  const moved = builtColosseum();
  moved.positions[0] += 0.5;
  const launch = countingBreather();
  const sealed = await keptArenaSeal(moved, launch.breathe, store);
  assert.ok(launch.breaths > 100, 'a changed mesh is sealed afresh');
  assertSameMesh(sealed, sealArenaSeams(moved), 'the changed mesh');
  await writesLand();
  assert.deepEqual(keysOf(store, ARENA_SEAL_SCOPE), [arenaSealKey(moved)], 'its record alone is left');
});

test('a record that does not read as a sealed mesh is never used', async () => {
  assert.ok(isSealedMesh(sealedColosseum), 'the seal\'s own answer reads as one');
  const broken = {
    'positions cut short': { ...sealedColosseum, positions: sealedColosseum.positions.subarray(9) },
    'normals cut short': { ...sealedColosseum, normals: sealedColosseum.normals.subarray(9) },
    'uvs cut short': { ...sealedColosseum, uvs: sealedColosseum.uvs.subarray(6) },
    'indices as plain numbers': { ...sealedColosseum, indices: [...sealedColosseum.indices] },
    'a submesh past the corners': {
      ...sealedColosseum,
      subMeshes: [{ ...sealedColosseum.subMeshes[0], primitiveCount: sealedColosseum.indices.length }],
    },
    'no stats': { ...sealedColosseum, stats: null },
    'no doors': { ...sealedColosseum, doors: undefined },
  };
  for (const [what, record] of Object.entries(broken)) assert.equal(isSealedMesh(record), false, what);

  const store = storeOf();
  store.m.set(arenaSealKey(builtColosseum()), broken['positions cut short']);
  const launch = countingBreather();
  const sealed = await keptArenaSeal(builtColosseum(), launch.breathe, store);
  assert.ok(launch.breaths > 100, 'a broken record is sealed over');
  assertSameMesh(sealed, sealedColosseum, 'sealed over a broken record');
});

test('the record is the store\'s own copy: what the caller does to its answer never reaches it', async () => {
  const store = lateCopyStore();
  const sealed = await keptArenaSeal(builtColosseum(), countingBreather().breathe, store);
  sealed.subMeshes[0].primitiveCount = 0;
  sealed.stats.cut = -1;
  await writesLand();
  await writesLand();
  const record = store.m.get(arenaSealKey(builtColosseum()));
  assert.deepEqual(record.subMeshes, sealedColosseum.subMeshes, 'its submeshes');
  assert.deepEqual(record.stats, sealedColosseum.stats, 'its stats');
});

test('the colosseum as drawn through the store is arenaDrawnModel\'s, and the next launch reads its seal back', async () => {
  const drawn = arenaDrawnModel(builtColosseum());
  const store = storeOf();
  const firstLaunch = countingBreather();
  const first = await arenaDrawnModelSliced(builtColosseum(), firstLaunch.breathe, store);
  await writesLand();
  const nextLaunch = countingBreather();
  const next = await arenaDrawnModelSliced(builtColosseum(), nextLaunch.breathe, store);
  assert.ok(firstLaunch.breaths > 100, 'the first launch seals');
  assert.equal(nextLaunch.breaths, 0, 'the next reads the seal back');
  for (const [label, model] of [['the first launch', first], ['the next launch', next]]) {
    for (const name of MESH_ARRAYS) assert.ok(bytesOf(model[name]).equals(bytesOf(drawn[name])), `${label}: ${name}`);
    assert.equal(model.colliderOnlyFrom, drawn.colliderOnlyFrom, `${label}: the ramps under the collider`);
  }
});

test('with no store, as in node, the seal alone', async () => {
  const launch = countingBreather();
  const sealed = await keptArenaSeal(builtColosseum(), launch.breathe, null);
  assert.ok(launch.breaths > 100);
  assertSameMesh(sealed, sealedColosseum, 'no store');
});
