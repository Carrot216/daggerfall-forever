// @ts-check
// The colosseum's seal (arenaModel.js sealArenaSeams) cuts its T-junctions and settles its overlaps: a fifth of a second
// in node, more than a second of a slow machine's launch, and the same answer every launch for the same mesh. The mesh
// is built from the bundle's binary and the player's own classic models, so the sealed mesh is kept in one derived-store
// record (typed arrays intact, about 0.7 MB). The key holds the seal's pin and a hash over every byte of the mesh it
// sealed, so a changed mesh or a changed seal never reads an old record.

import { sealArenaSeamsSliced } from './arenaModel.js';
import {
  fnv1a,
  textStamp,
  derivedValueStore,
  keepAnswer,
  firstVisitPin,
} from '../../systems/firstVisit/firstVisitStore.js';

/** The cache's scope: one sealed mesh, the last written. */
export const ARENA_SEAL_SCOPE = 'fv-arena-seal:';

/** A mesh's arrays, in the order its stamp reads them. */
const MESH_ARRAYS = Object.freeze(['positions', 'normals', 'uvs', 'indices']);

/** @typedef {{ positions: Float32Array, normals: Float32Array, uvs: Float32Array, indices: Uint32Array, subMeshes: any[] }} Mesh */

/**
 * A stamp over every byte of a mesh: its arrays, their lengths and its submeshes. The colosseum's mesh is put together
 * from several files, so a sample of its bytes could miss a change in one of them.
 * @param {Mesh} mesh
 */
export function meshStamp(mesh) {
  let hash = fnv1a(new Uint8Array(0));
  for (const name of MESH_ARRAYS) {
    const array = mesh[name];
    hash = fnv1a(new Uint8Array(array.buffer, array.byteOffset, array.byteLength), hash);
  }
  const lengths = MESH_ARRAYS.map((name) => mesh[name].length);
  return `${hash.toString(36)}.${textStamp(JSON.stringify(mesh.subMeshes), ...lengths)}`;
}

/** The key of a mesh's sealed record: the seal's pin and the mesh's stamp. @param {Mesh} mesh */
export const arenaSealKey = (mesh) => `${ARENA_SEAL_SCOPE}${firstVisitPin('arenaSeal')}:${meshStamp(mesh)}`;

/**
 * Whether a value read back is a sealed mesh as the seal answers it: one corner an index, each corner its position,
 * normal and uv, and every submesh inside the corners.
 * @param {any} value
 */
export function isSealedMesh(value) {
  if (!value || typeof value !== 'object') return false;
  const { positions, normals, uvs, indices, subMeshes, doors, stats } = value;
  if (!(positions instanceof Float32Array) || !(normals instanceof Float32Array) || !(uvs instanceof Float32Array))
    return false;
  if (!(indices instanceof Uint32Array) || !Array.isArray(subMeshes) || !Array.isArray(doors)) return false;
  if (!stats || typeof stats !== 'object') return false;
  const corners = indices.length;
  if (positions.length !== corners * 3 || normals.length !== corners * 3 || uvs.length !== corners * 2) return false;
  return subMeshes.every(
    (subMesh) =>
      Number.isInteger(subMesh?.startIndex) &&
      Number.isInteger(subMesh?.primitiveCount) &&
      subMesh.startIndex >= 0 &&
      subMesh.startIndex + subMesh.primitiveCount * 3 <= corners,
  );
}

/** The record a sealed mesh is kept as: its own copies of the small parts the drawn model goes on sharing, since the
 *  write lands after the caller has the answer. @param {any} sealed */
function sealedRecord(sealed) {
  return {
    ...sealed,
    subMeshes: sealed.subMeshes.map((subMesh) => ({ ...subMesh })),
    doors: [],
    stats: { ...sealed.stats },
  };
}

/**
 * The colosseum's sealed mesh: read back from `store` when it was kept over this mesh and this seal, else sealed a
 * breath at a time (sealArenaSeamsSliced) and kept. The write is not awaited: a store that is slow or refuses it must
 * not hold the colosseum back. With no store (node), the seal alone.
 * @param {Mesh} mesh the colosseum as built (arenaModel.js buildArenaModel)
 * @param {() => Promise<void>} breathe the build's breather
 * @param {ReturnType<typeof derivedValueStore>} [store]
 */
export async function keptArenaSeal(mesh, breathe, store = derivedValueStore()) {
  if (!store) return sealArenaSeamsSliced(mesh, breathe);
  const key = arenaSealKey(mesh);
  const kept = await store.get(key);
  if (isSealedMesh(kept)) return kept;
  const sealed = await sealArenaSeamsSliced(mesh, breathe);
  keepAnswer(store, key, sealedRecord(sealed), ARENA_SEAL_SCOPE).catch(() => {});
  return sealed;
}
