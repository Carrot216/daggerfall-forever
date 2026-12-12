// @ts-check
import {
  itemNameParts,
  materialName,
  metalLabel,
  itemSaysMaterial,
  itemArmorTypeLine,
  conditionWord,
  alchemyBottleLines,
  weaponPoisonLines,
  ingredientAlchemyLines,
} from './itemInfo.js';
import { isEnchanted } from '../inventory.js';
import { itemIsIdentified } from '../tradeModes.js';
import { magicPowersLines } from './itemPowers.js';
import { RARITIES, lootRarityOn, rarityOf, rarityLines } from '../loot/lootRarity.js';
import { isJunk } from './itemJunk.js';
import { isLocked } from './itemLock.js';
import { isBrokenItem } from '../equip.js';
import { PACK_PAGES, pageOf } from '../../ui/packPages.js';
import { storeRarityAccepts, storeMaterialAccepts } from '../../ui/storeFilter.js';
import { t } from '../textManager.js';

const PAGE_LABELS = new Map(PACK_PAGES.map(([k, v]) => [k, v]));
const MAX_QUERY_LEN = 60;

/**
 * Builds a lowercased, space-joined, spoiler-safe search haystack for an item.
 * Unidentified items never leak hidden material or hidden enchantment names.
 * @param {any} item
 * @param {{ nameOf?: (it: any) => string, entity?: any, getQuest?: any }} [opts]
 * @returns {string}
 */
export function itemSearchHaystack(item, { nameOf = null, getQuest = null } = {}) {
  if (!item) return '';
  const parts = [];

  const visibleName = nameOf ? nameOf(item) : (itemNameParts(item, { getQuest }).name || item.name || '');
  if (visibleName) parts.push(String(visibleName));

  // Page label (Weapons, Armor, Potions, etc.)
  const pageLabel = PAGE_LABELS.get(pageOf(item));
  if (pageLabel) parts.push(pageLabel);

  // Material: ONLY when the card/name is allowed to show it (no unidentified spoilers)
  if (itemSaysMaterial(item)) {
    const mat = materialName(item);
    if (mat) {
      parts.push(mat);
      const lbl = metalLabel(mat);
      if (lbl && lbl !== mat) parts.push(lbl);
    }
  }

  // Armor type (Leather / Chain / Plate)
  const armorType = itemArmorTypeLine(item);
  if (armorType) parts.push(armorType);

  // Condition word (Broken, Worn, New, etc.)
  const cond = conditionWord(item);
  if (cond) parts.push(cond);

  // Rarity: ONLY when loot rarity is enabled
  const rarityOn = lootRarityOn();
  const rar = rarityOn ? rarityOf(item) : null;
  if (rar) {
    parts.push(rar);
    const rLabel = RARITIES[rar]?.label;
    if (rLabel) parts.push(rLabel);
  }

  // Enchantments & rarity affixes: ONLY when identified (strict anti-spoiler guard)
  const identified = itemIsIdentified(item);
  if (identified) {
    try {
      const rLines = rarityOn ? rarityLines(item, { lore: false }) : [];
      for (const l of rLines) if (l) parts.push(l);
      if (isEnchanted(item)) {
        const pLines = magicPowersLines(item, { identified: true });
        for (const l of pLines) if (l) parts.push(l);
      }
    } catch { /* ignore incomplete test items */ }
  } else if (isEnchanted(item)) {
    parts.push('unidentified', t('inventory.search.tagUnidentified', 'unidentified'));
  }

  // Alchemy: potions, weapon coatings, and ONLY known ingredient effects (skip '???')
  for (const l of alchemyBottleLines(item)) if (l) parts.push(l);
  for (const l of weaponPoisonLines(item)) if (l) parts.push(l);
  for (const l of ingredientAlchemyLines(item)) {
    if (l && !l.includes('???')) parts.push(l);
  }

  // Status tags
  if (item.questItem) parts.push('quest', t('inventory.search.tagQuest', 'quest'));
  if (isJunk(item)) parts.push('junk', t('inventory.search.tagJunk', 'junk'));
  if (isLocked(item)) parts.push('locked', t('inventory.search.tagLocked', 'locked'));
  if (isBrokenItem(item)) parts.push('broken', t('inventory.search.tagBroken', 'broken'));
  if (item.esArtifact) parts.push('relic', 'artifact');

  return parts.join(' ').toLowerCase();
}

/**
 * Returns true if the item matches all whitespace-separated query tokens.
 * @param {any} item
 * @param {string} query
 * @param {{ nameOf?: (it: any) => string, entity?: any, getQuest?: any }} [opts]
 * @returns {boolean}
 */
export function itemMatchesQuery(item, query, opts = {}) {
  const q = String(query ?? '').trim().toLowerCase().slice(0, MAX_QUERY_LEN);
  if (!q) return true;
  const hay = itemSearchHaystack(item, opts);
  if (!hay) return false;
  const tokens = q.split(/\s+/);
  for (let i = 0; i < tokens.length; i++) {
    if (!hay.includes(tokens[i])) return false;
  }
  return true;
}

/**
 * Filters a list of pack items by query, rarity, and material.
 * @param {any[]} items
 * @param {{ query?: string, rarity?: string, material?: string }} [filter]
 * @param {{ nameOf?: (it: any) => string, entity?: any, getQuest?: any }} [opts]
 * @returns {any[]}
 */
export function filterPackItems(items, { query = '', rarity = 'all', material = 'all' } = {}, opts = {}) {
  const list = items ?? [];
  const q = String(query ?? '').trim().toLowerCase().slice(0, MAX_QUERY_LEN);
  const hasRarity = rarity && rarity !== 'all';
  const hasMaterial = material && material !== 'all';
  if (!q && !hasRarity && !hasMaterial) return list;
  return list.filter(
    (it) =>
      storeRarityAccepts(it, rarity) &&
      storeMaterialAccepts(it, material) &&
      (!q || itemMatchesQuery(it, q, opts)),
  );
}
