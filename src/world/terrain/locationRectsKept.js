// @ts-check
// The boot works out SetLocationTiles' rect and outline for every coastal town (deepWatersClient.js) and the outline
// basis of every Eltheric isle's template (etherWatersBake.js etherPlaceRects): seconds on a slow machine, the same
// answer at every launch. Both are kept in one derived-store record, keyed on the code's pin, BLOCKS.BSA's stamp and what
// the door serves blocks by. A town's rect is kept under the text of what it reads of the town (terrainTiles.js
// locationRectText), the isles' answer under a stamp of every template's text. A pinned town, a capital and a set block
// variant are worked out each time, never kept.

import { bytesStamp, textStamp, derivedValueStore, keepAnswer, firstVisitPin } from '../../systems/firstVisit/firstVisitStore.js';
import { anyBlockVariant } from '../../systems/worldDataVariants.js';
import { etherPlaceRects } from '../etherWatersBake.js';
import { setLocationRectKeeper, WORLD_MAP_TILE_DIM } from './terrainTiles.js';

/** The cache's scope: one record, the last written. */
export const LOCATION_RECTS_SCOPE = 'fv-rects:';
/** How long after the last addition the record is written: the boot's two walks run moments apart. */
const SAVE_AFTER_MS = 2000;
/** The isles' template lists, in the order their text is stamped. */
const TEMPLATE_LISTS = /** @type {const} */ (['towns', 'havens', 'ruins']);

/** @typedef {{ x0: number, y0: number, width: number, height: number, codes: Uint8Array }} KeptOutline the outline's
 *  codes over the box that holds every tile it marks */
/** @typedef {{ bounds: number[], outline: KeptOutline | null }} KeptRect [xMin, xMax, yMin, yMax] and the outline */
/** @typedef {{ stamp: string, answer: any }} KeptIsles etherPlaceRects' answer and the stamp of its templates */

/** @type {{ key: string, rects: Map<string, KeptRect>, isles: KeptIsles | null, store: any, timer: any } | null} */
let kept = null;

/**
 * The record's key for these inputs, or null with no archive to stamp.
 * @param {Uint8Array | null} blocksBytes @param {string} serving worldDataBlocksServing's text
 */
export function locationRectsKey(blocksBytes, serving) {
  const stamp = bytesStamp(blocksBytes);
  return stamp ? `${LOCATION_RECTS_SCOPE}${firstVisitPin('locationRects')}:${stamp}:${textStamp(serving)}` : null;
}

const isOutline = (/** @type {any} */ outline) =>
  outline !== null &&
  typeof outline === 'object' &&
  [outline.x0, outline.y0, outline.width, outline.height].every(Number.isInteger) &&
  outline.codes instanceof Uint8Array &&
  outline.codes.length === outline.width * outline.height;
const isKeptRect = (/** @type {any} */ rect) =>
  Array.isArray(rect?.bounds) &&
  rect.bounds.length === 4 &&
  rect.bounds.every((/** @type {any} */ bound) => typeof bound === 'number') &&
  (rect.outline === null || isOutline(rect.outline));
const isKeptIsles = (/** @type {any} */ isles) =>
  isles === null ||
  (typeof isles?.stamp === 'string' &&
    [...TEMPLATE_LISTS, 'bases'].every((list) => Array.isArray(isles.answer?.[list])));
const isRecord = (/** @type {any} */ value) =>
  value?.rects instanceof Map && [...value.rects.values()].every(isKeptRect) && isKeptIsles(value.isles ?? null);

/**
 * Fetch the kept record for the blocks as the door now serves them, and install the keeper. Answers whether a record
 * was found.
 * @param {{ blocksBytes: Uint8Array | null, serving: string, store?: any }} options
 */
export async function prefetchLocationRects({ blocksBytes, serving, store = derivedValueStore() }) {
  setLocationRectKeeper(keptLocationRect);
  const key = locationRectsKey(blocksBytes, serving);
  if (!key) {
    kept = null;
    return false;
  }
  if (kept?.key === key) return kept.rects.size > 0 || kept.isles !== null;
  const hit = store ? await store.get(key) : null;
  // the record this one replaces must not save later: its sweep would delete this key
  if (kept?.timer) clearTimeout(kept.timer);
  const found = isRecord(hit);
  kept = { key, rects: found ? hit.rects : new Map(), isles: found ? (hit.isles ?? null) : null, store, timer: null };
  return found;
}

/** A rect as kept: its bounds, and its outline over the box of the tiles it marks. @param {any} rect @returns {KeptRect} */
export function packRect(rect) {
  const bounds = [rect.xMin, rect.xMax, rect.yMin, rect.yMax];
  const shape = rect.shape;
  if (!shape) return { bounds, outline: null };
  let xLow = WORLD_MAP_TILE_DIM;
  let yLow = WORLD_MAP_TILE_DIM;
  let xHigh = -1;
  let yHigh = -1;
  for (let y = 0; y < WORLD_MAP_TILE_DIM; y++) {
    for (let x = 0; x < WORLD_MAP_TILE_DIM; x++) {
      if (!shape[x + y * WORLD_MAP_TILE_DIM]) continue;
      xLow = Math.min(xLow, x);
      xHigh = Math.max(xHigh, x);
      yLow = Math.min(yLow, y);
      yHigh = Math.max(yHigh, y);
    }
  }
  if (xHigh < 0) return { bounds, outline: { x0: 0, y0: 0, width: 0, height: 0, codes: new Uint8Array(0) } };
  const width = xHigh - xLow + 1;
  const height = yHigh - yLow + 1;
  const codes = new Uint8Array(width * height);
  for (let row = 0; row < height; row++) {
    const start = xLow + (yLow + row) * WORLD_MAP_TILE_DIM;
    codes.set(shape.subarray(start, start + width), row * width);
  }
  return { bounds, outline: { x0: xLow, y0: yLow, width, height, codes } };
}

/** The rect setLocationTiles answered, made again from its kept form: a new outline each time, as each read made one.
 *  The outline carries no basis: the deep waters' readers ask for none. @param {KeptRect} keptRect */
export function unpackRect(keptRect) {
  const [xMin, xMax, yMin, yMax] = keptRect.bounds;
  const outline = keptRect.outline;
  if (!outline) return { xMin, xMax, yMin, yMax };
  const shape = new Uint8Array(WORLD_MAP_TILE_DIM * WORLD_MAP_TILE_DIM);
  for (let row = 0; row < outline.height; row++)
    shape.set(
      outline.codes.subarray(row * outline.width, (row + 1) * outline.width),
      outline.x0 + (outline.y0 + row) * WORLD_MAP_TILE_DIM,
    );
  return { xMin, xMax, yMin, yMax, shape };
}

/**
 * A town's rect as the rect reader reads it (terrainTiles.js locationRectReader): the kept one, or `read()`'s, kept.
 * @param {() => string | null} textOf what the rect reads of the town (locationRectText), asked only when a record is held
 * @param {() => any} read
 */
export function keptLocationRect(textOf, read) {
  if (!kept || anyBlockVariant()) return read();
  const text = textOf();
  if (text === null) return read();
  const hit = kept.rects.get(text);
  if (hit) return unpackRect(hit);
  const rect = read();
  kept.rects.set(text, packRect(rect));
  scheduleSave();
  return rect;
}

/**
 * The isles' rects (etherWatersBake.js etherPlaceRects) for `templates` through `rectOf`: the kept answer while every
 * template reads as it did, else worked out and kept. A walk that reads a template past the kept answers (a pin) is
 * worked out each time.
 * @param {{ towns?: any[], havens?: any[], ruins?: any[] } | null} templates
 * @param {any} rectOf a locationRectReader
 */
export function keptEtherPlaceRects(templates, rectOf) {
  const every = TEMPLATE_LISTS.flatMap((list) => templates?.[list] ?? []);
  if (!kept || anyBlockVariant() || !rectOf.textOf || every.some((template) => rectOf.readsOwn(template)))
    return etherPlaceRects(templates, rectOf);
  const texts = TEMPLATE_LISTS.map((list) => (templates?.[list] ?? []).map((template) => rectOf.textOf(template)));
  if (texts.some((list) => list.includes(null))) return etherPlaceRects(templates, rectOf);
  const text = texts.map((list) => list.join(';')).join('|');
  const stamp = `${text.length.toString(36)}.${textStamp(text)}`;
  if (kept.isles?.stamp === stamp) return kept.isles.answer;
  const answer = etherPlaceRects(templates, rectOf);
  kept.isles = { stamp, answer };
  scheduleSave();
  return answer;
}

/** The record written back once the walks have run. */
function scheduleSave() {
  const current = kept;
  if (!current?.store || current.timer) return;
  current.timer = setTimeout(() => {
    current.timer = null;
    keepAnswer(current.store, current.key, recordOf(current), LOCATION_RECTS_SCOPE);
  }, SAVE_AFTER_MS);
}

/** What is stored of the held record. @param {NonNullable<typeof kept>} held */
const recordOf = (held) => ({ rects: held.rects, isles: held.isles });

/** Tests: write what was added now, and answer when it is stored. */
export async function _flushLocationRects() {
  const current = kept;
  if (!current?.store) return;
  if (current.timer) {
    clearTimeout(current.timer);
    current.timer = null;
  }
  await keepAnswer(current.store, current.key, recordOf(current), LOCATION_RECTS_SCOPE);
}

/** Tests: forget the fetched record and take the keeper out of the reader. */
export function _resetLocationRects() {
  if (kept?.timer) clearTimeout(kept.timer);
  kept = null;
  setLocationRectKeeper(null);
}
