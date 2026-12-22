// @ts-check
// The snowpack's integration as worker jobs, shared by the worker (snowpackWorker.js) and the page (snowpackThread.js).
// The page makes a window's points, since their air numbers and ceilings read the ground only it holds; the worker
// steps their packs with snowpack.js's own lattice. A point's history does not depend on the budget it was stepped in
// or on the points stepped beside it, so the worker's packs are the ones the page's budgeted steps would reach.
import { PakFile } from '../../formats/pakFile.js';
import { groundClimateIndex, dropGroundCache } from '../../world/tamriel/tamrielGround.js';
import { etherClimateIndex } from '../../world/ethericSea.js';
import { setTamrielTrace } from '../../world/tamriel/tamrielLand.js';
import { setTamrielFit } from '../../world/tamriel/tamrielFrame.js';
import { setSkyCalendar } from '../skyCalendar.js';
import { movedAnswer } from '../threads/jobServer.js';
import { SnowpackLattice, SNOWPACK } from './snowpack.js';

/**
 * The climate read the world host composes over CLIMATE.PAK: the continent's past the Bay where its land stands, then
 * the Eltheric Ocean's where its sea stands, in that order.
 * @param {{ climateBytes: Uint8Array, tamrielLand: boolean, ether: boolean }} map the PAK's bytes as the boot left
 *   them (after its coastal dilation) and the two switches
 * @returns {(px: number, py: number) => number}
 */
export function composedClimateIndex({ climateBytes, tamrielLand, ether }) {
  const pak = new PakFile();
  pak.buffer = /** @type {any} */ (climateBytes);
  let climateIndex = (/** @type {number} */ px, /** @type {number} */ py) => pak.getValue(px + 1, py);
  if (tamrielLand) climateIndex = groundClimateIndex(climateIndex);
  if (ether) climateIndex = etherClimateIndex(climateIndex);
  return climateIndex;
}

/** The first step of the grid at or after event minute `t`: where advance stands a window. */
const targetStepOf = (/** @type {number} */ t) => Math.ceil(t / SNOWPACK.stepMinutes) * SNOWPACK.stepMinutes;

/**
 * Whether a point stands integrated to event minute `t`: its year begun and its pack at the target step.
 * @param {any} point a SnowpackLattice point
 * @param {number} t
 */
export function pointStands(point, t) {
  return !point.spin && point.step >= targetStepOf(t);
}

/**
 * A point as it is posted: its place, air numbers and ceiling, and copies of its packs.
 * @param {any} point a SnowpackLattice point
 */
export function pointMessage(point) {
  return {
    i: point.i,
    j: point.j,
    x: point.x,
    z: point.z,
    p: { ...point.p },
    ceil: point.ceil,
    top: point.top,
    n: point.n,
    origin: point.origin,
    step: point.step,
    empty: point.empty,
    swe: Float32Array.from(point.swe),
    prev: Float32Array.from(point.prev),
    spin: point.spin
      ? { step: point.spin.step, empty: point.spin.empty, swe: Float32Array.from(point.spin.swe) }
      : null,
  };
}

/**
 * A worker's integrated point written into the page's point object, so every reader keeps the object it holds.
 * @param {any} point the page's point
 * @param {{ step: number, empty: boolean, swe: Float32Array, prev: Float32Array, spin: any }} answer
 */
export function applyPointAnswer(point, answer) {
  point.step = answer.step;
  point.empty = answer.empty;
  point.swe.set(answer.swe);
  point.prev.set(answer.prev);
  point.spin = answer.spin ? { step: answer.spin.step, empty: answer.spin.empty, swe: answer.spin.swe } : null;
}

/**
 * The worker's state and jobs (jobServer.js serveJobs' handlers). States: `climate` { climateBytes, tamrielLand,
 * ether, spacing }, `sky` { on }, `tamriel` { trace, fit }. Job: `advance` { groundVersion, t, points } answers the
 * points' packs integrated to `t`, their buffers moved.
 */
export function createSnowpackJobs() {
  /** @type {((px: number, py: number) => number) | null} */
  let climateIndex = null;
  let spacing = 2;
  /** @type {?SnowpackLattice} */
  let lattice = null;
  /** @type {any} */
  let latticeGroundVersion;
  /** The lattice whose held weather systems are the ground's as the page reads it: a new one when that ground moves. */
  const latticeFor = (/** @type {any} */ groundVersion) => {
    if (!lattice || groundVersion !== latticeGroundVersion) {
      latticeGroundVersion = groundVersion;
      lattice = new SnowpackLattice({ climateAt: (px, py) => /** @type {any} */ (climateIndex)(px, py), spacing });
    }
    return lattice;
  };
  return {
    states: {
      /** @param {{ climateBytes: Uint8Array, tamrielLand: boolean, ether: boolean, spacing: number }} map */
      climate(map) {
        climateIndex = composedClimateIndex(map);
        spacing = map.spacing;
        lattice = null;
      },
      /** @param {{ on: boolean }} sky */
      sky(sky) {
        setSkyCalendar(sky.on);
      },
      /** @param {{ trace: any, fit: any }} tamriel */
      tamriel(tamriel) {
        setTamrielTrace(tamriel.trace);
        setTamrielFit(tamriel.fit);
        dropGroundCache();
      },
    },
    jobs: {
      /** @param {{ groundVersion: any, t: number, points: any[] }} input */
      advance(input) {
        if (!climateIndex) throw new Error('the snowpack worker has no climate map');
        latticeFor(input.groundVersion).advance(input.points, input.t);
        const transfer = [];
        const points = input.points.map((point) => {
          transfer.push(point.swe.buffer, point.prev.buffer);
          if (point.spin) transfer.push(point.spin.swe.buffer);
          return { step: point.step, empty: point.empty, swe: point.swe, prev: point.prev, spin: point.spin };
        });
        return movedAnswer({ points }, transfer);
      },
    },
  };
}
