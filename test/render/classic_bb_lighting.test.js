import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function bbFsSource() {
  const src = readFileSync(join(root, 'src', 'render', 'renderer.js'), 'utf8');
  const start = src.indexOf('const BB_FS = `');
  assert.ok(start >= 0, 'BB_FS declaration not found in renderer.js');
  const end = src.indexOf('`;', start);
  assert.ok(end > start, 'BB_FS closing backtick not found');
  return src.slice(start, end);
}

/** Exact JS mirror of the BB_FS point-light accumulation and soft-knee shoulder. */
function classicBbPointAcc(worldPos, camPos, lights, winLight = [0, 0, 0]) {
  const ex = camPos[0] - worldPos[0];
  const ez = camPos[2] - worldPos[2];
  const eyeLen = Math.hypot(ex, ez);
  const fx = eyeLen > 1e-4 ? ex / eyeLen : 0;
  const fz = eyeLen > 1e-4 ? ez / eyeLen : 1;

  let r = 0;
  let g = 0;
  let b = 0;
  for (let i = 0; i < Math.min(16, lights.length); i++) {
    const l = lights[i];
    const lx = l.pos[0] - worldPos[0];
    const ly = l.pos[1] - worldPos[1];
    const lz = l.pos[2] - worldPos[2];
    const d = Math.hypot(lx, ly, lz);
    const att = Math.max(0, Math.min(1, 1 - d / l.range));
    const invD = 1 / Math.max(d, 1e-4);
    const dot = fx * (lx * invD) + fz * (lz * invD);
    const face = 0.25 + 0.60 * (0.5 * dot + 0.5);
    const k = att * att * face;
    r += k * l.color[0];
    g += k * l.color[1];
    b += k * l.color[2];
  }

  r += winLight[0];
  g += winLight[1];
  b += winLight[2];

  const pointPeak = Math.max(r, g, b);
  if (pointPeak > 0.65) {
    const over = pointPeak - 0.65;
    const compressed = 0.65 + (over * 0.40) / (over + 0.40);
    const s = compressed / pointPeak;
    r *= s;
    g *= s;
    b *= s;
  }
  return [r, g, b];
}

function oldBbPointAcc(worldPos, lights) {
  let r = 0;
  let g = 0;
  let b = 0;
  for (let i = 0; i < Math.min(16, lights.length); i++) {
    const l = lights[i];
    const d = Math.hypot(l.pos[0] - worldPos[0], l.pos[1] - worldPos[1], l.pos[2] - worldPos[2]);
    const att = Math.max(0, Math.min(1, 1 - d / l.range));
    const k = att * att;
    r += k * l.color[0];
    g += k * l.color[1];
    b += k * l.color[2];
  }
  return [r, g, b];
}

test('BB_FS contains horizontal wrap-diffuse, anti-NaN guards, pinned lines, and soft-knee shoulder', () => {
  const bb = bbFsSource();
  assert.ok(bb.includes('vec3 toEye = vec3(uCamPos.x - vBBWorld.x, 0.0, uCamPos.z - vBBWorld.z);'));
  assert.ok(bb.includes('vec3 faceN = eyeLen > 1e-4 ? toEye / eyeLen : vec3(0.0, 0.0, 1.0);'));
  assert.ok(bb.includes('float att = clamp(1.0 - d / uPointLights[i].w, 0.0, 1.0);'));
  assert.ok(bb.includes('float face = 0.25 + 0.60 * (0.5 * dot(faceN, toL / max(d, 1e-4)) + 0.5);'));
  assert.ok(bb.includes('pointAcc += att * att * face * uPointColors[i];'));
  assert.ok(bb.includes('pointAcc += winLit(vBBWorld, vec3(0.0), 1.0, 1.0);'));
  assert.ok(bb.includes('if (pointPeak > 0.65) {'));
  assert.ok(bb.includes('float compressed = 0.65 + (over * 0.40) / (over + 0.40);'));
  assert.ok(bb.includes('pointAcc *= compressed / pointPeak;'));
  assert.ok(!bb.includes('uClusterGrid') && !bb.includes('elCluster'));
});

test('multi-light tavern prevents yellow-white blowout and preserves hue ratio', () => {
  const ambient = 0.18;
  const npc = [0, 0, 0];
  const cam = [0, 0, 4]; // NPC faces +Z toward camera
  const tavernLights = [
    // Hanging lantern (rec 25): range 15, intensity 1.4, [1.0, 0.98, 0.64], 3.5m overhead
    { pos: [0, 3.5, 0], range: 15, color: [1.0 * 1.4, 0.98 * 1.4, 0.64 * 1.4] },
    // Fireplace behind NPC (rec 0): range 20, intensity 1.1, [0.95, 0.91, 0.63], 2m behind
    { pos: [0, 0, -2], range: 20, color: [0.95 * 1.1, 0.91 * 1.1, 0.63 * 1.1] },
    // Second lantern 6m away to the side
    { pos: [6, 2.5, 1], range: 15, color: [1.0 * 1.4, 0.98 * 1.4, 0.64 * 1.4] },
  ];

  const oldAcc = oldBbPointAcc(npc, tavernLights);
  const oldPeak = ambient + Math.max(...oldAcc);
  assert.ok(oldPeak > 2.2, `expected old shader peak > 2.2, got ${oldPeak}`);

  const acc = classicBbPointAcc(npc, cam, tavernLights);
  const total = [ambient + acc[0], ambient + acc[1], ambient + acc[2]];
  const totalPeak = Math.max(...total);
  assert.ok(totalPeak < 1.15, `expected bounded tavern peak < 1.15, got ${totalPeak}`);

  // Pale skin and white apron should stay below clipping (1.0) on all channels.
  for (const [label, albedo] of [
    ['pale skin', [0.75, 0.60, 0.45]],
    ['white apron', [0.85, 0.85, 0.85]],
  ]) {
    const lit = albedo.map((c, i) => c * total[i]);
    for (const ch of lit) {
      assert.ok(ch < 1.0, `${label} clipped channel: ${lit.join(', ')}`);
    }
  }

  // Hue ratio preserved through soft-knee scaling (compare against uncompressed wrap sum).
  const rawWrap = tavernLights.reduce(
    (sum, l) => {
      const lx = l.pos[0] - npc[0];
      const ly = l.pos[1] - npc[1];
      const lz = l.pos[2] - npc[2];
      const d = Math.hypot(lx, ly, lz);
      const att = Math.max(0, Math.min(1, 1 - d / l.range));
      const face = 0.25 + 0.60 * (0.5 * (lz / Math.max(d, 1e-4)) + 0.5);
      const k = att * att * face;
      return [sum[0] + k * l.color[0], sum[1] + k * l.color[1], sum[2] + k * l.color[2]];
    },
    [0, 0, 0],
  );
  assert.ok(Math.abs(acc[1] / acc[0] - rawWrap[1] / rawWrap[0]) < 1e-9);
  assert.ok(Math.abs(acc[2] / acc[0] - rawWrap[2] / rawWrap[0]) < 1e-9);
});

test('multi-light tavern + player torch brightens NPC naturally while staying bounded', () => {
  const ambient = 0.18;
  const npc = [0, 0, 0];
  const cam = [0, 0, 4];
  const baseLights = [
    { pos: [0, 3.5, 0], range: 15, color: [1.0 * 1.4, 0.98 * 1.4, 0.64 * 1.4] },
    { pos: [0, 0, -2], range: 20, color: [0.95 * 1.1, 0.91 * 1.1, 0.63 * 1.1] },
    { pos: [6, 2.5, 1], range: 15, color: [1.0 * 1.4, 0.98 * 1.4, 0.64 * 1.4] },
  ];
  const withTorch = [...baseLights, { pos: [0, 0, 2], range: 14, color: [1, 1, 1] }];

  const accBase = classicBbPointAcc(npc, cam, baseLights);
  const accTorch = classicBbPointAcc(npc, cam, withTorch);
  const peakBase = ambient + Math.max(...accBase);
  const peakTorch = ambient + Math.max(...accTorch);

  assert.ok(peakTorch > peakBase, 'player torch should brighten the NPC');
  assert.ok(peakTorch < 1.23, `expected tavern + torch peak < 1.23, got ${peakTorch}`);
});

test('horizontal wrap-diffuse weights front, overhead, and back lights properly', () => {
  const npc = [0, 0, 0];
  const cam = [0, 0, 5]; // faceN = (0, 0, +1)
  const mk = (pos) => [{ pos, range: 20, color: [0.5, 0.5, 0.5] }];

  const front = classicBbPointAcc(npc, cam, mk([0, 0, 4]))[0];
  const overhead = classicBbPointAcc(npc, cam, mk([0, 4, 0]))[0];
  const back = classicBbPointAcc(npc, cam, mk([0, 0, -4]))[0];

  assert.ok(Math.abs(front / back - 0.85 / 0.25) < 1e-6, `front/back ratio ${front / back}`);
  assert.ok(Math.abs(overhead / front - 0.55 / 0.85) < 1e-6, `overhead/front ratio ${overhead / front}`);
});

test('single dungeon torch / night street lantern below 0.65 knee passes through uncompressed', () => {
  const npc = [0, 0, 0];
  const cam = [0, 0, 6];
  const light = { pos: [0, 1, 3], range: 12, color: [0.9, 0.7, 0.4] };
  const acc = classicBbPointAcc(npc, cam, [light]);

  const lx = light.pos[0] - npc[0];
  const ly = light.pos[1] - npc[1];
  const lz = light.pos[2] - npc[2];
  const d = Math.hypot(lx, ly, lz);
  const att = 1 - d / light.range;
  const face = 0.25 + 0.60 * (0.5 * (lz / d) + 0.5);
  const expected = light.color.map((c) => att * att * face * c);

  assert.ok(Math.max(...expected) < 0.65);
  for (let i = 0; i < 3; i++) {
    assert.ok(Math.abs(acc[i] - expected[i]) < 1e-12);
  }
});

test('anti-NaN edge cases and auto-emissive flat invariance', () => {
  // Camera directly on billboard XZ and light at exact billboard position.
  const acc = classicBbPointAcc([1, 2, 3], [1, 5, 3], [{ pos: [1, 2, 3], range: 10, color: [1, 0.9, 0.7] }]);
  for (const ch of acc) {
    assert.ok(Number.isFinite(ch) && ch >= 0, `expected finite non-negative channel, got ${ch}`);
  }

  // Zero point lights (e.g. daytime exterior).
  const empty = classicBbPointAcc([0, 0, 0], [0, 0, 5], []);
  assert.deepEqual(empty, [0, 0, 0]);

  // Auto-emissive flat: albedo = max(tex - emission, 0) => 0, so output == emission.
  const tex = [0.9, 0.6, 0.2];
  const emission = [0.9, 0.6, 0.2];
  const albedo = tex.map((c, i) => Math.max(c - emission[i], 0));
  const out = albedo.map((c, i) => c * (0.18 + acc[i]) + emission[i]);
  assert.deepEqual(out, emission);
});
