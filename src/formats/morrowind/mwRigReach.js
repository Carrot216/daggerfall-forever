// @ts-check
// HOW FAR A RIG CAN REACH, from its bones' lengths alone: no pose is made. A bone's origin is never farther from the rig's
// own than the lengths of the bones before it laid end to end, whatever way its clips turn them, so one walk of the
// skeleton bounds every pose of every clip. The first-person far plane is set from it: that plane has only to lie past the
// arm, since the near plane decides how finely depth is told apart.

import { longestSample } from './mwKeys.js';

/**
 * @typedef {{ distance: number, scale: number }} BoneReach how far a bone's origin can lie from the rig's, and the most
 * its frame can enlarge what hangs on it
 * @typedef {{ rest: { translation: number[], scale: number }, name: string, parent: number }} RigNode
 */

/** Past the skeleton's root: the rig's own origin. @type {BoneReach} */
const RIG_ORIGIN = Object.freeze({ distance: 0, scale: 1 });

/** The longest vertex of a position stream, shifted by `offset`. @param {ArrayLike<number>} positions @param {number[]|null} offset */
function longestVertex(positions, offset) {
  let longestSquared = 0;
  for (let i = 0; i < positions.length; i += 3) {
    const squared = positions[i] ** 2 + positions[i + 1] ** 2 + positions[i + 2] ** 2;
    if (squared > longestSquared) longestSquared = squared;
  }
  return Math.sqrt(longestSquared) + (offset ? Math.hypot(...offset) : 0);
}

/**
 * How far from the rig's origin each bone can lie, over every clip of every source.
 * @param {{ nodes: Map<number, RigNode> }} skeleton
 * @param {Array<Map<string, any>>} trackMaps each animation source's tracks by lowercased bone name
 * @returns {(ref: number) => BoneReach}
 */
function boneReaches(skeleton, trackMaps) {
  /** @type {Map<number, BoneReach>} */
  const reaches = new Map();
  return function reachOf(ref) {
    const node = skeleton.nodes.get(ref);
    if (!node) return RIG_ORIGIN;
    const known = reaches.get(ref);
    if (known) return known;
    const parent = reachOf(node.parent);
    let length = Math.hypot(...node.rest.translation);
    let scale = Math.abs(node.rest.scale);
    for (const tracks of trackMaps) {
      const track = tracks.get(node.name.toLowerCase());
      length = Math.max(length, longestSample(track?.translations, 3));
      scale = Math.max(scale, longestSample(track?.scales, 1));
    }
    const reach = { distance: parent.distance + parent.scale * length, scale: parent.scale * scale };
    reaches.set(ref, reach);
    return reach;
  };
}

/** How far a skinned piece's vertices can lie: each is the blend of its bones', by the weights the file gave them - which
 *  need not sum to one. @param {any} batch @param {(ref: number) => BoneReach} reachOf */
function skinnedReach(batch, reachOf) {
  const { positions, skin } = batch;
  const blended = new Float64Array(positions.length / 3);
  for (const bone of skin.bones) {
    if (bone.ref == null) continue;   // a bone the skeleton has not got moves nothing (mwSkin.js skinBatch)
    const { a, t } = bone.invBind;
    const { distance, scale } = reachOf(bone.ref);
    for (let k = 0; k < bone.indices.length; k++) {
      const vertex = bone.indices[k];
      const x = positions[vertex * 3];
      const y = positions[vertex * 3 + 1];
      const z = positions[vertex * 3 + 2];
      const inBone = Math.hypot(
        a[0] * x + a[1] * y + a[2] * z + t[0],
        a[3] * x + a[4] * y + a[5] * z + t[1],
        a[6] * x + a[7] * y + a[8] * z + t[2],
      );
      blended[vertex] += bone.weights[k] * (distance + scale * inBone);
    }
  }
  let reach = longestVertex(positions, null);   // a vertex no bone moves stays where the file put it
  for (const vertexReach of blended) reach = Math.max(reach, vertexReach);
  // The skin's own transform, then the shape's, after the blend. The assembled skins hang on the whole graph
  // (mwCharacter.js), so skinPost has no chain of bones to cancel between them.
  for (const after of [skin.transform, skin.shapeTransform]) {
    if (after) reach = Math.abs(after.scale) * reach + Math.hypot(...after.translation);
  }
  return reach;
}

/**
 * A distance from its camera that no vertex of a rig passes, in any pose of any clip: never less than the true farthest,
 * and on Morrowind's own rigs three to five times it.
 * @param {{ skeleton: { nodes: Map<number, RigNode> }, pieces: any[] }} assembly
 * @param {Array<Map<string, any>>} trackMaps each animation source's tracks by lowercased bone name
 * @param {number} cameraRef the camera's bone
 * @returns {number} in the rig's units
 */
export function rigReachBound(assembly, trackMaps, cameraRef) {
  const reachOf = boneReaches(assembly.skeleton, trackMaps);
  let farthest = 0;
  for (const piece of assembly.pieces) {
    if (piece.kind === 'skinned') {
      farthest = Math.max(farthest, skinnedReach(piece.batch, reachOf));
      continue;
    }
    const { distance, scale } = reachOf(piece.attachRef);
    farthest = Math.max(farthest, distance + scale * longestVertex(piece.source, piece.boneOffset ?? null));
  }
  return farthest + reachOf(cameraRef).distance;
}
