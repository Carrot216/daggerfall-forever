// @ts-check
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';
import {
  discoverMods,
  registerVirtualMod,
  readModFile,
  readModFileBytes,
  listModFiles,
  _resetModRegistry,
} from '../../src/systems/mods/modRegistry.js';
import { createModApi, _resetModPluginApi } from '../../src/systems/mods/modPluginApi.js';

const require = createRequire(import.meta.url);
const { createModsStorage } = require('../../app/lib/modsStorage.cjs');

test('ModsStorage: readModFileBytes and listModFiles work safely and block traversal/prefix collisions', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dff-mods-phase-a-'));

  try {
    const storage = createModsStorage(tmpDir);
    const modA = path.join(tmpDir, 'Mods', 'mod');
    const modB = path.join(tmpDir, 'Mods', 'mod2');
    fs.mkdirSync(path.join(modA, 'animations', 'swim'), { recursive: true });
    fs.mkdirSync(path.join(modA, '.hidden'), { recursive: true });
    fs.mkdirSync(path.join(modA, 'node_modules', 'pkg'), { recursive: true });
    fs.mkdirSync(modB, { recursive: true });

    const binaryPayload = new Uint8Array([0x00, 0xff, 0xfe, 0x01, 0x4b, 0x46]);
    fs.writeFileSync(path.join(modA, 'manifest.json'), JSON.stringify({ id: 'mod', name: 'Mod A' }));
    fs.writeFileSync(path.join(modA, 'animations', 'swim', 'swim.kf'), binaryPayload);
    fs.writeFileSync(path.join(modA, '.dff-bundled.json'), '{}');
    fs.writeFileSync(path.join(modA, '.hidden', 'secret.txt'), 'hidden');
    fs.writeFileSync(path.join(modA, 'node_modules', 'pkg', 'index.js'), 'ignored');
    fs.writeFileSync(path.join(modB, 'secret.txt'), 'sibling-secret');

    const readBytes = storage.readModFileBytes('mod', 'animations/swim/swim.kf');
    assert.ok(readBytes instanceof Uint8Array);
    assert.deepEqual(Array.from(readBytes), Array.from(binaryPayload));

    // Traversal and prefix collision checks
    assert.equal(storage.readModFile('mod', '../mod2/secret.txt'), null);
    assert.equal(storage.readModFileBytes('mod', '../mod2/secret.txt'), null);
    assert.equal(storage.readModFileBytes('mod', 'animations/../../mod2/secret.txt'), null);
    assert.deepEqual(storage.listModFiles('mod', '../mod2'), []);

    // Listing ignores hidden files and node_modules, and supports subDir
    const allFiles = storage.listModFiles('mod');
    assert.deepEqual(allFiles, ['animations/swim/swim.kf', 'manifest.json']);

    const animFiles = storage.listModFiles('mod', 'animations');
    assert.deepEqual(animFiles, ['animations/swim/swim.kf']);

    // Oversized binary file (>16 MB) is rejected
    const bigBuf = Buffer.alloc(16 * 1024 * 1024 + 1, 0x2a);
    fs.writeFileSync(path.join(modA, 'oversized.bin'), bigBuf);
    assert.equal(storage.readModFileBytes('mod', 'oversized.bin'), null);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('ModRegistry & createModApi: files.readBytes and files.list work for virtual mods and block invalid paths', () => {
  _resetModPluginApi();
  _resetModRegistry();

  const kfBytes = new Uint8Array([1, 2, 3, 4, 255]);
  registerVirtualMod(
    { id: 'virtual-anim-mod', name: 'Virtual Anim Mod', version: '1.0.0', enabled: true },
    {
      'animations/idle.kf': kfBytes,
      'notes.txt': 'hello',
    },
  );
  discoverMods();

  const api = createModApi('virtual-anim-mod');

  assert.deepEqual(Array.from(api.files.readBytes('animations/idle.kf') || []), [1, 2, 3, 4, 255]);
  assert.equal(readModFile('virtual-anim-mod', 'notes.txt'), 'hello');
  assert.deepEqual(Array.from(readModFileBytes('virtual-anim-mod', 'notes.txt') || []), Array.from(new TextEncoder().encode('hello')));

  assert.deepEqual(api.files.list(), ['animations/idle.kf', 'notes.txt']);
  assert.deepEqual(api.files.list('animations'), ['animations/idle.kf']);
  assert.deepEqual(listModFiles('virtual-anim-mod', 'animations'), ['animations/idle.kf']);

  // Path safety
  assert.equal(api.files.readBytes('../other/file.kf'), null);
  assert.equal(api.files.readBytes('/animations/idle.kf'), null);
  assert.deepEqual(api.files.list('../other'), []);
  assert.deepEqual(api.files.list('/animations'), []);

  _resetModPluginApi();
  _resetModRegistry();
});
