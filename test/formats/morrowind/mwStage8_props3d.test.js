import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  MW_PROPS_BUDGET,
  MW_PROPS_RADIUS,
  MW_PROP_SPECS,
  mwPropSpecOf,
  propYawFor,
  measureNifPassBounds,
  computePropScale,
  computePropModelMatrix,
} from '../../../src/formats/morrowind/mwPropsMap.js';
import { createMwPropsLayer } from '../../../src/scenes/mwProps3d.js';
import { morrowindDataGeneration } from '../../../src/scenes/dataSource.js';
import { MwBsaFile } from '../../../src/formats/morrowind/mwBsaFile.js';
import { parseNif } from '../../../src/formats/morrowind/mwNifFile.js';
import { flattenNif } from '../../../src/formats/morrowind/mwNifMesh.js';
import { correctTexturePath } from '../../../src/formats/morrowind/mwTexture.js';
import { FEATURES, checkFeature } from '../../../src/systems/features.js';
import { whereIs } from '../../../src/ui/settings/settingsMap.js';
import { getPref } from '../../../src/systems/uiPrefs.js';

const RETAIL_BSA_PATH = 'D:\\Steam\\steamapps\\common\\Morrowind\\Data Files\\Morrowind.bsa';
const HAS_RETAIL_BSA = fs.existsSync(RETAIL_BSA_PATH);

function transformPointMat4(m, x, y, z) {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
  ];
}

test('Stage 8: settings contract (Off / Near / Full, default Near) & 26-locale parity', () => {
  const feat = FEATURES.find((f) => f.id === 'mw-props-3d');
  assert.ok(feat, 'Missing feat:mw-props-3d');
  assert.deepEqual(checkFeature(feat), []);
  assert.equal(feat.control.initial, 'near');
  assert.equal(feat.control.classic, 'off');
  assert.deepEqual(feat.control.tiers.map((t) => t[0]), ['off', 'near', 'full']);
  const loc = whereIs('feat:mw-props-3d');
  assert.equal(loc?.tab?.id, 'combat');
  assert.equal(loc?.section?.id, 'morrowind');
  assert.equal(getPref('mwProps3d'), 'near');

  const localeDirs = fs.readdirSync('locales').filter((d) => fs.statSync(path.join('locales', d)).isDirectory());
  assert.equal(localeDirs.length, 26);
  const reqKeys = [
    'features.mwProps3d.title',
    'features.mwProps3d.note',
    'features.mwProps3d.near',
    'features.mwProps3d.full',
  ];
  const enCsv = fs.readFileSync('locales/en/Port_Strings.csv', 'utf8');
  for (const lang of localeDirs) {
    const csv = fs.readFileSync(path.join('locales', lang, 'Port_Strings.csv'), 'utf8');
    for (const k of reqKeys) {
      assert.ok(csv.includes(`${k},`), `${lang} missing ${k}`);
    }
    if (lang !== 'en') {
      const enTitle = enCsv.match(/features\.mwProps3d\.title,([^\r\n]+)/)?.[1];
      const langTitle = csv.match(/features\.mwProps3d\.title,([^\r\n]+)/)?.[1];
      assert.notEqual(langTitle, enTitle, `${lang} must have genuine translation, not English copy-paste`);
    }
  }
});

test('Stage 8: exact AABB floor-snapping, footprint clamping & deterministic yaw', () => {
  // Simulate a mesh whose Z is entirely negative in NIF space (like furn_de_firepit_f_01.nif: Z[-93..-45])
  const batches = [{
    positions: new Float32Array([
      -80, -80, -93,
      80, -80, -93,
      80, 80, -45,
      -80, 80, -45,
    ]),
  }];
  const bounds = measureNifPassBounds(batches);
  assert.ok(bounds);
  const flatSize = { w: 1.2, h: 0.9 };
  const base = [10, 2.5, -4];
  const m = computePropModelMatrix(base, flatSize, bounds, { gridYaw: false, scaleBias: 1.0 });
  assert.ok(m);

  let minY = Infinity, maxY = -Infinity, sumX = 0, sumZ = 0;
  for (let i = 0; i < 4; i++) {
    const p = transformPointMat4(m, batches[0].positions[i * 3], batches[0].positions[i * 3 + 1], batches[0].positions[i * 3 + 2]);
    if (p[1] < minY) minY = p[1];
    if (p[1] > maxY) maxY = p[1];
    sumX += p[0];
    sumZ += p[2];
  }
  assert.ok(Math.abs(minY - 2.5) < 1e-4, `Expected minY=2.5, got ${minY}`);
  assert.ok(Math.abs(sumX / 4 - 10) < 1e-4, `Expected center X=10, got ${sumX / 4}`);
  assert.ok(Math.abs(sumZ / 4 - (-4)) < 1e-4, `Expected center Z=-4, got ${sumZ / 4}`);

  // Scale is clamped by footprint so wide firepit never balloons
  const s = computePropScale(flatSize, bounds, 1.0);
  assert.ok(s >= 0.45 && s <= 1.45);
  assert.ok(Math.max(bounds.w, bounds.d) * s <= flatSize.w * 1.15 + 1e-4);

  // Grid yaw is strictly 90-degree quantized
  const y = propYawFor(3.2, 0, -7.8, true);
  assert.equal(Math.round(y / (Math.PI / 2)) * (Math.PI / 2), y);

  // Anti-NaN guard
  assert.equal(computePropModelMatrix([NaN, 0, 0], flatSize, bounds), null);
  assert.equal(computePropModelMatrix(null, flatSize, bounds), null);
});

test('Stage 8: budget cap, 24m/40m radius culling, castOnly zero-double-draw & toggle off', () => {
  assert.equal(MW_PROPS_RADIUS.near, 24);
  assert.equal(MW_PROPS_RADIUS.full, 40);

  const drawCalls = [];
  const renderer = {
    drawCharacter(mesh, modelMatrix, opts) {
      drawCalls.push({ mesh, modelMatrix, opts });
    },
  };
  const fakeMesh = { id: 'barrel' };
  const fakeBounds = { minX: -0.4, maxX: 0.4, minY: -0.5, maxY: 0.5, minZ: -0.4, maxZ: 0.4, w: 0.8, h: 1.0, d: 0.8, cx: 0, cz: 0 };
  const cache = {
    version: 1,
    templates: new Map([
      ['meshes/o/contain_barrel_01.nif', { status: 'ready', mesh: fakeMesh, bounds: fakeBounds }],
    ]),
  };
  let budget = MW_PROPS_BUDGET.near; // 32
  let radius = MW_PROPS_RADIUS.near; // 24
  const layer = createMwPropsLayer(renderer, {
    getCache: () => cache,
    getBudget: () => budget,
    getRadius: () => radius,
    hasData: () => true,
  });

  const batches = [];
  for (let i = 0; i < 40; i++) {
    const b = { castOnly: undefined, _dead: false };
    batches.push(b);
    layer.add(205, 24, b, [i * 0.5, 0, 0], { w: 0.8, h: 1.0 });
  }
  // Also add one prop at 30m (culled in Near=24m, active in Full=40m)
  const farBatch = { castOnly: undefined, _dead: false };
  layer.add(205, 24, farBatch, [30, 0, 0], { w: 0.8, h: 1.0 });

  assert.equal(layer.draw([0, 0, 0]), 32);
  assert.equal(drawCalls.length, 32);
  assert.equal(drawCalls[0].opts?.shadow, false);
  assert.equal(batches.filter((b) => b.castOnly === true).length, 32);
  assert.equal(batches.filter((b) => !b.castOnly).length, 8);
  assert.equal(farBatch.castOnly, undefined);

  // Switch to Full (budget=64, radius=40m) -> all 41 props including 30m prop are drawn
  budget = MW_PROPS_BUDGET.full;
  radius = MW_PROPS_RADIUS.full;
  drawCalls.length = 0;
  assert.equal(layer.draw([0, 0, 0]), 41);
  assert.equal(drawCalls.length, 41);
  assert.equal(farBatch.castOnly, true);

  // Toggle OFF restores castOnly = false immediately and draws 0 meshes
  budget = 0;
  drawCalls.length = 0;
  assert.equal(layer.draw([0, 0, 0]), 0);
  assert.equal(drawCalls.length, 0);
  assert.equal(batches.filter((b) => b.castOnly === true).length, 0);
  assert.equal(farBatch.castOnly, false);
  layer.destroy();
});

test('Stage 8: all MW_PROP_SPECS NIFs and textures exist in retail Morrowind.bsa, are unskinned, and produce finite bounds', { skip: !HAS_RETAIL_BSA }, () => {
  const bsa = new MwBsaFile(new Uint8Array(fs.readFileSync(RETAIL_BSA_PATH)));
  const exists = (p) => bsa.has(p);
  const uniqueNifs = new Set(Object.values(MW_PROP_SPECS).map((s) => s.nif));
  for (const nifPath of uniqueNifs) {
    assert.ok(bsa.has(nifPath), `Missing NIF in Morrowind.bsa: ${nifPath}`);
    const batches = flattenNif(parseNif(bsa.get(nifPath)));
    assert.ok(batches.length > 0, `No batches for ${nifPath}`);
    assert.equal(batches.some((b) => b.skinned), false, `Prop NIF must be static (unskinned): ${nifPath}`);
    for (const b of batches) {
      const f = b.material?.textureFile;
      if (f) {
        const resolved = correctTexturePath(f, exists);
        assert.ok(bsa.has(resolved), `Missing texture ${f} -> ${resolved} for ${nifPath}`);
      }
    }
    const bounds = measureNifPassBounds(batches);
    assert.ok(bounds && bounds.h > 0, `Invalid bounds for ${nifPath}`);
    const m = computePropModelMatrix([1, 2, 3], { w: 1, h: 1 }, bounds);
    assert.ok(m, `Invalid modelMatrix for ${nifPath}`);
  }
  assert.ok(mwPropSpecOf(205, 24));
  assert.ok(mwPropSpecOf(210, 11));
  assert.ok(mwPropSpecOf(210, 27));
  assert.ok(mwPropSpecOf(200, 1));
  assert.ok(mwPropSpecOf(205, 12));
  assert.ok(mwPropSpecOf(100, 11));
  assert.equal(mwPropSpecOf(210, 0), null, 'Burning fire bowl 210_0 must remain classic animated 2D');
  assert.equal(mwPropSpecOf(210, 1), null, 'Burning campfire 210_1 must remain classic animated 2D');
  assert.equal(mwPropSpecOf(210, 2), null, 'Burning skull candle 210_2 must remain classic animated 2D');
  assert.equal(mwPropSpecOf(210, 6), null, 'Wall torch 210_6 must remain excluded');
  assert.equal(mwPropSpecOf(210, 17), null, 'Mounted torch 210_17 must be excluded');
  assert.equal(mwPropSpecOf(210, 20), null, 'Burning brazier 210_20 must remain classic animated 2D');
});

test('Stage 8: lazy MwBsaFile.open(blob) loads NIFs & textures across throttled frames', { skip: !HAS_RETAIL_BSA }, async () => {
  const lazyBsa = await MwBsaFile.open(new Blob([fs.readFileSync(RETAIL_BSA_PATH)]));
  assert.equal(lazyBsa.lazy, true);
  assert.equal(lazyBsa.loaded('meshes/o/contain_barrel_01.nif'), false);

  const drawCalls = [];
  const createdTexs = [];
  const mockRenderer = {
    gl: { deleteVertexArray() {}, deleteBuffer() {}, deleteTexture() {} },
    createCharacterMesh(packed) {
      return { vao: {}, count: packed.length / 14, buffers: [{}], ranges: [] };
    },
    createCharacterTexture(mips, wrap) {
      const tex = { id: `tex_${createdTexs.length}`, mips, wrap };
      createdTexs.push(tex);
      return tex;
    },
    drawCharacter(mesh, modelMatrix, opts) {
      drawCalls.push({ mesh, modelMatrix, opts });
    },
  };

  const cache = {
    gen: morrowindDataGeneration(),
    templates: new Map(),
    version: 0,
    archivesPromise: null,
    archives: [lazyBsa],
    frameBuildStamp: -1,
    frameBuilds: 0,
  };

  const layer = createMwPropsLayer(mockRenderer, {
    getCache: () => cache,
    getBudget: () => 32,
    hasData: () => true,
  });

  const entries = [
    [205, 24], // contain_barrel_01.nif
    [205, 0],  // contain_com_sack_02.nif
    [210, 27], // light_de_lantern_01.nif
    [218, 0],  // contain_urn_01.nif
    [100, 9],  // misc_skull00.nif
  ];
  const batches = entries.map(([arc, rec], idx) => {
    const b = { castOnly: undefined, _dead: false };
    assert.equal(layer.add(arc, rec, b, [idx * 1.5, 0, 0], { w: 0.8, h: 1.0 }), true);
    return b;
  });

  // Step frames without moving the player (MAX_BUILDS_PER_FRAME = 2 => needs >= 3 frames to request all 5)
  for (let frame = 0; frame < 8; frame++) {
    drawCalls.length = 0;
    layer.draw([0, 0, 0]);
    for (let t = 0; t < 15; t++) {
      await new Promise((r) => setTimeout(r, 10));
      if ([...cache.templates.values()].every((e) => e.status !== 'loading')) break;
    }
  }

  drawCalls.length = 0;
  const drawn = layer.draw([0, 0, 0]);
  assert.equal(drawn, 5);
  assert.equal(drawCalls.length, 5);

  let ready = 0;
  let failed = 0;
  for (const e of cache.templates.values()) {
    if (e.status === 'ready') ready++;
    else if (e.status === 'failed') failed++;
  }
  assert.equal(ready, 5, 'All 5 lazy templates should reach ready');
  assert.equal(failed, 0, 'No lazy template should fail');
  assert.ok(createdTexs.length > 0, 'Lazy BSA textures must be preloaded and decoded');
  for (const e of cache.templates.values()) {
    for (const r of e.mesh.ranges) {
      if (r.textureFile) assert.ok(r.tex, `Missing decoded texture for ${r.textureFile}`);
    }
  }
  assert.equal(batches.every((b) => b.castOnly === true), true, 'All 5 billboard batches must be hidden via castOnly');
  layer.destroy();
});

test('Stage 8: housing decorator isHidden parity & spawnPreview / clearPreview', () => {
  const drawCalls = [];
  const renderer = {
    drawCharacter(mesh, modelMatrix, opts) {
      drawCalls.push({ mesh, modelMatrix, opts });
    },
  };
  const fakeMesh = { id: 'prop' };
  const fakeBounds = { minX: -0.3, maxX: 0.3, minY: 0, maxY: 1, minZ: -0.3, maxZ: 0.3, w: 0.6, h: 1.0, d: 0.6, cx: 0, cz: 0 };
  const templates = new Map();
  for (const spec of Object.values(MW_PROP_SPECS)) {
    templates.set(spec.nif, { status: 'ready', mesh: fakeMesh, bounds: fakeBounds });
  }
  const cache = { version: 1, templates };
  const layer = createMwPropsLayer(renderer, {
    getCache: () => cache,
    getBudget: () => 64,
    getRadius: () => 40,
    hasData: () => true,
  });

  let hidden = false;
  const batch = { castOnly: false, _dead: false };
  layer.add(205, 24, batch, [0, 0, 2], { w: 0.8, h: 1.0 }, { isHidden: () => hidden });
  assert.equal(layer.draw([0, 0, 0]), 1);
  assert.equal(batch.castOnly, true);

  // Decorator hides flat -> 3D prop stops drawing and restores castOnly = false without player movement
  hidden = true;
  drawCalls.length = 0;
  assert.equal(layer.draw([0, 0, 0]), 0);
  assert.equal(drawCalls.length, 0);
  assert.equal(batch.castOnly, false);

  // Decorator restores flat -> 3D prop resumes drawing
  hidden = false;
  assert.equal(layer.draw([0, 0, 0]), 1);
  assert.equal(batch.castOnly, true);

  // Preview spawns 2 glowing lanterns ('lights') or 10 clutter items ('clutter') and clears cleanly
  const prev = layer.spawnPreview([0, 0, 0], 0, 'lights');
  assert.equal(prev.ok, true);
  assert.equal(prev.count, 2);
  assert.equal(layer.draw([0, 0, 0]), 3);
  assert.equal(layer.clearPreview(), 2);
  assert.equal(layer.draw([0, 0, 0]), 1);

  const prevClutter = layer.spawnPreview([0, 0, 0], 0, 'clutter');
  assert.equal(prevClutter.ok, true);
  assert.equal(prevClutter.count, 10);
  assert.equal(layer.clearPreview(), 10);
  layer.destroy();
});
