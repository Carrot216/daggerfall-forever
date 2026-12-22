// @ts-check
// The town warm-up's two jobs for a worker (townWarmWorker.js), and for the page's thread when no worker takes them:
// a town pack read from its URL, and the climate map's coastal dilation. Each is the boot's own step on the same
// input, so the answer is the same on either thread. Pure modules only: a worker has no DOM.
import { readPackText } from './worldDataPack.js';
import { dilateCoastalClimate } from '../../world/terrain/terrainHelper.js';

/** How many passes the boot's coastal dilation makes over the climate map (StreamingWorld.ReadyCheck's two). */
export const CLIMATE_DILATION_PASSES = 2;

/**
 * A town pack's JSON, fetched and inflated as the boot's loader reads it (scenes/modWorldData.js).
 * @param {{ href: string }} input the pack's absolute URL: a worker resolves a relative one against its own script
 * @param {(href: string) => Promise<Uint8Array>} [fetchPackBytes] the tests' stand-in for the network
 * @returns {Promise<any>}
 */
export async function readTownPack({ href }, fetchPackBytes = fetchBytesOf) {
  return JSON.parse(await readPackText(await fetchPackBytes(href)));
}

/** @param {string} href */
async function fetchBytesOf(href) {
  const response = await fetch(href);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}

/**
 * The climate map dilated as the boot dilates it (terrainHelper.js dilateCoastalClimate). The input is read, never
 * written: each pass makes a new map.
 * @param {{ climate: Uint8Array }} input the climate map as CLIMATE.PAK decodes
 * @returns {{ buffer: Uint8Array, changed: number }} the dilated map, and how many ocean pixels took a land climate
 */
export function dilatedClimate({ climate }) {
  const climatePak = { buffer: climate };
  const changed = dilateCoastalClimate({ climatePak }, CLIMATE_DILATION_PASSES);
  return { buffer: climatePak.buffer, changed };
}
