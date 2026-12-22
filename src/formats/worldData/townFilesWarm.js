// @ts-check
// THE TOWN FILES MADE WHILE THE FRONT DOOR SHOWS. A town pack's thousands of location files are rebuilt over the
// player's MAPS.BSA when the boot's index first reads each town (worldDataPack.js rebuild): a quarter of a second of
// a login on the page's thread. The front door reads the packs and dilates the climate map on a worker, then makes
// the files in idle slices, and the boot takes each instead of making it. A file is handed over only when every input
// it was made from is the boot's own: the pack the boot opened (this warm-up's, handed to its loader), the same
// MAPS.BSA bytes, and the same politic map and dilated climate map in the boot's reader. Anything else and the
// warm-up lets go: the boot makes its files as it always did.
import { MapsFile } from '../mapsFile.js';
import { worldDataDoor } from './worldDataDoor.js';
import { openWorldDataPack } from './worldDataPack.js';
import { defaultSameAnswer } from '../../systems/threads/jobClient.js';

/** The ARENA2 files a town's location file is made from. */
export const TOWN_FILE_SOURCES = Object.freeze(['MAPS.BSA', 'CLIMATE.PAK', 'POLITIC.PAK']);
/** How long the files the boot did not take are kept once it binds, ms: its index takes every town at once. */
export const UNTAKEN_FILES_KEPT_MS = 30000;
/** The longest one idle slice runs, ms: a click on the menu waits at most this long. */
export const SLICE_MS = 6;
/** A slice stops while this much of the browser's idle period is still left, ms. */
const SLICE_RESERVE_MS = 1;

/** The blocks a location file never reads: a file built on a classic block throws here and is left to the boot. */
const NO_CLASSIC_BLOCKS = Object.freeze({ getBlockName: () => null, readClassicBlock: () => null });

const isLocationFile = (/** @type {string} */ name) => name.startsWith('location-');

/** @typedef {{ vendor: string, url: string, href: string }} TownPackSource a town pack: its mod, the URL its loader
 *  fetches (the key its handover is asked by), and that URL made absolute for a worker */
/** @typedef {(slice: (deadline?: { timeRemaining(): number }) => void) => void} IdleSlices the page's idle scheduler */

/**
 * Whether two byte arrays hold the same bytes (the same array, or equal ones).
 * @param {?ArrayLike<number>} left
 * @param {?ArrayLike<number>} right
 */
export function sameBytes(left, right) {
  if (left === right) return !!left;
  if (!left || !right || left.length !== right.length) return false;
  for (let i = 0; i < left.length; i++) if (left[i] !== right[i]) return false;
  return true;
}

/**
 * The warm-up started: the packs read and the climate map dilated on the worker, the files made in idle slices.
 * `readFile` reads an ARENA2 file as the boot does, `jobs` is the worker's client (townWarmClient.js), `idle` the
 * page's idle scheduler, and `verify` has each file the boot takes made again over its reader and compared.
 * @param {{ readFile: (name: string) => Promise<Uint8Array>, packs: TownPackSource[], idle: IdleSlices,
 *   jobs: { run(kind: string, input: any): Promise<any> }, verify?: boolean, now?: () => number,
 *   timer?: (callback: () => void, ms: number) => any, log?: { log: Function, warn: Function } }} options
 */
export function startTownFilesWarm({
  readFile,
  packs,
  jobs,
  idle,
  verify = false,
  now = () => performance.now(),
  timer = (callback, ms) => setTimeout(callback, ms),
  log = console,
}) {
  let stopped = false;
  let released = false;
  /** MAPS.BSA as the warm-up read it. */
  let mapsBytes = /** @type {?Uint8Array} */ (null);
  /** The climate map as CLIMATE.PAK decodes, before the dilation: the key the dilation is handed over by. */
  let decodedClimate = /** @type {?Uint8Array} */ (null);
  let dilatedClimateMap = /** @type {?Uint8Array} */ (null);
  let dilatedPixels = 0;
  let dilationHanded = false;
  let politicMap = /** @type {?Uint8Array} */ (null);
  /** Each pack read, by the URL its loader asks for. */
  const readPacks = new Map();
  /** Each location file made, by its pack's URL and its name. */
  const madeFiles = new Map();
  let filesMade = 0;
  let filesTaken = 0;
  let mismatches = 0;
  /** The boot's reader and whether its maps are the warm-up's, once its first file is asked. */
  let bound = /** @type {?{ maps: any, sameMaps: ?boolean }} */ (null);
  let untakenTimer = null;

  const fileKey = (/** @type {string} */ url, /** @type {string} */ name) => `${url}\n${name}`;

  function release(/** @type {?string} */ reason) {
    if (released) return;
    released = true;
    stopped = true;
    if (reason) log.warn(`[worlddata] the front door's town files were let go (${reason}); the boot makes its own`);
    else if (filesTaken)
      log.log(`[worlddata] the front door made ${filesMade} town files; the boot took ${filesTaken}`);
    madeFiles.clear();
    readPacks.clear();
    bound = null;
    mapsBytes = decodedClimate = dilatedClimateMap = politicMap = null;
  }

  /** The packs read on the worker, each opened over no blocks: their location files read the maps alone. */
  async function readEveryPack() {
    await Promise.all(
      packs.map(async (source) => {
        try {
          const pack = await jobs.run('pack', { href: source.href });
          if (released) return;
          readPacks.set(source.url, {
            pack,
            opened: openWorldDataPack(pack, { blocks: NO_CLASSIC_BLOCKS }),
            taken: false,
          });
        } catch {
          // not read: the boot fetches it
        }
      }),
    );
  }

  /** The maps as the boot will hold them: read, and the climate map dilated on the worker. */
  async function readMaps() {
    const [mapsData, climateData, politicData] = await Promise.all(TOWN_FILE_SOURCES.map((name) => readFile(name)));
    const maps = new MapsFile();
    if (released || !maps.load(mapsData, climateData, politicData)) return null;
    const dilation = await jobs.run('dilate', { climate: maps.climatePak.buffer });
    if (released) return null;
    mapsBytes = mapsData;
    decodedClimate = maps.climatePak.buffer;
    politicMap = maps.politicPak.buffer;
    dilatedClimateMap = dilation.buffer;
    dilatedPixels = dilation.changed;
    maps.climatePak.buffer = dilation.buffer;
    return maps;
  }

  /** Every pack's location files made over `maps`, a few at a time in the page's idle time, until the boot binds. */
  function makeFiles(/** @type {MapsFile} */ maps) {
    const queue = [];
    for (const [url, { opened }] of readPacks)
      for (const name of opened.names()) if (isLocationFile(name)) queue.push([url, opened, name]);
    return new Promise((resolve) => {
      const slice = (/** @type {{ timeRemaining(): number } | undefined} */ deadline) => {
        const started = now();
        // the boot has begun: its door would answer this reader's region reads (mapsFile.js loadRegion)
        if (worldDataDoor()) stopped = true;
        while (!stopped && queue.length) {
          const [url, opened, name] = queue.pop();
          try {
            madeFiles.set(fileKey(url, name), opened.rebuild(name, maps));
            filesMade++;
          } catch {
            // left to the boot, which says why
          }
          if (now() - started >= SLICE_MS || (deadline && deadline.timeRemaining() <= SLICE_RESERVE_MS)) break;
        }
        if (stopped || !queue.length) resolve(undefined);
        else idle(slice);
      };
      idle(slice);
    });
  }

  const ready = (async () => {
    // a world already booted on this page: its door would answer the warm-up's reads
    if (worldDataDoor()) return;
    const [maps] = await Promise.all([readMaps().catch(() => null), readEveryPack()]);
    if (maps && !stopped) await makeFiles(maps);
    for (const entry of readPacks.values()) if (!verify) entry.opened.release();
  })();

  /**
   * A file the boot asks for, if the warm-up made it from the boot's own inputs. Taken once.
   * @param {string} url @param {any} entry @param {string} name @param {any} maps the reader asking
   */
  function takeFile(url, entry, name, maps) {
    if (released || !bound || maps !== bound.maps) return null;
    bound.sameMaps ??=
      sameBytes(maps.climatePak?.buffer, dilatedClimateMap) && sameBytes(maps.politicPak?.buffer, politicMap);
    if (!bound.sameMaps) {
      release('the boot holds another climate or politic map');
      return null;
    }
    const key = fileKey(url, name);
    const json = madeFiles.get(key);
    if (json === undefined) return null;
    madeFiles.delete(key);
    filesTaken++;
    if (!verify) return { json, sha: null };
    const fresh = entry.opened.rebuild(name, maps);
    if (!defaultSameAnswer(fresh, json)) {
      mismatches++;
      log.warn(`[worlddata] verify: the front door's ${name} differs from the boot's`);
    }
    return { json: fresh, sha: null };
  }

  return {
    /** Settles once every file is made, or the warm-up stopped. */
    ready,
    /**
     * A town pack the warm-up read, handed to the boot's loader once, with its files: `takeFile(name, maps)` is the
     * opened pack's `take` (worldDataPack.js). Null when the warm-up did not read it.
     * @param {string} url the URL the loader asks for
     * @returns {?{ pack: any, takeFile: (name: string, maps: any) => ?{ json: any, sha: null } }}
     */
    takePack(url) {
      const entry = readPacks.get(url);
      if (released || !entry || entry.taken) return null;
      entry.taken = true;
      return { pack: entry.pack, takeFile: (name, maps) => takeFile(url, entry, name, maps) };
    },
    /**
     * The boot's reader, once its files are read: the slices stop, and its files are kept only if its MAPS.BSA is the
     * one the warm-up read.
     * @param {any} maps @param {Uint8Array} bootMapsBytes
     */
    bind(maps, bootMapsBytes) {
      stopped = true;
      if (released) return;
      if (!mapsBytes) return release(null); // Play came before the maps were read: nothing was made
      if (!sameBytes(bootMapsBytes, mapsBytes)) return release('the boot read another MAPS.BSA');
      bound = { maps, sameMaps: null };
      untakenTimer = timer(() => release(null), UNTAKEN_FILES_KEPT_MS);
      untakenTimer?.unref?.();
    },
    /**
     * The climate map's dilation laid on a reader whose climate map is the one the warm-up dilated, as
     * terrainHelper.js dilateCoastalClimate lays its own. Once. Answers the pixels changed, or null.
     * @param {any} maps
     * @returns {?number}
     */
    takeDilation(maps) {
      const climatePak = maps?.climatePak;
      if (released || dilationHanded || !dilatedClimateMap || !sameBytes(climatePak?.buffer, decodedClimate))
        return null;
      dilationHanded = true;
      climatePak.undilated ??= climatePak.buffer;
      climatePak.buffer = dilatedClimateMap;
      return dilatedPixels;
    },
    /** Everything let go. */
    release: () => release(null),
    /** Counts for the probes and the tests. */
    get counts() {
      return { filesMade, filesTaken, mismatches, released };
    },
  };
}

/** @typedef {ReturnType<typeof startTownFilesWarm>} TownFilesWarm */

let _warm = /** @type {?TownFilesWarm} */ (null);
/** The page's warm-up, or null before the front door starts one. */
export const townFilesWarm = () => _warm;
/** @param {?TownFilesWarm} warm the page's warm-up (scenes/worldFilesHost.js), or null to drop it */
export function keepTownFilesWarm(warm) {
  _warm = warm;
}
