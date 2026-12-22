// @ts-check
// The worker's side of jobClient.js: a job runs its kind's handler and is answered by id; one that throws is answered
// `failed` and the page makes it. A state message runs its handler unanswered. Pure: a worker has no DOM.

/**
 * An answer whose buffers (`transfer`, ones the worker will not read again) are moved to the page, not copied.
 * @template T @param {T} answer @param {Transferable[]} transfer
 * @returns {{ answer: T, transfer: Transferable[], isMovedAnswer: true }}
 */
export function movedAnswer(answer, transfer) {
  return { answer, transfer, isMovedAnswer: true };
}

/**
 * A handler's answer without its move list: what the page reads, whichever thread made it.
 * @param {any} result a handler's return value
 * @returns {any}
 */
export function answerOf(result) {
  return result?.isMovedAnswer ? result.answer : result;
}

/**
 * Serve jobs on `scope` (the worker's global): `jobs[kind](input)` answers a job (a value, a movedAnswer, or a
 * promise of either); `states[kind](input)` takes a state message.
 * @param {{ jobs?: Record<string, (input: any) => any>, states?: Record<string, (input: any) => void>,
 *   scope?: { onmessage: any, postMessage: Function } }} handlers
 * @returns {(e: { data: any }) => Promise<void>} the message handler, also installed on `scope`
 */
export function serveJobs({ jobs = {}, states = {}, scope = /** @type {any} */ (globalThis) }) {
  const onMessage = async (/** @type {{ data: any }} */ e) => {
    const message = e.data;
    if (message?.type === 'state') {
      states[message.kind]?.(message.input);
      return;
    }
    if (message?.type !== 'job') return;
    const handler = jobs[message.kind];
    try {
      if (!handler) throw new Error(`no handler for ${message.kind}`);
      const result = await handler(message.input);
      scope.postMessage(
        { type: 'answer', id: message.id, answer: answerOf(result) },
        result?.isMovedAnswer ? result.transfer : [],
      );
    } catch (error) {
      scope.postMessage({
        type: 'failed',
        id: message.id,
        reason: String(/** @type {any} */ (error)?.message ?? error),
      });
    }
  };
  scope.onmessage = onMessage;
  return onMessage;
}
