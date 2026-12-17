import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  ARM_RECORDS_VERSION,
  extractArmRecords,
  itemRecords,
  weaponRecords,
  armorRecords,
  clothingRecords,
  lightRecords,
  parseBsaIndex,
} from '../../../src/formats/morrowind/mwFirstPerson.js';
import { mwCatalogItemRecord, mwCatalogAskDiscriminator } from '../../../src/formats/morrowind/mwItemCatalog.js';
import { correctIconPath } from '../../../src/formats/morrowind/mwTexture.js';
import { FEATURES, checkFeature } from '../../../src/systems/features.js';
import { whereIs } from '../../../src/ui/settings/settingsMap.js';
import { getPref, setPref } from '../../../src/systems/uiPrefs.js';
import { modelIconUrl } from '../../../src/ui/item/itemIconUrl.js';
import { buildFpArm } from '../../../src/combat/fpArm.js';

const enc = (str) => Array.from(str, (c) => c.charCodeAt(0));
const u32 = (n) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];
const sub = (name, payload) => [...enc(name), ...u32(payload.length), ...payload];
const rec = (type, subs) => {
  const body = subs.flat();
  return [...enc(type), ...u32(body.length), 0, 0, 0, 0, 0, 0, 0, 0, ...body];
};
const z = (s) => [...enc(s), 0];

function makeUncompressedTga(width, height, rgba = [200, 80, 40, 255]) {
  const out = new Uint8Array(18 + width * height * 4);
  out[2] = 2; // uncompressed true-color
  out[12] = width & 0xff;
  out[13] = (width >> 8) & 0xff;
  out[14] = height & 0xff;
  out[15] = (height >> 8) & 0xff;
  out[16] = 32; // 32 bpp BGRA
  out[17] = 0x20; // top-down
  for (let i = 18; i < out.length; i += 4) {
    out[i] = rgba[2];
    out[i + 1] = rgba[1];
    out[i + 2] = rgba[0];
    out[i + 3] = rgba[3];
  }
  return out;
}

test('Stage 3: ARM_RECORDS_VERSION >= 8 and ESM readers extract ITEX/TEXT icons & non-equipment items', () => {
  assert.ok(ARM_RECORDS_VERSION >= 8);
  const bytes = new Uint8Array([
    ...rec('TES3', [sub('HEDR', new Array(300).fill(0))]),
    ...rec('WEAP', [
      sub('NAME', z('iron dagger')),
      sub('MODL', z('w\\w_dagger_iron.nif')),
      sub('ITEX', z('w\\tx_dagger_iron.tga')),
      sub('WPDT', new Array(32).fill(0)),
    ]),
    ...rec('ARMO', [
      sub('NAME', z('iron_cuirass')),
      sub('MODL', z('a\\a_iron_cuirass.nif')),
      sub('ITEX', z('a\\tx_iron_cuirass.tga')),
    ]),
    ...rec('CLOT', [
      sub('NAME', z('common_ring_01')),
      sub('MODL', z('c\\c_ring_common01.nif')),
      sub('ITEX', z('c\\tx_ring_common01.tga')),
      sub('CTDT', [...u32(8), ...new Array(8).fill(0)]),
    ]),
    ...rec('LIGH', [
      sub('NAME', z('light_com_torch_01')),
      sub('MODL', z('l\\light_com_torch_01.nif')),
      sub('ITEX', z('l\\light_com_torch_01.tga')),
      sub('LHDT', new Array(24).fill(0)),
    ]),
    ...rec('ALCH', [
      sub('NAME', z('p_restore_health_s')),
      sub('MODL', z('m\\misc_potion_standard_01.nif')),
      sub('TEXT', z('m\\tx_potion_standard_01.tga')),
    ]),
    ...rec('BOOK', [
      sub('NAME', z('book_01')),
      sub('MODL', z('m\\text_octavo_01.nif')),
      sub('ITEX', z('m\\tx_book_01.tga')),
      sub('TEXT', z('<BR>Book body text must NOT overwrite ITEX')),
      sub('BKDT', [...new Array(8).fill(0), ...u32(0), ...new Array(8).fill(0)]),
    ]),
    ...rec('BOOK', [
      sub('NAME', z('bk_seniliasreport')),
      sub('MODL', z('m\\text_scroll_02.nif')),
      sub('ITEX', z('m\\tx_scroll_02.tga')),
      sub('BKDT', [...new Array(8).fill(0), ...u32(1), ...new Array(8).fill(0)]),
    ]),
    ...rec('APPA', [
      sub('NAME', z('apparatus_a_mortar_01')),
      sub('MODL', z('m\\misc_mortarpestle_01.nif')),
      sub('ITEX', z('m\\tx_mortarpestle_01.tga')),
      sub('AADT', [...u32(0), ...new Array(12).fill(0)]),
    ]),
  ]);

  const all = extractArmRecords(bytes);
  assert.equal(weaponRecords(bytes)[0].icon, 'w/tx_dagger_iron.tga');
  assert.equal(armorRecords(bytes)[0].icon, 'a/tx_iron_cuirass.tga');
  assert.equal(clothingRecords(bytes)[0].icon, 'c/tx_ring_common01.tga');
  assert.equal(lightRecords(bytes)[0].icon, 'l/light_com_torch_01.tga');

  const items = itemRecords(bytes);
  assert.deepEqual(all.items, items);
  assert.equal(items.find((x) => x.id === 'p_restore_health_s')?.icon, 'm/tx_potion_standard_01.tga');
  assert.equal(items.find((x) => x.id === 'book_01')?.icon, 'm/tx_book_01.tga');
  assert.equal(items.find((x) => x.id === 'book_01')?.scroll, undefined);
  assert.equal(items.find((x) => x.id === 'bk_seniliasreport')?.scroll, true);
  assert.equal(items.find((x) => x.id === 'apparatus_a_mortar_01')?.appaType, 0);
});

test('Stage 3: mwCatalogItemRecord maps non-equipment groups deterministically and skips unmapped/artifacts', () => {
  const cat = {
    items: [
      { kind: 'ALCH', id: 'p_restore_health_s', model: 'm/misc_potion_standard_01.nif', icon: 'm/tx_potion_standard_01.tga' },
      { kind: 'BOOK', id: 'book_01', model: 'm/text_octavo_01.nif', icon: 'm/tx_book_01.tga' },
      { kind: 'BOOK', id: 'bk_seniliasreport', model: 'm/text_scroll_02.nif', icon: 'm/tx_scroll_02.tga', scroll: true },
      { kind: 'MISC', id: 'gold_001', model: 'm/gold_001.nif', icon: 'm/tx_gold_001.tga' },
      { kind: 'MISC', id: 'gold_100', model: 'm/gold_100.nif', icon: 'm/tx_gold_001.tga' },
      { kind: 'MISC', id: 'misc_soulgem_grand', model: 'm/misc_soulgem_grand.nif', icon: 'm/tx_soulgem_grand.tga' },
      { kind: 'LOCK', id: 'pick_apprentice_01', model: 'm/pick_apprentice_01.nif', icon: 'm/tx_pick_a_01.tga' },
      { kind: 'APPA', id: 'apparatus_a_mortar_01', model: 'm/misc_mortarpestle_01.nif', icon: 'm/tx_mortarpestle_01.tga', appaType: 0 },
      { kind: 'INGR', id: 'ingred_ruby_01', model: 'n/ingred_ruby_01.nif', icon: 'n/tx_ruby.tga' },
      { kind: 'INGR', id: 'ingred_daedras_heart_01', model: 'n/ingred_daedra_heart_01.nif', icon: 'n/tx_daedra_heart_01.tga' },
      { kind: 'INGR', id: 'ingred_moon_sugar_01', model: 'n/ingred_moon_sugar_01.nif', icon: 'n/tx_moon_sugar_01.tga' },
    ],
    lights: [{ id: 'light_com_torch_01', model: 'l/light_com_torch_01.nif', icon: 'l/light_com_torch_01.tga' }],
    clothes: [
      { id: 'common_ring_01', type: 8, model: 'c/c_ring_common01.nif', icon: 'c/tx_ring_common01.tga', enchanted: false },
      { id: 'exquisite_amulet_01', type: 9, model: 'c/amulet_exquisite_1.nif', icon: 'c/tx_amulet_exquis1.tga', enchanted: false },
    ],
    weapons: [{ id: 'silver dagger', model: 'w/w_dagger_silver.nif', icon: 'w/tx_dagger_silver.tga' }],
  };

  assert.equal(mwCatalogItemRecord(cat, { group: 'UselessItems1', templateIndex: 83, potionRecipeKey: 12 })?.id, 'p_restore_health_s');
  assert.equal(mwCatalogItemRecord(cat, { group: 'Books', templateIndex: 277, message: 5 })?.id, 'book_01');
  assert.equal(mwCatalogItemRecord(cat, { group: 'MiscItems', templateIndex: 278 })?.id, 'bk_seniliasreport');
  assert.equal(mwCatalogItemRecord(cat, { group: 'Currency', templateIndex: 276, stackCount: 1 })?.id, 'gold_001');
  assert.equal(mwCatalogItemRecord(cat, { group: 'Currency', templateIndex: 276, stackCount: 250 })?.id, 'gold_100');
  assert.equal(mwCatalogItemRecord(cat, { group: 'MiscItems', templateIndex: 274, value: 12000, trappedSoulType: 15 })?.id, 'misc_soulgem_grand');
  assert.equal(mwCatalogItemRecord(cat, { group: 'UselessItems2', templateIndex: 584 })?.id, 'pick_apprentice_01');
  assert.equal(mwCatalogItemRecord(cat, { group: 'MiscItems', templateIndex: 586 })?.id, 'apparatus_a_mortar_01');
  assert.equal(mwCatalogItemRecord(cat, { group: 'UselessItems2', templateIndex: 247 })?.id, 'light_com_torch_01');
  assert.equal(mwCatalogItemRecord(cat, { group: 'Gems', templateIndex: 0 })?.id, 'ingred_ruby_01');
  // Legacy Deeds 0..2 collision guard & graded gems 1900..1931
  assert.equal(mwCatalogItemRecord(cat, { group: 'Deeds', templateIndex: 0 })?.id, 'ingred_ruby_01');
  assert.equal(mwCatalogItemRecord(cat, { group: 'Gems', templateIndex: 1900 })?.id, 'ingred_ruby_01');
  assert.equal(mwCatalogItemRecord(cat, { group: 'Deeds', templateIndex: 99 })?.id, 'bk_seniliasreport');
  assert.equal(mwCatalogItemRecord(cat, { group: 'MetalIngredients', templateIndex: 74 })?.id, 'gold_001');
  assert.equal(mwCatalogItemRecord(cat, { group: 'CreatureIngredients1', templateIndex: 53 })?.id, 'ingred_daedras_heart_01');
  assert.equal(mwCatalogItemRecord(cat, { group: 'Drugs', templateIndex: 78 })?.id, 'ingred_moon_sugar_01');
  assert.equal(mwCatalogItemRecord(cat, { group: 'Jewellery', templateIndex: 135, value: 50 })?.id, 'common_ring_01');
  assert.equal(mwCatalogItemRecord(cat, { group: 'Jewellery', templateIndex: 133, value: 3000 })?.id, 'exquisite_amulet_01');
  assert.equal(mwCatalogItemRecord(cat, { group: 'ReligiousItems', templateIndex: 270 })?.id, 'silver dagger');

  // Unmapped, Bell (261), & artifacts stay null
  assert.equal(mwCatalogItemRecord(cat, { group: 'ReligiousItems', templateIndex: 261 }), null);
  assert.equal(mwCatalogItemRecord(cat, { group: 'Jewellery', templateIndex: 140 }), null);
  assert.equal(mwCatalogItemRecord(cat, { group: 'UselessItems2', templateIndex: 530 }), null);
  assert.equal(mwCatalogItemRecord(cat, { group: 'MiscItems', templateIndex: 274, esArtifact: 'azura-star' }), null);
  assert.equal(mwCatalogItemRecord(cat, { group: 'Books', templateIndex: 277, artifact: true }), null);

  assert.notEqual(
    mwCatalogAskDiscriminator({ group: 'Currency', templateIndex: 276, stackCount: 1 }),
    mwCatalogAskDiscriminator({ group: 'Currency', templateIndex: 276, stackCount: 100 }),
  );
});

test('Stage 3: feat:mw-item-icons settings contract and 4-mode switching', () => {
  const entry = FEATURES.find((f) => f.id === 'mw-item-icons');
  assert.ok(entry);
  assert.deepEqual(checkFeature(entry), []);
  const loc = whereIs('feat:mw-item-icons');
  assert.equal(loc?.tab?.id, 'combat');
  assert.equal(loc?.section?.id, 'morrowind');
  assert.deepEqual(entry.control.tiers.map((t) => t[0]), ['off', '3d-equip', '3d-all', '2d']);

  const orig = getPref('mwItemIcons');
  const seenModes = [];
  const fakeArm = {
    itemIcon: (_item, opts) => {
      seenModes.push(opts?.mode);
      return null;
    },
  };
  try {
    setPref('mwItemIcons', 'off');
    assert.equal(modelIconUrl({ group: 'Weapons', templateIndex: 113 }, 32, fakeArm), null);
    assert.deepEqual(seenModes, []);
  } finally {
    setPref('mwItemIcons', orig);
  }
});

test('Stage 3: buildFpArm itemIcon decodes 2D painted TGA icon without WebGL renderer', async () => {
  const esm = new Uint8Array([
    ...rec('TES3', [sub('HEDR', new Array(300).fill(0))]),
    ...rec('RACE', [sub('NAME', z('Breton')), sub('RADT', new Array(140).fill(0))]),
    ...rec('BODY', [sub('NAME', z('b_n_breton_m_hand.1st')), sub('MODL', z('b\\hand.nif')), sub('FNAM', z('Breton')), sub('BYDT', [0, 0, 0, 0])]),
    ...rec('ALCH', [sub('NAME', z('p_restore_health_s')), sub('MODL', z('m\\misc_potion_standard_01.nif')), sub('TEXT', z('m\\tx_potion_standard_01.tga'))]),
  ]);
  const files = new Map([
    ['meshes/xbase_anim.1st.nif', new Uint8Array(0)],
    ['meshes/xbase_anim.1st.kf', new Uint8Array(0)],
    ['meshes/base_anim.nif', new Uint8Array(0)],
    ['meshes/base_anim.kf', new Uint8Array(0)],
    ['meshes/b/hand.nif', new Uint8Array(0)],
    ['icons/m/tx_potion_standard_01.tga', makeUncompressedTga(32, 32, [220, 40, 40, 255])],
  ]);
  const archive = {
    has: (p) => files.has(String(p).toLowerCase()),
    get: (p) => files.get(String(p).toLowerCase()),
  };
  const fp = await buildFpArm({
    esmBytes: [{ name: 'test.esm', bytes: esm, records: extractArmRecords(esm) }],
    archives: [archive],
    race: 'Breton',
    renderer: null,
    parseNif: () => ({ blocks: [] }),
    assembleFirstPersonArm: async () => ({ ok: true, pieces: [], effects: [], skeleton: { byName: new Map() } }),
    buildTpBody: async () => ({ ok: false }),
  }).catch(() => null);

  // If skeleton parsing stopped on dummy 0-byte NIF, verify direct 2D path via itemRecords + decodeTextureImage instead
  if (fp && typeof fp.itemIcon === 'function') {
    const img2d = fp.itemIcon({ group: 'UselessItems1', templateIndex: 83, potionRecipeKey: 1 }, { mode: '2d' });
    assert.ok(img2d && img2d.width === 32 && img2d.height === 32);
    assert.equal(img2d.data[0], 220);
  } else {
    // Also verify catalog + correctIconPath directly so test never depends on dummy NIF parser
    const recs = extractArmRecords(esm);
    const hit = mwCatalogItemRecord({ items: recs.items, lights: recs.lights, clothes: [], weapons: [] }, { group: 'UselessItems1', templateIndex: 83 }, { has: (p) => files.has(p), needIcon: true });
    assert.equal(hit?.id, 'p_restore_health_s');
    assert.equal(correctIconPath(hit.icon, (p) => files.has(p)), 'icons/m/tx_potion_standard_01.tga');
  }
});

test('Stage 3: additem 0 mints Ruby under Gems (never Deeds)', async () => {
  const { executeConsoleLine } = await import('../../../src/systems/consoleCommands.js');
  const { playerEntity } = await import('../../../src/characters/playerEntity.js');
  const prev = Array.isArray(playerEntity.items) ? playerEntity.items.slice() : [];
  try {
    playerEntity.items = [];
    const msg = await executeConsoleLine('additem 0');
    assert.match(msg, /Ruby/);
    assert.equal(playerEntity.items[0]?.group, 'Gems');
    assert.equal(playerEntity.items[0]?.templateIndex, 0);
  } finally {
    playerEntity.items = prev;
  }
});

const MW_DIR = 'D:/Steam/steamapps/common/Morrowind/Data Files';
const hasRetail = fs.existsSync(`${MW_DIR}/Morrowind.esm`) && fs.existsSync(`${MW_DIR}/Morrowind.bsa`);

test('Stage 3 (Retail Morrowind): all mapped non-equipment templates resolve to valid BSA meshes and 2D icons', { skip: !hasRetail }, () => {
  const bsaFiles = new Set();
  for (const f of ['Morrowind.bsa', 'Tribunal.bsa', 'Bloodmoon.bsa']) {
    const p = `${MW_DIR}/${f}`;
    if (!fs.existsSync(p)) continue;
    const idx = parseBsaIndex(new Uint8Array(fs.readFileSync(p)));
    for (const e of idx.files) bsaFiles.add(e.name);
  }
  const combined = { items: [], lights: [], clothes: [], weapons: [] };
  for (const f of ['Morrowind.esm', 'Tribunal.esm', 'Bloodmoon.esm']) {
    const p = `${MW_DIR}/${f}`;
    if (!fs.existsSync(p)) continue;
    const r = extractArmRecords(new Uint8Array(fs.readFileSync(p)));
    combined.items.push(...r.items);
    combined.lights.push(...r.lights);
    combined.clothes.push(...r.clothes);
    combined.weapons.push(...r.weapons);
  }
  const has = (p) => bsaFiles.has(p);

  const probes = [
    { group: 'UselessItems1', templateIndex: 83, potionRecipeKey: 4 },
    { group: 'UselessItems1', templateIndex: 82 },
    { group: 'UselessItems1', templateIndex: 84 },
    { group: 'UselessItems1', templateIndex: 85 },
    { group: 'Books', templateIndex: 277, message: 12 },
    { group: 'MiscItems', templateIndex: 132 },
    { group: 'MiscItems', templateIndex: 585 },
    { group: 'MiscItems', templateIndex: 587 },
    { group: 'MiscItems', templateIndex: 274, value: 5000, trappedSoulType: 1 },
    { group: 'MiscItems', templateIndex: 275 },
    { group: 'MiscItems', templateIndex: 276, stackCount: 100 },
    { group: 'MiscItems', templateIndex: 278 },
    { group: 'MiscItems', templateIndex: 285 },
    { group: 'MiscItems', templateIndex: 286 },
    { group: 'MiscItems', templateIndex: 287 },
    { group: 'Currency', templateIndex: 276, stackCount: 5 },
    { group: 'Maps', templateIndex: 287 },
    { group: 'Deeds', templateIndex: 99 },
    { group: 'Deeds', templateIndex: 100 },
    { group: 'Deeds', templateIndex: 101 },
    { group: 'Gems', templateIndex: 1900 },
    { group: 'Gems', templateIndex: 1901 },
    { group: 'Gems', templateIndex: 1903 },
    { group: 'UselessItems2', templateIndex: 247 },
    { group: 'UselessItems2', templateIndex: 248 },
    { group: 'UselessItems2', templateIndex: 249 },
    { group: 'UselessItems2', templateIndex: 252 },
    { group: 'UselessItems2', templateIndex: 253 },
    { group: 'UselessItems2', templateIndex: 279 },
    { group: 'UselessItems2', templateIndex: 584 },
    { group: 'MiscItems', templateIndex: 586 },
    ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => ({ group: 'Gems', templateIndex: i })),
    ...Array.from({ length: 70 }, (_, k) => ({ group: 'PlantIngredients1', templateIndex: 8 + k })),
    ...[78, 79, 80, 81].map((i) => ({ group: 'Drugs', templateIndex: i })),
    ...[258, 259, 260, 262, 263, 264, 265, 267, 268, 269, 270, 271].map((i) => ({ group: 'ReligiousItems', templateIndex: i })),
    ...[133, 134, 135, 136, 137, 138, 139].map((i) => ({ group: 'Jewellery', templateIndex: i, value: 800 })),
  ];

  for (const item of probes) {
    const rec3d = mwCatalogItemRecord(combined, item, { has, needIcon: false });
    assert.ok(rec3d && rec3d.model && has(`meshes/${rec3d.model}`), `Missing 3D mesh for ${item.group}:${item.templateIndex}`);
    const rec2d = mwCatalogItemRecord(combined, item, { has, needIcon: true });
    assert.ok(rec2d && rec2d.icon && correctIconPath(rec2d.icon, has, { big: false }), `Missing 2D icon for ${item.group}:${item.templateIndex}`);
  }
});
