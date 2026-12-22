import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {
  parseStaticNifBytes,
  validateCustomMeshData,
  decodeModPropTexture,
  registerModPropNif,
  setModPropMapping,
  unregisterModPropNif,
  clearModPropMapping,
  registerModMesh,
  registerModAlias,
  clearModModelsForMod,
  hasModPropSpecs,
  _resetModModelRegistry,
} from '../../src/systems/mods/modModelRegistry.js';
import {
  registerCustomModel,
  registerModelAlias,
  customModelFor,
  customAliasFor,
  _resetCustomModels,
} from '../../src/world/customModels.js';
import { createMwPropsLayer } from '../../src/scenes/mwProps3d.js';
import { MwBsaFile } from '../../src/formats/morrowind/mwBsaFile.js';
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

const RETAIL_BSA_PATH = 'D:\\Steam\\steamapps\\common\\Morrowind\\Data Files\\Morrowind.bsa';
const HAS_RETAIL_BSA = fs.existsSync(RETAIL_BSA_PATH);

function makeSyntheticParsedNif(texFile = 'textures/mod_barrel.dds') {
  return {
    name: 'synth_barrel.nif',
    pieces: [{
      slot: 'prop',
      mirrored: false,
      textureFile: texFile,
      positions: new Float32Array([
        -16, -16, 0,
        16, -16, 0,
        16, 16, 48,
        -16, 16, 48,
      ]),
      normals: new Float32Array([
        0, 0, 1,
        0, 0, 1,
        0, 0, 1,
        0, 0, 1,
      ]),
      uvs: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]),
      indices: new Uint16Array([0, 1, 2, 0, 2, 3]),
      material: { clampMode: 3, alphaTest: false, alphaThreshold: 0, diffuse: [1, 1, 1], emissive: [0, 0, 0] },
    }],
    bounds: {
      minX: -0.25, maxX: 0.25,
      minY: 0, maxY: 0.75,
      minZ: -0.25, maxZ: 0.25,
      w: 0.5, h: 0.75, d: 0.5,
      cx: 0, cz: 0,
    },
    textureFiles: [texFile],
  };
}

function makeFakeRenderer() {
  const deletedVa = [];
  const deletedBuf = [];
  const createdTex = [];
  const releasedTex = [];
  const draws = [];
  const gl = {
    TEXTURE_2D: 0x0de1,
    RGBA: 0x1908,
    UNSIGNED_BYTE: 0x1401,
    TEXTURE_MIN_FILTER: 0x2801,
    TEXTURE_MAG_FILTER: 0x2800,
    TEXTURE_WRAP_S: 0x2802,
    TEXTURE_WRAP_T: 0x2803,
    LINEAR: 0x2601,
    LINEAR_MIPMAP_LINEAR: 0x2703,
    REPEAT: 0x2901,
    CLAMP_TO_EDGE: 0x812f,
    UNPACK_ALIGNMENT: 0x0cf5,
    deleteVertexArray: (v) => deletedVa.push(v),
    deleteBuffer: (b) => deletedBuf.push(b),
    deleteTexture: (t) => releasedTex.push(t),
    createTexture: () => ({ id: createdTex.length + 1 }),
    bindTexture() {},
    pixelStorei() {},
    texImage2D() {},
    texParameteri() {},
    generateMipmap() {},
  };
  return {
    gl,
    createCharacterMesh(packed) {
      return { vao: { id: 1 }, buffers: [{ id: 1 }], packed };
    },
    createCharacterTexture(mips, wrap) {
      const tex = { id: createdTex.length + 1, mips, wrap };
      createdTex.push(tex);
      return tex;
    },
    drawCharacter(mesh, matrix, opts) {
      draws.push({ mesh, matrix, opts });
    },
    _deletedVa: deletedVa,
    _deletedBuf: deletedBuf,
    _releasedTex: releasedTex,
    _draws: draws,
  };
}

function resetAll() {
  _resetModPluginLoader();
  _resetModPluginApi();
  _resetModDataSync();
  _resetModEventBus();
  _resetModRegistry();
  _resetModModelRegistry();
  _resetCustomModels();
}

test('Pass 4: parseStaticNifBytes rejects empty/corrupt bytes and parses retail static NIF when present', () => {
  assert.equal(parseStaticNifBytes(new Uint8Array(0)).ok, false);
  assert.equal(parseStaticNifBytes(new Uint8Array([1, 2, 3, 4])).ok, false);

  if (HAS_RETAIL_BSA) {
    const raw = fs.readFileSync(RETAIL_BSA_PATH);
    const bsa = new MwBsaFile(new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength));
    const bytes = bsa.get('meshes/o/contain_barrel_01.nif');
    assert.ok(bytes, 'Retail barrel NIF should exist');
    const parsed = parseStaticNifBytes(bytes, 'contain_barrel_01.nif');
    assert.equal(parsed.ok, true);
    assert.equal(parsed.skinned, false);
    assert.ok(parsed.vertexCount > 0);
    assert.ok(parsed.indexCount > 0);
    assert.ok(parsed.bounds.h > 0);
  }
});

test('Pass 4: validateCustomMeshData validates typed arrays, bounds, finiteness, and subMeshes', () => {
  const valid = {
    positions: [0, 0, 0, 1, 0, 0, 0, 1, 0],
    normals: [0, 0, 1, 0, 0, 1, 0, 0, 1],
    uvs: [0, 0, 1, 0, 0, 1],
    indices: [0, 1, 2],
    subMeshes: [{ textureArchive: 50, textureRecord: 1, start: 0, count: 3 }],
  };
  assert.equal(validateCustomMeshData(valid).ok, true);

  assert.equal(validateCustomMeshData({ ...valid, positions: [NaN, 0, 0, 1, 0, 0, 0, 1, 0] }).ok, false);
  assert.equal(validateCustomMeshData({ ...valid, indices: [0, 1, 9] }).ok, false);
  assert.equal(validateCustomMeshData({ ...valid, subMeshes: [] }).ok, false);
  assert.equal(validateCustomMeshData({ ...valid, subMeshes: [{ textureArchive: 50, textureRecord: 1, start: 0, count: 9 }] }).ok, false);
});

test('Pass 4: decodeModPropTexture wraps PNG/WebP decode cleanly and never throws on bad input', async () => {
  const img = await decodeModPropTexture('textures/foo.png', new Uint8Array([1, 2, 3, 4]), {
    decodePngFn: async () => ({ width: 2, height: 2, data: new Uint8Array(16).fill(255) }),
  });
  assert.equal(img?.width, 2);
  assert.equal(img?.height, 2);
  assert.equal(img?.mips?.[0]?.rgba?.length, 16);

  const bad = await decodeModPropTexture('textures/bad.unknown', new Uint8Array([1, 2, 3]));
  assert.equal(bad, null);
});

test('Pass 4: mwProps3d renders mod static NIF prop WITHOUT Morrowind data or feat:mw-props-3d, and disposes GPU on unload', async () => {
  resetAll();
  const renderer = makeFakeRenderer();

  const src = registerModPropNif('prop-mod', 'barrel', makeSyntheticParsedNif(), {
    textureResolver: null, // tests safe fallback warningImage() without Morrowind BSAs
  });
  assert.equal(src.ok, true);
  assert.equal(setModPropMapping('prop-mod', { archive: 205, record: 24, sourceId: 'barrel', label: 'Mod Barrel' }).ok, true);
  assert.equal(hasModPropSpecs(), true);

  const layer = createMwPropsLayer(renderer, {
    hasData: () => false,   // NO Morrowind Data Files!
    getBudget: () => 0,     // feat:mw-props-3d === 'off'!
    getRadius: () => 0,
  });

  const modBatch = { castOnly: false, _dead: false };
  const mwOnlyBatch = { castOnly: false, _dead: false };
  assert.equal(layer.add(205, 24, modBatch, [1, 0, 2], { w: 0.8, h: 0.9 }), true);
  assert.equal(layer.add(200, 1, mwOnlyBatch, [1, 0, 3], { w: 0.4, h: 0.4 }), true);

  // First draw kicks off async buildTemplate
  layer.draw([0, 1.6, 0]);
  await new Promise((r) => setTimeout(r, 25));

  // Second draw renders mod prop and hides classic billboard; retail MW prop stays untouched
  const drawn = layer.draw([0, 1.6, 0]);
  assert.equal(drawn, 1);
  assert.equal(modBatch.castOnly, true);
  assert.equal(mwOnlyBatch.castOnly, false);
  assert.ok(renderer._draws.length >= 1);
  assert.deepEqual(renderer._draws[0].opts, { shadow: false });

  // Unregister mod prop -> next draw disposes GPU VAO/VBO and restores classic billboard
  clearModPropMapping('prop-mod', 205, 24);
  unregisterModPropNif('prop-mod', 'barrel');
  const drawnAfter = layer.draw([0, 1.6, 0]);
  assert.equal(drawnAfter, 0);
  assert.equal(modBatch.castOnly, false);
  assert.ok(renderer._deletedVa.length >= 1);
  assert.ok(renderer._deletedBuf.length >= 1);
  layer.destroy();
});

test('Pass 4: customModels mod layer overrides built-ins non-destructively and restores on disable', () => {
  resetAll();
  const builtInMesh = { id: 'builtin-41601' };
  registerCustomModel(41601, () => builtInMesh);
  registerModelAlias(42069, { model: 41000, remap: { '67_0': [67, 0] }, turn: 0 });

  const modMesh = {
    positions: [0, 0, 0, 1, 0, 0, 0, 1, 0],
    normals: [0, 0, 1, 0, 0, 1, 0, 0, 1],
    uvs: [0, 0, 1, 0, 0, 1],
    indices: [0, 1, 2],
    subMeshes: [{ textureArchive: 50, textureRecord: 1, start: 0, count: 3 }],
  };
  assert.equal(registerModMesh('mesh-mod', 41601, modMesh).ok, true);
  assert.equal(registerModAlias('mesh-mod', 42069, { model: 41002, remap: { '67_0': [40001, 0] }, turn: 512 }).ok, true);

  assert.equal(customModelFor(41601).subMeshes[0].textureArchive, 50);
  assert.equal(customAliasFor(42069).model, 41002);
  assert.equal(customAliasFor(42069).turn, 512);

  // Removing mod restores built-in DFF model & alias intact
  clearModModelsForMod('mesh-mod');
  assert.strictEqual(customModelFor(41601), builtInMesh);
  assert.equal(customAliasFor(42069).model, 41000);
  assert.equal(customAliasFor(42069).turn, 0);
});

test('Pass 4: data.models aliases survive reloadActiveModPlugins()', async () => {
  resetAll();
  registerModelAlias(42070, { model: 41000, remap: {}, turn: 0 });
  registerVirtualMod(
    {
      id: 'data-models-pack',
      name: 'Data Models',
      version: '1.0.0',
      data: { models: 'models.json' },
    },
    {
      'models.json': JSON.stringify({
        aliases: [{ id: 42070, model: 41001, remap: { '67_0': [40002, 0] }, turn: 256 }],
      }),
    },
  );
  registerVirtualMod({ id: 'dummy', name: 'Dummy', version: '1.0.0' });
  discoverMods();
  syncModData();
  registerVirtualPluginHandler('dummy', () => {});
  await loadActiveModPlugins();

  assert.equal(customAliasFor(42070).model, 41001);
  await reloadActiveModPlugins();
  assert.equal(customAliasFor(42070).model, 41001);
});
