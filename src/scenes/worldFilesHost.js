// @ts-check
// THE WORLD'S FIRST FILES: the palette, the blocks, the models, the maps, the climate, the politics and the heights,
// read and parsed before the first region or block loads, with the mods' world data on the door between the blocks and
// the maps. The front door reads their bytes while the intro plays, and a realm character's boot parses them while its
// join waits on the network: neither wait holds the other.
import { fetchBytes } from './shared.js';
import { warmArena2Bytes } from './dataSource.js';
import { loadModWorldData } from './modWorldData.js';
import { DFPalette } from '../formats/dfPalette.js';
import { BlocksFile } from '../formats/blocksFile.js';
import { Arch3dFile } from '../formats/arch3dFile.js';
import { MapsFile } from '../formats/mapsFile.js';
import { bindWorldDataBlocks } from '../formats/worldData/worldDataReplacement.js';
import { gameMaps } from '../net/staffPlaces.js';

/** The ARENA2 files every world boot reads first, in the order it reads them. */
export const WORLD_FILES = Object.freeze(['ART_PAL.COL', 'BLOCKS.BSA', 'ARCH3D.BSA', 'MAPS.BSA', 'CLIMATE.PAK', 'POLITIC.PAK', 'WOODS.WLD']);

/**
 * Read and parse the world's first files. The mods' world data is loaded between the blocks and the maps: its blocks
 * are counted past the BSA's own, and the maps read its rows. It latches the online lane's switches, so it is asked
 * only once the boot's `online` is settled.
 */
export async function readWorldFiles() {
  const [palBytes, blocksBytes, archBytes, mapsBytes, climateBytes, politicBytes, woodsBytes] = await Promise.all(
    WORLD_FILES.map((name) => fetchBytes(name)),
  );
  const palette = new DFPalette();
  palette.load(palBytes, 'ART_PAL.COL');
  const blocks = new BlocksFile();
  blocks.load(blocksBytes);
  bindWorldDataBlocks(blocks);
  await loadModWorldData();
  const arch = new Arch3dFile();
  arch.load(archBytes);
  const maps = gameMaps(new MapsFile());
  maps.load(mapsBytes, climateBytes, politicBytes);
  return { palette, blocks, arch, maps, mapsBytes, climateBytes, politicBytes, woodsBytes };
}

/**
 * The world's first files, read beside a realm character's join: that boot plays online or goes back to the door
 * whatever the join answers, so its `online` is settled before the answer comes. A refused join leaves the boot before
 * the files are awaited, so a failure here is said where the boot awaits them, never as an unhandled one.
 */
export function readWorldFilesBesideJoin() {
  const files = readWorldFiles();
  files.catch(() => {});
  return files;
}

/** Read the world's first files' bytes into memory while the front door shows, from where the boot will read them. */
export const warmWorldFiles = () => warmArena2Bytes(WORLD_FILES);
