// @ts-check
// The travel map's water at a map pixel, read off the world's composed ground reader. The world host and the lanes'
// worker each read it over their own reader, so both call the same pixels water.
import { inBay } from '../tamriel/tamrielFrame.js';
import { WATER_BYTE } from '../roadsProducer.js';

/**
 * The travel map's water: a pixel whose byte is the water's or under it. A reader with no ground of its own off the
 * Bay's map (neither the continent's nor the Eltheric Ocean's there) has every pixel off that map water; the Eltheric
 * Ocean's own law answers its box whatever the continent's switch says, so its isles stand as land.
 * @param {{ isTamrielGround?: boolean, etherLaw?: (x: number, y: number) => boolean,
 *   getHeightMapValue: (x: number, y: number) => number }} woods the world's composed ground reader
 * @returns {(px: number, py: number) => boolean}
 */
export function travelWaterOf(woods) {
  return (px, py) =>
    (!woods.isTamrielGround && !woods.etherLaw?.(px, py) && !inBay(px, py)) ||
    woods.getHeightMapValue(px, py) <= WATER_BYTE;
}
