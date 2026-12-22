// @ts-check
// The front door reads the world's first files while the intro plays. These tests run that warm-up over a fake
// IndexedDB and a fake server: it reads from where the boot's data gate will let the boot read, and never asks for a
// folder, wipes a set or writes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { WORLD_FILES } from '../../src/scenes/worldFilesHost.js';

const DATA_SOURCE = readFileSync(new URL('../../src/scenes/dataSource.js', import.meta.url), 'utf8');
const MANIFEST_VERSION = Number(/const MANIFEST_V = (\d+);/.exec(DATA_SOURCE)?.[1]);
const MANIFEST_KEY = '__MANIFEST__';
const bytesOf = (text) => new TextEncoder().encode(text).buffer;
const manifestOf = (version) => bytesOf(JSON.stringify({ v: version, diet: 'full' }));

/** A fake IndexedDB over `store`, which counts its reads and the transactions that asked to write. */
function fakeIndexedDb(store) {
  const asked = { reads: 0, writes: 0 };
  const answer = (value) => { const request = {}; queueMicrotask(() => { request.result = value; request.onsuccess?.(); }); return request; };
  const objectStore = {
    get(key) { asked.reads++; return answer(store.get(key) ?? null); },
    count(key) { return answer(key === undefined ? store.size : Number(store.has(key))); },
  };
  const connection = {
    onclose: null,
    objectStoreNames: { contains: () => true },
    transaction(_names, mode = 'readonly') { if (mode !== 'readonly') asked.writes++; return { objectStore: () => objectStore }; },
  };
  return { asked, open: () => answer(connection) };
}

/** A fake server for `./arena2/NAME`: it serves each file as the text "SERVER NAME" while `serving`, else 404. While
 *  `dropping`, every read but the gate's probe file fails as a dropped connection does. */
function fakeServer() {
  const server = { serving: false, dropping: false, served: 0 };
  globalThis.fetch = /** @type {any} */ (async (url) => {
    server.served++;
    const name = String(url).split('/').pop();
    if (server.dropping && name !== 'ART_PAL.COL') throw new TypeError('Failed to fetch');
    return server.serving ? { ok: true, status: 200, arrayBuffer: async () => bytesOf(`SERVER ${name}`) } : { ok: false, status: 404 };
  });
  return server;
}

test('the world files warm-up reads from where the data gate will let the boot read - a whole, current stored set, or the server when nothing is stored - and never asks, wipes or writes (mutants: a stale set read, a partial set read, a set wiped, the server read over a set, a failure thrown)', async (t) => {
  assert.ok(MANIFEST_VERSION > 0, 'dataSource.js holds its manifest version');
  const had = { indexedDB: globalThis.indexedDB, fetch: globalThis.fetch };
  t.after(() => { globalThis.indexedDB = had.indexedDB; globalThis.fetch = had.fetch; });
  const server = fakeServer();
  const { warmArena2Bytes, getBytes, forgetBytes, REQUIRED_ARENA2 } = await import('../../src/scenes/dataSource.js');
  const forgetAll = () => { for (const name of WORLD_FILES) forgetBytes(name); };

  // @ts-expect-error a browser with no store at all, on a site that serves no game data
  delete globalThis.indexedDB;
  assert.equal(await warmArena2Bytes(WORLD_FILES), 0, 'no store and no server: nothing read, and nothing thrown');

  const store = new Map([...REQUIRED_ARENA2, ...WORLD_FILES].map((name) => [name, bytesOf(name)]));
  store.set(MANIFEST_KEY, manifestOf(MANIFEST_VERSION - 1));
  const fake = fakeIndexedDb(store);
  globalThis.indexedDB = /** @type {any} */ (fake);
  server.serving = true;
  assert.equal(await warmArena2Bytes(WORLD_FILES), 0, 'a set of an older diet is the gate\'s own to wipe, and the server is not read over it');

  store.set(MANIFEST_KEY, manifestOf(MANIFEST_VERSION));
  store.delete('MONSTER.BSA');
  const storedBefore = store.size;
  assert.equal(await warmArena2Bytes(WORLD_FILES), 0, 'a set missing a required file is the gate\'s own to wipe');
  assert.equal(store.size, storedBefore, 'and the warm-up wiped none of it');
  assert.equal(server.served, 1, 'the server was asked only on the site with no store');

  store.set('MONSTER.BSA', bytesOf('MONSTER.BSA'));
  assert.equal(await warmArena2Bytes([...WORLD_FILES, 'NOT_STORED.DAT']), WORLD_FILES.length, 'a whole set: each stored world file read once');
  const readsAfterWarm = fake.asked.reads;
  assert.equal(new TextDecoder().decode(await getBytes('blocks.bsa')), 'BLOCKS.BSA', 'the boot\'s read finds it in memory');
  assert.equal(fake.asked.reads, readsAfterWarm, 'with no read of the store');
  assert.equal(await warmArena2Bytes(WORLD_FILES), 0, 'a second warm-up reads nothing again');
  assert.equal(server.served, 1, 'never the server over a whole set');

  forgetAll();
  store.clear();
  server.dropping = true;
  await assert.doesNotReject(warmArena2Bytes(WORLD_FILES), 'a read that fails is the boot\'s own to say');
  server.dropping = false;
  forgetAll();
  const servedBefore = server.served;
  assert.equal(await warmArena2Bytes(WORLD_FILES), WORLD_FILES.length, 'nothing stored and a server that serves (the desktop app): read from the server');
  assert.equal(new TextDecoder().decode(await getBytes('WOODS.WLD')), 'SERVER WOODS.WLD', 'and the boot\'s read finds it in memory');
  assert.equal(server.served - servedBefore, 1 + WORLD_FILES.length, 'its probe and each file, once');
  assert.equal(fake.asked.writes, 0, 'never a write');
  forgetAll();
});

test('the front door starts the warm-up beside the world host\'s chunks, and a failed early read beside a realm join is said where the boot awaits it, never as an unhandled rejection (mutants: the warm-up never started; the early read unguarded)', async (t) => {
  const MAIN = readFileSync(new URL('../../src/main.js', import.meta.url), 'utf8');
  const chunks = MAIN.indexOf("import('./scenes/world.js').catch(() => {});");
  const warm = MAIN.indexOf("import('./scenes/worldFilesHost.js').then((files) => files.warmWorldFiles()).catch(() => {});");
  assert.ok(chunks > 0 && warm > chunks, 'main.js warms the files right after the world host\'s chunks');

  const had = { indexedDB: globalThis.indexedDB, fetch: globalThis.fetch };
  t.after(() => { globalThis.indexedDB = had.indexedDB; globalThis.fetch = had.fetch; });
  // @ts-expect-error no store, and a server whose reads fail
  delete globalThis.indexedDB;
  globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
  const unhandled = [];
  const onUnhandled = (reason) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  t.after(() => process.off('unhandledRejection', onUnhandled));
  const { readWorldFilesBesideJoin } = await import('../../src/scenes/worldFilesHost.js');
  const early = readWorldFilesBesideJoin();
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.deepEqual(unhandled, [], 'nothing unhandled while the join waits');
  await assert.rejects(early, /Failed to fetch/, 'the boot hears the failure where it awaits the files');
});
