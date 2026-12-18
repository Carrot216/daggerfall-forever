import assert from 'node:assert/strict';
import test from 'node:test';
import { PNG } from 'pngjs';
import {
  SMOKE_STAGES,
  analyzePngRoi,
  diffPngRoi,
  evaluateNotBlackCharacter,
  parseSmokeArgs,
  renderSmokeHtmlReport,
} from '../../tools/lib/smokeHelpers.mjs';

function makeSolidPng(width, height, [r, g, b, a = 255], rect = null) {
  const png = new PNG({ width, height });
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) << 2;
      let px = [r, g, b, a];
      if (rect && x >= rect.x && x < rect.x + rect.w && y >= rect.y && y < rect.y + rect.h) {
        px = rect.color;
      }
      png.data[idx] = px[0];
      png.data[idx + 1] = px[1];
      png.data[idx + 2] = px[2];
      png.data[idx + 3] = px[3];
    }
  }
  return PNG.sync.write(png);
}

test('parseSmokeArgs: defaults, flags, and stage validation', () => {
  const def = parseSmokeArgs([]);
  assert.equal(def.help, false);
  assert.equal(def.only, null);
  assert.equal(def.shotsDir, 'tmp/smoke-latest');
  assert.equal(def.headed, false);
  assert.equal(def.persist, true);

  const custom = parseSmokeArgs([
    '--only=combat,weapons,campfire',
    '--shots=tmp/custom-shots',
    '--headed',
    '--no-mw',
    '--with-shaders',
    '--no-persist',
  ]);
  assert.deepEqual([...custom.only], ['combat', 'weapons', 'campfire']);
  assert.equal(custom.shotsDir, 'tmp/custom-shots');
  assert.equal(custom.headed, true);
  assert.equal(custom.noMw, true);
  assert.equal(custom.withShaders, true);
  assert.equal(custom.persist, false);

  assert.throws(() => parseSmokeArgs(['--only=nonexistent']), /Unknown smoke stage/);
  assert.equal(SMOKE_STAGES.length, 14);
});

test('analyzePngRoi + evaluateNotBlackCharacter: rejects black silhouettes and accepts lit characters', () => {
  const blackPng = makeSolidPng(64, 64, [2, 2, 2]);
  const blackMetrics = analyzePngRoi(blackPng, { x: 16, y: 16, w: 32, h: 32 });
  const blackEval = evaluateNotBlackCharacter(blackMetrics);
  assert.equal(blackEval.ok, false);
  assert.ok(blackEval.reasons.length >= 2);

  const flatDarkPng = makeSolidPng(64, 64, [15, 15, 15]);
  const flatMetrics = analyzePngRoi(flatDarkPng, { x: 16, y: 16, w: 32, h: 32 });
  assert.equal(evaluateNotBlackCharacter(flatMetrics).ok, false);

  const litPng = makeSolidPng(64, 64, [24, 20, 18], {
    x: 20,
    y: 20,
    w: 24,
    h: 24,
    color: [165, 118, 82, 255],
  });
  const litMetrics = analyzePngRoi(litPng, { x: 16, y: 16, w: 32, h: 32 });
  const litEval = evaluateNotBlackCharacter(litMetrics, flatMetrics);
  assert.equal(litEval.ok, true);
  assert.equal(litEval.brightened, true);
});

test('diffPngRoi: detects weapon draw delta in ROI', () => {
  const sheathed = makeSolidPng(80, 80, [30, 30, 30]);
  const unsheathed = makeSolidPng(80, 80, [30, 30, 30], {
    x: 45,
    y: 45,
    w: 20,
    h: 20,
    color: [190, 190, 205, 255],
  });

  const same = diffPngRoi(sheathed, sheathed, { x: 40, y: 40, w: 40, h: 40 });
  assert.equal(same.changedFrac, 0);

  const drawn = diffPngRoi(sheathed, unsheathed, { x: 40, y: 40, w: 40, h: 40 });
  assert.ok(drawn.changedFrac > 0.2, `expected changedFrac > 0.2, got ${drawn.changedFrac}`);
});

test('renderSmokeHtmlReport: escapes XSS and summarizes results', () => {
  const html = renderSmokeHtmlReport({
    meta: { durationSec: '12.3', arena2Path: 'D:\\arena2', morrowindPath: 'D:\\MW' },
    results: [{ stage: 'combat', label: 'hit <foe>', ok: true, detail: 'hp 20 -> 12' }],
    skipped: [{ stage: 'weapons', label: '3D 1P', reason: 'no mw' }],
    shots: [{ file: '01-dungeon.png', label: 'Dungeon' }],
    invariants: [{ label: 'pageErrors', ok: true, detail: '0' }],
  });
  assert.ok(html.includes('Gameplay Smoke (PASS)'));
  assert.ok(html.includes('hit &lt;foe&gt;'));
  assert.ok(html.includes('01-dungeon.png'));
});
