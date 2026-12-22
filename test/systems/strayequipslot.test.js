// A worn mark that names no slot in the equip table (equipSlot -1). The game reads any mark as worn, so the pack hid
// the piece and no doll panel showed it, and the realm's item law found the mark malformed and held the character's
// trading. A load drops the mark, so the piece is back in the pack, and a save never writes one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rebuildEquipState, isEquipped, isEquipTableSlot, EQUIP_SLOTS } from '../../src/systems/equip.js';
import { snapshotPlayer, restorePlayer, savedPackItem } from '../../src/systems/save/save.js';
import { itemFindings } from '../../src/systems/item/itemLaw.js';

const daiKatana = (equipSlot) => ({ group: 'Weapons', templateIndex: 123, material: 5, name: 'Dai-Katana', equipSlot });
const cuirass = () => ({ group: 'Armor', templateIndex: 102, material: 0x0200, name: 'Iron Cuirass', equipSlot: EQUIP_SLOTS.ChestArmor });

test('a table slot is a whole number from 0 to 26; None, a slot past the table and anything else are not', () => {
  assert.ok(isEquipTableSlot(0));
  assert.ok(isEquipTableSlot(EQUIP_SLOTS.RightHand));
  assert.ok(isEquipTableSlot(EQUIP_SLOTS.Feet));
  for (const notSlot of [EQUIP_SLOTS.None, 27, 1.5, '19', null, undefined]) assert.equal(isEquipTableSlot(notSlot), false, String(notSlot));
});

test('rebuilding the table drops a mark that names no slot, and keeps every real one', () => {
  const stray = daiKatana(-1);
  const pastTheTable = daiKatana(27);
  const worn = cuirass();
  const entity = { items: [stray, pastTheTable, worn] };
  const slots = rebuildEquipState(entity);
  assert.equal(stray.equipSlot, undefined, 'the -1 mark is gone');
  assert.equal(pastTheTable.equipSlot, undefined, 'a slot past the table is gone too');
  assert.equal(isEquipped(stray), false, 'so the pack lists the piece again');
  assert.equal(Object.hasOwn(slots, '-1'), false, 'and the table holds nothing outside its slots');
  assert.equal(slots[EQUIP_SLOTS.ChestArmor], worn, 'a piece worn in a real slot stays worn');
  assert.equal(slots.filter(Boolean).length, 1);
});

test('loading a save that holds the mark puts the piece back in the pack', () => {
  const snap = JSON.parse(JSON.stringify(snapshotPlayer({ items: [daiKatana(undefined), cuirass()], stats: {}, skills: 30 }, {})));
  snap.items.find((item) => item.templateIndex === 123).equipSlot = -1;   // as a stored checkpoint holds it
  const fresh = { items: [], stats: {} };
  restorePlayer(fresh, snap);
  const katana = fresh.items.find((item) => item.templateIndex === 123);
  assert.ok(katana, 'the piece is loaded');
  assert.equal(isEquipped(katana), false, 'and listed in the pack');
  assert.equal(fresh.equip.slots[EQUIP_SLOTS.ChestArmor]?.name, 'Iron Cuirass');
});

test('a save never writes the mark, so the item law finds nothing on the piece', () => {
  const stray = daiKatana(-1);
  const entity = { items: [stray, cuirass()], stats: {}, skills: 30 };
  assert.deepEqual(itemFindings(stray), ['shape'], 'the mark alone is a finding');
  const snap = JSON.parse(JSON.stringify(snapshotPlayer(entity, {})));
  const savedKatana = snap.items.find((item) => item.templateIndex === 123);
  assert.equal(Object.hasOwn(savedKatana, 'equipSlot'), false, 'the save leaves the mark off');
  assert.deepEqual(itemFindings(savedKatana), [], 'and the law finds nothing');
  assert.equal(snap.items.find((item) => item.templateIndex === 102).equipSlot, EQUIP_SLOTS.ChestArmor, 'a real slot is saved');
  assert.equal(stray.equipSlot, -1, 'the save copies; it never writes the piece in play');
});

test('a saved pack piece is a copy, with a real worn slot kept', () => {
  const worn = daiKatana(EQUIP_SLOTS.RightHand);
  const saved = savedPackItem(worn);
  assert.notEqual(saved, worn);
  assert.equal(saved.equipSlot, EQUIP_SLOTS.RightHand);
  assert.equal(Object.hasOwn(savedPackItem({ name: 'Bread' }), 'equipSlot'), false, 'a piece never worn gains no mark');
});
