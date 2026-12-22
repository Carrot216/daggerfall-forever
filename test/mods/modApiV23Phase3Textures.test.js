import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MOD_TEXTURE_ARCHIVE_MIN,
  setTextureReplacements,
  clearTextureReplacements,
  addVendorTextures,
  clearVendorTextures,
  setBundleTextures,
  registerModTextures,
  hasTextureReplacement,
  preloadTextureArchive,
  decodedTexture,
  bundleDecodedBytes,
  isVendorArchive,
  vendorTextureStandIn,
  modTextureExists,
  modTextureCount,
  _resetModTextures,
} from '../../src/systems/textureReplacement.js';
import {
  groundSource,
  dfmodGroundLayers,
  _resetDfmodForTests,
} from '../../src/systems/dfmodTextures.js';
import { registerVirtualMod, discoverMods, _resetModRegistry } from '../../src/systems/mods/modRegistry.js';
import { syncModData, _resetModDataSync } from '../../src/systems/mods/modDataSync.js';
import {
  registerVirtualPluginHandler,
  loadActiveModPlugins,
  reloadActiveModPlugins,
  _resetModPluginLoader,
} from '../../src/systems/mods/modPluginLoader.js';
import { _resetModPluginApi } from '../../src/systems/mods/modPluginApi.js';
import { _resetModEventBus } from '../../src/systems/mods/modEventBus.js';

const solidPng = (r, g, b, a = 255) => new Uint8Array([r, g, b, a]);
const fakeDecode = async (bytes) => ({
  width: 2,
  height: 2,
  data: new Uint8Array([
    bytes[0], bytes[1], bytes[2], bytes[3], bytes[0], bytes[1], bytes[2], bytes[3],
    bytes[0], bytes[1], bytes[2], bytes[3], bytes[0], bytes[1], bytes[2], bytes[3],
  ]),
});

function makeFakeTexFile(recordCount = 2) {
  return {
    recordCount,
    getDFBitmap: (r) => ({ record: r, width: 2, height: 2 }),
    getColor32: (bmp) => ({
      width: 2,
      height: 2,
      colors: new Uint8Array(16).fill(bmp.record + 1),
    }),
  };
}

function resetAll() {
  _resetModPluginLoader();
  _resetModPluginApi();
  _resetModDataSync();
  _resetModEventBus();
  _resetModRegistry();
  _resetModTextures();
  clearTextureReplacements();
  clearVendorTextures();
  setBundleTextures([]);
  _resetDfmodForTests();
}

test('Pass 3: 5-tier precedence (loose > non-yielding vendor > mod > yielding vendor > dfmod)', async () => {
  resetAll();

  // Yielding vendor + dfmod bundle + mod
  addVendorTextures([
    { archive: 50, record: 1, frame: 0, yields: true, load: async () => solidPng(10, 10, 10) },
    { archive: 50, record: 2, frame: 0, yields: false, load: async () => solidPng(20, 20, 20) },
  ]);
  setBundleTextures([
    { archive: 50, record: 1, frame: 0, fileName: 'bundle_1.png', src: 'bundle:1', image: async () => fakeDecode(solidPng(30, 30, 30)) },
  ]);
  registerModTextures('tex-mod', [
    { archive: 50, record: 1, frame: 0, fileName: '050_1-0.png', load: () => solidPng(40, 40, 40), priority: 100 },
    { archive: 50, record: 2, frame: 0, fileName: '050_2-0.png', load: () => solidPng(50, 50, 50), priority: 100 },
  ]);

  assert.equal(hasTextureReplacement(50, 1, 0), true);
  await preloadTextureArchive(50, { decode: fakeDecode });

  // Mod beats yielding vendor and dfmod
  assert.equal(decodedTexture(50, 1, 0)?.colors[0], 40);
  // Non-yielding internal vendor beats mod
  assert.equal(decodedTexture(50, 2, 0)?.colors[0], 20);
  // Budget tracks mod decoded bytes
  assert.ok(bundleDecodedBytes() >= 16);

  // Higher priority mod overrides lower priority mod
  registerModTextures('tex-mod-hi', [
    { archive: 50, record: 1, frame: 0, fileName: '050_1-0_hi.png', load: () => solidPng(77, 77, 77), priority: 200 },
  ]);
  await preloadTextureArchive(50, { decode: fakeDecode });
  assert.equal(decodedTexture(50, 1, 0)?.colors[0], 77);

  // Loose replacement pack outranks native mod when AssetInjection is enabled
  setTextureReplacements(['050_1-0.png'], async () => solidPng(201, 202, 203));
  await preloadTextureArchive(50, { decode: fakeDecode });
  assert.equal(decodedTexture(50, 1, 0)?.colors[0], 201);
});

test('Pass 3: zero-mod fast path leaves _modTier empty and untouched', () => {
  resetAll();
  assert.equal(modTextureCount(), 0);
  assert.equal(modTextureExists(2, 0, 0), false);
  assert.equal(groundSource(2), null);
});

test('Pass 3: dfmodTextures groundSource and dfmodGroundLayers respect native mod ground overrides', async () => {
  resetAll();
  registerModTextures('ground-mod', [
    { archive: 2, record: 0, frame: 0, fileName: '002_0-0.png', load: () => solidPng(123, 45, 67), priority: 100 },
  ]);
  assert.deepEqual(groundSource(2), { kind: 'records' });

  const layers = await dfmodGroundLayers(2, makeFakeTexFile(2), { decode: fakeDecode });
  assert.ok(Array.isArray(layers));
  assert.equal(layers.length, 2);
  assert.equal(layers[0].colors[0], 123);

  // Partial-record overlay: overriding only record 1 leaves record 0 classic
  resetAll();
  registerModTextures('ground-partial', [
    { archive: 2, record: 1, frame: 0, fileName: '002_1-0.png', load: () => solidPng(99, 88, 77), priority: 100 },
  ]);
  const partialLayers = await dfmodGroundLayers(2, makeFakeTexFile(2), { decode: fakeDecode });
  assert.ok(Array.isArray(partialLayers));
  assert.equal(partialLayers.length, 2);
  assert.equal(partialLayers[0].colors[0], 1); // classic record 0 (record + 1)
  assert.equal(partialLayers[1].colors[0], 99); // mod record 1
});

test('Pass 3: custom stand-in archive >= 40000 works and < 40000 is rejected', async () => {
  resetAll();
  const rejected = registerModTextures('icon-mod', [
    { archive: 50, record: 0, frame: 0, standIn: true, bytes: solidPng(1, 2, 3) },
  ]);
  assert.equal(rejected, 0);
  assert.equal(isVendorArchive(50), false);

  const ok = registerModTextures('icon-mod', [
    { archive: MOD_TEXTURE_ARCHIVE_MIN + 1, record: 0, frame: 0, standIn: true, bytes: solidPng(200, 100, 50) },
  ]);
  assert.equal(ok, 1);
  assert.equal(isVendorArchive(MOD_TEXTURE_ARCHIVE_MIN + 1), true);

  await preloadTextureArchive(MOD_TEXTURE_ARCHIVE_MIN + 1, { decode: fakeDecode });
  const standIn = vendorTextureStandIn(MOD_TEXTURE_ARCHIVE_MIN + 1);
  assert.equal(standIn.recordCount, 1);
  assert.deepEqual(standIn.getSize(0), { width: 2, height: 2 });
  const bmp = standIn.getDFBitmap(0, 0);
  assert.ok(bmp.rgba instanceof Uint8ClampedArray);
  assert.equal(bmp.rgba[0], 200);
});

test('Pass 3: data.textures directory scan and explicit entries survive reloadActiveModPlugins()', async () => {
  resetAll();
  registerVirtualMod(
    {
      id: 'tex-pack',
      name: 'Tex Pack',
      version: '1.0.0',
      data: { textures: 'textures.json' },
    },
    {
      'textures.json': JSON.stringify({
        dir: 'textures',
        lazy: false,
        entries: [
          { archive: 40005, record: 0, file: 'icons/gem.png', standIn: true },
        ],
      }),
      'textures/050_5-0.png': solidPng(88, 99, 11),
      'icons/gem.png': solidPng(255, 0, 128),
    },
  );
  registerVirtualMod({ id: 'helper', name: 'Helper', version: '1.0.0' });
  discoverMods();
  syncModData();
  registerVirtualPluginHandler('helper', () => {});
  await loadActiveModPlugins();

  assert.equal(modTextureExists(50, 5, 0), true);
  assert.equal(isVendorArchive(40005), true);

  await preloadTextureArchive(50, { decode: fakeDecode });
  const before = decodedTexture(50, 5, 0);
  assert.equal(before?.colors[0], 88);

  // QuickLoad retains decoded texture cache
  await reloadActiveModPlugins();
  const after = decodedTexture(50, 5, 0);
  assert.strictEqual(after, before);
});
