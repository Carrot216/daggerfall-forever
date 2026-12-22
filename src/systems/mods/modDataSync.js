// @ts-check
// DFF DATA-DRIVEN SYNC DISPATCHER
//
// Reads JSON data overrides from active mods in load order and provides safe,
// non-destructive APIs for game systems (Combat, Potions, Encounters).
// Defaults to exact vanilla values (zero side effects) if no mods are installed.

import { getActiveMods, readModFile, readModFileBytes, listModFiles } from './modRegistry.js';
import { deepMerge } from './jsonMerge.js';
import { POTION_RECIPES } from '../potionRecipes.js';
import { overrideModPotionRecipes, potionRecipeKey } from '../potions.js';
import { isPlate, isChain, isLeather, plateMetal, registerMaterialArmorResolver, registerQualityArmorModifierResolver } from '../armorMaterials.js';
import { ENEMY_GROUPS, enemyEntityGroup } from '../../combat/enemyGroups.js';
import { setModLocaleStrings, clearModLocaleStrings, t } from '../textManager.js';
import { registerSpellRecordsAsset, unregisterSpellRecordsAsset, spellRecordFromJson } from '../spell/standardSpells.js';
import { registerModAlchemyEffects, clearModAlchemyEffects } from '../alchemy/alchemyEffects.js';
import { registerModIngredients, clearModIngredients } from '../alchemy/alchemyIngredients.js';
import { registerModAlchemyTint } from '../alchemy/alchemyArt.js';
import {
  registerModAnimSource,
  setModAnimOverride,
  clearDataModAnimations,
} from './modAnimationRegistry.js';
import {
  registerModClipOverride,
  registerModMusicCategory,
  clearDataModAudio,
} from './modAudioRegistry.js';
import {
  registerModMusicTrack,
  clearDataModMusicTracks,
} from '../musicReplacement.js';
import {
  MOD_TEXTURE_ARCHIVE_MIN,
  textureEntry,
  beginModTextureBatch,
  endModTextureBatch,
  registerModTextures,
  clearDataModTextures,
} from '../textureReplacement.js';
import {
  beginModModelBatch,
  endModModelBatch,
  registerModPropNif,
  setModPropMapping,
  registerModAlias,
  clearDataModModels,
} from './modModelRegistry.js';

function makeModTextureResolver(modId, texturesDir = '') {
  const cleanDir = typeof texturesDir === 'string'
    ? texturesDir.replace(/\\/g, '/').trim().replace(/^\/+|\/+$/g, '')
    : '';
  const exts = ['.dds', '.png', '.webp', '.tga', '.bmp'];
  return (texFile) => {
    if (typeof texFile !== 'string' || !texFile.trim()) return null;
    const norm = texFile.replace(/\\/g, '/').toLowerCase().replace(/^\/+/, '');
    if (!norm || norm.split('/').includes('..')) return null;
    const base = norm.slice(norm.lastIndexOf('/') + 1);
    const baseNoExt = base.includes('.') ? base.slice(0, base.lastIndexOf('.')) : base;
    const normNoExt = norm.includes('.') && norm.lastIndexOf('.') > norm.lastIndexOf('/')
      ? norm.slice(0, norm.lastIndexOf('.'))
      : norm;
    const candidates = [];
    if (cleanDir && !cleanDir.split('/').includes('..')) {
      candidates.push(`${cleanDir}/${base}`);
      for (const ext of exts) candidates.push(`${cleanDir}/${baseNoExt}${ext}`);
      candidates.push(`${cleanDir}/${norm}`);
      for (const ext of exts) candidates.push(`${cleanDir}/${normNoExt}${ext}`);
    }
    candidates.push(norm);
    for (const ext of exts) candidates.push(`${normNoExt}${ext}`);
    candidates.push(`textures/${base}`);
    for (const ext of exts) candidates.push(`textures/${baseNoExt}${ext}`);
    const seen = new Set();
    for (const cand of candidates) {
      if (seen.has(cand)) continue;
      seen.add(cand);
      const bytes = readModFileBytes(modId, cand);
      if (bytes && bytes.byteLength > 0) return { path: cand, bytes };
    }
    return null;
  };
}

export const MOD_ITEM_TEMPLATE_MIN = 9000;

var _itemBridge;
var _legendaryBridge;

export function registerModItemBridge(bridge) {
  _itemBridge = bridge;
  if (bridge && _modItemsByIndex && _modItemsByIndex.size > 0) {
    bridge.registerCustomTemplates?.([..._modItemsByIndex.values()], { allowOverride: true });
    for (const row of _modItemsByIndex.values()) {
      if (row.loreKey || row.lore) {
        const lore = row.loreKey ? t(row.loreKey, row.lore || '') : String(row.lore);
        if (lore) bridge.registerTemplateLore?.(row.index, lore);
      }
    }
  }
}

export function registerModLegendaryBridge(bridge) {
  _legendaryBridge = bridge;
}

const _modCustomItemIndices = new Set();
var _modItemsByIndex = new Map();
const _modSpellSources = new Set();
const _modSpellsByIndex = new Map();
const _modOfferedSpells = [];
const _runtimeOfferedSpells = new Map();
const _modLegendaryIds = new Set();
const _modLegendariesById = new Map();
/** @type {Array<{ templateIndex: number, group: string, shops: string[], stackCount: number }>} */
const _modShopIngredients = [];

function clearModContentRegistrations() {
  if (_modCustomItemIndices.size > 0) {
    _itemBridge?.unregisterCustomTemplates?.([..._modCustomItemIndices]);
    for (const idx of _modCustomItemIndices) _itemBridge?.registerTemplateLore?.(idx, null);
    _modCustomItemIndices.clear();
  }
  _modItemsByIndex.clear();

  for (const src of _modSpellSources) {
    unregisterSpellRecordsAsset(src);
  }
  _modSpellSources.clear();
  _modSpellsByIndex.clear();
  _modOfferedSpells.length = 0;

  for (const id of _modLegendaryIds) {
    _legendaryBridge?.unregisterLegendary?.(id);
  }
  _modLegendaryIds.clear();
  _modLegendariesById.clear();
  _modShopIngredients.length = 0;
  clearModAlchemyEffects();
  clearModIngredients();
  clearDataModAnimations();
  clearDataModAudio();
  clearDataModMusicTracks();
  clearDataModTextures();
  clearDataModModels();
}

export const getModShopIngredients = (buildingName) =>
  _modShopIngredients.filter((e) => e.shops.includes(buildingName));

export const getModCustomItemMeta = (index) => _modItemsByIndex.get(index) ?? null;
export const getModSpellRecord = (index) => _modSpellsByIndex.get(index) ?? null;
export const getModLegendaryRecord = (id) => _modLegendariesById.get(id) ?? null;

export function registerRuntimeOfferedSpell(modId, spell) {
  if (!modId || !spell || typeof spell !== 'object') return false;
  let list = _runtimeOfferedSpells.get(modId);
  if (!list) {
    list = [];
    _runtimeOfferedSpells.set(modId, list);
  }
  list.push(spell);
  return true;
}

export function unregisterRuntimeOfferedSpells(modId) {
  return _runtimeOfferedSpells.delete(modId);
}

/**
 * Return all mod-provided spells eligible for spell vendors (data.spells + api.spells.registerOffered).
 * @param {{ vendor?: string | null }} [opts]
 */
export function getModOfferedSpells({ vendor = null } = {}) {
  const out = [];
  const accept = (sp) => {
    if (!sp || typeof sp !== 'object') return;
    if (String(sp.name ?? '').startsWith('!')) return;
    if (vendor && Array.isArray(sp.vendorGroups) && sp.vendorGroups.length > 0 && !sp.vendorGroups.includes(vendor)) {
      return;
    }
    out.push(sp);
  };
  for (const sp of _modOfferedSpells) accept(sp);
  for (const list of _runtimeOfferedSpells.values()) {
    for (const sp of list) accept(sp);
  }
  return out;
}

export const VANILLA_WEAPON_MATERIAL_MODIFIER = Object.freeze([-1, 0, 0, 1, 2, 3, 3, 4, 5, 6]);
export const REBALANCED_WEAPON_MATERIAL_MODIFIER = Object.freeze([0, 0, 0, 1, 1, 2, 2, 3, 3, 4]);

export const DEFAULT_QUALITY_TIERS = Object.freeze([
  Object.freeze({ tier: 0, id: 'crude', damageModifier: -1, armorModifier: -1, conditionLossMultiplier: 1.25, conditionMaxMultiplier: 0.85, priceMultiplier: 0.6, baseWeight: 15 }),
  Object.freeze({ tier: 1, id: 'standard', damageModifier: 0, armorModifier: 0, conditionLossMultiplier: 1.0, conditionMaxMultiplier: 1.0, priceMultiplier: 1.0, baseWeight: 55 }),
  Object.freeze({ tier: 2, id: 'fine', damageModifier: 1, armorModifier: 1, conditionLossMultiplier: 0.85, conditionMaxMultiplier: 1.15, priceMultiplier: 1.5, baseWeight: 20 }),
  Object.freeze({ tier: 3, id: 'superior', damageModifier: 2, armorModifier: 2, conditionLossMultiplier: 0.7, conditionMaxMultiplier: 1.3, priceMultiplier: 2.5, baseWeight: 8 }),
  Object.freeze({ tier: 4, id: 'masterwork', damageModifier: 3, armorModifier: 3, conditionLossMultiplier: 0.5, conditionMaxMultiplier: 1.5, priceMultiplier: 4.0, baseWeight: 2 }),
]);

export const MATERIAL_NAMES = Object.freeze([
  'Iron',
  'Steel',
  'Silver',
  'Elven',
  'Dwarven',
  'Mithril',
  'Adamantium',
  'Ebony',
  'Orcish',
  'Daedric',
]);

/**
 * Default vanilla combat fatigue multipliers.
 */
const DEFAULT_COMBAT_CONFIG = {
  heavyArmorFatigueMultiplier: 1.0,
  mediumArmorFatigueMultiplier: 1.0,
  lightArmorFatigueMultiplier: 1.0,
};

/**
 * Default materials configuration (1.0 / 0.0 = vanilla behavior).
 */
const DEFAULT_MATERIALS_CONFIG = {
  Iron: { damageMultiplier: 1.0, swingSpeedMultiplier: 1.0 },
  Steel: { damageMultiplier: 1.0, swingSpeedMultiplier: 1.0 },
  Silver: { damageMultiplier: 1.0, swingSpeedMultiplier: 1.0, vsUndeadMultiplier: 1.0, vsWerecreatureMultiplier: 1.0 },
  Elven: { damageMultiplier: 1.0, swingSpeedMultiplier: 1.0 },
  Dwarven: { damageMultiplier: 1.0, swingSpeedMultiplier: 1.0 },
  Mithril: { damageMultiplier: 1.0, swingSpeedMultiplier: 1.0 },
  Adamantium: { damageMultiplier: 1.0, swingSpeedMultiplier: 1.0 },
  Ebony: { damageMultiplier: 1.0, swingSpeedMultiplier: 1.0, minStrength: 0, lowStrengthSpeedPenalty: 1.0 },
  Orcish: { damageMultiplier: 1.0, swingSpeedMultiplier: 1.0 },
  Daedric: { damageMultiplier: 1.0, swingSpeedMultiplier: 1.0 },
};

let _currentCombatConfig = { ...DEFAULT_COMBAT_CONFIG };
let _currentMaterialsConfig = JSON.parse(JSON.stringify(DEFAULT_MATERIALS_CONFIG));
let _currentQualityConfig = [...DEFAULT_QUALITY_TIERS];
let _isQualityEnabled = false;
let _isMaterialsRebalanced = false;
let _rebalancedWeaponModifiers = [...REBALANCED_WEAPON_MATERIAL_MODIFIER];
let _rebalancedArmorLadder = {
  leather: 4,
  chain: 6,
  plate: [7, 8, 8, 9, 10, 11, 11, 12, 13, 14],
};
let _synced = false;

registerMaterialArmorResolver(getEffectiveMaterialArmorValue);
registerQualityArmorModifierResolver(getQualityArmorModifier);

export function isModDataSynced() {
  return Boolean(_synced);
}

/**
 * Sync and apply all data modifications from active mods.
 */
export function syncModData() {
  _currentCombatConfig = { ...DEFAULT_COMBAT_CONFIG };
  _currentMaterialsConfig = JSON.parse(JSON.stringify(DEFAULT_MATERIALS_CONFIG));
  _currentQualityConfig = [...DEFAULT_QUALITY_TIERS];
  _isQualityEnabled = false;
  _isMaterialsRebalanced = false;
  _rebalancedWeaponModifiers = [...REBALANCED_WEAPON_MATERIAL_MODIFIER];
  _rebalancedArmorLadder = {
    leather: 4,
    chain: 6,
    plate: [7, 8, 8, 9, 10, 11, 11, 12, 13, 14],
  };
  clearModLocaleStrings();
  beginModTextureBatch();
  beginModModelBatch();
  try {
    clearModContentRegistrations();
  const activeMods = getActiveMods();

  // 1. Sync Combat Overrides
  for (const mod of activeMods) {
    const combatFile = mod.manifest?.data?.combat;
    if (combatFile) {
      const raw = readModFile(mod.id, combatFile);
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          _currentCombatConfig = deepMerge(_currentCombatConfig, parsed);
        } catch (e) {
          console.error(`[ModDataSync] Failed to parse combat data in mod ${mod.id}:`, e);
        }
      }
    }
  }

  // 2. Sync Potion Recipes (only mod-added/overridden recipes; never clobber Roleplay Realism or vanilla getters)
  /** @type {Map<number, any>} */
  const modPotionsByKey = new Map();
  let customPotionsAdded = false;

  for (const mod of activeMods) {
    const potionFile = mod.manifest?.data?.potions;
    if (potionFile) {
      const raw = readModFile(mod.id, potionFile);
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            for (const entry of parsed) {
              if (!entry || typeof entry !== 'object') continue;
              const vanilla = entry.name ? POTION_RECIPES.find((r) => r.name === entry.name) : null;
              const existing = vanilla
                ? modPotionsByKey.get(potionRecipeKey(vanilla.ingredients))
                : Array.isArray(entry.ingredients)
                  ? modPotionsByKey.get(potionRecipeKey(entry.ingredients))
                  : null;
              const merged = existing
                ? deepMerge([existing], [entry])[0]
                : vanilla
                  ? deepMerge([{ ...vanilla, displayName: vanilla.displayName }], [entry])[0]
                  : structuredClone(entry);
              if (merged && Array.isArray(merged.ingredients)) {
                if (merged.iconTint && typeof merged.iconTint === 'object') {
                  const art = registerModAlchemyTint(`potion:${mod.id}:${merged.name || merged.ingredients.join('_')}`, merged.iconTint);
                  if (art) {
                    merged.textureArchive = art.archive;
                    merged.textureRecord = art.record;
                  }
                }
                modPotionsByKey.set(potionRecipeKey(merged.ingredients), merged);
                customPotionsAdded = true;
              }
            }
          }
        } catch (e) {
          console.error(`[ModDataSync] Failed to parse potion data in mod ${mod.id}:`, e);
        }
      }
    }
  }

  if (customPotionsAdded) {
    overrideModPotionRecipes([...modPotionsByKey.values()]);
  } else {
    overrideModPotionRecipes(null);
  }

  // 2b. Sync Mod Alchemy Effects (data.alchemyEffects)
  const modAlchEffects = [];
  for (const mod of activeMods) {
    const fxFile = mod.manifest?.data?.alchemyEffects;
    if (!fxFile) continue;
    const raw = readModFile(mod.id, fxFile);
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw);
      const list = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.effects) ? parsed.effects : []);
      modAlchEffects.push(...list);
    } catch (e) {
      console.error(`[ModDataSync] Failed to parse alchemyEffects data in mod ${mod.id}:`, e);
    }
  }
  if (modAlchEffects.length > 0) registerModAlchemyEffects(modAlchEffects);

  // 2c. Sync Mod Ingredients (data.ingredients)
  const modIngSpecs = [];
  for (const mod of activeMods) {
    const ingFile = mod.manifest?.data?.ingredients;
    if (!ingFile) continue;
    const raw = readModFile(mod.id, ingFile);
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw);
      const list = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.ingredients) ? parsed.ingredients : []);
      for (const row of list) {
        if (!Number.isInteger(row?.index) || row.index < MOD_ITEM_TEMPLATE_MIN) {
          console.warn(`[ModDataSync] Skipping ingredient in '${mod.id}': index must be an integer >= ${MOD_ITEM_TEMPLATE_MIN}`);
          continue;
        }
        const name = row.nameKey ? t(row.nameKey, row.name || `Mod Ingredient ${row.index}`) : (row.name || `Mod Ingredient ${row.index}`);
        let texArchive = Number.isInteger(row.worldTextureArchive) ? row.worldTextureArchive : 254;
        let texRecord = Number.isInteger(row.worldTextureRecord) ? row.worldTextureRecord : 17;
        if (row.iconTint && typeof row.iconTint === 'object') {
          const art = registerModAlchemyTint(`ing:${mod.id}:${row.index}`, row.iconTint);
          if (art) {
            texArchive = art.archive;
            texRecord = art.record;
          }
        }
        const group = row.group || 'PlantIngredients1';
        const normalizedRow = {
          baseWeight: 0.15,
          hitPoints: 10,
          basePrice: 25,
          rarity: 4,
          isIngredient: true,
          stackable: true,
          ...row,
          group,
          worldTextureArchive: texArchive,
          worldTextureRecord: texRecord,
          name,
        };
        const prevItem = _modItemsByIndex.get(row.index);
        if (prevItem && prevItem.modId !== mod.id) {
          console.warn(`[ModDataSync] Item template index collision on ${row.index}: "${prevItem.name}" (${prevItem.modId}) overwritten by "${name}" (${mod.id})`);
        }
        _itemBridge?.registerCustomTemplates?.([normalizedRow], { allowOverride: true });
        if (row.loreKey || row.lore) {
          const lore = row.loreKey ? t(row.loreKey, row.lore || '') : String(row.lore);
          if (lore) _itemBridge?.registerTemplateLore?.(row.index, lore);
        }
        _modCustomItemIndices.add(row.index);
        _modItemsByIndex.set(row.index, {
          ...normalizedRow,
          modId: mod.id,
          group,
        });
        if (Array.isArray(row.effects) && row.effects.length === 4) {
          modIngSpecs.push({ index: row.index, effects: row.effects, powerMult: row.powerMult });
        }
        if (Array.isArray(row.shops) && row.shops.length > 0) {
          _modShopIngredients.push({
            templateIndex: row.index,
            group,
            shops: row.shops.map(String),
            stackCount: Number.isInteger(row.stockCount) && row.stockCount > 0 ? row.stockCount : 3,
          });
        }
      }
    } catch (e) {
      console.error(`[ModDataSync] Failed to parse ingredients data in mod ${mod.id}:`, e);
    }
  }
  if (modIngSpecs.length > 0) registerModIngredients(modIngSpecs);

  // 3. Sync Materials Overrides
  for (const mod of activeMods) {
    const materialsFile = mod.manifest?.data?.materials;
    if (materialsFile) {
      const raw = readModFile(mod.id, materialsFile);
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          if (parsed.rebalanced === true) {
            _isMaterialsRebalanced = true;
          }
          if (Array.isArray(parsed.weaponModifiers)) {
            _rebalancedWeaponModifiers = [...parsed.weaponModifiers];
          }
          if (parsed.armorLadder) {
            _rebalancedArmorLadder = { ..._rebalancedArmorLadder, ...parsed.armorLadder };
          }
          _currentMaterialsConfig = deepMerge(_currentMaterialsConfig, parsed);
        } catch (e) {
          console.error(`[ModDataSync] Failed to parse materials data in mod ${mod.id}:`, e);
        }
      }
    }
  }

  // 4. Sync Quality Overrides
  for (const mod of activeMods) {
    const qualityFile = mod.manifest?.data?.quality;
    if (qualityFile) {
      const raw = readModFile(mod.id, qualityFile);
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed?.tiers)) {
            _currentQualityConfig = parsed.tiers;
            _isQualityEnabled = true;
          }
        } catch (e) {
          console.error(`[ModDataSync] Failed to parse quality data in mod ${mod.id}:`, e);
        }
      }
    }
  }

  registerMaterialArmorResolver(getEffectiveMaterialArmorValue);
  registerQualityArmorModifierResolver(getQualityArmorModifier);

  // 5. Sync Autonomous Mod Locales
  for (const mod of activeMods) {
    const localesFile = mod.manifest?.locales;
    if (localesFile) {
      const raw = readModFile(mod.id, localesFile);
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') {
            for (const [lang, dict] of Object.entries(parsed)) {
              if (dict && typeof dict === 'object') {
                setModLocaleStrings(lang, dict);
              }
            }
          }
        } catch (e) {
          console.error(`[ModDataSync] Failed to parse locales data in mod ${mod.id}:`, e);
        }
      }
    }
  }

  // 6. Sync Custom Items (data.items)
  for (const mod of activeMods) {
    const itemsFile = mod.manifest?.data?.items;
    if (!itemsFile) continue;
    const raw = readModFile(mod.id, itemsFile);
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw);
      const list = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.items) ? parsed.items : []);
      for (const row of list) {
        if (!Number.isInteger(row?.index) || row.index < MOD_ITEM_TEMPLATE_MIN) {
          console.warn(`[ModDataSync] Skipping item in '${mod.id}': index must be an integer >= ${MOD_ITEM_TEMPLATE_MIN}`);
          continue;
        }
        const name = row.nameKey ? t(row.nameKey, row.name || `Mod Item ${row.index}`) : (row.name || `Mod Item ${row.index}`);
        const normalizedRow = {
          baseWeight: 0.5,
          hitPoints: 100,
          basePrice: 50,
          rarity: 1,
          worldTextureArchive: 205,
          worldTextureRecord: 0,
          ...row,
          group: row.group || 'MiscItems',
          name,
        };
        const prevItem = _modItemsByIndex.get(row.index);
        if (prevItem && prevItem.modId !== mod.id) {
          console.warn(`[ModDataSync] Item template index collision on ${row.index}: "${prevItem.name}" (${prevItem.modId}) overwritten by "${name}" (${mod.id})`);
        }
        _itemBridge?.registerCustomTemplates?.([normalizedRow], { allowOverride: true });
        if (row.loreKey || row.lore) {
          const lore = row.loreKey ? t(row.loreKey, row.lore || '') : String(row.lore);
          if (lore) _itemBridge?.registerTemplateLore?.(row.index, lore);
        }
        _modCustomItemIndices.add(row.index);
        _modItemsByIndex.set(row.index, {
          ...normalizedRow,
          modId: mod.id,
          group: row.group || 'MiscItems',
        });
      }
    } catch (e) {
      console.error(`[ModDataSync] Failed to parse items data in mod ${mod.id}:`, e);
    }
  }

  // 7. Sync Custom Spells (data.spells)
  for (const mod of activeMods) {
    const spellsFile = mod.manifest?.data?.spells;
    if (!spellsFile) continue;
    const raw = readModFile(mod.id, spellsFile);
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw);
      const list = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.spells) ? parsed.spells : []);
      const normalizedList = list
        .filter((item) => item && typeof item === 'object')
        .map((item) => {
          const fallbackName = item.spellName || item.name || (Number.isInteger(item.index) ? `Spell ${item.index}` : 'Mod Spell');
          const spellName = item.nameKey ? t(item.nameKey, fallbackName) : fallbackName;
          return { ...item, spellName, modSpell: true, modId: mod.id };
        });
      if (normalizedList.length > 0) {
        const source = `mod:${mod.id}`;
        registerSpellRecordsAsset(source, normalizedList);
        _modSpellSources.add(source);
        for (const item of normalizedList) {
          const rec = spellRecordFromJson(item);
          if (Number.isInteger(item.index)) {
            _modSpellsByIndex.set(item.index, rec);
          }
          if (item.vendorOffered !== false && !String(rec.name ?? '').startsWith('!')) {
            _modOfferedSpells.push(rec);
          }
        }
      }
    } catch (e) {
      console.error(`[ModDataSync] Failed to parse spells data in mod ${mod.id}:`, e);
    }
  }

  // 8. Sync Custom Legendaries (data.legendaries)
  for (const mod of activeMods) {
    const legFile = mod.manifest?.data?.legendaries;
    if (!legFile) continue;
    const raw = readModFile(mod.id, legFile);
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw);
      const list = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.legendaries) ? parsed.legendaries : []);
      for (const rec of list) {
        if (typeof rec?.id !== 'string' || !rec.id || typeof rec?.group !== 'string' || !Array.isArray(rec?.affixes)) {
          console.warn(`[ModDataSync] Skipping invalid legendary record in '${mod.id}'`);
          continue;
        }
        const name = rec.nameKey ? t(rec.nameKey, rec.name || rec.id) : (rec.name || rec.id);
        const lore = rec.loreKey ? t(rec.loreKey, rec.lore || '') : rec.lore;
        let power = rec.power;
        if (power && typeof power === 'object') {
          power = Object.freeze({
            ...power,
            ...(power.nameKey ? { name: t(power.nameKey, power.name || '') } : {}),
            ...(power.briefKey ? { brief: t(power.briefKey, power.brief || '') } : {}),
            ...(power.textKey ? { text: t(power.textKey, power.text || '') } : {}),
          });
        }
        const record = Object.freeze({
          ...rec,
          name,
          ...(lore ? { lore } : {}),
          ...(Array.isArray(rec.templates) ? { templates: Object.freeze([...rec.templates]) } : {}),
          affixes: Object.freeze(rec.affixes.map((a) => Object.freeze({ ...a }))),
          ...(rec.enchantment && typeof rec.enchantment === 'object' ? { enchantment: Object.freeze({ ...rec.enchantment }) } : {}),
          ...(power ? { power } : {}),
        });
        _legendaryBridge?.registerLegendary?.(record);
        _modLegendaryIds.add(rec.id);
        _modLegendariesById.set(rec.id, record);
      }
    } catch (e) {
      console.error(`[ModDataSync] Failed to parse legendaries data in mod ${mod.id}:`, e);
    }
  }

  // 8. Custom .kf animation sources & group overrides (data.animations)
  for (const mod of activeMods) {
    const animPath = mod.manifest?.data?.animations;
    if (!animPath) continue;
    const raw = readModFile(mod.id, animPath);
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed?.sources)) {
        for (const entry of parsed.sources) {
          if (!entry || typeof entry.file !== 'string' || !entry.file.trim()) continue;
          const bytes = readModFileBytes(mod.id, entry.file);
          if (!bytes) {
            console.warn(`[ModDataSync] Missing animation file '${entry.file}' in mod '${mod.id}'`);
            continue;
          }
          const sourceId = typeof entry.id === 'string' && entry.id.trim() ? entry.id.trim() : entry.file.trim();
          const res = registerModAnimSource(mod.id, sourceId, bytes, {
            target: entry.target || 'thirdPerson',
            priority: entry.priority ?? 100,
            origin: 'data',
          });
          if (!res.ok) {
            console.warn(`[ModDataSync] Invalid animation '${entry.file}' in mod '${mod.id}': ${res.error}`);
          }
        }
      }
      if (Array.isArray(parsed?.overrides)) {
        for (const entry of parsed.overrides) {
          if (!entry || typeof entry.nativeGroup !== 'string' || !entry.nativeGroup.trim()) continue;
          const sourceId = entry.source || entry.sourceId;
          if (typeof sourceId !== 'string' || !sourceId.trim()) continue;
          const res = setModAnimOverride(mod.id, {
            nativeGroup: entry.nativeGroup,
            sourceId,
            group: entry.group || entry.nativeGroup,
            target: entry.target || 'thirdPerson',
            priority: entry.priority ?? 100,
            origin: 'data',
          });
          if (!res.ok) {
            console.warn(`[ModDataSync] Invalid animation override in mod '${mod.id}': ${res.error}`);
          }
        }
      }
    } catch (e) {
      console.warn(`[ModDataSync] Failed to parse animations data in mod ${mod.id}:`, e?.message ?? e);
    }
  }

  // 9. Custom audio clip overrides (data.audio)
  for (const mod of activeMods) {
    const audioPath = mod.manifest?.data?.audio;
    if (!audioPath) continue;
    const raw = readModFile(mod.id, audioPath);
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw);
      const list = Array.isArray(parsed?.overrides) ? parsed.overrides : (Array.isArray(parsed) ? parsed : []);
      for (const entry of list) {
        if (!entry || typeof entry !== 'object') continue;
        const target = entry.soundId != null ? { soundId: Number(entry.soundId) } : entry.clip;
        const files = Array.isArray(entry.files)
          ? entry.files.filter((f) => typeof f === 'string' && f.trim())
          : (typeof entry.file === 'string' && entry.file.trim() ? [entry.file.trim()] : []);
        if (!target || files.length === 0) continue;
        const variants = files.map((file) => ({
          cacheKey: `data:${file}`,
          loadBytes: () => readModFileBytes(mod.id, file),
        }));
        const res = registerModClipOverride(mod.id, target, variants, {
          priority: entry.priority ?? 100,
          volume: entry.volume ?? 1,
          pitch: entry.pitch ?? 1,
          loop: entry.loop !== false,
          origin: 'data',
        });
        if (!res.ok) {
          console.warn(`[ModDataSync] Invalid audio override in mod '${mod.id}': ${res.error}`);
        }
      }
    } catch (e) {
      console.warn(`[ModDataSync] Failed to parse audio data in mod ${mod.id}:`, e?.message ?? e);
    }
  }

  // 10. Custom music overrides (data.music)
  for (const mod of activeMods) {
    const musicPath = mod.manifest?.data?.music;
    if (!musicPath) continue;
    const raw = readModFile(mod.id, musicPath);
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed?.songs)) {
        for (const entry of parsed.songs) {
          if (!entry || typeof entry.song !== 'string' || typeof entry.file !== 'string') continue;
          const file = entry.file.trim();
          if (!file) continue;
          registerModMusicTrack(mod.id, entry.song, () => readModFileBytes(mod.id, file), {
            priority: entry.priority ?? 100,
            origin: 'data',
            fileName: file,
          });
        }
      }
      if (Array.isArray(parsed?.categories)) {
        for (const entry of parsed.categories) {
          if (!entry || typeof entry.category !== 'string') continue;
          const files = Array.isArray(entry.files)
            ? entry.files.filter((f) => typeof f === 'string' && f.trim())
            : (typeof entry.file === 'string' && entry.file.trim() ? [entry.file.trim()] : []);
          if (files.length === 0) continue;
          const tracks = files.map((file) => {
            const lower = file.toLowerCase();
            const mimeType = lower.endsWith('.mp3')
              ? 'audio/mpeg'
              : lower.endsWith('.wav')
                ? 'audio/wav'
                : lower.endsWith('.flac')
                  ? 'audio/flac'
                  : lower.endsWith('.m4a')
                    ? 'audio/mp4'
                    : 'audio/ogg';
            return {
              id: `${mod.id}:${file}`,
              mimeType,
              loadBytes: () => readModFileBytes(mod.id, file),
            };
          });
          registerModMusicCategory(mod.id, entry.category, tracks, {
            priority: entry.priority ?? 100,
            origin: 'data',
          });
        }
      }
    } catch (e) {
      console.warn(`[ModDataSync] Failed to parse music data in mod ${mod.id}:`, e?.message ?? e);
    }
  }

  // 11. Custom texture overrides & stand-in archives (data.textures)
  for (let modOrder = 0; modOrder < activeMods.length; modOrder++) {
    const mod = activeMods[modOrder];
    const texPath = mod.manifest?.data?.textures;
    if (!texPath) continue;
    const raw = readModFile(mod.id, texPath);
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw);
      const batch = [];
      const basePriority = Number.isFinite(Number(parsed?.priority)) ? Number(parsed.priority) : 100;
      const baseLazy = parsed?.lazy !== false;
      const baseReadOnly = parsed?.readOnly === true;

      if (typeof parsed?.dir === 'string' && parsed.dir.trim()) {
        const dir = parsed.dir.replace(/\\/g, '/').trim().replace(/^\/+|\/+$/g, '');
        const files = listModFiles(mod.id, dir);
        for (const rel of files) {
          const entry = textureEntry(rel);
          if (!entry) continue;
          batch.push({
            archive: entry.archive,
            record: entry.record,
            frame: entry.frame,
            map: entry.map,
            dye: entry.dye,
            fileName: rel,
            src: `mod:${mod.id}:${rel}`,
            load: () => readModFileBytes(mod.id, rel),
            priority: basePriority,
            lazy: baseLazy,
            readOnly: baseReadOnly,
          });
        }
      }

      if (Array.isArray(parsed?.entries)) {
        for (const row of parsed.entries) {
          if (!row || !Number.isInteger(row.archive) || !Number.isInteger(row.record) || typeof row.file !== 'string') {
            continue;
          }
          const rel = row.file.replace(/\\/g, '/').trim();
          if (!rel || rel.startsWith('/') || rel.split('/').includes('..')) continue;
          if (row.standIn === true && row.archive < MOD_TEXTURE_ARCHIVE_MIN) {
            console.warn(`[ModDataSync] Skipping standIn texture in '${mod.id}': archive must be >= ${MOD_TEXTURE_ARCHIVE_MIN}`);
            continue;
          }
          batch.push({
            archive: row.archive,
            record: row.record,
            frame: row.frame ?? 0,
            map: row.map ?? 'Albedo',
            dye: row.dye ?? null,
            standIn: row.standIn === true,
            cutout: row.cutout === true,
            offset: row.offset ?? null,
            fileName: rel,
            src: `mod:${mod.id}:${rel}`,
            load: () => readModFileBytes(mod.id, rel),
            priority: Number.isFinite(Number(row.priority)) ? Number(row.priority) : basePriority,
            lazy: row.lazy !== undefined ? Boolean(row.lazy) : baseLazy,
            readOnly: row.readOnly !== undefined ? Boolean(row.readOnly) : baseReadOnly,
          });
        }
      }

      if (batch.length > 0) {
        registerModTextures(mod.id, batch, { origin: 'data', modOrder });
      }
    } catch (e) {
      console.warn(`[ModDataSync] Failed to parse textures data in mod ${mod.id}:`, e?.message ?? e);
    }
  }

  // 12. Custom static 3D props & ARCH3D aliases (data.models)
  for (const mod of activeMods) {
    const modelsPath = mod.manifest?.data?.models;
    if (!modelsPath) continue;
    const raw = readModFile(mod.id, modelsPath);
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed?.props)) {
        for (const entry of parsed.props) {
          if (!entry || typeof entry.nif !== 'string' || !entry.nif.trim()) continue;
          if (!Number.isInteger(entry.archive) || !Number.isInteger(entry.record)) continue;
          const rel = entry.nif.replace(/\\/g, '/').trim();
          if (!rel || rel.startsWith('/') || rel.split('/').includes('..')) continue;
          const bytes = readModFileBytes(mod.id, rel);
          if (!bytes) {
            console.warn(`[ModDataSync] Missing NIF file '${rel}' in mod '${mod.id}'`);
            continue;
          }
          const sourceId = typeof entry.id === 'string' && entry.id.trim() ? entry.id.trim() : rel;
          const resolver = makeModTextureResolver(mod.id, entry.texturesDir || '');
          const srcRes = registerModPropNif(mod.id, sourceId, bytes, {
            textureResolver: resolver,
            priority: entry.priority ?? 100,
            origin: 'data',
          });
          if (!srcRes.ok) {
            console.warn(`[ModDataSync] Invalid NIF '${rel}' in mod '${mod.id}': ${srcRes.error}`);
            continue;
          }
          const mapRes = setModPropMapping(mod.id, {
            archive: entry.archive,
            record: entry.record,
            sourceId,
            scaleBias: entry.scaleBias ?? 1.0,
            gridYaw: Boolean(entry.gridYaw),
            label: entry.label || sourceId,
            priority: entry.priority ?? 100,
            origin: 'data',
          });
          if (!mapRes.ok) {
            console.warn(`[ModDataSync] Invalid prop mapping in mod '${mod.id}': ${mapRes.error}`);
          }
        }
      }
      if (Array.isArray(parsed?.aliases)) {
        for (const entry of parsed.aliases) {
          if (!entry || !Number.isInteger(entry.id) || !Number.isInteger(entry.model)) continue;
          registerModAlias(mod.id, entry.id, {
            model: entry.model,
            remap: entry.remap && typeof entry.remap === 'object' ? entry.remap : {},
            turn: Number(entry.turn) || 0,
          }, {
            priority: entry.priority ?? 100,
            origin: 'data',
          });
        }
      }
    } catch (e) {
      console.warn(`[ModDataSync] Failed to parse models data in mod ${mod.id}:`, e?.message ?? e);
    }
  }

  _synced = true;
  } finally {
    endModModelBatch();
    endModTextureBatch();
  }
}

/**
 * Identify worn armor classes for an entity.
 * @param {any} entity
 * @returns {{ hasHeavy: boolean, hasMedium: boolean, hasLight: boolean }}
 */
export function getEntityWornArmorClasses(entity) {
  if (!entity) return { hasHeavy: false, hasMedium: false, hasLight: false };
  const slots = entity.equip?.slots ?? {};
  let hasHeavy = false;
  let hasMedium = false;
  let hasLight = false;

  for (const item of Object.values(slots)) {
    if (!item || (item.group && item.group !== 'Armor') || item.material === undefined) continue;
    const m = item.material;
    if (isPlate(m)) hasHeavy = true;
    else if (isChain(m)) hasMedium = true;
    else if (isLeather(m)) hasLight = true;
  }

  return { hasHeavy, hasMedium, hasLight };
}

/**
 * Calculate fatigue scale based on active mod configs and player's worn armor.
 * @param {any} entity
 * @returns {number} Multiplier (1.0 = vanilla unchanged)
 */
export function getModArmorFatigueScale(entity) {
  if (!_synced) syncModData();

  // If no overrides were loaded, short-circuit to 1.0
  if (
    _currentCombatConfig.heavyArmorFatigueMultiplier === 1.0 &&
    _currentCombatConfig.mediumArmorFatigueMultiplier === 1.0 &&
    _currentCombatConfig.lightArmorFatigueMultiplier === 1.0
  ) {
    return 1.0;
  }

  const { hasHeavy, hasMedium, hasLight } = getEntityWornArmorClasses(entity);
  if (hasHeavy) return _currentCombatConfig.heavyArmorFatigueMultiplier ?? 1.0;
  if (hasMedium) return _currentCombatConfig.mediumArmorFatigueMultiplier ?? 1.0;
  if (hasLight) return _currentCombatConfig.lightArmorFatigueMultiplier ?? 1.0;
  return 1.0;
}

/**
 * Get the active combat data configuration.
 */
export function getModCombatConfig() {
  if (!_synced) syncModData();
  return { ..._currentCombatConfig };
}

/**
 * Get the active materials configuration.
 */
export function getModMaterialsConfig() {
  if (!_synced) syncModData();
  return { ..._currentMaterialsConfig };
}

/**
 * Get configuration object for a specific material by index (0..9) or name.
 * @param {number|string} material
 */
export function getMaterialConfig(material) {
  if (!_synced) syncModData();
  const name = typeof material === 'number' ? MATERIAL_NAMES[material] : material;
  return _currentMaterialsConfig[name] ?? null;
}

/**
 * Calculate damage multiplier for a material against a specific target.
 * @param {number} materialIndex
 * @param {any} target
 * @returns {number} Multiplier (1.0 = normal)
 */
export function getMaterialDamageMultiplier(materialIndex, target) {
  const cfg = getMaterialConfig(materialIndex);
  if (!cfg) return 1.0;

  let mult = cfg.damageMultiplier ?? 1.0;

  if (target) {
    const isMonsterCareer = !target.isPlayer && !target.isClass && target.careerIndex !== undefined;
    const ro = target?.racialOverride && !target.racialOverride.ended ? target.racialOverride : null;
    const roKind = typeof ro === 'string' ? ro : ro ? (ro.racial || ro.kind) : null;
    const isUndead =
      Boolean(target.isUndead) ||
      target.affinity === 'Undead' ||
      roKind === 'vampirism' ||
      roKind === 'lichdom' ||
      roKind === 'ancient_lichdom' ||
      (isMonsterCareer && enemyEntityGroup(target.careerIndex) === ENEMY_GROUPS.Undead);

    if (isUndead && cfg.vsUndeadMultiplier) {
      mult *= cfg.vsUndeadMultiplier;
    }

    const isWerecreature =
      Boolean(target.isWerecreature) ||
      target.affinity === 'Werecreature' ||
      roKind === 'lycanthropy' ||
      (isMonsterCareer &&
        (target.careerIndex === 9 || target.careerIndex === 14 ||
          (enemyEntityGroup(target.careerIndex) === ENEMY_GROUPS.Animals && target.minMetalToHit >= 2)));

    if (isWerecreature && cfg.vsWerecreatureMultiplier) {
      mult *= cfg.vsWerecreatureMultiplier;
    }
  }

  return mult;
}

/**
 * Calculate swing speed multiplier (e.g. 1.2 = 20% faster, 0.75 = 25% slower).
 * @param {number} materialIndex
 * @param {number} [strength=50]
 * @returns {number}
 */
export function getMaterialSwingSpeedMultiplier(materialIndex, strength = 50) {
  const cfg = getMaterialConfig(materialIndex);
  if (!cfg) return 1.0;

  let speedMult = cfg.swingSpeedMultiplier ?? 1.0;

  if (cfg.minStrength && strength < cfg.minStrength) {
    speedMult *= cfg.lowStrengthSpeedPenalty ?? 0.8;
  }

  return speedMult;
}

/**
 * Calculate weapon condition loss multiplier (e.g. 1.5 = breaks 50% faster, 0.3 = 70% more durable).
 * @param {number} materialIndex
 * @returns {number}
 */
export function getMaterialConditionLossMultiplier(materialIndex) {
  const cfg = getMaterialConfig(materialIndex);
  return cfg?.conditionLossMultiplier ?? 1.0;
}

/**
 * Calculate attack swing fatigue cost multiplier (e.g. 0.8 = 20% less fatigue cost).
 * @param {number} materialIndex
 * @returns {number}
 */
export function getMaterialFatigueCostMultiplier(materialIndex) {
  const cfg = getMaterialConfig(materialIndex);
  return cfg?.fatigueCostMultiplier ?? 1.0;
}

/**
 * Get chance to sunder/damage enemy armor (0.0 to 1.0).
 * @param {number} materialIndex
 * @returns {number}
 */
export function getMaterialSunderArmorChance(materialIndex) {
  const cfg = getMaterialConfig(materialIndex);
  return cfg?.sunderArmorChance ?? 0.0;
}

/**
 * Get stamina drain amount applied on successful hit.
 * @param {number} materialIndex
 * @returns {number}
 */
export function getMaterialStaminaDrain(materialIndex) {
  const cfg = getMaterialConfig(materialIndex);
  return cfg?.staminaDrainOnHit ?? 0;
}

/**
 * Check whether item quality mod is currently active.
 * @returns {boolean}
 */
export function isQualityEnabled() {
  if (!_synced) syncModData();
  return _isQualityEnabled;
}

/**
 * Get quality configuration for a given quality tier (0: Crude .. 4: Masterwork).
 * @param {number|undefined|null} quality
 */
export function getQualityConfig(quality) {
  if (!_synced) syncModData();
  if (!_isQualityEnabled) {
    return DEFAULT_QUALITY_TIERS[1];
  }
  const q = Number.isInteger(quality) ? Math.max(0, Math.min(4, Number(quality))) : 1;
  return _currentQualityConfig[q] ?? DEFAULT_QUALITY_TIERS[1];
}

/**
 * Get damage modifier for an item's quality.
 * @param {number|undefined|null} quality
 * @returns {number}
 */
export function getQualityDamageModifier(quality) {
  if (!_synced) syncModData();
  if (!_isQualityEnabled) return 0;
  return getQualityConfig(quality).damageModifier ?? 0;
}

/**
 * Get armor rating modifier for an item's quality.
 * @param {number|undefined|null} quality
 * @returns {number}
 */
export function getQualityArmorModifier(quality) {
  if (!_synced) syncModData();
  if (!_isQualityEnabled) return 0;
  return getQualityConfig(quality).armorModifier ?? 0;
}

/**
 * Get base price multiplier for an item's quality.
 * @param {number|undefined|null} quality
 * @returns {number}
 */
export function getQualityPriceMultiplier(quality) {
  if (!_synced) syncModData();
  if (!_isQualityEnabled) return 1.0;
  return getQualityConfig(quality).priceMultiplier ?? 1.0;
}

/**
 * Get condition degradation loss multiplier for an item's quality (e.g. 1.25 for crude, 0.5 for masterwork).
 * @param {number|undefined|null} quality
 * @returns {number}
 */
export function getQualityConditionLossMultiplier(quality) {
  if (!_synced) syncModData();
  if (!_isQualityEnabled) return 1.0;
  return getQualityConfig(quality).conditionLossMultiplier ?? 1.0;
}

/**
 * Get max condition multiplier for an item's quality (e.g. 0.85 for crude, 1.5 for masterwork).
 * @param {number|undefined|null} quality
 * @returns {number}
 */
export function getQualityConditionMaxMultiplier(quality) {
  if (!_synced) syncModData();
  if (!_isQualityEnabled) return 1.0;
  return getQualityConfig(quality).conditionMaxMultiplier ?? 1.0;
}

/**
 * Check whether materials rebalancing is currently active.
 * @returns {boolean}
 */
export function isMaterialsRebalanced() {
  if (!_synced) syncModData();
  return _isMaterialsRebalanced;
}

/**
 * Get weapon material damage modifier (Iron..Daedric).
 * Uses rebalanced values if active, otherwise exact vanilla table.
 * @param {number|undefined|null} materialIndex
 * @returns {number}
 */
export function getEffectiveWeaponMaterialModifier(materialIndex) {
  if (!_synced) syncModData();
  const m = Number.isInteger(materialIndex) ? Number(materialIndex) : 0;
  if (_isMaterialsRebalanced) {
    return _rebalancedWeaponModifiers[m] ?? 0;
  }
  return VANILLA_WEAPON_MATERIAL_MODIFIER[m] ?? 0;
}

/**
 * Get effective material armor rating (Leather, Chain, Iron..Daedric).
 * Returns null if rebalance is not active (falling back to vanilla materialArmorValue).
 * @param {number|undefined|null} material
 * @returns {number|null}
 */
export function getEffectiveMaterialArmorValue(material) {
  if (!_synced) syncModData();
  if (!_isMaterialsRebalanced) return null;
  if (isLeather(material)) return _rebalancedArmorLadder.leather ?? 4;
  if (isChain(material)) return _rebalancedArmorLadder.chain ?? 6;
  if (isPlate(material)) {
    const p = plateMetal(material);
    if (p !== null) {
      return _rebalancedArmorLadder.plate?.[p] ?? 7;
    }
  }
  return null;
}

/**
 * Roll a quality tier (0: Crude, 1: Standard, 2: Fine, 3: Superior, 4: Masterwork)
 * taking player/item level gating into account.
 * If quality mod is not enabled, always returns 1 (Standard).
 * @param {number} [level=1]
 * @param {() => number} [rolls=Math.random]
 * @returns {number}
 */
export function rollItemQuality(level = 1, rolls = Math.random) {
  if (!_synced) syncModData();
  if (!_isQualityEnabled) return 1;

  let w0 = 15;
  let w1 = 55;
  let w2 = 20;
  let w3 = 8;
  let w4 = 2;

  if (level < 3) {
    w4 = 0;
    w3 = 3;
    w1 += 7;
  } else if (level < 6) {
    w4 = 1;
    w3 = 6;
    w1 += 3;
  }

  const total = w0 + w1 + w2 + w3 + w4;
  let roll = Math.floor(rolls() * total);
  if (roll < w0) return 0;
  roll -= w0;
  if (roll < w1) return 1;
  roll -= w1;
  if (roll < w2) return 2;
  roll -= w2;
  if (roll < w3) return 3;
  return 4;
}

/**
 * Roll a quality tier for shop shelves (0: Crude, 1: Standard, 2: Fine, 3: Superior, 4: Masterwork)
 * taking shop quality (0..20) into account.
 * If quality mod is not enabled, always returns 1 (Standard).
 * @param {number} [shopQuality=10]
 * @param {() => number} [rolls=Math.random]
 * @returns {number}
 */
export function rollShopItemQuality(shopQuality = 10, rolls = Math.random) {
  if (!_synced) syncModData();
  if (!_isQualityEnabled) return 1;

  const sq = Math.max(0, Math.min(20, Math.round(Number(shopQuality) || 10)));
  let w0 = 5;
  let w1 = 65;
  let w2 = 25;
  let w3 = 5;
  let w4 = 0;

  if (sq <= 4) {
    // 0..4 (Decrepit / Rusty / Flea shops)
    w0 = 35;
    w1 = 55;
    w2 = 10;
    w3 = 0;
    w4 = 0;
  } else if (sq <= 9) {
    // 5..9 (Shabby / Modest shops)
    w0 = 20;
    w1 = 65;
    w2 = 15;
    w3 = 0;
    w4 = 0;
  } else if (sq <= 14) {
    // 10..14 (Average / Good shops)
    w0 = 5;
    w1 = 65;
    w2 = 25;
    w3 = 5;
    w4 = 0;
  } else if (sq <= 18) {
    // 15..18 (Quality / Fine shops)
    w0 = 0;
    w1 = 40;
    w2 = 40;
    w3 = 17;
    w4 = 3;
  } else {
    // 19..20 (Palatial / "Finest" shops, like Togar's Finest Shields)
    w0 = 0;
    w1 = 20;
    w2 = 45;
    w3 = 25;
    w4 = 10;
  }

  const total = w0 + w1 + w2 + w3 + w4;
  let roll = Math.floor(rolls() * total);
  if (roll < w0) return 0;
  roll -= w0;
  if (roll < w1) return 1;
  roll -= w1;
  if (roll < w2) return 2;
  roll -= w2;
  if (roll < w3) return 3;
  return 4;
}

/**
 * Reset data sync state (for test isolation).
 */
export function _resetModDataSync() {
  _currentCombatConfig = { ...DEFAULT_COMBAT_CONFIG };
  _currentMaterialsConfig = JSON.parse(JSON.stringify(DEFAULT_MATERIALS_CONFIG));
  _currentQualityConfig = [...DEFAULT_QUALITY_TIERS];
  _isQualityEnabled = false;
  _isMaterialsRebalanced = false;
  _rebalancedWeaponModifiers = [...REBALANCED_WEAPON_MATERIAL_MODIFIER];
  _rebalancedArmorLadder = {
    leather: 4,
    chain: 6,
    plate: [7, 8, 8, 9, 10, 11, 11, 12, 13, 14],
  };
  registerMaterialArmorResolver(getEffectiveMaterialArmorValue);
  registerQualityArmorModifierResolver(getQualityArmorModifier);
  _synced = false;
  overrideModPotionRecipes(null);
  clearModLocaleStrings();
  beginModTextureBatch();
  beginModModelBatch();
  try {
    clearModContentRegistrations();
  } finally {
    endModModelBatch();
    endModTextureBatch();
  }
}
