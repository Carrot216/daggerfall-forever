// @ts-check
// Stage 5: Morrowind Regional Gear Sets (`feat:mw-gear-sets`).
// Variant A: canonical Daggerfall templates + save-safe `mwStyle` tag,
// runtime ESM availability filtering, and unified guard/NPC/enemy/shop distribution.

import { isEnhanced } from './uiSkin.js';
import { getPref } from './uiPrefs.js';
import { morrowindDataCount } from '../scenes/dataSource.js';
import { REGION_NAMES } from '../formats/mapsTables.js';
import { clampArmorVariant, isShieldTemplate } from './armorMaterials.js';
import { templateByIndex, setItemFields, mintCondition, itemBaseValue } from './item/itemTemplates.js';
import { unitWeightInKg } from './inventory.js';
import { weaponOfMaterial, enemyArmorValues, ARMOR_ENUM } from '../combat/enemyEquipment.js';
import { KNIGHT_CITY_WATCH } from '../characters/mobile/mobileTypes.js';
import {
  MW_ARMOR_STYLES,
  MW_WEAPON_STYLES,
  mwArmorStyleDef,
  mwWeaponStyleDef,
  availableArmorStyleSlots,
  availableWeaponStyleTemplates,
  canonicalArmorSlot,
} from '../formats/morrowind/mwGearStyles.js';

export const MW_GEAR_SETS_MODES = Object.freeze(['off', 'regional', 'all']);

let _availArmorIds = null;
let _availWeaponIds = null;
let _overrideForTests = false;

export function setAvailableMwGearIds(armorIds, weaponIds) {
  if (_overrideForTests) return;
  _availArmorIds = new Set((armorIds ?? []).map((id) => String(id).toLowerCase()));
  _availWeaponIds = new Set((weaponIds ?? []).map((id) => String(id).toLowerCase()));
}

export function setMwGearSetsForTests(armorIds, weaponIds) {
  _overrideForTests = true;
  _availArmorIds = new Set((armorIds ?? []).map((id) => String(id).toLowerCase()));
  _availWeaponIds = new Set((weaponIds ?? []).map((id) => String(id).toLowerCase()));
}

export function _resetMwGearSetsForTests() {
  _overrideForTests = false;
  _availArmorIds = null;
  _availWeaponIds = null;
}

export function hasMwGearCatalog() {
  return _availArmorIds instanceof Set && _availArmorIds.size > 0;
}

export function mwGearSetsMode() {
  if (!isEnhanced() || (!_overrideForTests && morrowindDataCount() <= 0)) return 'off';
  const raw = getPref('mwGearSets');
  if (raw === 'off' || raw === 'regional' || raw === 'all') return raw;
  return 'regional';
}

export function availableMwArmorSlots(styleId) {
  const def = mwArmorStyleDef(styleId);
  if (!def) return [];
  if (!_availArmorIds) return Object.keys(def.slots).map(Number);
  return availableArmorStyleSlots(styleId, _availArmorIds);
}

export function availableMwWeaponTemplates(styleId) {
  const def = mwWeaponStyleDef(styleId);
  if (!def) return [];
  if (!_availWeaponIds) return Object.keys(def.weapons).map(Number);
  return availableWeaponStyleTemplates(styleId, _availWeaponIds);
}

export function isMwArmorStyleAvailable(styleId) {
  const slots = availableMwArmorSlots(styleId);
  return slots.includes(ARMOR_ENUM.Cuirass) || slots.length > 0;
}

export function isMwWeaponStyleAvailable(styleId) {
  return availableMwWeaponTemplates(styleId).length > 0;
}

/**
 * Classify a regionIndex (or fallback raceName) into a Tamriel province tag
 * ('morrowind' | 'cyrodiil' | 'skyrim' | 'bay').
 */
export function provinceTagOfRegion(regionIndex, raceName = '') {
  if (Number.isInteger(regionIndex) && regionIndex >= 0 && regionIndex < REGION_NAMES.length) {
    const name = REGION_NAMES[regionIndex];
    if (name === 'Morrowind') return 'morrowind';
    if (name === 'Cyrodiil') return 'cyrodiil';
    if (name === 'Skyrim') return 'skyrim';
    return 'bay';
  }
  const r = String(raceName || '').toLowerCase();
  if (r === 'dark elf' || r === 'dunmer') return 'morrowind';
  if (r === 'imperial') return 'cyrodiil';
  if (r === 'nord') return 'skyrim';
  return 'bay';
}

/** Mint a save-safe styled Armor item on a canonical Daggerfall armor template. */
export function createMwStyledArmor(styleId, templateIndex, { quality = null, rolls = Math.random } = {}) {
  const def = mwArmorStyleDef(styleId);
  if (!def || !def.slots[templateIndex]) return null;
  const material = def.baseMaterial;
  const variant = clampArmorVariant(templateIndex, material, Math.floor(rolls() * 4));
  const item = mintCondition(
    setItemFields({
      group: 'Armor',
      templateIndex,
      material,
      variant,
      dye: def.dye,
      mwStyle: styleId,
      ...(quality != null ? { quality } : {}),
    }),
  );
  if (!item) return null;
  const baseW = unitWeightInKg(item);
  if (Number.isFinite(baseW) && baseW > 0 && def.weightMult !== 1) {
    item.weightInKg = Math.max(0.25, Math.round(baseW * def.weightMult * 4) / 4);
  }
  if (Number.isFinite(item.value) && def.valueMult !== 1) {
    item.value = Math.max(1, Math.round(item.value * def.valueMult));
  }
  if (Number.isFinite(item.maxCondition) && def.condMult !== 1) {
    item.maxCondition = Math.max(1, Math.round(item.maxCondition * def.condMult));
    item.currentCondition = item.maxCondition;
  }
  return item;
}

/** Mint a save-safe styled Weapon item on a canonical Daggerfall weapon template. */
export function createMwStyledWeapon(styleId, templateIndex, { quality = null } = {}) {
  const def = mwWeaponStyleDef(styleId);
  if (!def || !def.weapons[templateIndex]) return null;
  const item = weaponOfMaterial(templateIndex, def.baseMaterial, quality);
  if (!item) return null;
  item.mwStyle = styleId;
  const baseW = unitWeightInKg(item);
  if (Number.isFinite(baseW) && baseW > 0 && def.weightMult !== 1) {
    item.weightInKg = Math.max(0.25, Math.round(baseW * def.weightMult * 4) / 4);
  }
  if (Number.isFinite(item.value) && def.valueMult !== 1) {
    item.value = Math.max(1, Math.round(item.value * def.valueMult));
  }
  return item;
}

const SET_SLOT_ORDER = Object.freeze([
  ARMOR_ENUM.Helm,
  ARMOR_ENUM.Cuirass,
  ARMOR_ENUM.Greaves,
  ARMOR_ENUM.Boots,
  ARMOR_ENUM.Gauntlets,
  ARMOR_ENUM.Left_Pauldron,
  ARMOR_ENUM.Right_Pauldron,
]);

/** Create all available pieces (+ primary shield) of an armor style. */
export function createMwArmorSet(styleId, { quality = null, rolls = Math.random } = {}) {
  const avail = new Set(availableMwArmorSlots(styleId));
  if (!avail.size) return [];
  const out = [];
  for (const tmpl of SET_SLOT_ORDER) {
    if (!avail.has(tmpl)) continue;
    const it = createMwStyledArmor(styleId, tmpl, { quality, rolls });
    if (it) out.push(it);
  }
  const shieldTmpl = avail.has(ARMOR_ENUM.Round_Shield)
    ? ARMOR_ENUM.Round_Shield
    : avail.has(ARMOR_ENUM.Tower_Shield)
      ? ARMOR_ENUM.Tower_Shield
      : null;
  if (shieldTmpl != null) {
    const sh = createMwStyledArmor(styleId, shieldTmpl, { quality, rolls });
    if (sh) out.push(sh);
  }
  return out;
}

function firstAvailableStyle(candidates) {
  for (const id of candidates) {
    if (isMwArmorStyleAvailable(id)) return id;
  }
  return null;
}

/** Unified regional guard uniform resolver (street guards + combat Knight_CityWatch). */
export function regionalGuardStyleFor({ regionIndex = null, race = '', level = 1 } = {}) {
  const mode = mwGearSetsMode();
  if (mode === 'off' || !hasMwGearCatalog()) return null;
  const prov = provinceTagOfRegion(regionIndex, race);
  const lv = Math.max(1, level | 0);
  if (prov === 'morrowind') {
    const picks = [];
    if (lv >= 11) picks.push('royal_guard');
    if (lv >= 8) picks.push('indoril');
    picks.push('bonemold');
    return firstAvailableStyle(picks);
  }
  if (prov === 'cyrodiil') {
    const picks = [];
    if (lv >= 8) picks.push('imperial_templar');
    picks.push('imperial_steel');
    return firstAvailableStyle(picks);
  }
  if (prov === 'skyrim') {
    const picks = [];
    if (lv >= 12) picks.push('stalhrim');
    if (lv >= 9) picks.push('nordic_mail');
    picks.push('nordic_fur');
    return firstAvailableStyle(picks);
  }
  if (mode === 'all') return firstAvailableStyle(['imperial_steel']);
  return null;
}

/** Unified regional NPC armor style resolver for fighters, knights, and underworld. */
export function regionalNpcArmorStyleFor({ regionIndex = null, race = '', role = '', level = 1, seed = 0 } = {}) {
  const mode = mwGearSetsMode();
  if (mode === 'off' || !hasMwGearCatalog()) return null;
  const prov = provinceTagOfRegion(regionIndex, race);
  const lv = Math.max(1, level | 0);
  if (role === 'underworld' || role === 'assassin' || role === 'nightblade') {
    if (lv >= 4 && isMwArmorStyleAvailable('dark_brotherhood')) return 'dark_brotherhood';
    if (prov === 'morrowind' && isMwArmorStyleAvailable('chitin')) return 'chitin';
    return null;
  }
  let pool = [];
  if (prov === 'morrowind') {
    pool = ['chitin', 'bonemold'];
    if (lv >= 3) pool.push('bonemold_armun', 'bonemold_gah');
    if (lv >= 6) pool.push('dreugh');
    if (lv >= 8) pool.push('indoril');
    if (lv >= 10) pool.push('glass');
  } else if (prov === 'cyrodiil') {
    pool = ['imperial_studded', 'imperial_steel'];
    if (lv >= 7) pool.push('imperial_templar');
    if (lv >= 8) pool.push('dragonscale');
  } else if (prov === 'skyrim') {
    pool = ['nordic_fur'];
    if (lv >= 9) pool.push('nordic_mail');
    if (lv >= 12) pool.push('stalhrim');
  } else if (mode === 'all') {
    pool = Object.keys(MW_ARMOR_STYLES).filter((id) => MW_ARMOR_STYLES[id].minLevel <= lv + 2);
  }
  const avail = pool.filter(isMwArmorStyleAvailable);
  if (!avail.length) return null;
  const idx = ((seed >>> 0) % avail.length + avail.length) % avail.length;
  return avail[idx];
}

/** Pick an armor style for shops & loot tables matching region, level, and template slot. */
export function pickRegionalArmorStyle({ regionIndex = null, level = 1, templateIndex = null, rolls = Math.random } = {}) {
  const mode = mwGearSetsMode();
  if (mode === 'off' || !hasMwGearCatalog()) return null;
  const prov = provinceTagOfRegion(regionIndex);
  const lv = Math.max(1, level | 0);
  const candidates = [];
  for (const def of Object.values(MW_ARMOR_STYLES)) {
    if (def.minLevel > lv + 2) continue;
    if (templateIndex != null && !availableMwArmorSlots(def.id).includes(templateIndex)) continue;
    if (templateIndex == null && !isMwArmorStyleAvailable(def.id)) continue;
    if (mode === 'regional') {
      if (prov === 'morrowind' || prov === 'cyrodiil' || prov === 'skyrim') {
        if (!def.regions.includes(prov) && !def.regions.includes('any')) continue;
      } else if (!def.regions.includes('any')) {
        continue;
      }
    }
    candidates.push(def.id);
  }
  if (!candidates.length) return null;
  return candidates[Math.floor(rolls() * candidates.length) % candidates.length];
}

/** Pick a weapon style for shops & loot tables matching region, level, and weapon template. */
export function pickRegionalWeaponStyle({ regionIndex = null, level = 1, templateIndex = null, rolls = Math.random } = {}) {
  const mode = mwGearSetsMode();
  if (mode === 'off' || !hasMwGearCatalog()) return null;
  const prov = provinceTagOfRegion(regionIndex);
  const lv = Math.max(1, level | 0);
  const candidates = [];
  for (const def of Object.values(MW_WEAPON_STYLES)) {
    if (def.minLevel > lv + 2) continue;
    if (templateIndex != null && !availableMwWeaponTemplates(def.id).includes(templateIndex)) continue;
    if (templateIndex == null && !isMwWeaponStyleAvailable(def.id)) continue;
    if (mode === 'regional') {
      if (prov === 'morrowind' || prov === 'cyrodiil' || prov === 'skyrim') {
        if (!def.regions.includes(prov) && !def.regions.includes('any')) continue;
      } else if (!def.regions.includes('any')) {
        continue;
      }
    }
    candidates.push(def.id);
  }
  if (!candidates.length) return null;
  return candidates[Math.floor(rolls() * candidates.length) % candidates.length];
}

const ASSASSIN_MOBILE_TYPES = new Set([136, 137]); // Assassin, Nightblade

/** Apply regional Morrowind style to a rolled enemy/guard loadout (syncs visuals + corpse loot + AC). */
export function applyMwGearStyleToEnemyLoadout(entity, eq, { regionIndex = null, playerLevel = 1, rolls = Math.random } = {}) {
  const mode = mwGearSetsMode();
  if (mode === 'off' || !hasMwGearCatalog() || !entity || !eq) return eq;

  const isGuard = entity.isClass && entity.mobileType === KNIGHT_CITY_WATCH;
  let styleId = null;
  if (isGuard) {
    styleId = regionalGuardStyleFor({ regionIndex, level: playerLevel });
  } else if (entity.isClass) {
    const isAssn = ASSASSIN_MOBILE_TYPES.has(entity.mobileType);
    if (!isAssn && rolls() >= 0.55) return eq;
    styleId = regionalNpcArmorStyleFor({
      regionIndex,
      role: isAssn ? 'assassin' : 'fighter',
      level: playerLevel,
      seed: Math.floor(rolls() * 0xffffffff),
    });
  }

  if (styleId) {
    const def = mwArmorStyleDef(styleId);
    const availSlots = new Set(availableMwArmorSlots(styleId));
    if (def && availSlots.size) {
      for (const ap of eq.armorPieces ?? []) {
        const slotTmpl = canonicalArmorSlot(ap.piece);
        if (!availSlots.has(slotTmpl)) continue;
        ap.material = def.baseMaterial;
        ap.mwStyle = styleId;
        ap.dye = def.dye;
        const tmpl = templateByIndex(ap.piece);
        let newWeight = null;
        let newValue = null;
        if (tmpl && Number.isFinite(tmpl.baseWeight) && def.weightMult !== 1) {
          const baseW = unitWeightInKg({ group: 'Armor', templateIndex: ap.piece, material: def.baseMaterial });
          if (Number.isFinite(baseW) && baseW > 0) {
            newWeight = Math.max(0.25, Math.round(baseW * def.weightMult * 4) / 4);
            ap.weightInKg = newWeight;
          }
        }
        if (def.valueMult !== 1) {
          const baseV = itemBaseValue({ group: 'Armor', templateIndex: ap.piece, material: def.baseMaterial });
          if (Number.isFinite(baseV) && baseV > 0) {
            newValue = Math.max(1, Math.round(baseV * def.valueMult));
            ap.value = newValue;
          }
        }
        if (ap.item) {
          ap.item.mwStyle = styleId;
          ap.item.material = def.baseMaterial;
          ap.item.dye = def.dye;
          if (newWeight != null) ap.item.weightInKg = newWeight;
          if (newValue != null) ap.item.value = newValue;
        }
      }
      if (eq.leftHand && isShieldTemplate(eq.leftHand.templateIndex) && availSlots.has(eq.leftHand.templateIndex)) {
        eq.leftHand.material = def.baseMaterial;
        eq.leftHand.mwStyle = styleId;
        eq.leftHand.dye = def.dye;
      }
      eq.armorValues = enemyArmorValues(entity, eq.armorPieces ?? []);
    }
  }

  // Also style compatible weapons for regional class enemies & guards
  const wHand = eq.rightHand;
  if (wHand && typeof wHand.templateIndex === 'number' && (isGuard || rolls() < 0.45)) {
    const wStyle = pickRegionalWeaponStyle({ regionIndex, level: playerLevel, templateIndex: wHand.templateIndex, rolls });
    if (wStyle) {
      const wDef = mwWeaponStyleDef(wStyle);
      if (wDef) {
        wHand.material = wDef.baseMaterial;
        wHand.mwStyle = wStyle;
        const tmpl = templateByIndex(wHand.templateIndex);
        if (tmpl) {
          const baseW = unitWeightInKg({ group: 'Weapons', templateIndex: wHand.templateIndex, material: wDef.baseMaterial });
          if (Number.isFinite(baseW) && baseW > 0 && wDef.weightMult !== 1) {
            wHand.weightInKg = Math.max(0.25, Math.round(baseW * wDef.weightMult * 4) / 4);
          }
          wHand.value = Math.max(1, Math.round(itemBaseValue({ group: 'Weapons', templateIndex: wHand.templateIndex, material: wDef.baseMaterial }) * wDef.valueMult));
        }
      }
    }
  }
  return eq;
}
