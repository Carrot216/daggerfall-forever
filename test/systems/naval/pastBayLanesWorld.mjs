// The world's lanes on the player's own ARENA2 (tools/fetch-data.sh; ARENA2_PATH), read as the world host's boot reads
// them: CLIMATE.PAK's coastal dilation and the locations' smoothing written into WOODS.WLD's bytes, the land past the
// Bay and the Eltheric Ocean composed over the readers, the picture traced and fitted, and the ports past the Bay off
// the places registered on it. Built once a process; null without ARENA2. Leaves the trace and the fit set.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const ARENA2 = process.env.ARENA2_PATH ?? '';
const FILES = ['TMAP00I0.IMG', 'TAMRIEL2.IMG', 'ART_PAL.COL', 'WOODS.WLD', 'MAPS.BSA', 'CLIMATE.PAK', 'POLITIC.PAK'];
/** Whether the player's ARENA2 holds what the lanes read. */
export const HAS_LANES_WORLD = !!ARENA2 && FILES.every((file) => existsSync(join(ARENA2, file)));
/** The freeware's fit of the Tamriel picture (test/portShipsWorld.mjs PORT_WORLD_FIT). */
const LANES_WORLD_FIT = Object.freeze({ ox: 38 * 15.5, oy: 57 * 15.5, ppu: 15.5 });

/** @type {Promise<any>|null} */
let built = null;

/**
 * The world, built once: `makeBook(kernel)` a lane book over the host's readers, `source()` what the host hands the
 * lanes' worker, `ports` the ports past the Bay, `woods`, `maps` and `water` the composed readers.
 */
export function pastBayLanesWorld() {
  built ??= HAS_LANES_WORLD ? buildWorld() : Promise.resolve(null);
  return built;
}

async function buildWorld() {
  globalThis.atob ??= (text) => Buffer.from(text, 'base64').toString('binary');
  const bytes = (/** @type {string} */ name) => new Uint8Array(readFileSync(join(ARENA2, name)));
  const { DFPalette } = await import('../../../src/formats/dfPalette.js');
  const { preloadTamrielTrace } = await import('../../../src/ui/tamrielTrace.js');
  const { setTamrielTrace } = await import('../../../src/world/tamriel/tamrielLand.js');
  const { setTamrielFit, inBay } = await import('../../../src/world/tamriel/tamrielFrame.js');
  const { MapsFile } = await import('../../../src/formats/mapsFile.js');
  const { WoodsFile } = await import('../../../src/formats/woodsFile.js');
  const { groundMaps, groundWoods } = await import('../../../src/world/tamriel/tamrielGround.js');
  const { etherWoods, etherClimateIndex } = await import('../../../src/world/ethericSea.js');
  const { dilateCoastalClimate, smoothLocationNeighbourhood } =
    await import('../../../src/world/terrain/terrainHelper.js');
  const { isWaterPixel } = await import('../../../src/ui/overworldModel.js');
  const { pastBayLakeAt, arenaPixels } = await import('../../../src/world/arenaPlaces.js');
  const { rumareSeaPixel } = await import('../../../src/world/rumareWaters.js');
  const { createWorldPlaces } = await import('../../../src/world/worldWide/worldPlaces.js');
  const { createWorldPorts } = await import('../../../src/world/worldWide/worldPorts.js');
  const { pastBayPlaceRows } = await import('../../../src/world/pastBayRows.js');
  const { buildMapDict } = await import('../../../src/systems/map/mapDirectory.js');
  const { PORT_LOCATION_IDS } = await import('../../../src/systems/travel/travelPorts.js');
  const { createWorldLanes, bayLaneWaters } = await import('../../../src/scenes/naval/worldLanes.js');
  const { openSeaOf } = await import('../../../src/world/portSites.js');
  const { travelWaterOf } = await import('../../../src/world/water/travelWater.js');

  const palette = new DFPalette();
  palette.load(bytes('ART_PAL.COL'), 'ART_PAL.COL');
  const trace = await preloadTamrielTrace({ fetchBytes: async (name) => bytes(name), palette, indexedDBRef: null });
  const maps = new MapsFile();
  maps.load(bytes('MAPS.BSA'), bytes('CLIMATE.PAK'), bytes('POLITIC.PAK'));
  const woodsBytes = bytes('WOODS.WLD');
  const reader = new WoodsFile();
  reader.load(woodsBytes);
  const mapDict = buildMapDict(maps);
  dilateCoastalClimate(maps, 2);
  smoothLocationNeighbourhood(mapDict, reader);
  reader.syncHeightMapBytes();
  const woods = etherWoods(groundWoods(reader));
  groundMaps(maps);
  maps.getClimateIndex = etherClimateIndex(maps.getClimateIndex.bind(maps));
  setTamrielTrace(trace);
  setTamrielFit(LANES_WORLD_FIT);

  const seaPixel = (/** @type {number} */ x, /** @type {number} */ y) =>
    isWaterPixel(maps.getClimateIndex(x, y), woods.getHeightMapValue(x, y));
  /** @type {Uint8Array|null} */ let bayOpenSea = null;
  const openSea = (/** @type {number} */ x, /** @type {number} */ y) =>
    inBay(x, y)
      ? (bayOpenSea ??= openSeaOf(seaPixel, 1000, 500))[y * 1000 + x] === 1 // BAY-OWN: the Bay's open sea mask
      : (seaPixel(x, y) && !pastBayLakeAt(x, y)) || rumareSeaPixel(x, y);
  const places = createWorldPlaces();
  places.register(
    'tesa',
    pastBayPlaceRows({
      pixels: arenaPixels(),
      templateOf: () => ({ exterior: { exteriorData: { width: 1, height: 1 } } }),
      capitals: true,
    }),
  );
  const ports = createWorldPorts({ places, openSea, regionAt: (x, y) => maps.getRegionIndexAt(x, y) });
  const water = travelWaterOf(woods);
  const bayWater = bayLaneWaters(water, maps);
  return {
    woods,
    maps,
    water,
    ports,
    /** A lane book over the host's readers. @param {((x: number, z: number) => boolean)|null} kernel */
    makeBook: (kernel) =>
      createWorldLanes({
        mapDict: () => mapDict,
        maps,
        portIds: PORT_LOCATION_IDS,
        ports,
        bayOpen: bayWater.open,
        bayOpenNative: bayWater.openNative,
        water,
        beyond: () => true,
        kernel,
      }),
    /** What the host hands the lanes' worker. */
    source: () => ({ woodsBytes, climatePak: maps.climatePak, tamriel: true, ether: true }),
  };
}
