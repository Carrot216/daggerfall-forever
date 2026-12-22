// CLIMATE.PAK's own buffer laid from a test's climate reader over the Bay's map, for a test's maps: the lanes read the
// file's own climate on the Bay (worldLanes.js bayLaneWaters, through terrainHelper.js undilatedClimateIndex).
import { PAK_WIDTH, PAK_HEIGHT } from '../../../src/formats/pakFile.js';
import { BAY_W, BAY_H } from '../../../src/world/tamriel/tamrielFrame.js';

/**
 * A climate file whose own climate at each Bay pixel is `climateAt`'s.
 * @param {(x: number, y: number) => number} climateAt
 * @returns {{ buffer: Uint8Array }}
 */
export function climatePakOf(climateAt) {
  const buffer = new Uint8Array(PAK_WIDTH * PAK_HEIGHT);
  for (let y = 0; y < BAY_H; y++) for (let x = 0; x < BAY_W; x++) buffer[y * PAK_WIDTH + x + 1] = climateAt(x, y);
  return { buffer };
}
