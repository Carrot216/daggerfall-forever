// @ts-check
// Regression test for the modWorldData.js <-> townFilesWarm.js seam.
// Commit c3f5c0c5 (#1909) called `townFilesWarm()?.take(vendor, name, maps)`, which does not exist
// on the object returned by `startTownFilesWarm()`. When front-door warm-up ran, every Beautiful
// Cities / Beautiful Villages town rebuild threw TypeError inside worldDataReplacement.js, which
// caught it and silently fell back to vanilla Daggerfall topology (e.g. Chesterwark).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { startTownFilesWarm } from '../../src/formats/worldData/townFilesWarm.js';
import { openWorldDataPack, PACK_FORMAT } from '../../src/formats/worldData/worldDataPack.js';
import {
  bindWorldDataBlocks,
  getDFLocationReplacementData,
  quietLocationOverrides,
  registerWorldDataPack,
  _resetWorldDataReplacement,
} from '../../src/formats/worldData/worldDataReplacement.js';
import { setValue, resetToDefaults } from '../../src/systems/settings/settings.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const MOD_WORLD_DATA_SRC = readFileSync(join(ROOT, 'src/scenes/modWorldData.js'), 'utf8');

test('modWorldData.js wires townFilesWarm via takePack(url) and warm.takeFile', () => {
  assert.doesNotMatch(
    MOD_WORLD_DATA_SRC,
    /townFilesWarm\(\)\?\.take\(/,
    'modWorldData.js must not call non-existent townFilesWarm()?.take(...)',
  );
  assert.match(
    MOD_WORLD_DATA_SRC,
    /townFilesWarm\(\)\?\.takePack\(url\)/,
    'modWorldData.js must claim the warmed pack via townFilesWarm()?.takePack(url)',
  );
  assert.match(
    MOD_WORLD_DATA_SRC,
    /take:\s*warm\.takeFile/,
    'modWorldData.js must pass warm.takeFile to openWorldDataPack',
  );
});

test('openWorldDataPack + worldDataReplacement works with active warm.takePack/takeFile (hit and miss)', async () => {
  const url = '/packs/test-cities.pack.json.gz';
  const href = 'https://door.test/packs/test-cities.pack.json.gz';
  const mapsBytes = new Uint8Array([1, 2, 3, 4]);
  const climateBuffer = new Uint8Array([10, 20, 30]);
  const politicBuffer = new Uint8Array([40, 50, 60]);

  /** @type {any} */
  const syntheticPack = {
    format: PACK_FORMAT,
    vendor: 'test-cities',
    mod: { title: 'Test Cities', version: '1.0.0' },
    files: {
      'location-0-0.json': ['sha-hit', ['l', 0, 0, 'Chesterwark'], [['s', ['Name'], 'Chesterwark Modded']]],
      'location-0-1.json': ['sha-miss', ['l', 0, 1, 'Gothway'], [['s', ['Name'], 'Gothway Modded']]],
    },
    nodes: [],
  };

  const makeClassicLoc = (/** @type {number} */ region, /** @type {number} */ index, /** @type {string} */ name) => ({
    loaded: true,
    name,
    regionName: 'Daggerfall',
    regionIndex: region,
    locationIndex: index,
    hasDungeon: false,
    politic: 0,
    mapTableData: {
      mapId: 100 + index,
      latitude: 0,
      longitude: 0,
      locationType: 0,
      dungeonType: 0,
      discovered: false,
      key: 100 + index,
    },
    exterior: {
      recordElement: { header: null },
      buildingCount: 0,
      buildings: [],
      exteriorData: {
        anotherName: name,
        mapId: 100 + index,
        locationId: 200 + index,
        width: 1,
        height: 1,
        portTownAndUnknown: 0,
        blockNames: ['GENRBM00.RMB'],
      },
    },
    dungeon: { recordElement: { header: null }, header: { blockCount: 0 }, blocks: null },
    climate: {
      worldClimate: 231,
      climateType: 0,
      groundArchive: 0,
      natureArchive: 0,
      skyBase: 0,
      people: 0,
      names: 0,
    },
  });

  /** @type {any} */
  const fakeMaps = {
    climatePak: { buffer: climateBuffer.slice() },
    politicPak: { buffer: politicBuffer.slice() },
    readClassicLocation(/** @type {number} */ region, /** @type {number} */ index) {
      if (region === 0 && index === 0) return makeClassicLoc(0, 0, 'Chesterwark');
      if (region === 0 && index === 1) return makeClassicLoc(0, 1, 'Gothway');
      return null;
    },
  };

  const warm = startTownFilesWarm({
    readFile: async () => mapsBytes,
    packs: [{ vendor: 'test-cities', url, href }],
    jobs: {
      async run(kind) {
        if (kind === 'pack') return syntheticPack;
        if (kind === 'dilate') return { buffer: climateBuffer.slice(), changed: 0 };
        throw new Error(`unexpected job kind: ${kind}`);
      },
    },
    idle: (slice) => setImmediate(() => slice({ timeRemaining: () => 50 })),
    timer: () => null,
    log: { log: () => {}, warn: () => {} },
  });

  // Match the real boot order in src/scenes/worldFilesHost.js:
  // loadModWorldData() calls takePack(url) BEFORE townFilesWarm()?.bind(maps, mapsBytes).
  await warm.ready;

  const taken = warm.takePack(url);
  assert.ok(taken, 'warm.takePack(url) should return the warmed pack once');
  assert.equal(typeof taken.takeFile, 'function', 'taken.takeFile must be a function');
  assert.equal(taken.pack.vendor, 'test-cities');

  warm.bind(fakeMaps, mapsBytes);

  _resetWorldDataReplacement();
  resetToDefaults();
  setValue('Enhancements', 'AssetInjection', 'True');
  quietLocationOverrides(true);
  bindWorldDataBlocks(/** @type {any} */ ({ getBlockName: () => null, getBlockIndex: () => -1, readClassicBlock: () => null }));

  const pack = openWorldDataPack(taken.pack, {
    blocks: { getBlockName: () => null, readClassicBlock: () => null },
    take: taken.takeFile,
  });
  registerWorldDataPack(pack, () => true, { priority: 20 });

  // Case 1: pre-warmed hit (when readMaps succeeded) or clean rebuild fallback — either way, never null/throw.
  const hit = getDFLocationReplacementData(0, 0, fakeMaps);
  assert.ok(hit, 'getDFLocationReplacementData must not fall back to null when warm is active');
  assert.equal(hit.name, 'Chesterwark Modded');

  // Case 2: takeFile returns null (unwarmed or already taken) -> clean fallback to pack.rebuild().
  const miss = getDFLocationReplacementData(0, 1, fakeMaps);
  assert.ok(miss, 'getDFLocationReplacementData must cleanly rebuild on takeFile miss');
  assert.equal(miss.name, 'Gothway Modded');

  warm.release();
  _resetWorldDataReplacement();
  resetToDefaults();
});
