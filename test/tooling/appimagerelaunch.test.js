// A restart of the app on Linux starts its AppImage file again, never the binary inside the folder the AppImage made,
// and never through Electron's relaunch, whose helper runs with no-new-privileges and so cannot mount the AppImage. A
// shell started from Node waits for the old copy to end, then starts it. Every restart goes through app/lib/relaunch.cjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { EXTRACT_AND_RUN_SWITCH, STARTER_NAME, WAIT_THEN_START, relaunchApp } = require('../../app/lib/relaunch.cjs');

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const RELAUNCH_MODULE = fileURLToPath(new URL('../../app/lib/relaunch.cjs', import.meta.url));

const APPIMAGE_FILE = '/home/player/Games/Daggerfall-Forever-linux-x86_64.AppImage';
const MOUNTED_BINARY = '/tmp/.mount_DaggerAbC123/daggerfall-js-app';
const UNPACKED_BINARY = '/tmp/appimage_extracted_0f1e2d3c4b5a69788796a5b4c3d2e1f0/daggerfall-js-app';
const UNPACKING_APPIMAGE_PID = 4242;
/** Only Linux runs AppImages, and only it has /proc's NoNewPrivs line. */
const NOT_LINUX = process.platform !== 'linux';
/** A real restart takes a few seconds: past this, the test fails instead of waiting on. */
const REAL_RUN = { skip: NOT_LINUX, timeout: 20000 };

/** A stand-in for Electron's app that records its relaunches. */
function fakeApp() {
  const relaunches = [];
  return { relaunch: (options) => relaunches.push(options), relaunches };
}

/** A stand-in for Node's spawn that records each start and what was done with the child. */
function fakeSpawn() {
  const starts = [];
  const spawnProcess = (file, args, options) => {
    const child = {
      listeners: [],
      unrefs: 0,
      stdinUnrefs: 0,
      on: (event, listener) => child.listeners.push(event),
      unref: () => (child.unrefs += 1),
      stdin: { unref: () => (child.stdinUnrefs += 1) },
    };
    starts.push({ file, args, options, child });
    return child;
  };
  return { spawnProcess, starts };
}

test('a copy that is not an AppImage restarts through Electron, with the same arguments', () => {
  const app = fakeApp();
  const { spawnProcess, starts } = fakeSpawn();
  relaunchApp(app, ['--private-server'], { env: {}, execPath: 'C:\\Games\\Daggerfall Forever.exe', spawnProcess });
  relaunchApp(app, ['--play'], { env: { APPIMAGE: '' }, execPath: MOUNTED_BINARY, spawnProcess });
  assert.deepEqual(app.relaunches, [{ args: ['--private-server'] }, { args: ['--play'] }]);
  assert.equal(starts.length, 0);
});

test('a mounted AppImage restarts from a shell Node starts, never through Electron', () => {
  const app = fakeApp();
  const { spawnProcess, starts } = fakeSpawn();
  const args = ['--private-server'];
  const env = { APPIMAGE: APPIMAGE_FILE, HOME: '/home/player' };
  relaunchApp(app, args, { env, execPath: MOUNTED_BINARY, parentPid: UNPACKING_APPIMAGE_PID, spawnProcess });
  assert.deepEqual(app.relaunches, [], "Electron's helper would start it with no-new-privileges");
  assert.equal(starts.length, 1);
  const [{ file, args: shellArgs, options, child }] = starts;
  assert.equal(file, '/bin/sh');
  assert.deepEqual(shellArgs, ['-c', WAIT_THEN_START, STARTER_NAME, '', APPIMAGE_FILE, '--private-server']);
  assert.deepEqual(options, { detached: true, stdio: ['pipe', 'ignore', 'ignore'], env });
  assert.deepEqual(child.listeners, ['error'], 'a shell that cannot start is logged, not thrown');
  assert.deepEqual([child.unrefs, child.stdinUnrefs], [1, 1], 'neither keeps this copy running');
  assert.deepEqual(args, ['--private-server'], 'the arguments handed in are not changed');
});

test('an unpacked AppImage restarts unpacked, its switch first, after the AppImage that unpacked it ends', () => {
  const { spawnProcess, starts } = fakeSpawn();
  const env = { APPIMAGE: APPIMAGE_FILE };
  relaunchApp(fakeApp(), ['--play'], { env, execPath: UNPACKED_BINARY, parentPid: UNPACKING_APPIMAGE_PID, spawnProcess });
  assert.equal(EXTRACT_AND_RUN_SWITCH, '--appimage-extract-and-run');
  assert.deepEqual(starts[0].args.slice(3), [String(UNPACKING_APPIMAGE_PID), APPIMAGE_FILE, EXTRACT_AND_RUN_SWITCH, '--play']);
});

test('every restart in the shell goes through the one rule', () => {
  const source = read('app/main.cjs');
  assert.doesNotMatch(source, /app\.relaunch\(/, 'app/main.cjs never calls Electron\'s relaunch itself');
  assert.match(source, /const \{ relaunchApp \} = require\('\.\/(?:lib\/)?relaunch\.cjs'\);/);
  assert.equal(source.match(/\brelaunchApp\(app, /g)?.length, 2, 'the launcher Restart and post-update relaunch');
});

/**
 * A temp folder with a stand-in AppImage that writes its arguments and its NoNewPrivs line to `mark` when it runs.
 * @returns {{ folder: string, appImage: string, mark: string }}
 */
function fakeAppImageFolder() {
  const folder = mkdtempSync(join(tmpdir(), 'dfo-restart-'));
  const appImage = join(folder, 'Daggerfall-Forever.AppImage');
  const mark = join(folder, 'started');
  writeFileSync(appImage, '#!/bin/sh\n{ printf \'%s\\n\' "$@"; grep NoNewPrivs /proc/self/status; } > "$DFO_MARK.part"\nmv "$DFO_MARK.part" "$DFO_MARK"\n');
  chmodSync(appImage, 0o755);
  return { folder, appImage, mark };
}

/**
 * Run an old copy in its own Node process: it restarts through relaunchApp, says whether the AppImage started while it
 * still ran, and ends.
 * @param {{ appImage: string, mark: string, execPath: string, parentPid?: number, args: string[], lingerMs: number }} copy
 * @returns {Promise<string>} what the old copy said
 */
function runOldCopy({ appImage, mark, execPath, parentPid, args, lingerMs }) {
  const script = `
    const { existsSync } = require('node:fs');
    const { relaunchApp } = require(${JSON.stringify(RELAUNCH_MODULE)});
    const env = { ...process.env, APPIMAGE: ${JSON.stringify(appImage)}, DFO_MARK: ${JSON.stringify(mark)} };
    relaunchApp({ relaunch: () => { throw new Error('Electron relaunch'); } }, ${JSON.stringify(args)},
      { env, execPath: ${JSON.stringify(execPath)}, parentPid: ${JSON.stringify(parentPid ?? 0)} });
    setTimeout(() => process.stdout.write(existsSync(${JSON.stringify(mark)}) ? 'started early' : 'not started'), ${lingerMs});
  `;
  return new Promise((resolve, reject) => {
    const copy = spawn(process.execPath, ['-e', script], { stdio: ['ignore', 'pipe', 'inherit'] });
    let output = '';
    copy.stdout.on('data', (chunk) => (output += chunk));
    copy.on('error', reject);
    copy.on('close', (code) => (code === 0 ? resolve(output) : reject(new Error(`old copy exited ${code}`))));
  });
}

/**
 * The file's text once it appears.
 * @param {string} file
 * @param {number} timeoutMs
 * @returns {Promise<string>}
 */
async function waitForFile(file, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (!existsSync(file)) {
    if (Date.now() > deadline) throw new Error(`${file} never appeared`);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return readFileSync(file, 'utf8');
}

const noNewPrivsLine = () => readFileSync('/proc/self/status', 'utf8').match(/^NoNewPrivs:.*$/m)?.[0];

test('a real restart: the AppImage starts once the old copy has ended, with no flag that stops its mount', REAL_RUN, async () => {
  const { appImage, mark } = fakeAppImageFolder();
  const output = await runOldCopy({ appImage, mark, execPath: MOUNTED_BINARY, args: ['--private-server'], lingerMs: 600 });
  assert.equal(output, 'not started', 'the restart waits for the old copy to end');
  const lines = (await waitForFile(mark, 5000)).trim().split('\n');
  assert.deepEqual(lines, ['--private-server', noNewPrivsLine()], 'its arguments, and no no-new-privileges this test runs without');
});

test('a real unpacked restart also waits for the AppImage that unpacked it to end', REAL_RUN, async () => {
  const { appImage, mark } = fakeAppImageFolder();
  const unpacker = spawn('sleep', ['3'], { stdio: 'ignore' });
  const unpackerEnded = new Promise((resolve) => unpacker.on('exit', resolve));
  await runOldCopy({ appImage, mark, execPath: UNPACKED_BINARY, parentPid: unpacker.pid, args: ['--play'], lingerMs: 0 });
  await new Promise((resolve) => setTimeout(resolve, 1500));
  assert.equal(unpacker.exitCode, null, 'the unpacking AppImage still runs');
  assert.equal(existsSync(mark), false, 'the old copy has ended, but the unpacking AppImage has not');
  await unpackerEnded;
  const lines = (await waitForFile(mark, 5000)).trim().split('\n');
  assert.deepEqual(lines.slice(0, 2), [EXTRACT_AND_RUN_SWITCH, '--play']);
});
