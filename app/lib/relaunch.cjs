// @ts-check
// Every restart of the app: one rule for the loader and the shell.
//
// On Linux the app runs from its AppImage, which mounts itself in a folder that goes when the app quits, or unpacks
// itself into one with --appimage-extract-and-run. A restart starts the AppImage file, never the binary in that folder.
// Electron's relaunch cannot: its helper runs with no-new-privileges, so the AppImage's setuid mount helper fails. Node's
// spawn sets no such flag, so a shell it starts waits for this copy to end, then starts the AppImage.
'use strict';

const path = require('node:path');
const { spawn } = require('node:child_process');

/** The AppImage switch that unpacks it instead of mounting it, for a PC without FUSE. It must come first. */
const EXTRACT_AND_RUN_SWITCH = '--appimage-extract-and-run';
/** The start of the name of the folder an AppImage unpacks itself into. */
const EXTRACTED_FOLDER_PREFIX = 'appimage_extracted_';
/** The longest the restart waits, in seconds, for the AppImage that unpacked this copy to delete its folder. */
const UNPACKED_CLEANUP_WAIT_SECONDS = 20;
/** The name the restart's shell runs under, as `ps` shows it. */
const STARTER_NAME = 'dfo-restart';

/**
 * The restart's shell. Its input is a pipe whose only writer is this copy, so `cat` ends when this copy ends, however
 * it ends. `$1` is a process to wait for after that, or empty. The rest is the command it becomes.
 */
const WAIT_THEN_START = [
  'cat >/dev/null',
  'waited=0',
  `while [ -n "$1" ] && [ "$waited" -lt ${UNPACKED_CLEANUP_WAIT_SECONDS} ] && kill -0 "$1" 2>/dev/null; do`,
  '  waited=$((waited + 1))',
  '  sleep 1',
  'done',
  'shift',
  'exec "$@"',
].join('\n');

/** The restart's shells, held so the pipe each waits on stays open until this copy ends. */
const heldStarters = [];

/**
 * Start this copy again with `args` once it has ended; the caller quits the app. Under an AppImage (APPIMAGE), a shell
 * started from Node starts the AppImage file, unpacked again when this run was unpacked. Elsewhere, Electron's relaunch.
 * @param {{ relaunch: (options: { args: string[] }) => void }} app  Electron's app
 * @param {string[]} args  the arguments, the executable left out
 * @param {{ env?: Record<string, string | undefined>, execPath?: string, parentPid?: number,
 *   spawnProcess?: typeof spawn }} [running]  this process's environment, executable and parent, and the spawn to use
 * @returns {void}
 */
function relaunchApp(
  app,
  args,
  { env = process.env, execPath = process.execPath, parentPid = process.ppid, spawnProcess = spawn } = {},
) {
  const appImage = env.APPIMAGE;
  if (!appImage) {
    app.relaunch({ args });
    return;
  }
  const isUnpacked = path.posix.basename(path.posix.dirname(execPath)).startsWith(EXTRACTED_FOLDER_PREFIX);
  // an unpacked run's parent is the AppImage that unpacked it, which deletes the folder after this copy ends
  const waitFor = isUnpacked ? String(parentPid) : '';
  const command = isUnpacked ? [appImage, EXTRACT_AND_RUN_SWITCH, ...args] : [appImage, ...args];
  const starter = spawnProcess('/bin/sh', ['-c', WAIT_THEN_START, STARTER_NAME, waitFor, ...command], {
    detached: true,
    stdio: ['pipe', 'ignore', 'ignore'],
    env,
  });
  starter.on('error', (error) => console.warn('[shell] the restart could not start:', error.message));
  // neither the shell nor its pipe keeps this copy running: the pipe stays open, unwatched, until this copy ends
  starter.unref();
  /** @type {import('node:net').Socket | null} */ (starter.stdin)?.unref();
  heldStarters.push(starter);
}

module.exports = { EXTRACT_AND_RUN_SWITCH, STARTER_NAME, WAIT_THEN_START, relaunchApp };
