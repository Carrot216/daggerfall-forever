// A building's room number is read back as the building and the town packs its page laid the town with, the first
// building of a town's first block included: its key is the tag's own unit, so its number is a round multiple of it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { layoutRoomKeyParts, LAYOUT_TAG_UNIT } from '../../src/world/interior/layoutRoomKey.js';
import { layoutRoomKey, LAYOUT_ROOM_MODS } from '../../src/world/interior/interiorShared.js';
import { BUILDING_KEY_0, makeBuildingKey } from '../../src/systems/talk/talkTopics.js';

/** The layouts a page may stand a town in, by their tag: Daggerfall's own, either pack, and both. */
const LAYOUTS = [null, 'beautiful-villages@1.0.0', 'beautiful-cities@0.5.0', 'beautiful-villages+beautiful-cities'];

test('layout room key: every building, the first one included, reads back as itself under the tag it was keyed with (mutants: the tag by division alone)', () => {
  assert.equal(BUILDING_KEY_0, LAYOUT_TAG_UNIT, 'the first building is keyed the tag\'s own unit');
  assert.equal(1 << LAYOUT_ROOM_MODS.length, LAYOUTS.length, 'one layout for each tag');
  const buildings = [
    { key: BUILDING_KEY_0, x: 0, y: 0, record: 0 },
    { key: makeBuildingKey(0, 0, 1), x: 0, y: 0, record: 1 },
    { key: makeBuildingKey(2, 2, 6), x: 2, y: 2, record: 6 },
    { key: makeBuildingKey(7, 7, 255), x: 7, y: 7, record: 255 },
  ];
  for (const [tag, layout] of LAYOUTS.entries()) {
    for (const { key, x, y, record } of buildings) {
      const roomNumber = layoutRoomKey(key, layout);
      assert.deepEqual(layoutRoomKeyParts(roomNumber), { buildingKey: key, tag, x, y, record }, `${key} under ${layout}`);
    }
  }
});

test('layout room key: the reported inn\'s room, keyed under Beautiful Villages, is the first building under that pack', () => {
  assert.deepEqual(layoutRoomKeyParts(33554432), { buildingKey: BUILDING_KEY_0, tag: 1, x: 0, y: 0, record: 0 });
  assert.deepEqual(layoutRoomKeyParts(67108864), { buildingKey: BUILDING_KEY_0, tag: 3, x: 0, y: 0, record: 0 });
});

test('layout room key: a number no room has reads as none', () => {
  for (const roomNumber of [0, -1, 1.5, NaN, Infinity, 2 ** 53]) assert.equal(layoutRoomKeyParts(roomNumber), null, String(roomNumber));
});
