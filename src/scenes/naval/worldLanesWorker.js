// @ts-check
// The world's lanes past the Bay and across its edge, made on their own thread (worldLanesClient.js is the page's
// side). The page posts what its readers are made from: the world's bytes and switches once, the picture and its fit,
// and the ports past the Bay, each again when it moves. The worker composes its own readers from them with the modules
// the page's boot composes its own with, so a lane or a way made here is the one the page would make. Pure modules
// only: a worker has no DOM.
import { serveJobs } from '../../systems/threads/jobServer.js';
import { WoodsFile } from '../../formats/woodsFile.js';
import { MapsFile } from '../../formats/mapsFile.js';
import { groundWoods, groundMaps, dropGroundCache } from '../../world/tamriel/tamrielGround.js';
import { etherWoods, etherClimateIndex } from '../../world/ethericSea.js';
import { setTamrielTrace, tamrielTrace } from '../../world/tamriel/tamrielLand.js';
import { setTamrielFit, tamrielFit } from '../../world/tamriel/tamrielFrame.js';
import { travelWaterOf } from '../../world/water/travelWater.js';
import { createKernelSea } from '../../world/water/kernelSea.js';
import { createWorldLanes, bayLaneWaters } from './worldLanes.js';

/**
 * The ground, the climate and the travel map's water, composed as the page's boot composes its own from the bytes it
 * posted: the land past the Bay over them where it stands, the Eltheric Ocean over that where it does.
 * @param {LanesWorld} world
 */
export function readersOfWorld(world) {
  const reader = new WoodsFile();
  if (!reader.load(world.woodsBytes)) throw new Error('WOODS.WLD failed to load in the lanes worker');
  let woods = world.tamriel ? groundWoods(reader) : reader;
  if (world.ether) woods = etherWoods(woods);
  const maps = new MapsFile();
  const climatePak = /** @type {any} */ (maps.climatePak); // its `undilated` is the dilation's own field (terrainHelper.js)
  climatePak.buffer = world.climate;
  if (world.climateOwn) climatePak.undilated = world.climateOwn;
  if (world.tamriel) groundMaps(maps);
  if (world.ether) maps.getClimateIndex = etherClimateIndex(maps.getClimateIndex.bind(maps));
  return { woods, maps, water: travelWaterOf(woods) };
}

/**
 * The world's lanes over the readers readersOfWorld composes.
 * @param {LanesWorld} world
 * @param {{ list: () => any[], version: () => string }} ports the ports past the Bay as the page last posted them
 */
export function lanesOfWorld(world, ports) {
  const { woods, maps, water } = readersOfWorld(world);
  const bayWater = bayLaneWaters(water, maps);
  return createWorldLanes({
    mapDict: () => null,
    maps,
    portIds: [],
    ports: /** @type {any} */ (ports),
    bayOpen: bayWater.open,
    bayOpenNative: bayWater.openNative,
    water,
    beyond: () => world.tamriel,
    kernel: createKernelSea(() => woods),
    bayPortsOf: () => world.bayPorts,
  });
}

/**
 * @typedef {{ woodsBytes: Uint8Array, climate: Uint8Array, climateOwn: Uint8Array|null, tamriel: boolean, ether: boolean,
 *   bayPorts: any[]|null }} LanesWorld what the page's lane readers are made from: WOODS.WLD's bytes as the page read
 *   them, CLIMATE.PAK's buffer after its coastal dilation and before it (`climateOwn`, null: none ran), whether the land
 *   past the Bay and the Eltheric Ocean stand, and the Bay's ports as the lanes read them (worldLanes.js bayLanePorts)
 */
/** Two cell arrays alike, cell by cell (or both absent). @param {ArrayLike<number>|null|undefined} one @param {ArrayLike<number>|null|undefined} other */
function sameCells(one, other) {
  if (!one || !other) return !one && !other;
  if (one.length !== other.length) return false;
  for (let i = 0; i < one.length; i++) if (one[i] !== other[i]) return false;
  return true;
}

/**
 * Whether the picture and fit installed already are these: installed again they would move nothing, and a worker run
 * on the page's own thread (the tests' stand-in) shares the page's.
 * @param {any} trace @param {{ ox: number, oy: number, ppu: number }} fit
 */
function samePicture(trace, fit) {
  const installed = tamrielTrace(),
    installedFit = tamrielFit();
  const fitAlike = installedFit.ox === fit.ox && installedFit.oy === fit.oy && installedFit.ppu === fit.ppu;
  if (!fitAlike || !trace || !installed) return fitAlike && !trace && !installed;
  return (
    installed.w === trace.w &&
    installed.h === trace.h &&
    sameCells(installed.land, trace.land) &&
    sameCells(installed.province, trace.province) &&
    sameCells(installed.relief, trace.relief)
  );
}

/** The handlers a lanes worker serves (jobServer.js serveJobs' shape): states `world`, `tamriel` and `ports`, and the
 *  `lanes` job, worldLanes.js makePastBay's answer for the player's map pixel. */
export function worldLanesHandlers() {
  /** @type {ReturnType<typeof lanesOfWorld>|null} */ let lanes = null;
  /** @type {any[]} */ let portList = [];
  let portVersion = '';
  const ports = { list: () => portList, version: () => portVersion };
  return {
    states: {
      /** @param {LanesWorld} world */
      world(world) {
        lanes = lanesOfWorld(world, ports);
      },
      /** @param {{ trace: any, fit: { ox: number, oy: number, ppu: number } }} picture */
      tamriel({ trace, fit }) {
        if (samePicture(trace, fit)) return;
        setTamrielTrace(trace);
        setTamrielFit(fit);
        dropGroundCache();
      },
      /** @param {{ list: any[], version: string }} posted */
      ports({ list, version }) {
        portList = list;
        portVersion = version;
      },
    },
    jobs: {
      /** @param {{ here: { x: number, y: number } }} input */
      lanes({ here }) {
        if (!lanes) throw new Error('the lanes worker was handed no world');
        return lanes.makePastBay(here);
      },
    },
  };
}

// the worker itself - absent in node, where the tests drive worldLanesHandlers through test/inProcessWorker.mjs
const workerScope = /** @type {any} */ (globalThis);
if (typeof workerScope.WorkerGlobalScope !== 'undefined' && workerScope instanceof workerScope.WorkerGlobalScope) {
  serveJobs(worldLanesHandlers());
}
