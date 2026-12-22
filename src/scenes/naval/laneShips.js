// @ts-check
// The lanes' packets handed to the naval host, which stands and steers them (navalHost.js liners): every
// LANE_LIST_MS, every packet of each lane a ship of which may be in reach of the player (worldLanes.js near), where
// the shared clock puts her (seaLanes.js packetsAt), in the scene. A lane's two legs in the scene - its way, and
// the way reversed - are kept while the scene's frame holds, and each port's key and name are kept by the port, so
// a list holds the same numbers a list made afresh would, without remaking what the clock does not move. What a list
// reads the first time - the lanes past the Bay and across its edge, a way past it - is made a piece a frame, so the
// first frames of a game never wait on it all; the list is handed over once every piece stands.
import { packetsAt } from '../../systems/naval/seaLanes.js';
/** @typedef {import('./worldLanesClient.js').LanesAhead} LanesAhead */

/** How often the naval host is handed the list (ms). */
export const LANE_LIST_MS = 2000;
/** How long (ms) a frame may go on making what a list reads before the rest waits for the next frame. One piece is made
 *  each frame whatever it costs: the lanes past the Bay and each way past it read the land's kernels the first time. */
export const LANE_MAKING_MS = 4;
/** The lane books a list reads, cheapest first: the Bay's, the ones past it, the ones across its edge. */
const LANE_NETS = Object.freeze(['bay', 'beyond', 'cross']);

/** What `localFromWorld` reads of the streaming world's state: the map pixel the scene is laid about and the floating
 *  origin's offset along x and z. Two frames with the same four numbers put every native point at the same place. */
export const sceneFrameOf = (/** @type {{ mapOrigin: { x: number, y: number }, compensation: number[] }} */ state) => [
  state.mapOrigin.x,
  state.mapOrigin.y,
  state.compensation[0],
  state.compensation[2],
];
const sameFrame = (/** @type {number[]} */ one, /** @type {number[]} */ other) =>
  one.length === other.length && one.every((value, i) => Object.is(value, other[i]));

/**
 * @param {{ lanes: { all: () => any[], near: (lane: any, here: { x: number, y: number }) => boolean, way: (lane: any) => any,
 *   bay?: () => any[], beyond?: () => any[], cross?: () => any[] }, here: () => { x: number, y: number }, clock: () => number,
 *   naval: () => any, ready: () => boolean, state: { localFromWorld: (x: number, z: number) => number[] }, now?: () => number,
 *   frame?: () => number[], ahead?: LanesAhead|null }} deps `lanes` the world's lanes (a book a frame), `here` the
 *   player's map pixel, `clock` the shared clock (ms), `naval` the naval host, `ready` the map's directory stands,
 *   `state` the streaming world's, `frame` its scene's laying (sceneFrameOf), `now` the page's ms, `ahead` LanesAhead
 */
export function createLaneShips({
  lanes,
  here,
  clock,
  naval,
  ready,
  state,
  frame = () => sceneFrameOf(/** @type {any} */ (state)),
  now = () => performance.now(),
  ahead = null,
}) {
  let listedAt = -Infinity;
  /** Where the making of what the coming list reads stands, or null while no list waits: the next lane book, then the
   *  next lane of `lanes.all()` asked whether it is in reach and, if so, for its way. */
  let making = /** @type {{ net: number, list: any[]|null, lane: number }|null} */ (null);
  /** @type {WeakMap<object, { laid: number[], out: number[][], home: number[][] }>} */
  const sceneLegs = new WeakMap();
  /** @type {WeakMap<object, { key: string, name: any }>} */
  const portNames = new WeakMap();
  /** Her harbour's key and name, as the naval host knows a harbour (navalHarbourNear's). */
  const portOf = (/** @type {any} */ port) => {
    if (!port) return null;
    let named = portNames.get(port);
    if (!named) portNames.set(port, (named = { key: `port:${port.id}`, name: port.name }));
    return named;
  };
  /** A way's legs in the scene, out and home: made again only where the scene's frame moved. */
  const sceneLegsOf = (/** @type {{ x: number, z: number }[]} */ pts, /** @type {number[]} */ laid) => {
    let kept = sceneLegs.get(pts);
    if (!kept || !sameFrame(kept.laid, laid)) {
      const out = pts.map((point) => state.localFromWorld(point.x, point.z));
      sceneLegs.set(pts, (kept = { laid, out, home: [...out].reverse() }));
    }
    return kept;
  };
  /**
   * Make what the coming list reads, a piece at a time, until this frame's LANE_MAKING_MS is spent (one piece at the
   * least): the lane books, then each lane's reach and, in reach, its way. True once every piece stands, so the list is
   * made in one frame off kept answers. @param {number} started the frame's step began (ms)
   */
  function madeForList(started) {
    const pieces = /** @type {{ net: number, list: any[]|null, lane: number }} */ (making);
    const aheadReady = !ahead || ahead.ready(here());
    let isFirstPiece = true;
    const frameSpent = () => {
      if (!isFirstPiece) return now() - started >= LANE_MAKING_MS;
      isFirstPiece = false;
      return false;
    };
    while (pieces.net < LANE_NETS.length) {
      if (!aheadReady && ahead?.makes(LANE_NETS[pieces.net])) return false;
      if (frameSpent()) return false;
      /** @type {any} */ (lanes)[LANE_NETS[pieces.net++]]?.();
    }
    if (!aheadReady) return false; // what the worker makes moved since its books were read: asked again
    // the lanes read once a frame: where they moved since the last frame, each is asked again, a kept way at once
    const all = lanes.all();
    if (all !== pieces.list) {
      pieces.list = all;
      pieces.lane = 0;
    }
    while (pieces.lane < all.length) {
      if (frameSpent()) return false;
      const lane = all[pieces.lane++];
      if (lanes.near(lane, here())) lanes.way(lane);
    }
    return true;
  }
  /** The list, once LANE_LIST_MS has passed since the last and while the host is on and the map read - handed over in
   *  the frame its last piece is made (madeForList). */
  function step() {
    const stamp = now();
    if (!naval()?.enabled || !ready()) return;
    if (!making) {
      if (stamp - listedAt < LANE_LIST_MS) return;
      listedAt = stamp;
      making = { net: 0, list: null, lane: 0 };
    }
    if (!madeForList(stamp)) return;
    making = null;
    const at = here(),
      shared = clock();
    const laid = frame();
    const list = [];
    for (const lane of lanes.all()) {
      if (!lanes.near(lane, at)) continue;
      const way = lanes.way(lane);
      if (!way) continue;
      const { out, home } = sceneLegsOf(way.pts, laid);
      for (const packet of packetsAt(lane, way, shared)) {
        const [x, z] = state.localFromWorld(packet.at.x, packet.at.z);
        const [dx, dz] = state.localFromWorld(packet.at.x + packet.dir.x, packet.at.z + packet.dir.z);
        list.push({
          id: packet.id,
          seed: packet.seed,
          seeds: packet.seeds,
          classId: packet.cls.id,
          region: packet.region,
          area: lane.a.area ?? -1,
          phase: packet.phase,
          pos: [x, 0, z],
          yaw: Math.atan2(dx - x, dz - z),
          leg: packet.leg === way.pts ? out : home,
          port: portOf(packet.port),
          to: portOf(packet.to),
          from: portOf(packet.from),
        });
      }
    }
    naval().liners(list);
  }
  return { step };
}
