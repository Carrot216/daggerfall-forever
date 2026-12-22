// @ts-check
// The height map read where it lies in WOODS.WLD (src/formats/woodsFile.js heightMapBytes), so a print of the heights
// never loads or hashes the whole 26 MB file.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { heightMapBytes, WoodsFile, MAP_WIDTH, MAP_HEIGHT } from '../../src/formats/woodsFile.js';
import { syntheticWoodsBytes } from '../landformWorld.mjs';

test('the height map is WoodsFile\'s own, and a view of the file: the boot\'s smoothing, written in place, shows in it', () => {
  const bytes = syntheticWoodsBytes();
  const heights = heightMapBytes(bytes);
  assert.ok(heights);
  assert.equal(heights.length, MAP_WIDTH * MAP_HEIGHT);
  const woods = new WoodsFile();
  assert.ok(woods.load(bytes));
  assert.deepEqual(heights, woods.heightMapBuffer);
  bytes[heights.byteOffset + 7] = 99;
  assert.equal(heights[7], 99);
});

test('bytes that start inside a larger buffer are read from where they start', () => {
  const bytes = syntheticWoodsBytes();
  const padded = new Uint8Array(bytes.length + 12);
  padded.set(bytes, 12);
  assert.deepEqual(heightMapBytes(padded.subarray(12)), heightMapBytes(bytes));
});

test('anything that is not WOODS.WLD has no height map', () => {
  const bytes = syntheticWoodsBytes();
  assert.equal(heightMapBytes(null), null);
  assert.equal(heightMapBytes(new Uint8Array(8)), null);
  assert.equal(heightMapBytes(new Uint8Array(4096)), null, 'no map of the Bay\'s size in its header');
  assert.equal(heightMapBytes(bytes.subarray(0, bytes.length - 1)), null, 'a file cut short');
});
