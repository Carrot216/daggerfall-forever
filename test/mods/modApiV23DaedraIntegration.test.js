import test from 'node:test';
import assert from 'node:assert/strict';

import {
  registerVirtualMod,
  setModLoadOrder,
  setModEnabled,
  discoverMods,
  getActiveMods,
  getModDependencyError,
  _resetModRegistry,
} from '../../src/systems/mods/modRegistry.js';
import { syncModData, _resetModDataSync } from '../../src/systems/mods/modDataSync.js';
import {
  registerVirtualPluginHandler,
  loadActiveModPlugins,
  reloadActiveModPlugins,
  _resetModPluginLoader,
} from '../../src/systems/mods/modPluginLoader.js';
import { _resetModPluginApi } from '../../src/systems/mods/modPluginApi.js';
import { _resetModEventBus } from '../../src/systems/mods/modEventBus.js';
import { audio } from '../../src/systems/audio.js';
import { SOUND } from '../../src/systems/soundClips.js';
import {
  seedModAudioBufferForTests,
  tickModMusicFrame,
  setModMusicTestHooks,
  _resetModAudioRegistry,
} from '../../src/systems/mods/modAudioRegistry.js';
import {
  hasReplacement,
  clearMusicReplacements,
  _resetModMusicTracks,
} from '../../src/systems/musicReplacement.js';
import {
  preloadTextureArchive,
  decodedTexture,
  isVendorArchive,
  modTextureCount,
  clearTextureReplacements,
  clearVendorTextures,
  setBundleTextures,
  _resetModTextures,
} from '../../src/systems/textureReplacement.js';
import { dfmodGroundLayers, _resetDfmodForTests } from '../../src/systems/dfmodTextures.js';
import { _resetModModelRegistry } from '../../src/systems/mods/modModelRegistry.js';
import {
  registerCustomModel,
  registerModelAlias,
  customModelFor,
  customAliasFor,
  _resetCustomModels,
} from '../../src/world/customModels.js';
import { createMwPropsLayer } from '../../src/scenes/mwProps3d.js';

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

function makeFakeAudioCtx() {
  const started = [];
  const gainNode = () => ({
    gain: { value: 1, cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime() {} },
    connect(t) { return t; },
    disconnect() {},
  });
  const ctx = {
    state: 'running',
    currentTime: 0,
    destination: { connect() {}, disconnect() {} },
    createGain: gainNode,
    createPanner() {
      return {
        panningModel: '',
        distanceModel: '',
        refDistance: 1,
        maxDistance: 500,
        rolloffFactor: 1,
        positionX: { value: 0 },
        positionY: { value: 0 },
        positionZ: { value: 0 },
        connect(t) { return t; },
        disconnect() {},
      };
    },
    createBufferSource() {
      const s = {
        buffer: null,
        loop: false,
        playbackRate: { value: 1 },
        context: ctx,
        onended: null,
        connect(t) { return t; },
        disconnect() {},
        start() { started.push(s); },
        stop() { s.onended?.(); },
      };
      return s;
    },
    async decodeAudioData() {
      return { duration: 0.6 };
    },
    _started: started,
  };
  return ctx;
}

function makeFakeRenderer() {
  const deletedVa = [];
  const deletedBuf = [];
  const draws = [];
  return {
    gl: {
      deleteVertexArray: (v) => deletedVa.push(v),
      deleteBuffer: (b) => deletedBuf.push(b),
      deleteTexture() {},
    },
    createCharacterMesh: (packed) => ({ vao: { id: 1 }, buffers: [{ id: 1 }], packed }),
    createCharacterTexture: (mips, wrap) => ({ id: 1, mips, wrap }),
    drawCharacter: (mesh, matrix, opts) => draws.push({ mesh, matrix, opts }),
    _deletedVa: deletedVa,
    _deletedBuf: deletedBuf,
    _draws: draws,
  };
}

function makeSyntheticParsedNif() {
  return {
    name: 'daedra_urn.nif',
    pieces: [{
      slot: 'prop',
      mirrored: false,
      textureFile: 'textures/daedra_urn.dds',
      positions: new Float32Array([-16, -16, 0, 16, -16, 0, 16, 16, 48, -16, 16, 48]),
      normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]),
      uvs: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]),
      indices: new Uint16Array([0, 1, 2, 0, 2, 3]),
      material: { clampMode: 3, alphaTest: false, alphaThreshold: 0, diffuse: [1, 1, 1], emissive: [0, 0, 0] },
    }],
    bounds: { minX: -0.25, maxX: 0.25, minY: 0, maxY: 0.75, minZ: -0.25, maxZ: 0.25, w: 0.5, h: 0.75, d: 0.5, cx: 0, cz: 0 },
    textureFiles: ['textures/daedra_urn.dds'],
  };
}

function resetAll() {
  _resetModPluginLoader();
  _resetModPluginApi();
  _resetModAudioRegistry();
  _resetModMusicTracks();
  _resetModDataSync();
  _resetModEventBus();
  _resetModRegistry();
  _resetModTextures();
  _resetModModelRegistry();
  _resetCustomModels();
  clearTextureReplacements();
  clearVendorTextures();
  clearMusicReplacements();
  setBundleTextures([]);
  _resetDfmodForTests();
}

test('Pass 5 E2E: DAEDRA 3-mod stack boots, resolves all 4 v2.3 pillars, survives QuickLoad, and cascades cleanly on disable', async () => {
  resetAll();

  // Built-in DFF model & alias that must be restored cleanly when DAEDRA is disabled
  const builtInMill = { id: 'builtin-mill-41601' };
  registerCustomModel(41601, () => builtInMill);
  registerModelAlias(42080, { model: 41000, remap: { '67_0': [67, 0] }, turn: 0 });

  // Fake audio context & streaming music hooks
  audio.ctx = makeFakeAudioCtx();
  audio.enabled = true;
  audio._master = null;
  audio._voices = [];
  audio._listener = { x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: -1 };
  audio._scale = 1;

  const createdUrls = [];
  const revokedUrls = [];
  setModMusicTestHooks({
    createAudio: () => ({
      loop: false,
      preload: '',
      src: '',
      volume: 1,
      onended: null,
      onerror: null,
      play: () => Promise.resolve(),
      pause() {},
    }),
    createObjectUrl: () => {
      const u = `blob:daedra-${createdUrls.length + 1}`;
      createdUrls.push(u);
      return u;
    },
    revokeObjectUrl: (u) => revokedUrls.push(u),
  });

  // 1. Register 3 virtual mods matching Osmic's DAEDRA architecture
  registerVirtualMod({
    id: 'daedra-core',
    name: 'DAEDRA Core',
    version: '1.0.0',
    daedra: { role: 'core' },
  });

  // Zero-JS asset pack with opt-in sharedAssets + declarative data.*
  registerVirtualMod(
    {
      id: 'daedra-asset-pack',
      name: 'DAEDRA Asset Pack',
      version: '1.0.0',
      dependencies: [{ id: 'daedra-core', minVersion: '1.0.0' }],
      sharedAssets: { allow: ['daedra-core'], dirs: ['meta', 'audio', 'textures', 'models'] },
      data: {
        audio: 'audio.json',
        music: 'music.json',
        textures: 'textures.json',
        models: 'models.json',
      },
    },
    {
      'meta/pack.json': JSON.stringify({ packId: 'daedra-sample', version: 1 }),
      'private/hidden.txt': 'do-not-leak',
      'audio.json': JSON.stringify({
        overrides: [{ clip: 'SwingMediumPitch', files: ['audio/swing.ogg'], priority: 120 }],
      }),
      'audio/swing.ogg': new Uint8Array([1, 2, 3, 4]),
      'music.json': JSON.stringify({
        songs: [{ song: 'GDAY___D', file: 'audio/day.ogg', priority: 120 }],
      }),
      'audio/day.ogg': new Uint8Array([5, 6, 7, 8]),
      'textures.json': JSON.stringify({
        dir: 'textures',
        lazy: false,
        entries: [{ archive: 40010, record: 0, file: 'textures/icon.png', standIn: true }],
      }),
      'textures/050_1-0.png': solidPng(12, 34, 56),
      'textures/002_1-0.png': solidPng(90, 80, 70),
      'textures/icon.png': solidPng(222, 111, 44),
      'models.json': JSON.stringify({
        aliases: [{ id: 42080, model: 41002, remap: { '67_0': [40010, 0] }, turn: 512 }],
      }),
    },
  );

  // Scripted subsystem depending on daedra-core
  registerVirtualMod({
    id: 'daedra-sub-media',
    name: 'DAEDRA Media Subsystem',
    version: '1.0.0',
    dependencies: ['daedra-core'],
  });

  // Intentionally scrambled user load order — topological sort must fix it
  setModLoadOrder(['daedra-sub-media', 'daedra-asset-pack', 'daedra-core']);
  discoverMods();

  const initOrder = [];
  const musicEvents = [];
  const readyEvents = [];
  let coreIndexedMeta = null;
  let hiddenBlocked = null;
  let subSawCore = false;
  let subApiRef = null;

  registerVirtualPluginHandler('daedra-core', (api) => {
    initOrder.push('daedra-core');
    const packMeta = api.mods.readJson('daedra-asset-pack', 'meta/pack.json');
    coreIndexedMeta = packMeta;
    hiddenBlocked = {
      can: api.mods.canReadAssets('daedra-asset-pack', 'private/hidden.txt'),
      read: api.mods.readFile('daedra-asset-pack', 'private/hidden.txt'),
    };
    api.mods.registerService('core', {
      version: '1.0.0',
      indexedPacks: packMeta ? 1 : 0,
    });
    api.ui.registerPanel({
      id: 'daedra-status',
      label: 'DAEDRA',
      mount: () => () => {},
    });
    api.events.on('mod:daedra:ready', (p) => readyEvents.push(p));
    api.events.on('music:trackChanged', (p) => musicEvents.push(p));
  });

  registerVirtualPluginHandler('daedra-sub-media', (api) => {
    initOrder.push('daedra-sub-media');
    subApiRef = api;
    const coreSvc = api.mods.getService('daedra-core', 'core');
    subSawCore = Boolean(coreSvc && coreSvc.indexedPacks === 1);

    api.audio.registerSound('daedra-chime', {
      cacheKey: 'chime.wav',
      loadBytes: () => new Uint8Array([9, 8, 7, 6]),
    });
    api.audio.registerMusicOverride({
      category: 'explore',
      tracks: [{ id: 'daedra-explore-1', mimeType: 'audio/ogg', loadBytes: () => new Uint8Array([1, 3, 5, 7]) }],
    });
    api.textures.registerOverride({
      archive: 50,
      record: 2,
      frame: 0,
      fileName: '050_2-0.png',
      load: () => solidPng(155, 166, 177),
      priority: 150,
    });
    api.models.registerPropNif('daedra-urn', makeSyntheticParsedNif());
    api.models.setPropMapping({ archive: 205, record: 24, sourceId: 'daedra-urn', label: 'Daedra Urn' });
    api.models.registerMesh(41601, {
      positions: [0, 0, 0, 1, 0, 0, 0, 1, 0],
      normals: [0, 0, 1, 0, 0, 1, 0, 0, 1],
      uvs: [0, 0, 1, 0, 0, 1],
      indices: [0, 1, 2],
      subMeshes: [{ textureArchive: 50, textureRecord: 1, start: 0, count: 3 }],
    });

    api.events.emit('mod:daedra:ready', { indexedPacks: coreSvc?.indexedPacks ?? 0 });
  });

  // Boot: topological order -> sync data -> load plugins
  const activeOrder = getActiveMods().map((m) => m.id);
  assert.equal(activeOrder[0], 'daedra-core');
  syncModData();
  await loadActiveModPlugins();

  // 1. Verify topological boot, sharedAssets sandbox, service bus, scoped events
  assert.deepEqual(initOrder, ['daedra-core', 'daedra-sub-media']);
  assert.deepEqual(coreIndexedMeta, { packId: 'daedra-sample', version: 1 });
  assert.deepEqual(hiddenBlocked, { can: false, read: null });
  assert.equal(subSawCore, true);
  assert.deepEqual(readyEvents, [{ indexedPacks: 1 }]);

  // 2. Verify Audio & Music pillar
  seedModAudioBufferForTests('daedra-asset-pack:data:audio/swing.ogg', { duration: 0.44 });
  assert.equal(audio.playOneShot(SOUND.SwingMediumPitch, 1), 0.44);
  const sfxRes = await subApiRef.audio.playCustom('daedra-chime');
  assert.equal(sfxRes.ok, true);
  assert.equal(hasReplacement('GDAY___D.HMI'), true);
  assert.equal(tickModMusicFrame({ inCombat: false, environment: 'City' }), true);
  await new Promise((r) => setTimeout(r, 25));
  assert.ok(musicEvents.some((e) => e.source === 'mod' && e.track === 'daedra-explore-1'));

  // 3. Verify Textures pillar (data.textures + api.textures + stand-in + ground overlay)
  await preloadTextureArchive(50, { decode: fakeDecode });
  const beforeDataTex = decodedTexture(50, 1, 0);
  const beforePluginTex = decodedTexture(50, 2, 0);
  assert.equal(beforeDataTex?.colors[0], 12);
  assert.equal(beforePluginTex?.colors[0], 155);
  assert.equal(isVendorArchive(40010), true);

  const groundLayers = await dfmodGroundLayers(2, makeFakeTexFile(2), { decode: fakeDecode });
  assert.equal(groundLayers[0].colors[0], 1); // classic record 0 preserved
  assert.equal(groundLayers[1].colors[0], 90); // mod record 1 overlaid

  // 4. Verify 3D Models pillar (static prop without MW data + custom mesh/alias)
  const renderer = makeFakeRenderer();
  const layer = createMwPropsLayer(renderer, {
    hasData: () => false,
    getBudget: () => 0,
    getRadius: () => 0,
  });
  const propBatch = { castOnly: false, _dead: false };
  assert.equal(layer.add(205, 24, propBatch, [1, 0, 2], { w: 0.8, h: 0.9 }), true);
  layer.draw([0, 1.6, 0]);
  await new Promise((r) => setTimeout(r, 25));
  assert.equal(layer.draw([0, 1.6, 0]), 1);
  assert.equal(propBatch.castOnly, true);
  assert.equal(customModelFor(41601).subMeshes[0].textureArchive, 50);
  assert.equal(customAliasFor(42080).model, 41002);

  // 5. QuickLoad survival: reloadActiveModPlugins() retains data.* and unchanged decoded texture cache
  await reloadActiveModPlugins();
  assert.strictEqual(decodedTexture(50, 1, 0), beforeDataTex);
  assert.equal(hasReplacement('GDAY___D.HMI'), true);
  assert.equal(audio.playOneShot(SOUND.SwingMediumPitch, 1), 0.44);

  // 6. Clean cascade disable when daedra-core is turned off
  setModEnabled('daedra-core', false);
  syncModData();
  await reloadActiveModPlugins();

  assert.equal(getActiveMods().length, 0);
  assert.ok(getModDependencyError('daedra-asset-pack'));
  assert.ok(getModDependencyError('daedra-sub-media'));

  // Streaming music revoked, data audio/music cleared
  assert.deepEqual(revokedUrls, createdUrls);
  assert.equal(hasReplacement('GDAY___D.HMI'), false);
  assert.equal(audio._buffer(SOUND.SwingMediumPitch), null);

  // Textures & stand-in archives cleared
  assert.equal(modTextureCount(), 0);
  assert.equal(isVendorArchive(40010), false);

  // 3D prop GPU buffers disposed, classic flat restored, built-in model/alias restored
  assert.equal(layer.draw([0, 1.6, 0]), 0);
  assert.equal(propBatch.castOnly, false);
  assert.ok(renderer._deletedVa.length >= 1);
  assert.ok(renderer._deletedBuf.length >= 1);
  assert.strictEqual(customModelFor(41601), builtInMill);
  assert.equal(customAliasFor(42080).model, 41000);

  layer.destroy();
});
