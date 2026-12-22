// @ts-check
// A building's room number is its building key with the tag of the town packs that laid its town out above it
// (interiorShared.js layoutRoomKey). The first building of a town's first block is keyed the tag's own unit, since
// no building's key is 0 (talkTopics.js BUILDING_KEY_0), so its room number is a round multiple of the unit. A
// reader that splits the number by division alone reads that building under the next tag's packs.

/** The unit of a room number's layout tag: every building key is under it, but the first building's, which is it. */
export const LAYOUT_TAG_UNIT = 0x1000000;

/** The bits of a building key that name its block's column and row in the town, and its record in that block. */
const KEY_BYTE = 0xff;

/**
 * The building and the layout tag a building's room number carries, or null for a number no room has.
 * @param {number} roomNumber the number after the map id in a building's room key (`interior:m<map>.<number>`)
 * @returns {{ buildingKey: number, tag: number, x: number, y: number, record: number } | null} the building key, the
 *   tag of the packs that laid the town out, the block's column and row, and the building's record in that block
 */
export function layoutRoomKeyParts(roomNumber) {
  if (!Number.isSafeInteger(roomNumber) || roomNumber < 1) return null;
  const buildingKey = roomNumber % LAYOUT_TAG_UNIT || LAYOUT_TAG_UNIT;
  return {
    buildingKey,
    tag: (roomNumber - buildingKey) / LAYOUT_TAG_UNIT,
    x: (buildingKey >> 16) & KEY_BYTE,
    y: (buildingKey >> 8) & KEY_BYTE,
    record: buildingKey & KEY_BYTE,
  };
}
