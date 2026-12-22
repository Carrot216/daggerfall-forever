// The shipped packs' pictures as one stored zip for each texture archive in a build: the grouping, the build's packs and
// plugin, and the client that reads them. The mutants are tools/mutants/shippedartpacks.json.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { shippedArtPackKey, shippedPicturePaths, shippedTextureFiles } from '../../src/systems/vanillaEnhanced/shippedArtPacks.js';
import { SHIPPED_ART_PACK_FILES } from '../../src/systems/vanillaEnhanced/shippedArtPackFiles.js';
import { VE_PACK_MODS, PACKS_HELD_BYTES, vePackClient, vePackUrl, _setVePackIoForTests } from '../../src/systems/vanillaEnhanced/vanillaEnhancedPack.js';
import { zipStore } from '../../src/formats/zipStore.js';
import { readZipEntries } from '../../src/scenes/dataSource.js';
import {
  SHIPPED_PACK_INDEXES, PACK_FILES_MODULE, buildShippedArtPacks, packFilesSource, shippedArtPacksPlugin,
} from '../../scripts/shippedArtPacks.mjs';
import { fakeWorkers } from '../veDecodeWorkers.mjs';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const indexes = SHIPPED_PACK_INDEXES.map((path) => JSON.parse(readFileSync(join(repoRoot, path), 'utf8')));
const base = VE_PACK_MODS.find((mod) => mod.dir === 'base');
/** The site root the client resolves served paths against: under node, the repository's folder. */
const site = vePackUrl('picture', undefined, 'root').slice(0, -'root/picture'.length);
const readZip = async (bytes) =>
  new Map((await readZipEntries({ arrayBuffer: async () => bytes.slice().buffer })).map((entry) => [entry.name, new Uint8Array(entry.data)]));

let builtPacks = null;
const packs = () => (builtPacks ??= buildShippedArtPacks(repoRoot));

test('a picture travels in its texture archive\'s pack: the root, the folder and the name up to its first _ or -', () => {
  assert.equal(shippedArtPackKey('art/vanilla-enhanced', 'base/302_0-0.png'), 'art/vanilla-enhanced/base/302');
  assert.equal(shippedArtPackKey('art/vanilla-enhanced', 'base/302_55-0.png'), 'art/vanilla-enhanced/base/302');
  assert.equal(shippedArtPackKey('art/vanilla-enhanced', 'masked-roads/302-TexArray_46.png'), 'art/vanilla-enhanced/masked-roads/302');
  assert.equal(shippedArtPackKey('art/vanilla-enhanced', 'base/Woodland_3-0.png'), 'art/vanilla-enhanced/base/Woodland');
  assert.equal(shippedArtPackKey('art/snowfall', '103_0-0.png'), 'art/snowfall/103', 'a pack with no folder');
  assert.notEqual(shippedArtPackKey('art/vanilla-enhanced', 'base/302_0-0.png'), shippedArtPackKey('art/vanilla-enhanced', 'base/303_0-0.png'));
});

test('every picture a shipped mod can ask for is listed once: its textures under its folder, and its arrays\' slices', () => {
  for (const index of indexes) {
    const paths = shippedPicturePaths(index);
    assert.equal(new Set(paths).size, paths.length, `${index.Root}: no picture twice`);
    for (const mod of index.Mods) {
      for (const [name, path] of shippedTextureFiles(mod)) {
        assert.equal(path, mod.dir === '.' ? `${name}.png` : `${mod.dir}/${name}.png`);
        assert.ok(paths.includes(path), `${path} listed`);
      }
      for (const slices of Object.values(mod.slices ?? {})) for (const path of slices) assert.ok(paths.includes(path), `${path} listed`);
    }
  }
});

test('the build packs every shipped picture once, byte for byte, in its archive\'s zip under a hashed name', async () => {
  const servedPictures = indexes.flatMap((index) => shippedPicturePaths(index).map((path) => `${index.Root}/${path}`));
  const packed = packs().flatMap((pack) => pack.pictures);
  assert.deepEqual([...packed].sort(), [...servedPictures].sort(), 'each picture in exactly one pack');
  for (const pack of packs()) {
    assert.match(pack.fileName, /^assets\/[A-Za-z0-9-]+-[0-9a-f]{12}\.zip$/, pack.key);
    const pictures = await readZip(pack.bytes);
    assert.equal(pictures.size, pack.pictures.length, pack.key);
    for (const servedPath of pack.pictures) {
      const [packRoot, path] = indexes.map((index) => index.Root).filter((root) => servedPath.startsWith(`${root}/`)).map((root) => [root, servedPath.slice(root.length + 1)])[0];
      assert.equal(shippedArtPackKey(packRoot, path), pack.key, `${servedPath} in its archive's pack`);
      assert.deepEqual(pictures.get(path), new Uint8Array(readFileSync(join(repoRoot, 'public', servedPath))), `${servedPath}: the served bytes`);
    }
  }
  assert.deepEqual(buildShippedArtPacks(repoRoot).map((pack) => pack.fileName), packs().map((pack) => pack.fileName), 'the same pictures, the same names');
});

test('the source names no packs, so the dev server and node fetch each picture alone; a build\'s module names them', async () => {
  assert.equal(SHIPPED_ART_PACK_FILES, null);
  const named = { 'art/vanilla-enhanced/base/302': 'assets/art-vanilla-enhanced-base-302-0123456789ab.zip' };
  const module = await import(`data:text/javascript,${encodeURIComponent(packFilesSource(named))}`);
  assert.deepEqual(module.SHIPPED_ART_PACK_FILES, named);
  assert.ok(Object.isFrozen(module.SHIPPED_ART_PACK_FILES));
});

test('the plugin emits the packs, gives the client their names, and leaves out of the build only the loose pictures they carry', () => {
  const outDir = mkdtempSync(join(tmpdir(), 'shipped-art-'));
  try {
    const kept = ['art/snowfall/snow_albedo.png', 'art/snowfall/snow_surface_masks_103.bytes', 'art/held-map.png'];
    const packedPictures = ['art/vanilla-enhanced/base/302_0-0.png', 'art/snowfall/103_0-0.png', 'art/sands-of-the-alikr/002_1-0.png'];
    for (const path of [...kept, ...packedPictures]) {
      mkdirSync(join(outDir, path, '..'), { recursive: true });
      writeFileSync(join(outDir, path), 'x');
    }
    const plugin = shippedArtPacksPlugin();
    assert.equal(plugin.apply, 'build', 'the dev server keeps the loose pictures');
    plugin.configResolved({ root: repoRoot, build: { outDir } });
    const emitted = [];
    plugin.buildStart.call({ emitFile: (file) => emitted.push(file) });
    assert.deepEqual(emitted.map((file) => file.fileName), packs().map((pack) => pack.fileName));
    assert.ok(emitted.every((file) => file.type === 'asset' && file.source instanceof Uint8Array));
    const source = plugin.load(join(repoRoot, PACK_FILES_MODULE));
    assert.equal(source, packFilesSource(Object.fromEntries(packs().map((pack) => [pack.key, pack.fileName]))));
    assert.equal(plugin.load(join(repoRoot, 'src/systems/vanillaEnhanced/shippedArtPacks.js')), null, 'no other module');
    plugin.writeBundle();
    for (const path of packedPictures) assert.equal(existsSync(join(outDir, path)), false, `${path} left out`);
    for (const path of kept) assert.equal(existsSync(join(outDir, path)), true, `${path} kept`);
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
});

/** A pack client over fake packs: `packed` names each pack's pictures by key, every picture's bytes its own path. */
function packedClient(packed, { failFirst = new Set() } = {}) {
  const encoder = new TextEncoder();
  const packFiles = {};
  const zips = new Map();
  for (const [key, paths] of Object.entries(packed)) {
    packFiles[key] = `assets/${key.split('/').join('-')}.zip`;
    zips.set(new URL(packFiles[key], site).href, zipStore(paths.map((path) => ({ name: path, data: encoder.encode(path) }))));
  }
  const fetched = [];
  const decoded = [];
  _setVePackIoForTests({
    packFiles,
    fetch: async (url) => {
      fetched.push(url);
      if (failFirst.delete(url)) throw new Error(`${url}: 503`);
      return zips.get(url) ?? encoder.encode(url);
    },
    decode: async (bytes) => {
      decoded.push(new TextDecoder().decode(bytes));
      return { width: 1, height: 1, data: Uint8Array.of(5, 0, 0, 255) };
    },
  });
  return { fetched, decoded, packUrl: (key) => new URL(packFiles[key], site).href };
}

test('a terrain set\'s 56 slices come in one fetch of their pack, and its records after them in none', async () => {
  const slices = base.slices['302-TexArray'];
  const io = packedClient({ 'art/vanilla-enhanced/base/302': slices });
  try {
    const layers = await vePackClient(base).layers('302-TexArray');
    assert.equal(layers.length, 56);
    assert.ok(layers.every((layer) => layer?.data[0] === 5));
    assert.deepEqual(io.fetched, [io.packUrl('art/vanilla-enhanced/base/302')], 'one fetch');
    assert.deepEqual([...io.decoded].sort(), [...slices].sort(), 'each slice decoded from its own bytes in the pack');
    await vePackClient(base).rgba('302_7-0');
    assert.equal(io.fetched.length, 1, 'a held pack is not fetched again');
    assert.equal(io.decoded.at(-1), 'base/302_7-0.png');
    await vePackClient(base).rgba('303_0-0');
    assert.deepEqual(io.fetched.at(-1), vePackUrl('base/303_0-0.png', site), 'an archive with no pack is fetched alone');
  } finally {
    _setVePackIoForTests();
  }
});

test('a pack that fails is not held: the ask fails, and the next ask fetches the pack again', async () => {
  const key = 'art/vanilla-enhanced/base/302';
  const io = packedClient({ [key]: ['base/302_0-0.png'] }, { failFirst: new Set([new URL(`assets/${key.split('/').join('-')}.zip`, site).href]) });
  try {
    await assert.rejects(vePackClient(base).rgba('302_0-0'), /503/);
    assert.equal((await vePackClient(base).rgba('302_0-0')).data[0], 5);
    assert.deepEqual(io.fetched, [io.packUrl(key), io.packUrl(key)]);
  } finally {
    _setVePackIoForTests();
  }
});

test('read packs are held up to PACKS_HELD_BYTES: past it the pack asked longest ago is let go and fetched again', async () => {
  const pictureBytes = Math.ceil(PACKS_HELD_BYTES / 3) + 1;
  const packFiles = {};
  const zips = new Map();
  for (const archive of ['302', '303', '304']) {
    const key = `art/vanilla-enhanced/base/${archive}`;
    packFiles[key] = `assets/${archive}.zip`;
    zips.set(new URL(packFiles[key], site).href, zipStore([{ name: `base/${archive}_0-0.png`, data: new Uint8Array(pictureBytes) }]));
  }
  const fetched = [];
  _setVePackIoForTests({
    packFiles,
    fetch: async (url) => {
      fetched.push(url.slice(site.length));
      return zips.get(url);
    },
    decode: async () => ({ width: 1, height: 1, data: new Uint8Array(4) }),
  });
  try {
    const client = vePackClient(base);
    await client.rgba('302_0-0');
    await client.rgba('303_0-0');
    await client.rgba('302_0-0');
    assert.deepEqual(fetched, ['assets/302.zip', 'assets/303.zip'], 'two fit');
    await client.rgba('304_0-0');
    await client.rgba('302_0-0');
    assert.deepEqual(fetched.slice(2), ['assets/304.zip'], 'the third lets 303 go: 302 was asked since');
    await client.rgba('303_0-0');
    assert.deepEqual(fetched.slice(3), ['assets/303.zip'], '303 is fetched again');
  } finally {
    _setVePackIoForTests();
  }
});

test('a packed picture goes to the decode worker as its bytes, with no URL to fetch', async () => {
  const workers = fakeWorkers();
  const encoder = new TextEncoder();
  const key = 'art/vanilla-enhanced/base/302';
  const url = new URL('assets/302.zip', site).href;
  const fetched = [];
  _setVePackIoForTests({
    packFiles: { [key]: 'assets/302.zip' },
    worker: workers.factory,
    fetch: async (asked) => {
      fetched.push(asked);
      return zipStore([{ name: 'base/302_0-0.png', data: encoder.encode('the picture') }]);
    },
  });
  try {
    const picture = await vePackClient(base).rgba('302_0-0', { maxSize: 128 });
    assert.equal(picture.data[0], 77, 'the worker\'s pixels');
    assert.deepEqual(fetched, [url], 'the pack fetched once, on this thread');
    const asks = workers.made.flatMap((worker) => worker.asks);
    assert.equal(asks.length, 1);
    assert.equal(asks[0].url, undefined);
    assert.equal(new TextDecoder().decode(asks[0].bytes), 'the picture');
    assert.equal(asks[0].maxSize, 128);
  } finally {
    _setVePackIoForTests();
  }
});

test('the decode worker decodes a packed picture from the bytes it is sent, and fetches nothing', async () => {
  const saved = { onmessage: globalThis.onmessage, postMessage: globalThis.postMessage, fetch: globalThis.fetch, createImageBitmap: globalThis.createImageBitmap, OffscreenCanvas: globalThis.OffscreenCanvas };
  const posted = [];
  const fetched = [];
  try {
    globalThis.postMessage = (message) => posted.push(message);
    globalThis.fetch = async (url) => {
      fetched.push(url);
      return { ok: true, blob: async () => new Blob(['1x1']) };
    };
    globalThis.createImageBitmap = async (blob) => {
      const [width, height] = (await blob.text()).split('x').map(Number);
      return { width, height, close() {} };
    };
    globalThis.OffscreenCanvas = class {
      getContext() {
        return { drawImage() {}, getImageData: (x, y, width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }) };
      }
    };
    await import('../../src/systems/vanillaEnhanced/vanillaEnhancedDecodeWorker.js');
    await globalThis.onmessage({ data: { id: 1, bytes: new TextEncoder().encode('64x32'), maxSize: Infinity } });
    assert.deepEqual([posted[0].id, posted[0].width, posted[0].height], [1, 64, 32]);
    assert.deepEqual(fetched, []);
    await globalThis.onmessage({ data: { id: 2, url: 'https://x.test/art/a.png', maxSize: Infinity } });
    assert.deepEqual([posted[1].id, posted[1].width, fetched], [2, 1, ['https://x.test/art/a.png']], 'a URL is still fetched');
  } finally {
    Object.assign(globalThis, saved);
  }
});

test('the Vite config runs the plugin in every build', () => {
  const config = readFileSync(join(repoRoot, 'vite.config.js'), 'utf8');
  assert.match(config, /^import \{ shippedArtPacksPlugin \} from '\.\/scripts\/shippedArtPacks\.mjs';/m);
  assert.match(config, /^ {2}plugins: \[[^\n]*\bshippedArtPacksPlugin\(\)[^\n]*\],$/m);
});
