// A worker stand-in for node tests: the worker module's own serveJobs handlers, run on this thread with every
// message structured-cloned both ways, as a real worker's are. Replies arrive on a later microtask turn.
import { serveJobs } from '../src/systems/threads/jobServer.js';

/**
 * A fake Worker running `handlers` (jobServer.js serveJobs' shape) in-process.
 * @param {{ jobs?: Record<string, Function>, states?: Record<string, Function> }} handlers
 * @returns {{ onmessage: any, onerror: any, onmessageerror: any, postMessage: Function, terminate: Function,
 *   posted: any[], terminated: boolean }}
 */
export function inProcessWorker(handlers) {
  const page = {
    onmessage: null,
    onerror: null,
    onmessageerror: null,
    posted: [],
    terminated: false,
    postMessage(message, transfer = []) {
      page.posted.push(message);
      const copy = structuredClone(message, { transfer });
      queueMicrotask(() => {
        if (!page.terminated) serve({ data: copy });
      });
    },
    terminate() {
      page.terminated = true;
    },
  };
  const workerScope = {
    onmessage: null,
    postMessage(message, transfer = []) {
      const copy = structuredClone(message, { transfer });
      queueMicrotask(() => {
        if (!page.terminated) page.onmessage?.({ data: copy });
      });
    },
  };
  const serve = serveJobs({ ...handlers, scope: workerScope });
  return page;
}

/** Every pending microtask and timer turn run, so in-process replies have landed. */
export const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
