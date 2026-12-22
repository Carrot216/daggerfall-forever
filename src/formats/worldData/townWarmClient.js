// @ts-check
// The town warm-up's worker client: the town packs read and the climate map dilated on a worker
// (townWarmWorker.js), or on the page's thread when no worker can take them (the shared job client's fallback,
// `?townwarmthread=off`). The jobs themselves are townWarmJobs.js.
import { createJobClient } from '../../systems/threads/jobClient.js';
import { readTownPack, dilatedClimate } from './townWarmJobs.js';

/** The page's thread runs the same job when no worker takes it. */
const runHere = (/** @type {string} */ kind, /** @type {any} */ input) => {
  if (kind === 'pack') return readTownPack(input);
  if (kind === 'dilate') return dilatedClimate(input);
  throw new Error(`no town warm-up job ${kind}`);
};

/**
 * A client for the town warm-up's jobs: `run('pack', { href })` answers a town pack's JSON, and
 * `run('dilate', { climate })` the dilated climate map with its count.
 * @param {{ search?: string, makeWorker?: () => any }} [options] the tests' query and worker stand-in
 */
export function createTownWarmClient({ search, makeWorker = makeTownWarmWorker } = {}) {
  return createJobClient({ name: 'townwarm', makeWorker, runHere, search });
}

/** A new worker, or null where the page has none. */
function makeTownWarmWorker() {
  if (typeof globalThis.Worker !== 'function') return null;
  return new Worker(new URL('./townWarmWorker.js', import.meta.url), { type: 'module' });
}
