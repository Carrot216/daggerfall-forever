// @ts-check

// The order the stream builds the grid's map pixels in. Every pixel of the grid is built, one at a time on the page's
// thread, so the order decides what the player sees first. The ground round the player comes first in every direction,
// so the player stands on built land and a turn never meets a hole close by; then the pixels in view, nearest first;
// then the rest, nearest first. Once the grid stands the picture is the same: only the order of arrival changes.
// Departs from StreamingWorld.UpdateTerrains, which builds the player's terrain first and the rest in its terrain
// array's order: our grid is wider and each pixel dearer to build, so what the player faces is worth building first.

import { pageParam } from '../systems/pageQuery.js';
import { horizontalHalfView } from '../player/cameraView.js';

/** Where the player looks from, in map pixels (x east, y south, as the map's own): the pixel stood on, the eye's place
 *  with its fraction within it, the unit way it faces, and half the view's width with the margin taken in, in radians.
 *  @typedef {{ currentX: number, currentY: number, eyeX: number, eyeY: number, facingX: number, facingY: number, halfWidth: number }} StreamView */

/** The ring round the player's pixel built before any other, whatever the view: the pixel underfoot and its eight
 *  neighbours. A ring is the Chebyshev distance in map pixels, as the streamed grid counts it. */
export const STREAM_NEAR_RING = 1;

/** How far past the edge of the view a pixel still counts as in view: what a small turn brings on screen. */
export const STREAM_VIEW_MARGIN_RAD = (15 * Math.PI) / 180;

/** The three tiers of the order, built in this order. */
const TIER_NEAR = 0;
const TIER_IN_VIEW = 1;
const TIER_OUT_OF_VIEW = 2;

/** A map pixel's bounding circle, in map pixels: half the diagonal of the unit square. */
const PIXEL_RADIUS = Math.SQRT1_2;

/** The farthest ring a key tells apart. A farther entry has left the grid; the pump drops it at the queue's head. */
const MAX_RING = 1023;
/** Room in a key for a ring's squared distances: more than 2 * MAX_RING ** 2, the most a ring of MAX_RING holds. */
const RING_SPAN = 2 ** 21;
/** Room in a key for a tier's rings. */
const TIER_SPAN = (MAX_RING + 1) * RING_SPAN;
/** The order's first key store; it doubles when a queue outgrows it. A grid at the widest land view is 169 pixels. */
const STARTING_KEY_COUNT = 256;

/** Whether any part of map pixel (px, py) lies within the view's width. The pixel is taken as its bounding circle, so
 *  one that grazes the edge counts: a few pixels too many in view cost only a little order, never a hole.
 *  @param {StreamView} view @param {number} px the pixel, east @param {number} py the pixel, south @returns {boolean} */
export function isPixelInView(view, px, py) {
  const toCentreX = px + 0.5 - view.eyeX;
  const toCentreY = py + 0.5 - view.eyeY;
  const distance = Math.hypot(toCentreX, toCentreY);
  if (distance <= PIXEL_RADIUS) return true;
  const cosine = (toCentreX * view.facingX + toCentreY * view.facingY) / distance;
  const angleOffFacing = Math.acos(Math.min(1, Math.max(-1, cosine)));
  return angleOffFacing <= view.halfWidth + Math.asin(PIXEL_RADIUS / distance);
}

/** The tier of pixel (px, py), `ring` steps from the player's pixel. */
function tierOf(view, px, py, ring) {
  if (ring <= STREAM_NEAR_RING) return TIER_NEAR;
  return isPixelInView(view, px, py) ? TIER_IN_VIEW : TIER_OUT_OF_VIEW;
}

/** A pixel's place in the order as one number, lower first: its tier, then its ring, then its squared distance (the
 *  stream's nearest-first order within a tier, streamingWorld.js `nearestFirstFrom`). */
function orderKey(view, px, py) {
  const stepsX = Math.abs(px - view.currentX);
  const stepsY = Math.abs(py - view.currentY);
  const ring = Math.max(stepsX, stepsY);
  const tier = tierOf(view, px, py, ring);
  const keptRing = Math.min(ring, MAX_RING);
  const nearSquared = Math.min(stepsX * stepsX + stepsY * stepsY, RING_SPAN - 1);
  return tier * TIER_SPAN + keptRing * RING_SPAN + nearSquared;
}

/** Sorts the stream's build queue in place, view first: the near ring, then the pixels in view, then the rest, each
 *  nearest first. Entries of the same key keep their order. The queue is nearly sorted between two calls, so the
 *  insertion sort is close to one pass, and nothing is allocated unless the queue outgrows `keys`, its scratch.
 *  @param {Array<{ px: number, py: number }>} queue @param {StreamView} view @param {Float64Array} keys
 *  @returns {Float64Array} `keys`, or a larger store when the queue outgrew it */
export function sortViewFirst(queue, view, keys) {
  const count = queue.length;
  const sortKeys = keys.length >= count ? keys : new Float64Array(Math.max(count, keys.length * 2));
  for (let i = 0; i < count; i++) sortKeys[i] = orderKey(view, queue[i].px, queue[i].py);
  for (let i = 1; i < count; i++) {
    const entry = queue[i];
    const key = sortKeys[i];
    let slot = i;
    while (slot > 0 && sortKeys[slot - 1] > key) {
      queue[slot] = queue[slot - 1];
      sortKeys[slot] = sortKeys[slot - 1];
      slot--;
    }
    queue[slot] = entry;
    sortKeys[slot] = key;
  }
  return sortKeys;
}

/** Whether any of the pixels is near the player or in view: the ground the player sees first. Each list is the
 *  stream's queue or the builds in hand, each pixel `{ px, py }`.
 *  @param {StreamView} view @param {Iterable<{ px: number, py: number }>[]} pixelLists @returns {boolean} */
export function isLandInViewAmong(view, pixelLists) {
  for (const pixels of pixelLists) {
    for (const pixel of pixels) {
      const ring = Math.max(Math.abs(pixel.px - view.currentX), Math.abs(pixel.py - view.currentY));
      if (tierOf(view, pixel.px, pixel.py, ring) !== TIER_OUT_OF_VIEW) return true;
    }
  }
  return false;
}

/** The world host's stream order, read from the camera as it stands when the pump picks its next pixel. Off while the
 *  Overworld's raised eye looks down on the land all round, and under `?viewfirst=off`, the nearest-first order kept to
 *  compare against. `state` is the streamed grid (streamingWorld.js StreamingWorldState); `cam` the camera, facing
 *  scene +z at yaw 0; `terrainSize` a map pixel's side in scene units; `verticalFieldOfView()` in radians;
 *  `worldAspect(width, height)` the world view's width over its height for a canvas of that size.
 *  @param {{ state: { current: { x: number, y: number }, pixelTranslation: (px: number, py: number, out?: number[]) => number[] }, cam: { pos: number[], yaw: number }, terrainSize: number, verticalFieldOfView: () => number, worldAspect: (width: number, height: number) => number, isOverworld: () => boolean }} host
 *  @returns {{ order: (queue: Array<{ px: number, py: number }>, width: number, height: number) => void,
 *    isLandOwed: (queue: Array<{ px: number, py: number }>, building: Iterable<{ px: number, py: number }>, width: number, height: number) => boolean }} */
export function createStreamOrder({ state, cam, terrainSize, verticalFieldOfView, worldAspect, isOverworld }) {
  const isOff = pageParam('viewfirst') === 'off';
  /** @type {StreamView} */
  const view = { currentX: 0, currentY: 0, eyeX: 0, eyeY: 0, facingX: 0, facingY: -1, halfWidth: Math.PI };
  const pixelCorner = [0, 0, 0];
  /** @type {Float64Array} */
  let keys = new Float64Array(STARTING_KEY_COUNT);

  /** The view as the camera stands now, for a canvas `width` by `height`. */
  function readView(width, height) {
    const { x, y } = state.current;
    state.pixelTranslation(x, y, pixelCorner);
    view.currentX = x;
    view.currentY = y;
    // The scene's x runs east as the map's does; its z runs north, against the map's y.
    view.eyeX = x + (cam.pos[0] - pixelCorner[0]) / terrainSize;
    view.eyeY = y + 1 - (cam.pos[2] - pixelCorner[2]) / terrainSize;
    view.facingX = Math.sin(cam.yaw);
    view.facingY = -Math.cos(cam.yaw);
    view.halfWidth = horizontalHalfView(verticalFieldOfView(), worldAspect(width, height)) + STREAM_VIEW_MARGIN_RAD;
  }

  /** Sorts the queue view first for a canvas `width` by `height`. */
  function order(queue, width, height) {
    if (isOff || queue.length < 2 || isOverworld()) return;
    readView(width, height);
    keys = sortViewFirst(queue, view, keys);
  }

  /** Whether ground near the player or in view is queued or in hand (scenes/landFirst.js). False under the Overworld:
   *  the journey's ground has its own slice there (buildBreather.js OW-BUILD). */
  function isLandOwed(queue, building, width, height) {
    if (isOverworld()) return false;
    readView(width, height);
    return isLandInViewAmong(view, [building, queue]);
  }

  return { order, isLandOwed };
}
