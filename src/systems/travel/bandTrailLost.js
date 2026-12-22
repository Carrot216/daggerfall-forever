// @ts-check
// THE BANDS THAT LOST THE TRAIL. A cautious traveller who wins the avoid roll slips past a band that caught them. The band
// stays in the world: it walks back to where its shared wander has it now, at its chase's pace, and so stands where
// every other player sees it. It does not notice the same traveller again until they have been out of its sight.
// TravelOptionsMod.AttemptAvoidEncounter leaves the foes it avoided standing too; only the band's walk home is ours.
//
// PURE: the host hands the frame's time, the journey's time scale and where a band's wander has it; nothing is drawn here.
import { bandChaseStep } from './travelBands.js';

/**
 * @typedef {{ x: number, z: number }} NativePoint a place in native world units
 * @typedef {{ id: string }} Band a band as travelBands.js `bandOf` makes it (its id is all this module keys on)
 */

/** Within this many metres of its wander's place a band walking back is on its wander again. */
export const BAND_REJOIN_M = 2;

/**
 * The bands about the traveller that lost their trail: where each walks back from, and which may not notice the traveller
 * yet. One store a host; `prune` and `clear` follow the host's own band lives and loads.
 * @param {{ wanderPlaceOf: (band: Band) => NativePoint }} host where a band's own wander has it now
 */
export function createBandTrailLost({ wanderPlaceOf }) {
  /** @type {Map<string, { band: Band, place: NativePoint }>} band id -> the band and where it walks now */
  const walkingBack = new Map();
  /** @type {Set<string>} band ids that may not notice the traveller till the traveller leaves their sight */
  const waitingForSightLost = new Set();

  return {
    /**
     * A band lost the trail at `place` (the chase's last place): it walks back from there, and waits for the traveller
     * to leave its sight before it may notice them again.
     * @param {Band} band
     * @param {NativePoint} place
     */
    lose(band, place) {
      walkingBack.set(band.id, { band, place: { x: place.x, z: place.z } });
      waitingForSightLost.add(band.id);
    },

    /**
     * Where a band walking back stands now, or null when it walks its own wander.
     * @param {string} id
     * @returns {NativePoint | null}
     */
    placeOf(id) {
      return walkingBack.get(id)?.place ?? null;
    },

    /**
     * One frame of the walk back: each band closes on its wander's place at the chase's pace, and is on its wander again
     * within BAND_REJOIN_M.
     * @param {number} dt real seconds since the last frame
     * @param {number} scale the journey's time scale
     */
    step(dt, scale) {
      for (const [id, walker] of walkingBack) {
        const home = wanderPlaceOf(walker.band);
        const walked = bandChaseStep({ pos: walker.place, feet: home, dt, scale, contact: BAND_REJOIN_M, gainAt: 0, now: 0, best: Infinity });
        if (walked.what === 'contact') walkingBack.delete(id);
        else walker.place = walked.pos;
      }
    },

    /**
     * Whether a band may roll to notice the traveller this frame. A band that lost the trail may not until the traveller
     * has been farther than its sight; from then on it notices as any band does.
     * @param {string} id
     * @param {number} distanceMetres the traveller's distance from the band
     * @param {number} sightMetres how far the band sees
     */
    mayNotice(id, distanceMetres, sightMetres) {
      if (!waitingForSightLost.has(id)) return true;
      if (distanceMetres > sightMetres) waitingForSightLost.delete(id);
      return false;
    },

    /**
     * Keep only the bands `keep` answers true for (the host's lives about the traveller).
     * @param {(id: string) => boolean} keep
     */
    prune(keep) {
      for (const id of [...walkingBack.keys()]) if (!keep(id)) walkingBack.delete(id);
      for (const id of [...waitingForSightLost]) if (!keep(id)) waitingForSightLost.delete(id);
    },

    /** Forget every band (a load, or a run abandoned). */
    clear() {
      walkingBack.clear();
      waitingForSightLost.clear();
    },
  };
}
