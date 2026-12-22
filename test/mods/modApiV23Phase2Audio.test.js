import test from 'node:test';
import assert from 'node:assert/strict';

import {
  audio,
  registerSoundInterceptor,
  unregisterSoundInterceptor,
  setSoundInterceptor,
} from '../../src/systems/audio.js';
import {
  registerModClipOverride,
  clearModClipOverride,
  seedModAudioBufferForTests,
  registerModCustomSound,
  playModCustomSound,
  play3dModCustomSound,
  registerModMusicCategory,
  tickModMusicFrame,
  setModMusicTestHooks,
  stopModMusic,
  _resetModAudioRegistry,
} from '../../src/systems/mods/modAudioRegistry.js';
import {
  setMusicReplacements,
  clearMusicReplacements,
  hasReplacement,
  replacementBytes,
  registerModMusicTrack,
  _resetModMusicTracks,
} from '../../src/systems/musicReplacement.js';
import { registerVirtualMod, discoverMods, _resetModRegistry } from '../../src/systems/mods/modRegistry.js';
import { syncModData, _resetModDataSync } from '../../src/systems/mods/modDataSync.js';
import {
  registerVirtualPluginHandler,
  loadActiveModPlugins,
  reloadActiveModPlugins,
  _resetModPluginLoader,
} from '../../src/systems/mods/modPluginLoader.js';
import { createModApi, _resetModPluginApi } from '../../src/systems/mods/modPluginApi.js';
import { _resetModEventBus } from '../../src/systems/mods/modEventBus.js';
import { SOUND } from '../../src/systems/soundClips.js';

function makeMockAudioContext() {
  const started = [];
  const panners = [];
  const gainNode = () => ({
    gain: {
      value: 1,
      cancelScheduledValues() {},
      setValueAtTime() {},
      linearRampToValueAtTime() {},
    },
    connect(target) { return target; },
    disconnect() {},
  });
  const pannerNode = () => {
    const p = {
      panningModel: '',
      distanceModel: '',
      refDistance: 1,
      maxDistance: 500,
      rolloffFactor: 1,
      positionX: { value: 0 },
      positionY: { value: 0 },
      positionZ: { value: 0 },
      connect(target) { return target; },
      disconnect() {},
    };
    panners.push(p);
    return p;
  };
  const ctx = {
    state: 'running',
    currentTime: 0,
    destination: { connect() {}, disconnect() {} },
    createGain: gainNode,
    createPanner: pannerNode,
    createBufferSource() {
      const s = {
        buffer: null,
        loop: false,
        playbackRate: { value: 1 },
        context: ctx,
        onended: null,
        connect(target) { return target; },
        disconnect() {},
        start() { started.push(s); },
        stop() { s.onended?.(); },
      };
      return s;
    },
    async decodeAudioData() {
      return { duration: 0.75 };
    },
    _started: started,
    _panners: panners,
  };
  return ctx;
}

function installAudioCtx() {
  const ctx = makeMockAudioContext();
  audio.ctx = ctx;
  audio.enabled = true;
  audio._master = null;
  audio._voices = [];
  audio._listener = { x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: -1 };
  audio._scale = 1;
  return ctx;
}

function resetAll() {
  _resetModPluginLoader();
  _resetModPluginApi();
  _resetModAudioRegistry();
  _resetModMusicTracks();
  _resetModDataSync();
  _resetModEventBus();
  _resetModRegistry();
  clearMusicReplacements();
  unregisterSoundInterceptor('test_hi');
  setSoundInterceptor(null);
}

test('Pass 2: priority sound interceptor chain lets higher priority beat legacy setSoundInterceptor', () => {
  resetAll();
  installAudioCtx();
  const seen = [];
  setSoundInterceptor(() => {
    seen.push('legacy');
    return 0.5;
  });
  registerSoundInterceptor('test_hi', () => {
    seen.push('high');
    return 1.25;
  }, 100);

  const dur = audio.playOneShot(SOUND.SwingMediumPitch, 0.8);
  assert.equal(dur, 1.25);
  assert.deepEqual(seen, ['high']);

  unregisterSoundInterceptor('test_hi');
  const dur2 = audio.playOneShot(SOUND.SwingMediumPitch, 0.8);
  assert.equal(dur2, 0.5);
  assert.deepEqual(seen, ['high', 'legacy']);
});

test('Pass 2: mod clip override intercepts synchronously when warm and falls back when cold', () => {
  resetAll();
  const ctx = installAudioCtx();

  const res = registerModClipOverride('audio-mod', 'SwingMediumPitch', [
    { cacheKey: 'swing.ogg', loadBytes: () => new Uint8Array([1, 2, 3, 4]) },
  ], { priority: 100, volume: 0.9 });
  assert.equal(res.ok, true);

  // Cold miss returns undefined (no double-play; classic would run)
  const cold = audio.playOneShot(SOUND.SwingMediumPitch, 1);
  assert.equal(cold, undefined);

  // Warm cache intercepts synchronously and returns buffer duration
  seedModAudioBufferForTests('audio-mod:swing.ogg', { duration: 0.42 });
  const warm = audio.playOneShot(SOUND.SwingMediumPitch, 1);
  assert.equal(warm, 0.42);
  assert.ok(ctx._started.length >= 1);

  // Loop _buffer override returns cached AudioBuffer
  const buf = audio._buffer(SOUND.SwingMediumPitch);
  assert.equal(buf?.duration, 0.42);

  clearModClipOverride('audio-mod', 'SwingMediumPitch');
  assert.equal(audio._buffer(SOUND.SwingMediumPitch), null);
});

test('Pass 2: play3dBuffer validates finite pos and plays via HRTF panner', async () => {
  resetAll();
  const ctx = installAudioCtx();

  const badPos = await audio.play3dBuffer(new Uint8Array([1, 2, 3]), [NaN, 0, 0]);
  assert.equal(badPos.ok, false);
  assert.match(badPos.error || '', /Invalid 3D position/);

  const ok = await audio.play3dBuffer(new Uint8Array([1, 2, 3]), [3, 1, -4], { volume: 0.7, channel: 'fx' });
  assert.equal(ok.ok, true);
  assert.equal(ok.duration, 0.75);
  assert.equal(ctx._panners.length, 1);
  assert.equal(ctx._panners[0].panningModel, 'HRTF');
  assert.equal(ctx._panners[0].positionX.value, 3);
  assert.equal(ctx._panners[0].positionZ.value, 4); // mirrored audioFrame Z
  ok.stop();
});

test('Pass 2: registerSound / playCustom / play3dCustom reuse cached buffer', async () => {
  resetAll();
  installAudioCtx();
  let loads = 0;
  const reg = registerModCustomSound('sfx-mod', 'chime', {
    cacheKey: 'chime.wav',
    loadBytes: () => {
      loads++;
      return new Uint8Array([9, 8, 7, 6]);
    },
  });
  assert.equal(reg.ok, true);

  const r1 = await playModCustomSound('sfx-mod', 'chime');
  const r2 = await play3dModCustomSound('sfx-mod', 'chime', [1, 2, 3]);
  assert.equal(r1.ok, true);
  assert.equal(r2.ok, true);
  assert.equal(loads, 1);
});

test('Pass 2: musicReplacement prefers loose pack over mod override, and category streaming revokes Blob URLs', async () => {
  resetAll();
  registerModMusicTrack('mus-mod', 'GDAY___D', () => new Uint8Array([11, 22, 33]), { priority: 100 });
  assert.equal(hasReplacement('GDAY___D.HMI'), true);
  const modBytes = await replacementBytes('GDAY___D.HMI');
  assert.deepEqual(Array.from(modBytes || []), [11, 22, 33]);

  // Loose replacement pack always outranks mod override when AssetInjection is enabled
  setMusicReplacements(['song_gday___d.ogg'], async () => new Uint8Array([99, 88]));
  const hasLoose = hasReplacement('GDAY___D.HMI');
  assert.equal(hasLoose, true);
  clearMusicReplacements();

  // Category streaming music revokes object URLs on stop
  const revoked = [];
  const createdUrls = [];
  const fakeEl = {
    loop: false,
    preload: '',
    src: '',
    volume: 1,
    onended: null,
    onerror: null,
    play() { return Promise.resolve(); },
    pause() {},
  };
  setModMusicTestHooks({
    createAudio: () => fakeEl,
    createObjectUrl: () => {
      const u = `blob:mock-${createdUrls.length + 1}`;
      createdUrls.push(u);
      return u;
    },
    revokeObjectUrl: (u) => revoked.push(u),
  });

  const trackEvents = [];
  const listenerApi = createModApi('mus-listener');
  listenerApi.events.on('music:trackChanged', (info) => trackEvents.push(info));

  registerModMusicCategory('mus-mod', 'explore', [
    { id: 'track-1', mimeType: 'audio/ogg', loadBytes: () => new Uint8Array([1, 2, 3]) },
  ]);
  const owned = tickModMusicFrame({ inCombat: false, environment: 'City' });
  assert.equal(owned, true);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(createdUrls.length, 1);
  assert.deepEqual(trackEvents, [{ source: 'mod', track: 'track-1', category: 'explore' }]);
  stopModMusic();
  assert.deepEqual(revoked, createdUrls);
});

test('Pass 2: data.audio and data.music survive reloadActiveModPlugins()', async () => {
  resetAll();
  installAudioCtx();
  registerVirtualMod(
    {
      id: 'data-audio-pack',
      name: 'Data Audio',
      version: '1.0.0',
      data: { audio: 'audio.json', music: 'music.json' },
    },
    {
      'audio.json': JSON.stringify({
        overrides: [{ clip: 'SwingMediumPitch', files: ['swing.ogg'], priority: 110 }],
      }),
      'music.json': JSON.stringify({
        songs: [{ song: 'GDAY___D', file: 'day.ogg', priority: 110 }],
      }),
      'swing.ogg': new Uint8Array([1, 2, 3]),
      'day.ogg': new Uint8Array([4, 5, 6]),
    },
  );
  registerVirtualMod({ id: 'dummy-plugin', name: 'Dummy', version: '1.0.0' });
  discoverMods();
  syncModData();
  registerVirtualPluginHandler('dummy-plugin', () => {});
  await loadActiveModPlugins();

  assert.equal(hasReplacement('GDAY___D.HMI'), true);
  seedModAudioBufferForTests('data-audio-pack:data:swing.ogg', { duration: 0.33 });
  assert.equal(audio.playOneShot(SOUND.SwingMediumPitch, 1), 0.33);

  await reloadActiveModPlugins();
  assert.equal(hasReplacement('GDAY___D.HMI'), true);
  assert.equal(audio.playOneShot(SOUND.SwingMediumPitch, 1), 0.33);
});
