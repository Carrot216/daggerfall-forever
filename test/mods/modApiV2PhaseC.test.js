// @ts-check
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';
import {
  registerVirtualMod,
  discoverMods,
  _resetModRegistry,
} from '../../src/systems/mods/modRegistry.js';
import {
  createModApi,
  cleanupModResources,
  setModApiContext,
  _setModLocalFetchBridge,
  _resetModPluginApi,
} from '../../src/systems/mods/modPluginApi.js';
import { audio } from '../../src/systems/audio.js';
import { drawModsPane } from '../../src/ui/enhanced/enhancedModsPane.js';

const require = createRequire(import.meta.url);
const { createModsStorage } = require('../../app/lib/modsStorage.cjs');
const { createModLocalFetcher } = require('../../app/lib/modLocalFetch.cjs');

class MockElement {
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.className = '';
    this.textContent = '';
    this.children = [];
    this.dataset = {};
    this.disabled = false;
    this.checked = false;
    this.type = '';
    this.title = '';
    this.classList = {
      add: (c) => {
        this.className += (this.className ? ' ' : '') + c;
      },
    };
  }
  append(...nodes) {
    for (const n of nodes) {
      if (n != null) this.children.push(n);
    }
  }
  querySelectorAll(cls) {
    const out = [];
    const want = cls.startsWith('.') ? cls.slice(1) : cls;
    const walk = (el) => {
      if (!el || typeof el !== 'object') return;
      if (String(el.className || '').split(/\s+/).includes(want)) out.push(el);
      for (const ch of el.children || []) walk(ch);
    };
    walk(this);
    return out;
  }
}

test('modLocalFetch: real loopback HTTP server enforces manifest.localPorts, blocks redirects and path tricks', async () => {
  const wavBytes = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x01, 0x02, 0x03, 0x04]);
  const server = http.createServer((req, res) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, engine: 'kokoro' }));
      return;
    }
    if (req.url === '/wav') {
      res.writeHead(200, { 'Content-Type': 'audio/wav' });
      res.end(Buffer.from(wavBytes));
      return;
    }
    if (req.url === '/redirect') {
      res.writeHead(302, { Location: 'http://example.com/' });
      res.end();
      return;
    }
    if (req.url === '/echo' && req.method === 'POST') {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(Buffer.concat(chunks));
      });
      return;
    }
    res.writeHead(404);
    res.end('not found');
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = /** @type {import('node:net').AddressInfo} */ (server.address());
  const port = addr.port;

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dff-local-fetch-'));
  try {
    const modDir = path.join(tmpDir, 'Mods', 'voice-mod');
    fs.mkdirSync(modDir, { recursive: true });
    fs.writeFileSync(
      path.join(modDir, 'manifest.json'),
      JSON.stringify({ id: 'voice-mod', name: 'Voice Mod', localPorts: [port, 80] }),
    );
    const storage = createModsStorage(tmpDir);
    const fetcher = createModLocalFetcher(storage);

    const health = await fetcher({ modId: 'voice-mod', port, path: '/health', method: 'GET' });
    assert.equal(health.ok, true);
    assert.equal(health.status, 200);
    assert.deepEqual(JSON.parse(new TextDecoder().decode(health.bytes)), { ok: true, engine: 'kokoro' });

    const wav = await fetcher({ modId: 'voice-mod', port, path: '/wav', method: 'GET' });
    assert.equal(wav.ok, true);
    assert.deepEqual(Array.from(wav.bytes), Array.from(wavBytes));

    const echo = await fetcher({
      modId: 'voice-mod',
      port,
      path: '/echo',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Hello Breton' }),
    });
    assert.equal(echo.ok, true);
    assert.deepEqual(JSON.parse(new TextDecoder().decode(echo.bytes)), { text: 'Hello Breton' });

    // Security rejections
    const badPort = await fetcher({ modId: 'voice-mod', port: port + 1, path: '/health', method: 'GET' });
    assert.equal(badPort.ok, false);

    const privPort = await fetcher({ modId: 'voice-mod', port: 80, path: '/health', method: 'GET' });
    assert.equal(privPort.ok, false);

    const redir = await fetcher({ modId: 'voice-mod', port, path: '/redirect', method: 'GET' });
    assert.equal(redir.ok, false);

    const protoRel = await fetcher({ modId: 'voice-mod', port, path: '//evil.com/steal', method: 'GET' });
    assert.equal(protoRel.ok, false);

    const badMethod = await fetcher({ modId: 'voice-mod', port, path: '/health', method: 'DELETE' });
    assert.equal(badMethod.ok, false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    await new Promise((resolve) => server.close(resolve));
  }
});

test('api.net.fetchLocal: enforces manifest localPorts, online-mode block, and response helpers', async () => {
  _resetModPluginApi();
  _resetModRegistry();

  registerVirtualMod(
    { id: 'npcvoice-test', name: 'NPCVoice Test', version: '1.0.0', enabled: true, localPorts: [5000] },
    {},
  );
  discoverMods();

  _setModLocalFetchBridge(async (req) => ({
    ok: true,
    status: 200,
    contentType: 'application/json',
    bytes: new TextEncoder().encode(JSON.stringify({ port: req.port, path: req.path, body: req.body })),
  }));

  const api = createModApi('npcvoice-test');
  const okRes = await api.net.fetchLocal(5000, '/synthesize', { method: 'POST', body: { text: 'Hail' } });
  assert.equal(okRes.ok, true);
  assert.equal(okRes.json().port, 5000);
  assert.equal(okRes.json().path, '/synthesize');

  const denied = await api.net.fetchLocal(5001, '/health');
  assert.equal(denied.ok, false);
  assert.match(String(denied.error), /localPorts/);

  // Online mode blocks local fetch
  setModApiContext({ world: { isOnline: true } });
  const onlineDenied = await api.net.fetchLocal(5000, '/health');
  assert.equal(onlineDenied.ok, false);
  assert.match(String(onlineDenied.error), /online/i);

  setModApiContext({ world: { isOnline: false } });
  _resetModPluginApi();
  _resetModRegistry();
});

test('audio.playBuffer & api.audio: ephemeral playback leaks zero buffers, interrupts channel, cancels stale decode, cleans up on unload', async () => {
  _resetModPluginApi();

  const savedCtx = audio.ctx;
  const savedEnabled = audio.enabled;
  const savedBuffersSize = audio.buffers.size;

  const createdSources = [];
  let resolveSlowDecode = null;
  let decodeCount = 0;

  audio.enabled = true;
  audio.ctx = /** @type {any} */ ({
    state: 'running',
    currentTime: 0,
    destination: {},
    createGain: () => ({ gain: { value: 1 }, connect: () => ({}), disconnect: () => {} }),
    createBufferSource: () => {
      const src = {
        buffer: null,
        playbackRate: { value: 1 },
        started: false,
        stopped: false,
        onended: null,
        connect: () => ({ connect: () => ({}) }),
        disconnect: () => {},
        start: () => { src.started = true; },
        stop: () => { src.stopped = true; },
      };
      createdSources.push(src);
      return src;
    },
    decodeAudioData: () => {
      decodeCount++;
      if (decodeCount === 2) {
        return new Promise((res) => { resolveSlowDecode = res; });
      }
      return Promise.resolve({ duration: 1.5 });
    },
  });

  try {
    const api = createModApi('voice-ephemeral');
    const wav = new Uint8Array([1, 2, 3, 4]);

    const r1 = await api.audio.playBuffer(wav, { channel: 'voice', volume: 0.7 });
    assert.equal(r1.ok, true);
    assert.equal(createdSources.length, 1);
    assert.equal(createdSources[0].started, true);
    assert.equal(audio.buffers.size, savedBuffersSize);

    // Slow decode starts, then gets interrupted before resolving
    const slowPromise = api.audio.playBuffer(wav, { channel: 'voice' });
    assert.equal(createdSources[0].stopped, true);
    api.audio.stopChannel('voice');
    resolveSlowDecode({ duration: 2.0 });
    const r2 = await slowPromise;
    assert.equal(r2.ok, false);
    assert.equal(r2.cancelled, true);
    assert.equal(createdSources.length, 1);

    // Third call plays, then cleanupModResources stops it
    const r3 = await api.audio.playBuffer(wav, { channel: 'voice' });
    assert.equal(r3.ok, true);
    assert.equal(createdSources.length, 2);
    cleanupModResources('voice-ephemeral');
    assert.equal(createdSources[1].stopped, true);
  } finally {
    audio.ctx = savedCtx;
    audio.enabled = savedEnabled;
    _resetModPluginApi();
  }
});

test('EnhancedModsPane & townTalk: renders Localhost port badge and townTalk emits dialogue events', () => {
  const prevDoc = globalThis.document;
  globalThis.document = /** @type {any} */ ({
    createElement: (tag) => new MockElement(tag),
  });

  try {
    _resetModPluginApi();
    _resetModRegistry();
    registerVirtualMod(
      { id: 'badge-mod', name: 'Badge Mod', version: '1.0.0', enabled: true, localPorts: [5000, 80] },
      {},
    );
    discoverMods();

    const body = new MockElement('div');
    drawModsPane(/** @type {any} */ (body), () => {}, { pause: false, online: false });
    const badges = body.querySelectorAll('.tag-local-port');
    assert.equal(badges.length, 1);
    assert.equal(badges[0].textContent, 'Localhost :5000');

    const townTalkSrc = fs.readFileSync('src/scenes/townTalk.js', 'utf8');
    assert.match(townTalkSrc, /emitModEvent\('dialogue:npcSpoke'/);
    assert.match(townTalkSrc, /emitModEvent\('dialogue:closed'/);
    const toneIdx = townTalkSrc.indexOf('_toneTarget = _toneNext;');
    const staticIdx = townTalkSrc.indexOf('const resolvedIsStatic =');
    assert.ok(toneIdx > 0 && staticIdx > toneIdx, 'openTalkWindow must latch _toneTarget before resolving NPC metadata');
    assert.match(townTalkSrc, /const activePerson = isStatic === true \? null : \(_toneTarget \?\? _talkNpc \?\? null\);/);

    const worldModesSrc = fs.readFileSync('src/scenes/worldModes.js', 'utf8');
    const openCalls = worldModesSrc.match(/townTalk\.openTalkWindow\(/g) || [];
    assert.equal(openCalls.length, 2);
    const staticMatches = worldModesSrc.match(/isStatic:\s*true,\s*npcGender:\s*npcData\?\.gender\s*\?\?\s*null/g) || [];
    assert.equal(staticMatches.length, 2);
  } finally {
    _resetModPluginApi();
    _resetModRegistry();
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
  }
});
