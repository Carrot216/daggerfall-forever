// @ts-check
// The blood marks' atlas made on a worker while the front door shows (bloodAtlasAhead.js posts the job). The handlers
// are exported for the tests, which serve them in-process; they are served here only inside a worker.
import { serveJobs, movedAnswer } from '../../systems/threads/jobServer.js';
import { buildBloodAtlas } from './bloodArt.js';

/** The worker's jobs by kind: the atlas's pixels are moved to the page, not copied. */
export const BLOOD_ATLAS_JOBS = Object.freeze({
  atlas: () => {
    const atlas = buildBloodAtlas();
    return movedAnswer(atlas, [atlas.colors.buffer]);
  },
});

const scope = /** @type {any} */ (globalThis);
if (typeof scope.WorkerGlobalScope !== 'undefined' && scope instanceof scope.WorkerGlobalScope)
  serveJobs({ jobs: BLOOD_ATLAS_JOBS });
