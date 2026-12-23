// @ts-check
// The lanes past the Bay and across its edge, made on a worker (worldLanesWorker.js) and kept by the page's own book
// (worldLanes.js keepPastBay). The page posts what the worker's readers are made from - the world once, the picture and
// the ports past the Bay again whenever they move - and asks for what a list in reach of the player would make. Until
// it is kept the ship feed waits and makes none of it itself (laneShips.js). With no worker (`?lanesthread=off`, none
// to be made, or one that died too often) the feed makes it on the page a piece a frame. `?lanesthread=verify` makes
// every answer on both threads and counts the differences.
import { createJobClient, defaultSameAnswer } from '../../systems/threads/jobClient.js';
import { tamrielTrace } from '../../world/tamriel/tamrielLand.js';
import { tamrielFit } from '../../world/tamriel/tamrielFrame.js';

/** The feed's lane books the worker makes: the ones past the Bay and across its edge. The Bay's are the page's. */
export const WORKER_LANE_NETS = Object.freeze(['beyond', 'cross']);
/**
 * @typedef {{ ready: (here: { x: number, y: number }) => boolean, makes: (net: string) => boolean }} LanesAhead the
 *   ship feed's worker (laneShips.js `ahead`): the books it `makes` wait until it is `ready` at the player's pixel
 */

/** The lanes' worker, as Vite bundles it - `new Worker(new URL(...))` in exactly that spelling; none where the page
 *  has no Worker. */
export function defaultLanesWorker() {
  if (typeof Worker === 'undefined') return null;
  return new Worker(new URL('./worldLanesWorker.js', import.meta.url), { type: 'module' });
}

/**
 * The verify mode's comparison: the same books, and every way the worker made the page's own. The page's book may hold
 * more ways than the worker's (the page's other readers ask for ways too), never other ones.
 * @param {any} pageMade @param {any} workerMade
 */
export function samePastBay(pageMade, workerMade) {
  const sameWays = (/** @type {[string, any][]} */ pageWays, /** @type {[string, any][]} */ workerWays) => {
    const byKey = new Map(pageWays);
    return workerWays.every(([key, way]) => byKey.has(key) && defaultSameAnswer(byKey.get(key), way));
  };
  return (
    defaultSameAnswer(pageMade.beyond, workerMade.beyond) &&
    defaultSameAnswer(pageMade.cross, workerMade.cross) &&
    sameWays(pageMade.beyondWays, workerMade.beyondWays) &&
    sameWays(pageMade.crossWays, workerMade.crossWays)
  );
}

/**
 * @typedef {{ woodsBytes: Uint8Array, climatePak: { buffer: Uint8Array, undilated?: Uint8Array }, tamriel: boolean,
 *   ether: boolean }} LanesWorldSource what the host hands for the worker's readers: WOODS.WLD's bytes with the boot's
 *   smoothing written in, the maps' CLIMATE.PAK after its coastal dilation, whether the land past the Bay and the
 *   Eltheric Ocean stand
 */
/** The picture's cells as the worker installs them (world/tamriel/tamrielLand.js setTamrielTrace), or null.
 *  @param {any} trace */
const pictureOf = (trace) =>
  trace && {
    w: trace.w,
    h: trace.h,
    land: trace.land,
    province: trace.province,
    dist: trace.dist,
    relief: trace.relief ?? null,
  };

/**
 * The ship feed's worker for the lanes past the Bay and across its edge (laneShips.js `ahead`).
 * @param {{ lanes: ReturnType<typeof import('./worldLanes.js').createWorldLanes>,
 *   ports: { list: () => any[], version: () => string }, world: () => LanesWorldSource,
 *   makeWorker?: () => any, search?: string, log?: { warn: Function }, timer?: any }} o
 *   `lanes` the page's book; `ports` the ports past the Bay; `world` read once, at the first ask
 */
export function createWorldLanesAhead({
  lanes,
  ports,
  world,
  makeWorker = defaultLanesWorker,
  search,
  log = console,
  timer,
}) {
  const client = createJobClient({
    name: 'lanes',
    makeWorker,
    runHere: (_, input) => lanes.makePastBay(input.here),
    sameAnswer: samePastBay,
    search,
    log,
    ...(timer === undefined ? {} : { timer }),
  });
  const posted = {
    world: false,
    trace: /** @type {any} */ (undefined),
    fit: /** @type {any} */ (undefined),
    version: '',
  };
  let asking = false;
  let refused = false;
  /** The state the worker's readers read, each part posted again only where it moved. */
  const postState = () => {
    if (!posted.world) {
      const { woodsBytes, climatePak, tamriel, ether } = world();
      const climateOwn = climatePak.undilated ?? null;
      client.setState('world', {
        woodsBytes,
        climate: climatePak.buffer,
        climateOwn,
        tamriel,
        ether,
        bayPorts: lanes.bayPorts(),
      });
      posted.world = true;
    }
    const trace = tamrielTrace(),
      fit = tamrielFit();
    if (trace !== posted.trace || fit !== posted.fit) {
      client.setState('tamriel', { trace: pictureOf(trace), fit: { ox: fit.ox, oy: fit.oy, ppu: fit.ppu } });
      posted.trace = trace;
      posted.fit = fit;
    }
    const version = ports.version();
    if (version !== posted.version) {
      client.setState('ports', { version, list: ports.list() });
      posted.version = version;
    }
  };
  /** One ask at a time; its answer kept where the picture and the ports still stand as they stood when it was asked. */
  const ask = (/** @type {{ x: number, y: number }} */ here) => {
    postState();
    const madeFor = { trace: tamrielTrace(), version: ports.version() };
    asking = true;
    client.run('lanes', { here: { x: here.x, y: here.y } }).then(
      (made) => {
        asking = false;
        lanes.keepPastBay(made, madeFor);
      },
      (error) => {
        asking = false;
        refused = true;
        log.warn('[lanes] the lanes past the Bay could not be made off the page; the page makes them', error);
      },
    );
  };
  return {
    /** Whether the feed waits for `net` (a LANE_NETS book) while this is at work. @param {string} net */
    makes: (net) => WORKER_LANE_NETS.includes(net),
    /**
     * Whether a list in reach of `here` (map pixels) finds everything past the Bay made - or the page makes it itself
     * (no worker). Not yet: the worker is asked, and the feed waits.
     * @param {{ x: number, y: number }} here
     */
    ready(here) {
      if (refused || !lanes.pastBayUnmade(here) || !client.onWorker) return true;
      if (!asking) ask(here);
      return false;
    },
    /** The lanes worker let go; later asks run on the page. */
    dispose() {
      client.dispose();
    },
    /** The job client, for the probes: its counts, and whether a worker takes the jobs. */
    client,
  };
}
