// The shared job client: jobs answered by the worker, the same job on the page's thread whenever the worker cannot take
// it, state replayed to a worker made after a death, and the verify mode's comparison.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createJobClient, defaultSameAnswer, threadOff, threadVerify } from '../../../src/systems/threads/jobClient.js';
import { movedAnswer } from '../../../src/systems/threads/jobServer.js';
import { inProcessWorker, settle } from '../../inProcessWorker.mjs';

const quietLog = { warn: () => {} };
const doubled = (input) => input.values.map((value) => value * 2);

test('a job is answered by the worker, and the page runs nothing (mutant: every job run here)', async () => {
  let ranHere = 0;
  const client = createJobClient({
    name: 'demo',
    makeWorker: () => inProcessWorker({ jobs: { double: doubled } }),
    runHere: (_, input) => {
      ranHere++;
      return doubled(input);
    },
    search: '',
    log: quietLog,
    timer: null,
  });
  assert.deepEqual(await client.run('double', { values: [1, 2, 3] }), [2, 4, 6]);
  assert.equal(ranHere, 0);
  assert.deepEqual(client.counts, { answeredOnWorker: 1, answeredHere: 0, mismatches: 0, deaths: 0 });
});

test('no worker, a factory that throws and ?<name>thread=off each answer on the page with the same function', async () => {
  const makers = [
    () => null,
    () => {
      throw new Error('no Worker');
    },
    () => inProcessWorker({ jobs: { double: doubled } }),
  ];
  const searches = ['', '', '?demothread=off'];
  for (let i = 0; i < makers.length; i++) {
    const client = createJobClient({
      name: 'demo',
      makeWorker: makers[i],
      runHere: (_, input) => doubled(input),
      search: searches[i],
      log: quietLog,
      timer: null,
    });
    assert.deepEqual(await client.run('double', { values: [5] }), [10]);
    assert.equal(client.counts.answeredHere, 1);
    assert.equal(client.onWorker, false);
  }
});

test('a handler that throws is answered on the page, and the worker stays (mutant: a failed job kills the worker)', async () => {
  const client = createJobClient({
    name: 'demo',
    makeWorker: () =>
      inProcessWorker({
        jobs: {
          double: () => {
            throw new Error('refused');
          },
        },
      }),
    runHere: (_, input) => doubled(input),
    search: '',
    log: quietLog,
    timer: null,
  });
  assert.deepEqual(await client.run('double', { values: [4] }), [8]);
  assert.equal(client.onWorker, true);
  assert.equal(client.counts.deaths, 0);
});

test('a worker that errors hands its pending jobs to the page, and the next worker is given the state again', async () => {
  const made = [];
  const seenState = [];
  const client = createJobClient({
    name: 'demo',
    makeWorker: () => {
      const worker = inProcessWorker({
        jobs: { double: () => new Promise(() => {}) },
        states: { scale: (input) => seenState.push([made.length, input]) },
      });
      made.push(worker);
      return worker;
    },
    runHere: (_, input) => doubled(input),
    search: '',
    log: quietLog,
    timer: null,
  });
  client.setState('scale', 3);
  const answer = client.run('double', { values: [7] });
  await settle();
  made[0].onerror({ message: 'boom' });
  assert.deepEqual(await answer, [14]);
  assert.equal(client.counts.deaths, 1);
  assert.equal(made[0].terminated, true);
  client.run('double', { values: [1] });
  await settle();
  assert.deepEqual(seenState, [
    [1, 3],
    [2, 3],
  ]);
});

test('a job unanswered past answerMs counts its worker dead and is made on the page', async () => {
  let fire = null;
  const client = createJobClient({
    name: 'demo',
    makeWorker: () => inProcessWorker({ jobs: { double: () => new Promise(() => {}) } }),
    runHere: (_, input) => doubled(input),
    search: '',
    log: quietLog,
    timer: (callback) => {
      fire = callback;
      return 1;
    },
    clearTimer: () => {},
  });
  const answer = client.run('double', { values: [2] });
  fire();
  assert.deepEqual(await answer, [4]);
  assert.equal(client.counts.deaths, 1);
});

test('after deathsAllowed deaths every job stays on the page (mutant: deaths never counted)', async () => {
  let made = 0;
  const client = createJobClient({
    name: 'demo',
    makeWorker: () => {
      made++;
      const worker = inProcessWorker({ jobs: { double: doubled } });
      queueMicrotask(() => worker.onerror?.({ message: 'dies at once' }));
      return worker;
    },
    runHere: (_, input) => doubled(input),
    deathsAllowed: 2,
    search: '',
    log: quietLog,
    timer: null,
  });
  for (let i = 0; i < 4; i++) {
    await client.run('double', { values: [i] });
    await settle();
  }
  assert.equal(made, 2);
  assert.equal(client.onWorker, false);
});

test("a moved answer arrives whole; messageOf posts copies so the input stays the fallback's", async () => {
  const input = { values: new Float64Array([1, 2]) };
  const client = createJobClient({
    name: 'demo',
    makeWorker: () =>
      inProcessWorker({
        jobs: {
          double: (message) => {
            const out = message.values.map((value) => value * 2);
            return movedAnswer(out, [out.buffer]);
          },
        },
      }),
    runHere: () => assert.fail('not on the page'),
    messageOf: (_, job) => {
      const copy = Float64Array.from(job.values);
      return { message: { values: copy }, transfer: [copy.buffer] };
    },
    search: '',
    log: quietLog,
    timer: null,
  });
  assert.deepEqual([...(await client.run('double', input))], [2, 4]);
  assert.deepEqual([...input.values], [1, 2]);
});

test("verify mode answers with the page's answer and counts a worker answer that differs", async () => {
  const client = createJobClient({
    name: 'demo',
    makeWorker: () => inProcessWorker({ jobs: { double: (input) => input.values.map((value) => value * 3) } }),
    runHere: (_, input) => doubled(input),
    search: '?demothread=verify',
    log: quietLog,
    timer: null,
  });
  assert.deepEqual(await client.run('double', { values: [1] }), [2]);
  assert.equal(client.counts.mismatches, 1);
});

test('the switches read their own name only', () => {
  assert.equal(threadOff('snow', '?snowthread=off'), true);
  assert.equal(threadOff('snow', '?grassthread=off'), false);
  assert.equal(threadVerify('snow', '?snowthread=verify'), true);
  assert.equal(threadVerify('snow', '?snowthread=off'), false);
});

test('defaultSameAnswer compares typed arrays bit for bit and objects key by key', () => {
  assert.equal(defaultSameAnswer(new Float32Array([1, NaN]), new Float32Array([1, NaN])), true);
  assert.equal(defaultSameAnswer(new Float32Array([0]), new Float32Array([-0])), false);
  assert.equal(defaultSameAnswer(new Float32Array([1]), new Float64Array([1])), false);
  assert.equal(defaultSameAnswer({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] }), true);
  assert.equal(defaultSameAnswer({ a: 1 }, { a: 1, b: undefined }), false);
});
