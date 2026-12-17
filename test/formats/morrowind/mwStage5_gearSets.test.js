import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  MW_ARMOR_STYLES,
  MW_WEAPON_STYLES,
  mwStyleDisplayName,
  pickStyledArmorRecords,
  pickStyledWeaponRecord,
} from '../../../src/formats/morrowind/mwGearStyles.js';
import {
  setMwGearSetsForTests,
  _resetMwGearSetsForTests,
  mwGearSetsMode,
  isMwArmorStyleAvailable,
  isMwWeaponStyleAvailable,
  availableMwArmorSlots,
  createMwStyledArmor,
  createMwStyledWeapon,
  createMwArmorSet,
  regionalGuardStyleFor,
  regionalNpcArmorStyleFor,
  applyMwGearStyleToEnemyLoadout,
} from '../../../src/systems/mwGearSets.js';
import { ARMOR_MATERIAL, itemArmorValue } from '../../../src/systems/armorMaterials.js';
import { armorWeightOfItem } from '../../../src/systems/skills/builtinArmorSkills.js';
import { composeWornArmor, dfWornArmor } from '../../../src/formats/morrowind/mwItemMap.js';
import { ARMOR_ENUM, WEAPONS_ENUM, assignEnemyEquipment, equipmentItems } from '../../../src/combat/enemyEquipment.js';
import { KNIGHT_CITY_WATCH } from '../../../src/characters/mobile/mobileTypes.js';
import { EQUIP_SLOTS } from '../../../src/systems/equip.js';
import { itemLongName } from '../../../src/systems/item/itemInfo.js';
import { lookKey, peerStubEntity, composeLook } from '../../../src/net/remotePlayers.js';
import { foeLook } from '../../../src/characters/foeBodies.js';
import { FEATURES, checkFeature } from '../../../src/systems/features.js';
import { whereIs } from '../../../src/ui/settings/settingsMap.js';
import { getPref, setPref } from '../../../src/systems/uiPrefs.js';
import { extractArmRecords } from '../../../src/formats/morrowind/mwFirstPerson.js';

const MW_DIR = 'D:/Steam/steamapps/common/Morrowind/Data Files';
const MORROWIND_REGION = 65; // REGION_NAMES[65] === 'Morrowind'
const CYRODIIL_REGION = 70; // REGION_NAMES[70] === 'Cyrodiil'
const SKYRIM_REGION = 64; // REGION_NAMES[64] === 'Skyrim'
const DAGGERFALL_REGION = 17;

test('Stage 5 (retail): 100% of declared MW_ARMOR_STYLES & MW_WEAPON_STYLES records exist in retail ESMs', (t) => {
  if (!fs.existsSync(`${MW_DIR}/Morrowind.esm`)) {
    t.skip('Retail Morrowind Data Files not present on this machine');
    return;
  }
  const allArmors = new Map();
  const allWeapons = new Map();
  for (const f of ['Morrowind.esm', 'Tribunal.esm', 'Bloodmoon.esm']) {
    if (!fs.existsSync(`${MW_DIR}/${f}`)) continue;
    const buf = new Uint8Array(fs.readFileSync(`${MW_DIR}/${f}`));
    const r = extractArmRecords(buf);
    for (const a of r.armors) allArmors.set(a.id.toLowerCase(), a);
    for (const w of r.weapons) allWeapons.set(w.id.toLowerCase(), w);
  }
  const armorList = [...allArmors.values()];
  const weaponList = [...allWeapons.values()];

  for (const [styleId, def] of Object.entries(MW_ARMOR_STYLES)) {
    for (const [tmplStr] of Object.entries(def.slots)) {
      const res = pickStyledArmorRecords(styleId, Number(tmplStr), armorList);
      assert.equal(res.matched, true, `Missing retail ARMO for ${styleId} slot ${tmplStr}`);
      for (const r of res.records) {
        assert.ok(r.parts?.length > 0 || r.model, `Empty parts/model on ${r.id}`);
      }
    }
  }
  for (const [styleId, def] of Object.entries(MW_WEAPON_STYLES)) {
    for (const [tmplStr] of Object.entries(def.weapons)) {
      const rec = pickStyledWeaponRecord(styleId, Number(tmplStr), weaponList);
      assert.ok(rec, `Missing retail WEAP for ${styleId} template ${tmplStr}`);
      assert.ok(rec.model, `Missing model on ${rec.id}`);
    }
  }
});

test('Stage 5: missing-expansion guard excludes Tribunal & Bloodmoon styles when only base Morrowind.esm is loaded', () => {
  const prev = getPref('mwGearSets');
  setPref('mwGearSets', 'regional');
  try {
    // Only base Morrowind.esm IDs (no indoril_mh_guard_greaves, no helsethguard, no darkbrotherhood, no bm_*)
    const baseArmorIds = [
      'bonemold_cuirass', 'bonemold_helm', 'bonemold_greaves', 'bonemold_boots',
      'bonemold_bracer_left', 'bonemold_bracer_right', 'bonemold_pauldron_l', 'bonemold_pauldron_r', 'bonemold_shield',
      'indoril cuirass', 'indoril helmet', 'indoril boots', 'indoril left gauntlet', 'indoril right gauntlet',
      'indoril pauldron left', 'indoril pauldron right', 'indoril shield',
      'imperial cuirass_armor', 'imperial helmet armor',
    ];
    setMwGearSetsForTests(baseArmorIds, ['imperial broadsword']);

    assert.equal(isMwArmorStyleAvailable('bonemold'), true);
    assert.equal(isMwArmorStyleAvailable('indoril'), true);
    assert.ok(!availableMwArmorSlots('indoril').includes(ARMOR_ENUM.Greaves), 'Tribunal Indoril greaves omitted when Tribunal absent');
    assert.equal(isMwArmorStyleAvailable('royal_guard'), false);
    assert.equal(isMwArmorStyleAvailable('dark_brotherhood'), false);
    assert.equal(isMwArmorStyleAvailable('nordic_mail'), false);
    assert.equal(isMwArmorStyleAvailable('stalhrim'), false);
    assert.equal(isMwWeaponStyleAvailable('imperial'), true);
    assert.equal(isMwWeaponStyleAvailable('nordic'), false);
  } finally {
    _resetMwGearSetsForTests();
    setPref('mwGearSets', prev);
  }
});

test('Stage 5: Variant A stats, Armor Skills compatibility, naming, and 3D composition precedence', () => {
  const prev = getPref('mwGearSets');
  setPref('mwGearSets', 'regional');
  try {
    setMwGearSetsForTests(
      [
        'glass_cuirass', 'glass_helm', 'glass_shield',
        'bonemold_cuirass', 'bonemold_helm',
        'imperial cuirass_armor', 'imperial helmet armor',
        'helsethguard_cuirass', 'bm_ice_cuirass',
      ],
      ['glass longsword'],
    );

    // Glass is Light Armor (Leather base) with AC 15 and 0.45x weight
    const glassCuirass = createMwStyledArmor('glass', ARMOR_ENUM.Cuirass);
    assert.equal(glassCuirass.material, ARMOR_MATERIAL.Leather);
    assert.equal(armorWeightOfItem(glassCuirass), 'light');
    assert.equal(itemArmorValue(glassCuirass), 15);
    assert.ok(glassCuirass.weightInKg < 6, `Expected light Glass cuirass weight, got ${glassCuirass.weightInKg}`);

    // Glass shield remains material-blind (Round Shield AC = 2)
    const glassShield = createMwStyledArmor('glass', ARMOR_ENUM.Round_Shield);
    assert.equal(itemArmorValue(glassShield), 2);

    // Bonemold is Medium Armor (Chain base) with AC 10
    const boneCuirass = createMwStyledArmor('bonemold', ARMOR_ENUM.Cuirass);
    assert.equal(boneCuirass.material, ARMOR_MATERIAL.Chain);
    assert.equal(armorWeightOfItem(boneCuirass), 'medium');
    assert.equal(itemArmorValue(boneCuirass), 10);

    // Imperial Steel / Stalhrim are Heavy Armor
    const impHelm = createMwStyledArmor('imperial_steel', ARMOR_ENUM.Helm);
    assert.equal(armorWeightOfItem(impHelm), 'heavy');
    assert.equal(itemArmorValue(impHelm), 9);

    // Naming shows style even on helms & shields
    assert.ok(itemLongName(impHelm).includes('Imperial Steel'));
    assert.ok(itemLongName(glassShield).includes('Glass'));

    const glassSword = createMwStyledWeapon('glass', WEAPONS_ENUM.Longsword);
    assert.ok(itemLongName(glassSword).includes('Glass'));

    // 3D composition precedence: imperial_steel (Steel base) and royal_guard (Ebony base) MUST resolve
    // to retail Morrowind ARMO records rather than being hijacked by ownArmorModels Steel/Ebony Plate!
    const fakeArmors = [
      { id: 'imperial cuirass_armor', parts: [{ part: 5, male: 'b_n_imperial_m_cuirass', female: '' }] },
      { id: 'helsethguard_cuirass', parts: [{ part: 5, male: 'b_n_helseth_m_cuirass', female: '' }] },
    ];
    const fakeBodyPool = [
      { id: 'b_n_imperial_m_cuirass', model: 'a/a_imperial_cuirass.nif' },
      { id: 'b_n_helseth_m_cuirass', model: 'a/a_helseth_cuirass.nif' },
    ];
    const wornImp = composeWornArmor({
      pieces: [{ kind: 'armor', templateIndex: ARMOR_ENUM.Cuirass, material: ARMOR_MATERIAL.Steel, mwStyle: 'imperial_steel' }],
      armors: fakeArmors,
      clothes: [],
      bodyPool: fakeBodyPool,
      female: false,
    });
    assert.ok(wornImp.adds.some((a) => a.model === 'a/a_imperial_cuirass.nif'), 'imperial_steel bypassed ownArmorModels');

    const wornRg = composeWornArmor({
      pieces: [{ kind: 'armor', templateIndex: ARMOR_ENUM.Cuirass, material: ARMOR_MATERIAL.Ebony, mwStyle: 'royal_guard' }],
      armors: fakeArmors,
      clothes: [],
      bodyPool: fakeBodyPool,
      female: false,
    });
    assert.ok(wornRg.adds.some((a) => a.model === 'a/a_helseth_cuirass.nif'), 'royal_guard bypassed ownArmorModels');

    // dfWornArmor + peerStubEntity + lookKey preserve mwStyle
    const slots = [];
    slots[EQUIP_SLOTS.ChestArmor] = glassCuirass;
    const dfWorn = dfWornArmor(slots, EQUIP_SLOTS, ARMOR_ENUM);
    assert.equal(dfWorn[0].mwStyle, 'glass');

    const lookA = { race: 'Dark Elf', gender: 'male', faceIndex: 0, items: [{ templateIndex: ARMOR_ENUM.Cuirass, group: 'Armor', equipSlot: EQUIP_SLOTS.ChestArmor, material: ARMOR_MATERIAL.Leather }] };
    const lookB = { race: 'Dark Elf', gender: 'male', faceIndex: 0, items: [{ templateIndex: ARMOR_ENUM.Cuirass, group: 'Armor', equipSlot: EQUIP_SLOTS.ChestArmor, material: ARMOR_MATERIAL.Leather, mwStyle: 'glass' }] };
    assert.notEqual(lookKey(lookA), lookKey(lookB));
    const stub = peerStubEntity(lookB);
    assert.equal(stub.equip.slots[EQUIP_SLOTS.ChestArmor].mwStyle, 'glass');

    const setPieces = createMwArmorSet('glass');
    assert.equal(setPieces.length, 3); // helm, cuirass, shield in fake catalog

    // composeLook -> foeLook preserves mwStyle
    const foeEntity = { equip: { slots } };
    const cLook = composeLook(foeEntity, { eotbSet: null, layered: 0 });
    assert.equal(cLook.items.find((i) => i.mwStyle === 'glass')?.mwStyle, 'glass');
    const fLook = foeLook({ entity: foeEntity, mobileType: 132, gender: 'male' });
    assert.ok(fLook.items.some((i) => i.mwStyle === 'glass'));

    // RRI ap.item styling & Variant A AC
    const rriItem = { group: 'Armor', templateIndex: 520, material: ARMOR_MATERIAL.Leather };
    const rriEq = { armorPieces: [{ piece: 520, material: ARMOR_MATERIAL.Leather, item: rriItem }], rightHand: null, leftHand: null, armorValues: [] };
    applyMwGearStyleToEnemyLoadout({ isClass: true, mobileType: KNIGHT_CITY_WATCH, level: 9 }, rriEq, { regionIndex: MORROWIND_REGION, playerLevel: 9, rolls: () => 0.1 });
    assert.equal(rriItem.mwStyle, 'bonemold');
    assert.equal(itemArmorValue(rriItem), 10);
  } finally {
    _resetMwGearSetsForTests();
    setPref('mwGearSets', prev);
  }
});

test('Stage 5: regional guard & enemy loadout parity + zero impact when Off', () => {
  const prev = getPref('mwGearSets');
  try {
    setMwGearSetsForTests(
      [
        'bonemold_cuirass', 'bonemold_helm', 'bonemold_greaves', 'bonemold_boots', 'bonemold_pauldron_l', 'bonemold_pauldron_r',
        'indoril cuirass', 'indoril helmet', 'indoril boots', 'indoril pauldron left', 'indoril pauldron right',
        'imperial cuirass_armor', 'imperial helmet armor', 'imperial_greaves', 'imperial boots', 'imperial left pauldron', 'imperial right pauldron',
        'fur_cuirass', 'fur_helm', 'fur_greaves', 'fur_boots', 'fur_pauldron_left', 'fur_pauldron_right',
        'bm_nordicmail_cuirass', 'bm_nordicmail_helmet',
        'darkbrotherhood cuirass', 'darkbrotherhood helm',
      ],
      ['imperial broadsword'],
    );

    setPref('mwGearSets', 'regional');
    assert.equal(regionalGuardStyleFor({ regionIndex: MORROWIND_REGION, level: 3 }), 'bonemold');
    assert.equal(regionalGuardStyleFor({ regionIndex: MORROWIND_REGION, level: 9 }), 'indoril');
    assert.equal(regionalGuardStyleFor({ regionIndex: CYRODIIL_REGION, level: 3 }), 'imperial_steel');
    assert.equal(regionalGuardStyleFor({ regionIndex: SKYRIM_REGION, level: 3 }), 'nordic_fur');
    assert.equal(regionalGuardStyleFor({ regionIndex: SKYRIM_REGION, level: 10 }), 'nordic_mail');
    assert.equal(regionalGuardStyleFor({ regionIndex: DAGGERFALL_REGION, level: 5 }), null);
    assert.equal(regionalNpcArmorStyleFor({ regionIndex: DAGGERFALL_REGION, role: 'assassin', level: 5 }), 'dark_brotherhood');

    // Combat Knight_CityWatch in Morrowind receives bonemold & drops styled corpse loot
    const guardEntity = { isClass: true, mobileType: KNIGHT_CITY_WATCH, level: 3 };
    const eq = assignEnemyEquipment(guardEntity, 0, 3, () => 0.1);
    applyMwGearStyleToEnemyLoadout(guardEntity, eq, { regionIndex: MORROWIND_REGION, playerLevel: 3, rolls: () => 0.1 });
    assert.ok(eq.armorPieces.some((p) => p.mwStyle === 'bonemold'));
    const dropped = equipmentItems(eq);
    assert.ok(dropped.some((it) => it.mwStyle === 'bonemold'));

    // Off mode does nothing
    setPref('mwGearSets', 'off');
    assert.equal(mwGearSetsMode(), 'off');
    assert.equal(regionalGuardStyleFor({ regionIndex: MORROWIND_REGION, level: 9 }), null);
  } finally {
    _resetMwGearSetsForTests();
    setPref('mwGearSets', prev);
  }
});

test('Stage 5: settings contract & 26-language localization parity', () => {
  const feat = FEATURES.find((f) => f.id === 'mw-gear-sets');
  assert.ok(feat, 'feat:mw-gear-sets exists');
  assert.deepEqual(checkFeature(feat), []);
  const loc = whereIs('feat:mw-gear-sets');
  assert.equal(loc?.tab.id, 'combat');
  assert.equal(loc?.section.id, 'morrowind');

  const keys = [
    'features.mwGearSets.title',
    'features.mwGearSets.note',
    'features.mwGearSets.regional',
    'features.mwGearSets.all',
    ...Object.values(MW_ARMOR_STYLES).map((d) => d.nameKey),
    ...Object.values(MW_WEAPON_STYLES).map((d) => d.nameKey),
  ];
  const langs = fs.readdirSync('locales').filter((d) => fs.existsSync(path.join('locales', d, 'Port_Strings.csv')));
  assert.equal(langs.length, 26);
  for (const lang of langs) {
    const raw = fs.readFileSync(path.join('locales', lang, 'Port_Strings.csv'), 'utf8');
    for (const k of keys) {
      assert.ok(raw.includes(`${k},`) || raw.includes(`"${k}",`), `Missing key ${k} in locales/${lang}/Port_Strings.csv`);
    }
  }
  assert.ok(mwStyleDisplayName('imperial_steel'));
});
