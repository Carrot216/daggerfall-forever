// @ts-check
// Work handed to a worker thread and answered by a promise, with the same work on the page's thread as the fallback:
// no Worker (node, an old browser), a factory that throws, `?<name>thread=off`, a worker that errors or goes silent,
// or a job the worker refused. A fallback answer is the same function's answer, so the picture never depends on
// which thread made it. State a worker needs before its jobs (a map, a trace) is posted once and posted again to the
// worker made after one that died. The worker's side is jobServer.js.
import { pageParam } from '../pageQuery.js';

/** How many workers may die in one client's life before its jobs stay on the page's thread. */
export const WORKER_DEATHS_ALLOWED = 3;
/** How long a job may go unanswered before its worker is counted dead, ms: no job here is near this long. */
export const JOB_ANSWER_MS = 60000;

/**
 * Whether `?<name>thread=off` keeps this work on the page's thread.
 * @param {string} name the work's name in the switch (`snowpack` reads `?snowpackthread=off`)
 * @param {string} [search] the page's query (the tests' injectable form)
 * @returns {boolean}
 */
export function threadOff(name, search) {
  return pageParam(`${name}thread`, search) === 'off';
}

/**
 * Whether `?<name>thread=verify` asks every job to be made on both threads and compared.
 * @param {string} name
 * @param {string} [search]
 * @returns {boolean}
 */
export function threadVerify(name, search) {
  return pageParam(`${name}thread`, search) === 'verify';
}

/**
 * A client that runs jobs on a worker, or on the page's thread when it cannot. `runHere(kind, input)` is the same job
 * here; `applyStateHere` takes a state for those jobs; `messageOf` answers what is posted, copies whose buffers may be
 * moved (unhanded, the input is cloned); `sameAnswer` is the verify mode's comparison; `timer` / `clearTimer` the watchdog's.
 * @param {{ name: string, makeWorker: () => any, runHere: (kind: string, input: any) => any, applyStateHere?: Function,
 *   messageOf?: (kind: string, input: any) => { message: any, transfer: Transferable[] }, sameAnswer?: Function,
 *   deathsAllowed?: number, answerMs?: number, search?: string, log?: { warn: Function }, timer?: any, clearTimer?: any }} options
 */
export function createJobClient({
  name,
  makeWorker,
  runHere,
  applyStateHere = () => {},
  messageOf = (_, input) => ({ message: input, transfer: [] }),
  sameAnswer = defaultSameAnswer,
  deathsAllowed = WORKER_DEATHS_ALLOWED,
  answerMs = JOB_ANSWER_MS,
  search = undefined,
  log = console,
  timer = globalThis.setTimeout?.bind(globalThis) ?? null,
  clearTimer = globalThis.clearTimeout?.bind(globalThis) ?? null,
}) {
  const verifying = threadVerify(name, search);
  let worker = null;
  let deaths = 0;
  let disposed = threadOff(name, search);
  let nextJobId = 0;
  let answeredOnWorker = 0;
  let answeredHere = 0;
  let mismatches = 0;
  /** Jobs posted and not answered, by id, with their whole inputs for a fallback. */
  const pending = new Map();
  /** The newest state message of each kind, posted again to a worker made after a death. */
  const stateByKind = new Map();

  const runOnPage = (job) => {
    answeredHere++;
    return Promise.resolve()
      .then(() => runHere(job.kind, job.input))
      .then(job.resolve, job.reject);
  };
  const stopWatch = (job) => {
    if (job.watch != null) clearTimer?.(job.watch);
    job.watch = null;
  };
  const letGo = (deadWorker) => {
    try {
      deadWorker.terminate?.();
    } catch {
      // already gone
    }
    if (worker === deadWorker) worker = null;
    const orphans = [...pending.values()];
    pending.clear();
    for (const job of orphans) {
      stopWatch(job);
      runOnPage(job);
    }
  };
  const died = (deadWorker, why) => {
    if (worker !== deadWorker) return;
    deaths++;
    log.warn(`[${name}] its worker failed (${deaths} of ${deathsAllowed}); its jobs run on the page's thread`, why);
    letGo(deadWorker);
  };
  const answered = (job, workerAnswer) => {
    answeredOnWorker++;
    if (!verifying) return job.resolve(workerAnswer);
    Promise.resolve(runHere(job.kind, job.input)).then((hereAnswer) => {
      if (!sameAnswer(hereAnswer, workerAnswer)) {
        mismatches++;
        log.warn(`[${name}] verify: a ${job.kind} job's worker answer differs from the page's`);
      }
      job.resolve(hereAnswer);
    }, job.reject);
  };
  const workerNow = () => {
    if (worker || disposed || deaths >= deathsAllowed) return worker;
    let made = null;
    try {
      made = makeWorker();
    } catch (e) {
      log.warn(`[${name}] no worker could be made; its jobs run on the page's thread`, e);
    }
    if (!made) {
      disposed = true;
      return null;
    }
    made.onmessage = (/** @type {MessageEvent} */ e) => {
      if (worker !== made) return;
      const reply = e.data;
      const job = pending.get(reply?.id);
      if (!job) return;
      pending.delete(reply.id);
      stopWatch(job);
      if (reply.type === 'answer') answered(job, reply.answer);
      else runOnPage(job);
    };
    made.onerror = (/** @type {any} */ e) => died(made, e?.message ?? e);
    made.onmessageerror = () => died(made, 'a reply it could not read');
    worker = made;
    try {
      for (const [kind, input] of stateByKind) made.postMessage({ type: 'state', kind, input });
    } catch (e) {
      died(made, e?.message ?? e);
      return null;
    }
    return worker;
  };

  return {
    /**
     * A job's answer: the worker's, or the page's own where no worker can take it.
     * @param {string} kind the handler's name on the worker
     * @param {any} input the job's input, never written
     * @returns {Promise<any>}
     */
    run(kind, input) {
      const target = workerNow();
      /** @type {{ kind: string, input: any, resolve: (value: any) => void, reject: (reason: any) => void, watch: any }} */
      const job = { kind, input, resolve: () => {}, reject: () => {}, watch: null };
      const answer = new Promise((resolve, reject) => {
        job.resolve = resolve;
        job.reject = reject;
      });
      if (!target) {
        runOnPage(job);
        return answer;
      }
      const id = ++nextJobId;
      try {
        const { message, transfer } = messageOf(kind, input);
        pending.set(id, job);
        target.postMessage({ type: 'job', id, kind, input: message }, transfer);
      } catch (e) {
        pending.delete(id);
        log.warn(`[${name}] a ${kind} job could not be posted; it runs on the page's thread`, e);
        runOnPage(job);
        return answer;
      }
      if (timer) {
        job.watch = timer(() => {
          if (pending.get(id) === job) died(target, `no answer in ${answerMs / 1000} s`);
        }, answerMs);
        job.watch?.unref?.();
      }
      return answer;
    },
    /**
     * State the worker's jobs read (a map, a trace): posted now, posted again to a worker made after a death, and
     * applied on the page's thread for the fallback's jobs.
     * @param {string} kind the state handler's name on the worker
     * @param {any} input cloned for the worker
     */
    setState(kind, input) {
      stateByKind.set(kind, input);
      applyStateHere(kind, input);
      if (!worker) return;
      try {
        worker.postMessage({ type: 'state', kind, input });
      } catch (e) {
        died(worker, e?.message ?? e);
      }
    },
    /** Whether a worker takes the jobs now. */
    get onWorker() {
      return !!workerNow();
    },
    /** Counts for the probes and the tests: jobs answered by the worker and here, verify mismatches, deaths. */
    get counts() {
      return { answeredOnWorker, answeredHere, mismatches, deaths };
    },
    /** The worker let go; every later job runs on the page's thread. */
    dispose() {
      disposed = true;
      if (worker) letGo(worker);
    },
  };
}

/**
 * Two answers alike, field by field and element by element (typed arrays bit for bit, so -0 and NaN count as their
 * own values). The verify mode's comparison where the caller hands none.
 * @param {any} a
 * @param {any} b
 * @returns {boolean}
 */
export function defaultSameAnswer(a, b) {
  if (Object.is(a, b)) return true;
  if (ArrayBuffer.isView(a) && ArrayBuffer.isView(b)) {
    if (a.byteLength !== b.byteLength || a.constructor !== b.constructor) return false;
    const left = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
    const right = new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
    for (let i = 0; i < left.length; i++) if (left[i] !== right[i]) return false;
    return true;
  }
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((item, i) => defaultSameAnswer(item, b[i]));
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every((key) => defaultSameAnswer(a[key], b[key]));
  }
  return false;
}
