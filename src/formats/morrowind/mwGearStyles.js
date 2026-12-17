// @ts-check
// Stage 5: Canonical catalog of unused retail Morrowind / Tribunal / Bloodmoon
// armor sets and weapon families (`mwStyle` Variant A).
// Pure leaf module (zero DOM, zero circular imports).

import { t } from '../../systems/textManager.js';

// Canonical Daggerfall armor material values (mirrors armorMaterials.js without importing it).
const MAT_LEATHER = 0x0000;
const MAT_CHAIN = 0x0100;
const MAT_STEEL = 0x0201;
const MAT_DWARVEN = 0x0204;
const MAT_EBONY = 0x0207;
const MAT_DAEDRIC = 0x0209;

// Canonical weapon material indices (0-indexed WEAPON_MATERIALS).
const WMAT_IRON = 0;
const WMAT_STEEL = 1;
const WMAT_SILVER = 2;
const WMAT_DWARVEN = 4;
const WMAT_MITHRIL = 5;

const SHIELD_TEMPLATES = new Set([109, 110, 111, 112]);

/** Map Roleplay & Realism Items armor templates (515..526) onto canonical Daggerfall armor slots. */
export const RRI_TO_CLASSIC_ARMOR = Object.freeze({
  515: 102, // Hauberk -> Cuirass
  516: 104, // Chausses -> Greaves
  517: 105, // Left Spaulder -> Left Pauldron
  518: 106, // Right Spaulder -> Right Pauldron
  519: 108, // Sollerets -> Boots
  520: 102, // Jerkin -> Cuirass
  521: 104, // Cuisse -> Greaves
  522: 107, // Helmet -> Helm
  523: 108, // Boots -> Boots
  524: 103, // Gloves -> Gauntlets
  525: 105, // Left Vambrace -> Left Pauldron
  526: 106, // Right Vambrace -> Right Pauldron
});

export const canonicalArmorSlot = (templateIndex) => RRI_TO_CLASSIC_ARMOR[templateIndex] ?? templateIndex;

/**
 * Unused retail Morrowind/Tribunal/Bloodmoon armor sets keyed by `mwStyle`.
 * Each `slots` entry maps a classic ARMOR_ENUM templateIndex to exact retail ARMO record IDs.
 */
export const MW_ARMOR_STYLES = Object.freeze({
  imperial_steel: Object.freeze({
    id: 'imperial_steel',
    nameKey: 'mwgear.style.imperial_steel',
    nameFallback: 'Imperial Steel',
    baseMaterial: MAT_STEEL,
    dye: 6, // Steel/Silver
    ac: 9,
    weightMult: 1.0,
    valueMult: 1.1,
    condMult: 1.05,
    minLevel: 1,
    regions: Object.freeze(['cyrodiil', 'any']),
    slots: Object.freeze({
      102: 'imperial cuirass_armor',
      104: 'imperial_greaves',
      107: 'imperial helmet armor',
      108: 'imperial boots',
      103: Object.freeze(['imperial left gauntlet', 'imperial right gauntlet']),
      105: 'imperial left pauldron',
      106: 'imperial right pauldron',
      109: 'imperial shield',
      110: 'imperial shield',
      111: 'imperial shield',
    }),
  }),
  imperial_templar: Object.freeze({
    id: 'imperial_templar',
    nameKey: 'mwgear.style.imperial_templar',
    nameFallback: 'Imperial Templar',
    baseMaterial: MAT_STEEL,
    dye: 6,
    ac: 12,
    weightMult: 1.15,
    valueMult: 1.5,
    condMult: 1.2,
    minLevel: 7,
    regions: Object.freeze(['cyrodiil']),
    slots: Object.freeze({
      102: 'templar_cuirass',
      104: 'templar_greaves',
      107: 'templar_helmet_armor',
      108: 'templar boots',
      103: Object.freeze(['templar bracer left', 'templar bracer right']),
      105: 'templar_pauldron_left',
      106: 'templar_pauldron_right',
    }),
  }),
  imperial_studded: Object.freeze({
    id: 'imperial_studded',
    nameKey: 'mwgear.style.imperial_studded',
    nameFallback: 'Imperial Studded',
    baseMaterial: MAT_CHAIN,
    dye: 3, // Dark Brown
    ac: 5,
    weightMult: 0.75,
    valueMult: 0.9,
    condMult: 0.95,
    minLevel: 1,
    regions: Object.freeze(['cyrodiil', 'any']),
    slots: Object.freeze({
      102: 'imperial_studded_cuirass',
    }),
  }),
  bonemold: Object.freeze({
    id: 'bonemold',
    nameKey: 'mwgear.style.bonemold',
    nameFallback: 'Bonemold',
    baseMaterial: MAT_CHAIN,
    dye: 5, // Light Brown / Bone
    ac: 10,
    weightMult: 0.85,
    valueMult: 1.25,
    condMult: 1.05,
    minLevel: 1,
    regions: Object.freeze(['morrowind']),
    slots: Object.freeze({
      102: 'bonemold_cuirass',
      104: 'bonemold_greaves',
      107: 'bonemold_helm',
      108: 'bonemold_boots',
      103: Object.freeze(['bonemold_bracer_left', 'bonemold_bracer_right']),
      105: 'bonemold_pauldron_l',
      106: 'bonemold_pauldron_r',
      109: 'bonemold_shield',
      110: 'bonemold_shield',
      111: 'bonemold_shield',
      112: 'bonemold_towershield',
    }),
  }),
  bonemold_armun: Object.freeze({
    id: 'bonemold_armun',
    nameKey: 'mwgear.style.bonemold_armun',
    nameFallback: 'Armun-An Bonemold',
    baseMaterial: MAT_CHAIN,
    dye: 5,
    ac: 11,
    weightMult: 0.85,
    valueMult: 1.35,
    condMult: 1.1,
    minLevel: 3,
    regions: Object.freeze(['morrowind']),
    slots: Object.freeze({
      102: 'bonemold_armun-an_cuirass',
      107: 'bonemold_armun-an_helm',
      105: 'bonemold_armun-an_pauldron_l',
      106: 'bonemold_armun-an_pauldron_r',
    }),
  }),
  bonemold_gah: Object.freeze({
    id: 'bonemold_gah',
    nameKey: 'mwgear.style.bonemold_gah',
    nameFallback: 'Gah-Julan Bonemold',
    baseMaterial: MAT_CHAIN,
    dye: 5,
    ac: 11,
    weightMult: 0.85,
    valueMult: 1.35,
    condMult: 1.1,
    minLevel: 3,
    regions: Object.freeze(['morrowind']),
    slots: Object.freeze({
      102: 'bonemold_gah-julan_cuirass',
      107: 'bonemold_gah-julan_helm',
      105: 'bonemold_gah-julan_pauldron_l',
      106: 'bonemold_gah-julan_pauldron_r',
    }),
  }),
  chitin: Object.freeze({
    id: 'chitin',
    nameKey: 'mwgear.style.chitin',
    nameFallback: 'Chitin',
    baseMaterial: MAT_LEATHER,
    dye: 5,
    ac: 5,
    weightMult: 0.70,
    valueMult: 1.15,
    condMult: 1.1,
    minLevel: 1,
    regions: Object.freeze(['morrowind']),
    slots: Object.freeze({
      102: 'chitin cuirass',
      104: 'chitin greaves',
      107: 'chitin helm',
      108: 'chitin boots',
      103: Object.freeze(['chitin guantlet - left', 'chitin guantlet - right']),
      105: 'chitin pauldron - left',
      106: 'chitin pauldron - right',
      109: 'chitin_shield',
      110: 'chitin_shield',
      111: 'chitin_shield',
      112: 'chitin_towershield',
    }),
  }),
  indoril: Object.freeze({
    id: 'indoril',
    nameKey: 'mwgear.style.indoril',
    nameFallback: 'Indoril',
    baseMaterial: MAT_DWARVEN,
    dye: 8, // Gold/Yellow
    ac: 16,
    weightMult: 1.0,
    valueMult: 1.6,
    condMult: 1.25,
    minLevel: 8,
    regions: Object.freeze(['morrowind']),
    slots: Object.freeze({
      102: 'indoril cuirass',
      104: 'indoril_mh_guard_greaves',
      107: 'indoril helmet',
      108: 'indoril boots',
      103: Object.freeze(['indoril left gauntlet', 'indoril right gauntlet']),
      105: 'indoril pauldron left',
      106: 'indoril pauldron right',
      109: 'indoril shield',
      110: 'indoril shield',
      111: 'indoril shield',
    }),
  }),
  glass: Object.freeze({
    id: 'glass',
    nameKey: 'mwgear.style.glass',
    nameFallback: 'Glass',
    baseMaterial: MAT_LEATHER, // Light Armor class compatibility + emerald dye
    dye: 9, // Green
    ac: 15,
    weightMult: 0.45,
    valueMult: 3.5,
    condMult: 1.35,
    minLevel: 10,
    regions: Object.freeze(['morrowind']),
    slots: Object.freeze({
      102: 'glass_cuirass',
      104: 'glass_greaves',
      107: 'glass_helm',
      108: 'glass_boots',
      103: Object.freeze(['glass_bracer_left', 'glass_bracer_right']),
      105: 'glass_pauldron_left',
      106: 'glass_pauldron_right',
      109: 'glass_shield',
      110: 'glass_shield',
      111: 'glass_shield',
      112: 'glass_towershield',
    }),
  }),
  nordic_fur: Object.freeze({
    id: 'nordic_fur',
    nameKey: 'mwgear.style.nordic_fur',
    nameFallback: 'Nordic Fur',
    baseMaterial: MAT_LEATHER,
    dye: 3, // Dark Brown
    ac: 4,
    weightMult: 0.75,
    valueMult: 0.95,
    condMult: 1.0,
    minLevel: 1,
    regions: Object.freeze(['skyrim', 'any']),
    slots: Object.freeze({
      102: 'fur_cuirass',
      104: 'fur_greaves',
      107: 'fur_helm',
      108: 'fur_boots',
      103: Object.freeze(['fur_gauntlet_left', 'fur_gauntlet_right']),
      105: 'fur_pauldron_left',
      106: 'fur_pauldron_right',
    }),
  }),
  dreugh: Object.freeze({
    id: 'dreugh',
    nameKey: 'mwgear.style.dreugh',
    nameFallback: 'Dreugh',
    baseMaterial: MAT_CHAIN,
    dye: 7, // Aquamarine
    ac: 13,
    weightMult: 0.95,
    valueMult: 1.5,
    condMult: 1.2,
    minLevel: 6,
    regions: Object.freeze(['morrowind']),
    slots: Object.freeze({
      102: 'dreugh_cuirass',
      107: 'dreugh_helm',
      109: 'dreugh_shield',
      110: 'dreugh_shield',
      111: 'dreugh_shield',
    }),
  }),
  dragonscale: Object.freeze({
    id: 'dragonscale',
    nameKey: 'mwgear.style.dragonscale',
    nameFallback: 'Dragonscale',
    baseMaterial: MAT_CHAIN,
    dye: 2, // Red/Bronze
    ac: 14,
    weightMult: 0.90,
    valueMult: 1.8,
    condMult: 1.25,
    minLevel: 8,
    regions: Object.freeze(['cyrodiil']),
    slots: Object.freeze({
      102: 'dragonscale_cuirass',
      107: 'dragonscale_helm',
      112: 'dragonscale_towershield',
    }),
  }),
  royal_guard: Object.freeze({
    id: 'royal_guard',
    nameKey: 'mwgear.style.royal_guard',
    nameFallback: 'Royal Guard',
    baseMaterial: MAT_EBONY,
    dye: 2, // Crimson
    ac: 17,
    weightMult: 1.0,
    valueMult: 1.4,
    condMult: 1.2,
    minLevel: 10,
    regions: Object.freeze(['morrowind']),
    slots: Object.freeze({
      102: 'helsethguard_cuirass',
      104: 'helsethguard_greaves',
      107: 'helsethguard_helmet',
      108: 'helsethguard_boots',
      103: Object.freeze(['helsethguard_gauntlet_left', 'helsethguard_gauntlet_right']),
      105: 'helsethguard_pauldron_left',
      106: 'helsethguard_pauldron_right',
    }),
  }),
  dark_brotherhood: Object.freeze({
    id: 'dark_brotherhood',
    nameKey: 'mwgear.style.dark_brotherhood',
    nameFallback: 'Dark Brotherhood',
    baseMaterial: MAT_LEATHER,
    dye: 1, // Dark Grey
    ac: 11,
    weightMult: 0.60,
    valueMult: 2.2,
    condMult: 1.25,
    minLevel: 4,
    regions: Object.freeze(['any']),
    slots: Object.freeze({
      102: 'darkbrotherhood cuirass',
      104: 'darkbrotherhood greaves',
      107: 'darkbrotherhood helm',
      108: 'darkbrotherhood boots',
      103: Object.freeze(['darkbrotherhood gauntlet_l', 'darkbrotherhood gauntlet_r']),
      105: 'darkbrotherhood pauldron_l',
      106: 'darkbrotherhood pauldron_r',
    }),
  }),
  nordic_mail: Object.freeze({
    id: 'nordic_mail',
    nameKey: 'mwgear.style.nordic_mail',
    nameFallback: 'Nordic Mail',
    baseMaterial: MAT_EBONY,
    dye: 6, // Silver/Steel
    ac: 16,
    weightMult: 1.15,
    valueMult: 1.45,
    condMult: 1.3,
    minLevel: 9,
    regions: Object.freeze(['skyrim']),
    slots: Object.freeze({
      102: 'bm_nordicmail_cuirass',
      104: 'bm_nordicmail_greaves',
      107: 'bm_nordicmail_helmet',
      108: 'bm_nordicmail_boots',
      103: Object.freeze(['bm_nordicmail_gauntletl', 'bm_nordicmail_gauntletr']),
      105: 'bm_nordicmail_pauldronl',
      106: 'bm_nordicmail_pauldronr',
      109: 'bm_nordicmail_shield',
      110: 'bm_nordicmail_shield',
      111: 'bm_nordicmail_shield',
    }),
  }),
  stalhrim: Object.freeze({
    id: 'stalhrim',
    nameKey: 'mwgear.style.stalhrim',
    nameFallback: 'Stalhrim',
    baseMaterial: MAT_DAEDRIC,
    dye: 7, // Aquamarine / Ice
    ac: 19,
    weightMult: 1.05,
    valueMult: 1.35,
    condMult: 1.3,
    minLevel: 12,
    regions: Object.freeze(['skyrim']),
    slots: Object.freeze({
      102: 'bm_ice_cuirass',
      104: 'bm_ice_greaves',
      107: 'bm_ice_helmet',
      108: 'bm_ice_boots',
      103: Object.freeze(['bm_ice_gauntletl', 'bm_ice_gauntletr']),
      105: 'bm_ice_pauldronl',
      106: 'bm_ice_pauldronr',
      109: 'bm_ice_shield',
      110: 'bm_ice_shield',
      111: 'bm_ice_shield',
    }),
  }),
});

/**
 * Unused retail Morrowind/Tribunal/Bloodmoon weapon families keyed by `mwStyle`.
 * Keys inside `weapons` are WEAPONS_ENUM template indices (113..130).
 */
export const MW_WEAPON_STYLES = Object.freeze({
  glass: Object.freeze({
    id: 'glass',
    nameKey: 'mwgear.style.glass',
    nameFallback: 'Glass',
    baseMaterial: WMAT_MITHRIL,
    weightMult: 0.60,
    valueMult: 1.3,
    minLevel: 10,
    regions: Object.freeze(['morrowind']),
    weapons: Object.freeze({
      113: 'glass dagger',
      115: 'glass staff',
      120: 'glass longsword',
      122: 'glass claymore',
      127: 'glass war axe',
      128: 'glass war axe',
    }),
  }),
  chitin: Object.freeze({
    id: 'chitin',
    nameKey: 'mwgear.style.chitin',
    nameFallback: 'Chitin',
    baseMaterial: WMAT_IRON,
    weightMult: 0.70,
    valueMult: 1.05,
    minLevel: 1,
    regions: Object.freeze(['morrowind']),
    weapons: Object.freeze({
      113: 'chitin dagger',
      116: 'chitin shortsword',
      124: 'chitin club',
      127: 'chitin war axe',
      129: 'chitin short bow',
    }),
  }),
  imperial: Object.freeze({
    id: 'imperial',
    nameKey: 'mwgear.style.imperial',
    nameFallback: 'Imperial',
    baseMaterial: WMAT_STEEL,
    weightMult: 1.0,
    valueMult: 1.1,
    minLevel: 1,
    regions: Object.freeze(['cyrodiil', 'any']),
    weapons: Object.freeze({
      116: 'imperial shortsword',
      118: 'imperial broadsword',
    }),
  }),
  bonemold: Object.freeze({
    id: 'bonemold',
    nameKey: 'mwgear.style.bonemold',
    nameFallback: 'Bonemold',
    baseMaterial: WMAT_STEEL,
    weightMult: 0.85,
    valueMult: 1.15,
    minLevel: 3,
    regions: Object.freeze(['morrowind']),
    weapons: Object.freeze({
      130: 'bonemold long bow',
    }),
  }),
  nordic: Object.freeze({
    id: 'nordic',
    nameKey: 'mwgear.style.nordic',
    nameFallback: 'Nordic',
    baseMaterial: WMAT_SILVER,
    weightMult: 1.0,
    valueMult: 1.2,
    minLevel: 3,
    regions: Object.freeze(['skyrim']),
    weapons: Object.freeze({
      113: 'bm nordic silver dagger',
      116: 'bm nordic silver shortsword',
      118: 'nordic broadsword',
      120: 'bm nordic silver longsword',
      122: 'nordic claymore',
      124: 'bm nordic silver mace',
      127: 'bm nordic silver axe',
      128: 'nordic battle axe',
    }),
  }),
  dreugh: Object.freeze({
    id: 'dreugh',
    nameKey: 'mwgear.style.dreugh',
    nameFallback: 'Dreugh',
    baseMaterial: WMAT_DWARVEN,
    weightMult: 0.95,
    valueMult: 1.15,
    minLevel: 6,
    regions: Object.freeze(['morrowind']),
    weapons: Object.freeze({
      115: 'dreugh staff',
      124: 'dreugh club',
    }),
  }),
});

export function mwArmorStyleDef(styleId) {
  if (typeof styleId !== 'string' || !styleId) return null;
  return MW_ARMOR_STYLES[styleId] ?? null;
}

export function mwWeaponStyleDef(styleId) {
  if (typeof styleId !== 'string' || !styleId) return null;
  return MW_WEAPON_STYLES[styleId] ?? null;
}

export function mwStyleDisplayName(styleId) {
  const def = mwArmorStyleDef(styleId) ?? mwWeaponStyleDef(styleId);
  if (!def) return null;
  return t(def.nameKey, def.nameFallback);
}

/** Variant A armor rating override for styled non-shield armor pieces (null for shields or unstyled items). */
export function mwStyleArmorValue(item) {
  if (!item || item.group !== 'Armor' || SHIELD_TEMPLATES.has(item.templateIndex)) return null;
  const def = mwArmorStyleDef(item.mwStyle);
  return def ? def.ac : null;
}

/** Resolve exact Morrowind ARMO record(s) for `(styleId, templateIndex)`. */
export function pickStyledArmorRecords(styleId, templateIndex, armorRecords) {
  const def = mwArmorStyleDef(styleId);
  const spec = def?.slots?.[canonicalArmorSlot(templateIndex)];
  if (!spec || !armorRecords?.length) return { records: [], matched: false };

  const byId = new Map();
  for (const r of armorRecords) {
    if (r?.id) byId.set(String(r.id).toLowerCase(), r);
  }
  const wantIds = Array.isArray(spec) ? spec : [spec];
  const records = [];
  for (const id of wantIds) {
    const rec = byId.get(id);
    if (!rec) return { records: [], matched: false };
    records.push(rec);
  }
  return { records, matched: records.length === wantIds.length };
}

/** Resolve exact Morrowind WEAP record for `(styleId, templateIndex)`. */
export function pickStyledWeaponRecord(styleId, templateIndex, weaponRecords, { has = null } = {}) {
  const def = mwWeaponStyleDef(styleId);
  const wantId = def?.weapons?.[templateIndex];
  if (!wantId || !weaponRecords?.length) return null;
  const rec = weaponRecords.find((w) => String(w?.id || '').toLowerCase() === wantId) ?? null;
  if (!rec) return null;
  if (typeof has === 'function' && rec.model && !has(rec.model)) return null;
  return rec;
}

/** Template indices of `styleId` whose exact ARMO records all exist in `availableArmorIdSet`. */
export function availableArmorStyleSlots(styleId, availableArmorIdSet) {
  const def = mwArmorStyleDef(styleId);
  if (!def || !(availableArmorIdSet instanceof Set)) return [];
  const out = [];
  for (const [k, spec] of Object.entries(def.slots)) {
    const ids = Array.isArray(spec) ? spec : [spec];
    if (ids.every((id) => availableArmorIdSet.has(id))) out.push(Number(k));
  }
  return out;
}

/** Template indices of `styleId` whose exact WEAP records exist in `availableWeaponIdSet`. */
export function availableWeaponStyleTemplates(styleId, availableWeaponIdSet) {
  const def = mwWeaponStyleDef(styleId);
  if (!def || !(availableWeaponIdSet instanceof Set)) return [];
  const out = [];
  for (const [k, id] of Object.entries(def.weapons)) {
    if (availableWeaponIdSet.has(id)) out.push(Number(k));
  }
  return out;
}
