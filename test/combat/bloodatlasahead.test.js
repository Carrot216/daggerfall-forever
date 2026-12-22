// @ts-check
// The blood marks' atlas made on a worker at the front door (src/combat/blood/bloodAtlasAhead.js): the same sheet to
// the byte as the page's own builder makes, one atlas for the page whichever thread made it, and the page's idle
// prewarm kept for a page whose worker brings nothing. The tests run in this order: bloodArt.js keeps its sheet once
// it is made, so the prewarm is asked before anything builds the page's own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

import { BLOOD_ATLAS_JOBS } from '../../src/combat/blood/bloodAtlasWorker.js';
import { buildBloodAtlas } from '../../src/combat/blood/bloodArt.js';
import {
  makeBloodAtlasAhead,
  madeBloodAtlas,
  prewarmMadeBloodAtlas,
  _resetBloodAtlasAhead,
} from '../../src/combat/blood/bloodAtlasAhead.js';
import { inProcessWorker, settle } from '../inProcessWorker.mjs';

const sha = (/** @type {Uint8ClampedArray} */ bytes) => createHash('sha256').update(bytes).digest('hex');
const PAGE_ATLAS = buildBloodAtlas();
const neverIdle = () => assert.fail('no idle slice while the worker makes the sheet');

test("the worker's atlas is the page builder's to the byte, every reader gets that one, and no prewarm runs beside it (mutant: the prewarm runs while the worker makes it)", async () => {
  _resetBloodAtlasAhead();
  const job = makeBloodAtlasAhead({ search: '', makeWorker: () => inProcessWorker({ jobs: BLOOD_ATLAS_JOBS }) });
  assert.ok(job, 'a worker takes it');
  assert.equal(prewarmMadeBloodAtlas(neverIdle), false, 'the worker is making it');
  await job;
  const atlas = madeBloodAtlas();
  assert.ok(atlas.colors instanceof Uint8ClampedArray, 'its pixels kept their kind across the thread');
  assert.equal(sha(atlas.colors), sha(PAGE_ATLAS.colors), 'the same sheet to the byte');
  assert.deepStrictEqual({ ...atlas, colors: null }, { ...PAGE_ATLAS, colors: null }, 'the same size and cells');
  assert.equal(madeBloodAtlas(), atlas, 'one atlas for the page');
  assert.equal(prewarmMadeBloodAtlas(neverIdle), false, 'made: nothing to prewarm');
});

test('a worker that fails brings nothing, and the prewarm asked meanwhile starts on the page (mutant: the waiting prewarm dropped)', async () => {
  _resetBloodAtlasAhead();
  const failing = () =>
    inProcessWorker({
      jobs: {
        atlas: () => {
          throw new Error('refused');
        },
      },
    });
  const job = makeBloodAtlasAhead({ search: '', makeWorker: failing });
  let slicesAsked = 0;
  assert.equal(
    prewarmMadeBloodAtlas(() => slicesAsked++),
    false,
    'asked while the worker runs',
  );
  await job;
  await settle();
  assert.equal(slicesAsked, 1, "the page's own prewarm, started once the worker brought nothing");
  assert.equal(sha(madeBloodAtlas().colors), sha(PAGE_ATLAS.colors), "and the page's sheet is the same sheet");
});

test('no worker, or ?bloodthread=off: nothing is made ahead and the page builds as before', () => {
  _resetBloodAtlasAhead();
  assert.equal(makeBloodAtlasAhead({ search: '', makeWorker: () => null }), null);
  let made = 0;
  assert.equal(makeBloodAtlasAhead({ search: '?bloodthread=off', makeWorker: () => (made++, null) }), null);
  assert.equal(made, 0, 'the switch makes no worker');
  assert.equal(sha(madeBloodAtlas().colors), sha(PAGE_ATLAS.colors));
});

test("?bloodthread=verify makes the sheet on both threads and keeps the page's", async () => {
  _resetBloodAtlasAhead();
  const job = makeBloodAtlasAhead({
    search: '?bloodthread=verify',
    makeWorker: () => inProcessWorker({ jobs: BLOOD_ATLAS_JOBS }),
  });
  await job;
  assert.equal(sha(madeBloodAtlas().colors), sha(PAGE_ATLAS.colors));
});
