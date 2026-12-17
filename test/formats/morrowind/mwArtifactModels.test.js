import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MW_VANILLA_ARTIFACT_MAP,
  MW_ES_RELIC_MAP,
  mwArtifactKeyOf,
  pickArtifactWeaponRecord,
  pickArtifactArmorRecords,
  pickArtifactClothingRecord,
} from '../../../src/formats/morrowind/mwArtifactMap.js';
import {
  dfWornArmor,
  dfWornEquipment,
  composeWornArmor,
  ARMO_PART,
} from '../../../src/formats/morrowind/mwItemMap.js';
import {
  fpWeaponKey,
  wornEquipKeyOf,
  resolveWeaponParts,
  weaponPartPaths,
} from '../../../src/combat/fpArm.js';
import { MW_WEAPON_TYPE } from '../../../src/formats/morrowind/mwFirstPerson.js';
import { WEAPONS } from '../../../src/characters/weapons.js';
import { EQUIP_SLOTS } from '../../../src/systems/equip.js';
import { ARMOR_ENUM } from '../../../src/combat/enemyEquipment.js';
import { modelIconUrl } from '../../../src/ui/item/itemIconUrl.js';
import { artifactModelsPrefOn } from '../../../src/characters/npcBodies.js';
import { FEATURES, checkFeature } from '../../../src/systems/features.js';
import { whereIs } from '../../../src/ui/settings/settingsMap.js';
import { setPref, getPref } from '../../../src/systems/uiPrefs.js';

test('Stage 1: all 15 vanilla and 29 esRelics artifacts resolve cleanly (including enchanted & jewellery records)', () => {
  assert.equal(Object.keys(MW_VANILLA_ARTIFACT_MAP).length, 15);
  assert.equal(Object.keys(MW_ES_RELIC_MAP).length, 29);

  const mockWeapons = [];
  const mockArmors = [];
  const mockClothes = [];

  for (const [subTypeStr, entry] of Object.entries(MW_VANILLA_ARTIFACT_MAP)) {
    const subType = Number(subTypeStr);
    const id = entry.ids[0];
    const rec = { id, model: `w/${id}.nif`, enchanted: true, type: MW_WEAPON_TYPE.LongBladeOneHand, parts: [] };
    if (entry.kind === 'weapon') mockWeapons.push(rec);
    else if (entry.kind === 'armor') mockArmors.push(rec);
    else mockClothes.push(rec);
    const item = { artifact: true, artifactSubType: subType };
    assert.equal(mwArtifactKeyOf(item), `df:${subType}`);
    if (entry.kind === 'weapon') {
      assert.equal(pickArtifactWeaponRecord(item, mockWeapons)?.id, id);
    } else if (entry.kind === 'armor') {
      assert.equal(pickArtifactArmorRecords(item, mockArmors).records[0]?.id, id);
    } else {
      assert.equal(pickArtifactClothingRecord(item, mockClothes)?.id, id);
    }
  }

  for (const [esId, entry] of Object.entries(MW_ES_RELIC_MAP)) {
    const ids = entry.pairs ? entry.pairs.flat() : entry.ids;
    for (const id of ids) {
      const rec = { id, model: `a/${id}.nif`, enchanted: true, type: 4, parts: [] };
      if (entry.kind === 'weapon') mockWeapons.push(rec);
      else if (entry.kind === 'armor') mockArmors.push(rec);
      else mockClothes.push(rec);
    }
    const item = { esArtifact: esId };
    assert.equal(mwArtifactKeyOf(item), `es:${esId}`);
    if (entry.kind === 'weapon') {
      assert.equal(pickArtifactWeaponRecord(item, mockWeapons)?.id, ids[0]);
    } else if (entry.kind === 'armor') {
      const res = pickArtifactArmorRecords(item, mockArmors);
      assert.equal(res.matched, true);
      assert.equal(res.records.length, entry.pairs ? entry.pairs.length : 1);
    } else {
      assert.equal(pickArtifactClothingRecord(item, mockClothes)?.id, ids[0]);
    }
  }

  // Fallback by canonical (subType << 1) | 1 bitfield, enchantments, and leading "The " names
  for (const st of [0, 3, 11, 13, 14, 17, 18, 20]) {
    assert.equal(mwArtifactKeyOf({ artifact: true, artifactIndexBitfield: (st << 1) | 1 }), `df:${st}`);
    assert.equal(mwArtifactKeyOf({ artifact: true, enchantments: [{ type: 26, param: st }] }), `df:${st}`);
  }
  assert.equal(mwArtifactKeyOf({ artifact: true, shortName: 'The Hircine Ring' }), 'df:3');
  assert.equal(mwArtifactKeyOf({ artifact: true, shortName: 'The Masque of Clavicus' }), 'df:0');
  assert.equal(mwArtifactKeyOf({ artifact: true, shortName: 'Chrysamere' }), 'df:14');

  // Exact retail ESM IDs for the 4 corrected entries
  assert.deepEqual(MW_VANILLA_ARTIFACT_MAP[10].ids, ['dwarven_hammer_volendrung']);
  assert.deepEqual(MW_VANILLA_ARTIFACT_MAP[13].ids, ['necromancers_amulet_uniq']);
  assert.deepEqual(MW_VANILLA_ARTIFACT_MAP[15].ids, ['lords_cuirass_unique', 'lords_cuirass_unique_x']);
  assert.deepEqual(MW_ES_RELIC_MAP['boots-of-blinding-speed'].ids, [
    'boots of blinding speed[unique]',
    'boots of blinding speed_x',
  ]);
});

test('Stage 1: Hircine Ring falls back cleanly from Bloodmoon to base Morrowind rings', () => {
  const hircine = { artifact: true, artifactSubType: 3 };
  const bloodmoonRec = { id: 'bm_ring_hircine', model: 'c/c_ring_hircine.nif' };
  const mararaRec = { id: 'ring_marara_unique', model: 'c/c_ring_exquisite_1.nif' };
  const exqRec = { id: 'exquisite_ring_01', model: 'c/c_ring_exquisite_1.nif' };

  assert.equal(pickArtifactClothingRecord(hircine, [exqRec, mararaRec, bloodmoonRec])?.id, 'bm_ring_hircine');
  assert.equal(pickArtifactClothingRecord(hircine, [exqRec, mararaRec])?.id, 'ring_marara_unique');
  assert.equal(pickArtifactClothingRecord(hircine, [exqRec])?.id, 'exquisite_ring_01');
});

test('Stage 1: non-Morrowind esRelics and unmapped vanilla artifacts return null and preserve classic/custom icons', () => {
  for (const id of ['dawnbreaker', 'dawnfang-duskfang', 'ring-of-pale-order']) {
    assert.equal(mwArtifactKeyOf({ esArtifact: id }), null);
  }
  for (const subType of [6, 22]) { // Wabbajack, Ebony Blade
    assert.equal(mwArtifactKeyOf({ artifact: true, artifactSubType: subType }), null);
  }
  const calls = [];
  const fakeArm = { itemIcon: (it) => { calls.push(it); return { width: 1, height: 1, data: new Uint8ClampedArray(4) }; } };
  // Without enhanced/MW data attached itemIconsOn() is false anyway, so verify mwArtifactKeyOf guard directly
  assert.equal(modelIconUrl({ esArtifact: 'dawnbreaker' }, 96, fakeArm), null);
  assert.equal(modelIconUrl({ artifact: true, artifactSubType: 6 }, 96, fakeArm), null);
  assert.equal(modelIconUrl({ artifact: true, artifactSubType: 22 }, 96, fakeArm), null);
  assert.equal(calls.length, 0);
});

test('Stage 1: fpWeaponKey & wornEquipKeyOf distinguish artifacts while preserving generic keys', () => {
  // Non-artifact key unchanged
  const genericSword = { group: 'Weapons', templateIndex: WEAPONS.Longsword, material: 1 };
  const umbra = { group: 'Weapons', templateIndex: WEAPONS.Longsword, material: 1, esArtifact: 'umbra' };

  assert.equal(fpWeaponKey(genericSword, false, { artifactModels: true }), '1:Steel:0:longsword');
  assert.equal(fpWeaponKey(null, false, { artifactModels: true }), '-1::0:');
  assert.notEqual(
    fpWeaponKey(umbra, false, { artifactModels: true }),
    fpWeaponKey(genericSword, false, { artifactModels: true }),
  );
  assert.equal(
    fpWeaponKey(umbra, false, { artifactModels: false }),
    fpWeaponKey(genericSword, false, { artifactModels: false }),
  );

  const slotsGeneric = { [EQUIP_SLOTS.ChestArmor]: { templateIndex: ARMOR_ENUM.Cuirass, material: 8 } };
  const slotsEbonyMail = { [EQUIP_SLOTS.ChestArmor]: { templateIndex: ARMOR_ENUM.Cuirass, material: 8, artifact: true, artifactSubType: 18 } };
  const wGen = dfWornArmor(slotsGeneric, EQUIP_SLOTS, ARMOR_ENUM);
  const wEbon = dfWornArmor(slotsEbonyMail, EQUIP_SLOTS, ARMOR_ENUM);
  assert.equal(wEbon[0].artifactKey, 'df:18');
  assert.notEqual(wornEquipKeyOf(wGen), wornEquipKeyOf(wEbon));

  const slotsRobe = { [EQUIP_SLOTS.ChestClothes]: { templateIndex: 164, dye: 0, esArtifact: 'mantle-of-woe' } };
  const eqRobe = dfWornEquipment(slotsRobe, EQUIP_SLOTS, ARMOR_ENUM);
  assert.equal(eqRobe[0].artifactKey, 'es:mantle-of-woe');
});

test('Stage 1: Masque of Clavicus in Ring slot renders 3D head mesh only when Head is empty and artifactModels is ON', () => {
  const headIdx = ARMO_PART.findIndex((p) => p.name === 'head');
  const masqueRing = { group: 'Jewellery', templateIndex: 135, artifact: true, artifactSubType: 0 };
  const ironHelm = { group: 'Armor', templateIndex: ARMOR_ENUM.Helm, material: 1 };

  const wornRingOnly = dfWornArmor({ [EQUIP_SLOTS.Ring0]: masqueRing }, EQUIP_SLOTS, ARMOR_ENUM);
  assert.equal(wornRingOnly.length, 1);
  assert.equal(wornRingOnly[0].artifactKey, 'df:0');
  assert.equal(wornRingOnly[0].artifactOnly, true);

  const wornWithHelm = dfWornArmor({ [EQUIP_SLOTS.Head]: ironHelm, [EQUIP_SLOTS.Ring0]: masqueRing }, EQUIP_SLOTS, ARMOR_ENUM);
  assert.equal(wornWithHelm.length, 1);
  assert.equal(wornWithHelm[0].artifactKey, undefined);

  const bodyPool = [
    { id: 'clavicus_head_body', model: 'a/clavicus_head.nif', part: headIdx, female: false, playable: true },
  ];
  const armors = [
    {
      id: 'daedric_helm_clavicusvile',
      model: 'a/clavicus_gnd.nif',
      enchanted: true,
      parts: [{ part: headIdx, male: 'clavicus_head_body', female: null }],
    },
  ];
  const onWorn = composeWornArmor({ pieces: wornRingOnly, armors, clothes: [], bodyPool, artifactModels: true });
  assert.ok(onWorn.adds.some((a) => a.recordId === 'clavicus_head_body'));

  const offWorn = composeWornArmor({ pieces: wornRingOnly, armors, clothes: [], bodyPool, artifactModels: false });
  assert.equal(offWorn.adds.length, 0);
});

test('Stage 1: composeWornArmor prioritizes artifact armor/garments and paired L/R gauntlets', () => {
  const chestIdx = ARMO_PART.findIndex((p) => p.name === 'chest');
  const lHandIdx = ARMO_PART.findIndex((p) => p.name === 'left hand');
  const rHandIdx = ARMO_PART.findIndex((p) => p.name === 'right hand');

  const bodyPool = [
    { id: 'ebon_cuirass_body', model: 'a/ebon_cuirass.nif', part: chestIdx, female: false, playable: true },
    { id: 'fists_l_body', model: 'a/fists_l.nif', part: lHandIdx, female: false, playable: true },
    { id: 'fists_r_body', model: 'a/fists_r.nif', part: rHandIdx, female: false, playable: true },
  ];
  const armors = [
    {
      id: 'ebon_plate_cuirass_unique',
      model: 'a/ebon_mail_gnd.nif',
      enchanted: true,
      parts: [{ part: 0, male: 'ebon_cuirass_body', female: null }],
    },
    {
      id: 'gauntlet_fists_l_unique',
      model: 'a/fists_l_gnd.nif',
      enchanted: true,
      parts: [{ part: 11, male: 'fists_l_body', female: null }],
    },
    {
      id: 'gauntlet_fists_r_unique',
      model: 'a/fists_r_gnd.nif',
      enchanted: true,
      parts: [{ part: 12, male: 'fists_r_body', female: null }],
    },
  ];

  const pieces = [
    { kind: 'armor', templateIndex: ARMOR_ENUM.Cuirass, material: 8, artifactKey: 'df:18' },
    { kind: 'armor', templateIndex: ARMOR_ENUM.Gauntlets, material: 8, artifactKey: 'es:fists-of-randagulf' },
  ];

  const worn = composeWornArmor({ pieces, armors, clothes: [], bodyPool, artifactModels: true });
  assert.ok(worn.adds.some((a) => a.recordId === 'ebon_cuirass_body'));
  assert.ok(worn.adds.some((a) => a.recordId === 'fists_l_body'));
  assert.ok(worn.adds.some((a) => a.recordId === 'fists_r_body'));

  const offWorn = composeWornArmor({ pieces, armors, clothes: [], bodyPool, artifactModels: false });
  assert.equal(offWorn.adds.some((a) => a.recordId === 'ebon_cuirass_body'), false);
});

test('Stage 1: resolveWeaponParts & weaponPartPaths pick unique artifact weapon and fall back if BSA mesh is missing', () => {
  const allWeapons = [
    { id: 'katana_goldbrand_unique', model: 'w/goldbrand.nif', name: 'Goldbrand', type: MW_WEAPON_TYPE.LongBladeOneHand, enchanted: true, speed: 1.35 },
    { id: 'daedric katana', model: 'w/daedric_katana.nif', name: 'Daedric Katana', type: MW_WEAPON_TYPE.LongBladeOneHand, enchanted: false, speed: 1.2 },
  ];
  const goldbrand = { group: 'Weapons', templateIndex: WEAPONS.Katana, material: 9, esArtifact: 'goldbrand' };
  const fakeBytes = new Uint8Array([1, 2, 3]);
  const presentAll = (p) => p === 'meshes/w/goldbrand.nif' || p === 'meshes/w/daedric_katana.nif';
  const missingUnique = (p) => p === 'meshes/w/daedric_katana.nif';

  assert.deepEqual(
    weaponPartPaths({ weapon: goldbrand, allWeapons, has: presentAll, artifactModels: true }),
    ['meshes/w/goldbrand.nif'],
  );
  assert.deepEqual(
    weaponPartPaths({ weapon: goldbrand, allWeapons, has: missingUnique, artifactModels: true }),
    ['meshes/w/daedric_katana.nif'],
  );

  const resolved = resolveWeaponParts({
    weapon: goldbrand,
    allWeapons,
    find: () => ({ has: presentAll, get: () => fakeBytes }),
    skeletonBytes: null,
    has: presentAll,
    artifactModels: true,
  });
  assert.equal(resolved.weaponInfo?.id, 'katana_goldbrand_unique');
  assert.equal(resolved.mwType, MW_WEAPON_TYPE.LongBladeOneHand);
});

test('Stage 1: feat:mw-artifact-models satisfies settings contract and toggles live', () => {
  const entry = FEATURES.find((f) => f.id === 'mw-artifact-models');
  assert.ok(entry, 'mw-artifact-models registered in FEATURES');
  assert.deepEqual(checkFeature(entry), []);
  const loc = whereIs('feat:mw-artifact-models');
  assert.equal(loc?.tab?.id, 'combat');
  assert.equal(loc?.section?.id, 'morrowind');

  const orig = getPref('mwArtifactModels');
  try {
    setPref('mwArtifactModels', true);
    assert.equal(artifactModelsPrefOn(), true);
    setPref('mwArtifactModels', false);
    assert.equal(artifactModelsPrefOn(), false);
  } finally {
    setPref('mwArtifactModels', orig);
  }
});
