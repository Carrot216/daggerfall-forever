// @ts-check
// The town files made while the front door shows (src/formats/worldData/townFilesWarm.js): the packs read and the
// climate map dilated on a worker, the location files made in idle slices, and the boot's index over them equal to the
// index it makes alone - location for location, the regions past the Bay included. A file is handed over only while
// every input it was made from is the boot's own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

import { startTownFilesWarm, sameBytes, SLICE_MS } from '../../../src/formats/worldData/townFilesWarm.js';
import { TOWN_WARM_JOBS } from '../../../src/formats/worldData/townWarmWorker.js';
import { createTownWarmClient } from '../../../src/formats/worldData/townWarmClient.js';
import { dilatedClimate, CLIMATE_DILATION_PASSES } from '../../../src/formats/worldData/townWarmJobs.js';
import { openWorldDataPack } from '../../../src/formats/worldData/worldDataPack.js';
import {
  installWorldDataReplacement,
  registerWorldDataPack,
  bindWorldDataBlocks,
  _resetWorldDataReplacement,
  quietLocationOverrides,
} from '../../../src/formats/worldData/worldDataReplacement.js';
import { setWorldDataDoor } from '../../../src/formats/worldData/worldDataDoor.js';
import { setValue, resetToDefaults } from '../../../src/systems/settings/settings.js';
import { MapsFile } from '../../../src/formats/mapsFile.js';
import { BlocksFile } from '../../../src/formats/blocksFile.js';
import { PAK_WIDTH, PAK_HEIGHT } from '../../../src/formats/pakFile.js';
import { dilateCoastalClimate, OCEAN_CLIMATE } from '../../../src/world/terrain/terrainHelper.js';
import { inProcessWorker } from '../../inProcessWorker.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const ARENA2 = process.env.ARENA2_PATH;
const HAVE_ARENA2 = !!ARENA2 && existsSync(join(ARENA2, 'MAPS.BSA')) && existsSync(join(ARENA2, 'BLOCKS.BSA'));
const NO_ARENA2 = HAVE_ARENA2 ? false : 'ARENA2_PATH not set';
/** The town packs, with the load order modWorldData.js gives them (WORLD_DATA_PRIORITY). */
const PACKS = Object.freeze([
  { vendor: 'beautiful-villages', priority: 10 },
  { vendor: 'beautiful-cities', priority: 20 },
]);
/** Every region the world reads: the Bay's MAPS.BSA regions and the provinces past it. */
const WORLD_REGIONS = 71;
const quietLog = { log: () => {}, warn: () => {} };

const packPath = (/** @type {string} */ vendor) => join(ROOT, `vendor/${vendor}/WorldDataPack/${vendor}.pack.json.gz`);
const sourceOf = (/** @type {string} */ vendor) => ({
  vendor,
  url: `/packs/${vendor}.pack.json.gz`,
  href: `https://door.test/packs/${vendor}.pack.json.gz`,
});
const arena2File = (/** @type {string} */ name) =>
  new Uint8Array(readFileSync(join(/** @type {string} */ (ARENA2), name)));

/** Serves the vendored packs at their test URLs, as the build's server would. */
function servePacks() {
  const had = globalThis.fetch;
  globalThis.fetch = /** @type {any} */ (
    async (/** @type {string} */ href) => {
      const vendor = PACKS.find((pack) => href === sourceOf(pack.vendor).href)?.vendor;
      if (!vendor) return { ok: false, status: 404 };
      const bytes = readFileSync(packPath(vendor));
      return {
        ok: true,
        status: 200,
        arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
      };
    }
  );
  return () => {
    globalThis.fetch = had;
  };
}

/** An idle scheduler that runs each slice on the next turn with a deadline of `remaining` ms, counting the slices. */
function idleCounter(remaining = 50) {
  const counter = {
    slices: 0,
    idle: (/** @type {Function} */ slice) => {
      counter.slices++;
      setImmediate(() => slice({ timeRemaining: () => remaining }));
    },
  };
  return counter;
}

/** A warm-up over the real ARENA2 files and packs, on an in-process worker. */
function warmOver(
  {
    files = arena2File,
    vendors = PACKS.map((pack) => pack.vendor),
    idle = idleCounter().idle,
    verify = false,
    now,
  } = /** @type {any} */ ({}),
) {
  const jobs = createTownWarmClient({ search: '', makeWorker: () => inProcessWorker({ jobs: TOWN_WARM_JOBS }) });
  return startTownFilesWarm({
    readFile: async (name) => files(name),
    packs: vendors.map(sourceOf),
    jobs,
    idle,
    verify,
    log: quietLog,
    timer: () => null,
    ...(now ? { now } : {}),
  });
}

/**
 * A boot's maps and index over the real files, as world.js makes them: the packs on the door, the maps read, the
 * climate map dilated, then every location of every region read. With `warm`, the packs and files are the warm-up's.
 * @param {any} [warm]
 */
function bootIndex(warm = null) {
  _resetWorldDataReplacement();
  resetToDefaults();
  setValue('Enhancements', 'AssetInjection', 'True');
  quietLocationOverrides(true);
  const blocks = new BlocksFile();
  assert.ok(blocks.load(arena2File('BLOCKS.BSA')));
  for (const { vendor, priority } of PACKS) {
    const handed = warm?.takePack(sourceOf(vendor).url) ?? null;
    const pack = openWorldDataPack(
      handed ? handed.pack : JSON.parse(zlib.gunzipSync(readFileSync(packPath(vendor))).toString('utf8')),
      {
        blocks,
        take: (name, maps) => handed?.takeFile(name, maps) ?? null,
      },
    );
    registerWorldDataPack(pack, () => true, { priority });
  }
  installWorldDataReplacement();
  bindWorldDataBlocks(blocks);
  const mapsBytes = arena2File('MAPS.BSA');
  const maps = new MapsFile();
  assert.ok(maps.load(mapsBytes, arena2File('CLIMATE.PAK'), arena2File('POLITIC.PAK')));
  warm?.bind(maps, mapsBytes);
  const dilated = warm?.takeDilation(maps) ?? dilateCoastalClimate(maps, CLIMATE_DILATION_PASSES);
  const index = [];
  for (let region = 0; region < WORLD_REGIONS; region++) {
    const count = maps.getRegion(region)?.locationCount ?? 0;
    index.push({
      region,
      locations: Array.from({ length: count }, (_, location) => maps.getLocation(region, location)),
    });
  }
  return { maps, dilated, index };
}

test('the dilation job answers as the boot dilates, on the worker and on the page, and leaves its input whole', async () => {
  const climate = new Uint8Array(PAK_WIDTH * PAK_HEIGHT).fill(OCEAN_CLIMATE);
  for (let y = 200; y < 210; y++) for (let x = 400; x < 404; x++) climate[y * PAK_WIDTH + x + 1] = 230 + (x % 3);
  const before = climate.slice();
  const boot = { climatePak: { buffer: climate.slice() } };
  const bootChanged = dilateCoastalClimate(boot, CLIMATE_DILATION_PASSES);
  const here = dilatedClimate({ climate });
  const onWorker = await createTownWarmClient({
    search: '',
    makeWorker: () => inProcessWorker({ jobs: TOWN_WARM_JOBS }),
  }).run('dilate', { climate });
  const offWorker = createTownWarmClient({ search: '?townwarmthread=off' });
  const fallback = await offWorker.run('dilate', { climate });
  assert.ok(bootChanged > 0, 'the coast moved');
  for (const answer of [here, onWorker, fallback]) {
    assert.equal(answer.changed, bootChanged);
    assert.ok(sameBytes(answer.buffer, boot.climatePak.buffer), "the boot's dilated map, to the byte");
  }
  assert.equal(offWorker.counts.answeredHere, 1, '?townwarmthread=off runs it here');
  assert.ok(sameBytes(climate, before), 'the decoded map is never written');
});

test("the pack job reads a pack as the boot's loader does, on the worker and on the page", async (t) => {
  t.after(servePacks());
  const { vendor } = PACKS[1];
  const want = JSON.parse(zlib.gunzipSync(readFileSync(packPath(vendor))).toString('utf8'));
  const onWorker = await createTownWarmClient({
    search: '',
    makeWorker: () => inProcessWorker({ jobs: TOWN_WARM_JOBS }),
  }).run('pack', { href: sourceOf(vendor).href });
  const here = await createTownWarmClient({ search: '?townwarmthread=off' }).run('pack', {
    href: sourceOf(vendor).href,
  });
  assert.deepStrictEqual(onWorker, want);
  assert.deepStrictEqual(here, want);
});

test('sameBytes: the same array, equal arrays, and nothing for nothing (mutant: lengths unread)', () => {
  const bytes = new Uint8Array([1, 2, 3]);
  assert.equal(sameBytes(bytes, bytes), true);
  assert.equal(sameBytes(bytes, new Uint8Array([1, 2, 3])), true);
  assert.equal(sameBytes(bytes, new Uint8Array([1, 2, 4])), false);
  assert.equal(sameBytes(bytes, new Uint8Array([1, 2, 3, 4])), false);
  assert.equal(sameBytes(null, null), false, 'no map is never a match');
  assert.equal(sameBytes(bytes, null), false);
});

test("a page whose world already booted makes nothing: its door would answer the warm-up's reads (mutant: no door check)", async () => {
  setWorldDataDoor(/** @type {any} */ ({}));
  try {
    let read = 0;
    const warm = startTownFilesWarm({
      readFile: async () => {
        read++;
        return new Uint8Array(0);
      },
      packs: [],
      jobs: { run: async () => assert.fail('no job') },
      idle: () => assert.fail('no slice'),
      log: quietLog,
    });
    await warm.ready;
    assert.equal(read, 0);
    assert.equal(warm.takePack('/packs/any.pack.json.gz'), null);
  } finally {
    setWorldDataDoor(null);
  }
});

test(
  "WITH ARENA2: the boot's index over the front door's files is the index it makes alone, location for location, past the Bay too; it takes every town file, the pack and the dilation, and makes none (mutant: the warm-up's own maps left undilated)",
  { skip: NO_ARENA2 },
  async (t) => {
    t.after(servePacks());
    setWorldDataDoor(null);
    const warm = warmOver();
    await warm.ready;
    const made = warm.counts.filesMade;
    assert.equal(made, 7317 + 410, 'every location file of both packs');

    const warmed = bootIndex(warm);
    setWorldDataDoor(null);
    const alone = bootIndex(null);
    assert.equal(warm.counts.filesTaken, made, 'the boot took every one');
    assert.equal(warmed.dilated, alone.dilated, 'the same coast dilated');
    assert.ok(sameBytes(warmed.maps.climatePak.buffer, alone.maps.climatePak.buffer), 'to the byte');
    assert.ok(
      sameBytes(warmed.maps.climatePak.undilated, alone.maps.climatePak.undilated),
      "with the file's own map kept beside it",
    );
    let compared = 0;
    for (let region = 0; region < WORLD_REGIONS; region++) {
      const left = warmed.index[region].locations,
        right = alone.index[region].locations;
      assert.equal(left.length, right.length, `region ${region}'s count`);
      for (let location = 0; location < left.length; location++) {
        assert.deepStrictEqual(left[location], right[location], `region ${region} location ${location}`);
        compared++;
      }
    }
    assert.ok(compared > 7317 + 410, 'every location read');
    assert.equal(
      warmed.index[WORLD_REGIONS - 1].locations.length,
      0,
      'a province past the Bay holds no MAPS.BSA row in either',
    );
    assert.equal(warmed.maps.getLocation(WORLD_REGIONS - 1, 0), null, 'and reads none');
    setWorldDataDoor(null);
  },
);

test(
  'WITH ARENA2: another MAPS.BSA, climate map or politic map, or another reader, hands nothing over (mutants: bind unkeyed; the maps verdict unread)',
  { skip: NO_ARENA2 },
  async (t) => {
    t.after(servePacks());
    const vendor = PACKS[1].vendor;
    const url = sourceOf(vendor).url;
    const someFile = 'location-17-0.json';
    const warmFor = async () => {
      setWorldDataDoor(null);
      const warm = warmOver({ vendors: [vendor] });
      await warm.ready;
      return warm;
    };
    const bootMaps = (/** @type {(name: string) => Uint8Array} */ files = arena2File) => {
      const maps = new MapsFile();
      assert.ok(maps.load(files('MAPS.BSA'), files('CLIMATE.PAK'), files('POLITIC.PAK')));
      return maps;
    };
    const firstTownOf = (/** @type {any} */ warm) => {
      const handed = warm.takePack(url);
      const name = openWorldDataPack(handed.pack, { blocks: /** @type {any} */ ({}) })
        .names()
        .find((n) => n.startsWith('location-'));
      return { handed, name };
    };

    let warm = await warmFor();
    let { handed, name } = firstTownOf(warm);
    const otherMaps = arena2File('MAPS.BSA');
    otherMaps[otherMaps.length - 1] ^= 1;
    warm.bind(bootMaps(), otherMaps);
    assert.equal(handed.takeFile(name, bootMaps()), null, 'another MAPS.BSA');
    assert.equal(warm.counts.released, true);

    warm = await warmFor();
    ({ handed, name } = firstTownOf(warm));
    let maps = bootMaps();
    warm.bind(maps, arena2File('MAPS.BSA'));
    maps.climatePak.buffer[1] ^= 1;
    assert.equal(warm.takeDilation(maps), null, 'a climate map the warm-up never dilated keeps its own');
    dilateCoastalClimate(maps, CLIMATE_DILATION_PASSES);
    assert.equal(handed.takeFile(name, maps), null, 'and its towns are made by the boot');
    assert.equal(warm.counts.released, true);

    warm = await warmFor();
    ({ handed, name } = firstTownOf(warm));
    maps = bootMaps();
    warm.bind(maps, arena2File('MAPS.BSA'));
    assert.equal(typeof warm.takeDilation(maps), 'number');
    assert.equal(warm.takeDilation(maps), null, 'the dilation is handed over once');
    maps.politicPak.buffer[0] ^= 1;
    assert.equal(handed.takeFile(name, maps), null, 'another politic map');

    warm = await warmFor();
    ({ handed, name } = firstTownOf(warm));
    maps = bootMaps();
    warm.bind(maps, arena2File('MAPS.BSA'));
    warm.takeDilation(maps);
    assert.equal(handed.takeFile(name, bootMaps()), null, 'a reader the warm-up was not bound to');
    assert.ok(handed.takeFile(name, maps)?.json, 'the bound reader takes it');
    assert.equal(handed.takeFile(name, maps), null, 'once');
    assert.equal(handed.takeFile(someFile.replace('17', '65'), maps), null, 'a province past the Bay has no town file');
    assert.equal(warm.takePack(url), null, 'the pack is handed over once');
    setWorldDataDoor(null);
  },
);

test(
  'WITH ARENA2: the files are made a slice at a time, each within its time, and the boot binding stops them (mutants: one long task; a bind that lets the slices run on)',
  { skip: NO_ARENA2 },
  async (t) => {
    t.after(servePacks());
    setWorldDataDoor(null);
    let clock = 0;
    const counter = idleCounter(50);
    const warm = warmOver({ vendors: [PACKS[1].vendor], idle: counter.idle, now: () => (clock += 1) });
    await warm.ready;
    assert.equal(warm.counts.filesMade, 410);
    assert.ok(
      counter.slices >= Math.ceil(410 / SLICE_MS),
      `at most ${SLICE_MS} files a slice on a clock a millisecond a file (${counter.slices} slices)`,
    );

    setWorldDataDoor(null);
    const starved = idleCounter(0);
    const stopped = warmOver({
      vendors: [PACKS[1].vendor],
      idle: (slice) => {
        starved.idle(slice);
        if (starved.slices === 3) stopped.bind(new MapsFile(), new Uint8Array(0));
      },
    });
    await stopped.ready;
    assert.ok(
      stopped.counts.filesMade <= 3,
      `a deadline with no time left makes one file a slice, and none after the bind (${stopped.counts.filesMade})`,
    );
    setWorldDataDoor(null);
  },
);

test(
  "WITH ARENA2: ?townwarm=verify makes each taken file again over the boot's reader and serves that one",
  { skip: NO_ARENA2 },
  async (t) => {
    t.after(servePacks());
    setWorldDataDoor(null);
    const vendor = PACKS[1].vendor;
    const warm = warmOver({ vendors: [vendor], verify: true });
    await warm.ready;
    const handed = /** @type {any} */ (warm.takePack(sourceOf(vendor).url));
    const names = openWorldDataPack(handed.pack, { blocks: /** @type {any} */ ({}) })
      .names()
      .filter((n) => n.startsWith('location-'));
    const maps = new MapsFile();
    const mapsBytes = arena2File('MAPS.BSA');
    maps.load(mapsBytes, arena2File('CLIMATE.PAK'), arena2File('POLITIC.PAK'));
    warm.bind(maps, mapsBytes);
    warm.takeDilation(maps);
    for (const name of names.slice(0, 40)) assert.ok(handed.takeFile(name, maps)?.json, name);
    assert.equal(warm.counts.mismatches, 0, "the front door's files are the boot's");
    setWorldDataDoor(null);
  },
);
