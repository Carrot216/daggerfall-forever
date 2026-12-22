// @ts-check

// While the ground round the player or in view is still to be built, the page's thread is the stream's first: the build
// gets a larger slice of each frame (systems/buildBreather.js frameFitBudget), and work that only readies later moments
// starts from `whenLandStands`. The world host tells the gate each frame whether such ground is owed
// (world/streamOrder.js isLandOwed). Until the first frame the land counts as owed, but the slice stays ordinary: the
// boot's own loads share the thread then, and a longer slice only holds them.

/** The longest a piece of work waits for the land, ms: ground that never stands, such as a pixel that fails again and
 *  again, or a world that is not drawn, must not hold the work for good. */
export const LAND_FIRST_LONGEST_WAIT_MS = 60000;

/**
 * The land-first gate.
 * @param {{ setTimer?: (fn: () => void, ms: number) => unknown, clearTimer?: (timer: unknown) => void }} [seams]
 * @returns {{ frame: (isOwed: boolean) => void, readonly isOwed: boolean, readonly isBuildFirst: boolean, whenLandStands: () => Promise<void> }}
 */
export function createLandFirst({
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (timer) => clearTimeout(/** @type {any} */ (timer)),
} = {}) {
  let isOwed = true;
  let hasFramed = false;
  /** @type {Array<() => void>} */
  let waiters = [];
  /** @type {unknown} */
  let longestWaitTimer = null;

  function releaseWaiters() {
    if (longestWaitTimer !== null) clearTimer(longestWaitTimer);
    longestWaitTimer = null;
    const released = waiters;
    waiters = [];
    for (const resolve of released) resolve();
  }

  return {
    /** The frame's word: whether ground round the player or in view is still owed. */
    frame(isOwedNow) {
      hasFramed = true;
      isOwed = isOwedNow;
      if (!isOwed && waiters.length) releaseWaiters();
    },
    get isOwed() {
      return isOwed;
    },
    /** Whether the build takes the larger slice: the land is owed, and the world has drawn its first frame. */
    get isBuildFirst() {
      return hasFramed && isOwed;
    },
    /** Settles on the first frame with no such ground owed, at once when none is, and at the latest after
     *  LAND_FIRST_LONGEST_WAIT_MS. */
    whenLandStands() {
      if (!isOwed) return Promise.resolve();
      return new Promise((resolve) => {
        waiters.push(resolve);
        longestWaitTimer ??= setTimer(releaseWaiters, LAND_FIRST_LONGEST_WAIT_MS);
      });
    },
  };
}
