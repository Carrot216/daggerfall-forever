// @ts-check
// The town warm-up's worker: the town packs read and the climate map dilated while the front door shows, so the page
// pays neither as one long task (townWarmClient.js posts the jobs; townWarmJobs.js holds them). The handlers are
// exported for the tests, which serve them in-process; they are served here only inside a worker.
import { serveJobs, movedAnswer } from '../../systems/threads/jobServer.js';
import { readTownPack, dilatedClimate } from './townWarmJobs.js';

/** The worker's jobs by kind: the dilated map is moved to the page, not copied. */
export const TOWN_WARM_JOBS = Object.freeze({
  pack: (/** @type {{ href: string }} */ input) => readTownPack(input),
  dilate: (/** @type {{ climate: Uint8Array }} */ input) => {
    const answer = dilatedClimate(input);
    return movedAnswer(answer, [answer.buffer.buffer]);
  },
});

const scope = /** @type {any} */ (globalThis);
if (typeof scope.WorkerGlobalScope !== 'undefined' && scope instanceof scope.WorkerGlobalScope)
  serveJobs({ jobs: TOWN_WARM_JOBS });
