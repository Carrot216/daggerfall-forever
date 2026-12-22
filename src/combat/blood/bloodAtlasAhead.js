// @ts-check
// THE BLOOD ATLAS MADE AHEAD. The marks' atlas is a fifth of a second of noise, made in the page's idle time once a
// world stands (bloodArt.js prewarmBloodAtlas): idle time a login needs. The front door has it made on a worker
// instead (bloodAtlasWorker.js), from the same seed by the same builder, so the sheet is the same to the byte. Every
// reader asks here: the worker's atlas once it has come, else the page's own (bloodArt.js bloodAtlas). The first one
// given out is the page's atlas for good. With no worker, nothing is made ahead and the idle prewarm runs as before.
import { bloodAtlas, buildBloodAtlas, prewarmBloodAtlas } from './bloodArt.js';
import { createJobClient, threadVerify } from '../../systems/threads/jobClient.js';

/** @typedef {Parameters<typeof prewarmBloodAtlas>[0]} IdleScheduler the browser's requestIdleCallback, or a stand-in */

/** The atlas every reader shares, once the worker's has come or one was given out. */
let _atlas = /** @type {?ReturnType<typeof bloodAtlas>} */ (null);
/** The worker's job while it runs. */
let _making = /** @type {?Promise<any>} */ (null);
/** A prewarm asked while the worker ran: started after all if the worker brings no atlas. */
let _prewarmWaiting = /** @type {?{ idle: IdleScheduler | undefined }} */ (null);

/**
 * Start the atlas on a worker, once. `?bloodthread=off` makes nothing ahead, and `?bloodthread=verify` makes it on
 * this thread too and keeps this thread's answer.
 * @param {{ search?: string, makeWorker?: () => any }} [options] the tests' query and worker stand-in
 * @returns {?Promise<any>} the job, or null when no worker takes it
 */
export function makeBloodAtlasAhead({ search, makeWorker = makeBloodAtlasWorker } = {}) {
  if (_atlas || _making) return _making;
  const verifying = threadVerify('blood', search);
  // a worker that fails hands the job to this thread, which answers nothing rather than build a whole sheet at once
  const client = createJobClient({
    name: 'blood',
    makeWorker,
    runHere: () => (verifying ? buildBloodAtlas() : null),
    search,
  });
  if (!client.onWorker) {
    client.dispose();
    return null;
  }
  _making = client
    .run('atlas', {})
    .then(
      (atlas) => {
        if (atlas) _atlas ??= atlas;
      },
      () => {},
    )
    .finally(() => {
      client.dispose();
      _making = null;
      const waiting = _prewarmWaiting;
      _prewarmWaiting = null;
      if (waiting && !_atlas) prewarmMadeBloodAtlas(waiting.idle);
    });
  return _making;
}

/** The marks' atlas: the worker's when it has come, else made now on this thread. The same object every ask. */
export function madeBloodAtlas() {
  return (_atlas ??= bloodAtlas());
}

/**
 * The idle prewarm (bloodArt.js prewarmBloodAtlas), unless the atlas is made or the worker is making it.
 * @param {IdleScheduler} [idle] the scheduler, as prewarmBloodAtlas takes it
 * @returns {boolean} whether the page's own prewarm started
 */
export function prewarmMadeBloodAtlas(idle) {
  if (_atlas) return false;
  if (_making) {
    _prewarmWaiting = { idle };
    return false;
  }
  return idle === undefined ? prewarmBloodAtlas() : prewarmBloodAtlas(idle);
}

/** A new worker, or null where the page has none. */
function makeBloodAtlasWorker() {
  if (typeof globalThis.Worker !== 'function') return null;
  return new Worker(new URL('./bloodAtlasWorker.js', import.meta.url), { type: 'module' });
}

/** The tests' reset: no atlas kept and no job running. */
export function _resetBloodAtlasAhead() {
  _atlas = null;
  _making = null;
  _prewarmWaiting = null;
}
