// The world frame's kept pixel walk (frameKept.js createNearestFirstWalk + farRing.js BuiltPixels.revision).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createNearestFirstWalk } from '../../src/scenes/frameKept.js';
import { BuiltPixels } from '../../src/render/farRing.js';

function pixelMap(count, cx, cy, seed = 7) {
  const built = new Map();
  for (let i = 0; i < count; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const px = cx + (seed % 13) - 6;
    const py = cy + ((seed >> 8) % 13) - 6;
    built.set(`${px},${py}#${i}`, { px, py, name: i });
  }
  return built;
}

function freshOrder(built, cx, cy) {
  const fresh = [];
  for (const p of built.values()) fresh.push({ p, d: (p.px - cx) ** 2 + (p.py - cy) ** 2 });
  return fresh.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
}

test('createNearestFirstWalk lists every built pixel nearest first and matches a fresh sort', () => {
  const kept = [];
  const walk = createNearestFirstWalk();
  for (const [count, cx, cy] of [[120, 1000, 600], [120, 1001, 600], [40, 1001, 601], [0, 0, 0]]) {
    const built = pixelMap(count, cx, cy, count + cx);
    walk(kept, built, cx, cy);
    const fresh = freshOrder(built, cx, cy);
    assert.equal(kept.length, built.size);
    assert.deepEqual(kept.map((p) => p.name), fresh.map((f) => f.p.name));
    assert.deepEqual(kept.map((p) => p._dist2), fresh.map((f) => f.d));
  }
});

test('createNearestFirstWalk re-sorts only when BuiltPixels.revision or player pixel moves', () => {
  const kept = [];
  const walk = createNearestFirstWalk();
  const built = new BuiltPixels(pixelMap(120, 1000, 600));
  const matches = (cx, cy, why) =>
    assert.deepEqual(kept.map((p) => p.name), freshOrder(built, cx, cy).map((f) => f.p.name), why);
  walk(kept, built, 1000, 600);
  matches(1000, 600, 'first frame sorts');
  kept.reverse();
  walk(kept, built, 1000, 600);
  assert.equal(kept[kept.length - 1].name, freshOrder(built, 1000, 600)[0].p.name, 'unchanged: not re-sorted');
  kept.reverse();
  walk(kept, built, 1001, 600);
  matches(1001, 600, 'new pixel: re-sorted');
  built.set('new,pixel', { px: 1001, py: 600, name: 'added' });
  walk(kept, built, 1001, 600);
  matches(1001, 600, 'pixel added');
  assert.equal(kept[0].name, 'added');
  built.set('new,pixel', { px: 1001, py: 600, name: 'replaced' });
  walk(kept, built, 1001, 600);
  assert.ok(kept.some((p) => p.name === 'replaced') && !kept.some((p) => p.name === 'added'));
  built.delete('new,pixel');
  walk(kept, built, 1001, 600);
  assert.ok(!kept.some((p) => p.name === 'replaced') && kept.length === built.size);
  built.clear();
  walk(kept, built, 1001, 600);
  assert.equal(kept.length, 0);
});
