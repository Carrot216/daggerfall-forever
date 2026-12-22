// @ts-check
// The page's side of the snowpack's worker: a window's points not yet integrated to the clock's step are posted with
// their packs, one job at a time, and written back into the same point objects when the answer lands. The window
// stands when every point does, as the page's own advance would leave it. A job the worker cannot take turns the host
// back to the page's budgeted steps for the session (`advance` answers null).
import { createJobClient, threadVerify } from '../threads/jobClient.js';
import { answerOf } from '../threads/jobServer.js';
import { skyCalendarOn } from '../skyCalendar.js';
import { tamrielTrace, tamrielLandVersion } from '../../world/tamriel/tamrielLand.js';
import { tamrielFit } from '../../world/tamriel/tamrielFrame.js';
import { airGround } from './airTemperature.js';
import { createSnowpackJobs, pointStands, pointMessage, applyPointAnswer } from './snowpackJobs.js';

/** The snowpack's worker, as Vite bundles it; none where the page has no Worker (node). */
export function defaultSnowpackWorker() {
  if (typeof Worker === 'undefined') return null;
  return new Worker(new URL('./snowpackWorker.js', import.meta.url), { type: 'module' });
}

/**
 * @param {{ climateMap: { pak: { buffer: Uint8Array }, tamrielLand: boolean, ether: boolean }, spacing: number,
 *   makeWorker?: () => any, search?: string, log?: { warn: Function } }} options `climateMap` the boot's CLIMATE.PAK
 *   reader and the two switches the host composed its climate read with; `spacing` the lattice's, in map pixels
 */
export function createSnowpackThread({
  climateMap,
  spacing,
  makeWorker = defaultSnowpackWorker,
  search = undefined,
  log = console,
}) {
  const pageJobs = threadVerify('snowpack', search) ? createSnowpackJobs() : null;
  const client = createJobClient({
    name: 'snowpack',
    makeWorker,
    // Outside the verify mode a job the worker drops is not made here in one piece: the host steps on in its budget.
    runHere: (kind, input) => (pageJobs ? answerOf(pageJobs.jobs.advance(input)) : null),
    applyStateHere: (kind, input) => {
      if (kind === 'climate') pageJobs?.states.climate(input);
    },
    search,
    log,
  });
  let pageOnly = false;
  let inFlight = false;
  let sentSky = /** @type {?boolean} */ (null);
  let sentTraceVersion = /** @type {any} */ (undefined);
  let sentFit = /** @type {any} */ (undefined);

  if (client.onWorker) {
    client.setState('climate', {
      climateBytes: Uint8Array.from(climateMap.pak.buffer),
      tamrielLand: climateMap.tamrielLand,
      ether: climateMap.ether,
      spacing,
    });
  }
  /** The sky's switch and the land past the Bay, posted whenever they moved since the last job. */
  const sendMovedState = () => {
    const sky = skyCalendarOn();
    if (sky !== sentSky) {
      sentSky = sky;
      client.setState('sky', { on: sky });
    }
    const traceVersion = tamrielLandVersion();
    const fit = tamrielFit();
    if (traceVersion !== sentTraceVersion || fit !== sentFit) {
      sentTraceVersion = traceVersion;
      sentFit = fit;
      client.setState('tamriel', { trace: tamrielTrace(), fit });
    }
  };
  const landed = (/** @type {any[]} */ posted, /** @type {any} */ answer) => {
    inFlight = false;
    if (!answer) {
      pageOnly = true;
      return;
    }
    // Written into the objects posted: a point the lattice made again meanwhile (a new snow year, the ground moved) is
    // a new object with its own packs, and the old one is read by nobody.
    answer.points.forEach((pointAnswer, k) => applyPointAnswer(posted[k], pointAnswer));
  };

  return {
    /**
     * Whether `points` stand integrated to event minute `t`: true when they do; false while a job integrates them
     * (one is posted if none is in flight); null when the worker cannot take them, for the page's own steps.
     * @param {any[]} points the window's points, made by the page's SnowpackLattice
     * @param {number} t
     * @returns {?boolean}
     */
    advance(points, t) {
      if (pageOnly || !client.onWorker) return null;
      if (points.every((point) => pointStands(point, t))) return true;
      if (inFlight) return false;
      const due = points.filter((point) => !pointStands(point, t));
      sendMovedState();
      inFlight = true;
      client.run('advance', { groundVersion: airGround()?.version?.(), t, points: due.map(pointMessage) }).then(
        (answer) => landed(due, answer),
        () => landed(due, null),
      );
      return false;
    },
    /** Counts for the probes and the tests (jobClient.js counts). */
    get counts() {
      return client.counts;
    },
    /** The worker let go; the host steps on the page from now on. */
    dispose() {
      pageOnly = true;
      client.dispose();
    },
  };
}
