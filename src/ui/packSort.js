// @ts-check
// PACK-SORT (2026-10-31, Sammy on Discord: "Add a sort button to the inventory!"). THE ORDER ONE PRESS OF SORT PUTS A
// LIST IN: the pack's pages in the spine's order (packPages.js), then rarity high to low (lootRarity.js RARITY_ORDER),
// then the row's own name, then value high to low. Quest items stay at the front in their own order, where DFU's
// transfer puts them (itemTransfer.js, AddPosition.Front). A tie keeps the list's order, and the records of one
// quickslot kind keep theirs among the places they land, so a slot still uses the same one (quickslots.js uses the first
// of its kind in the pack) - AUDIT FB1031 III I3: a maker's mark sorted a Masterwork after its plain twin.
// One shot: nothing keeps a list sorted, so a drag after it stands and the save carries what the player left.
import { PAGE_IDS, pageOf } from './packPages.js';
import { RARITY_ORDER, rarityOf } from '../systems/loot/lootRarity.js';
import { itemNameParts, conditionPercentage } from '../systems/item/itemInfo.js';
import { itemValueOf } from '../systems/item/itemTemplates.js';
import { itemWeight } from '../systems/inventory.js';
import { isHorseItem } from '../systems/horse/horseCoats.js';
import { quickslotKey } from '../systems/quickslots.js';

/** Sort modes offered in the enhanced pack header. `'default'` preserves the classic PACK-SORT order. */
export const PACK_SORT_MODES = Object.freeze(['default', 'value', 'weight', 'ratio', 'condition', 'name']);
const SORT_MODE_SET = new Set(PACK_SORT_MODES);

/** The side window's lists a Sort is offered on: the player's own wagon, Materials Bag and storage (enhancedInventory.js
 *  remoteModel's kinds). Never a container, the ground or a reward tray - those are not the player's to arrange. */
export const SORT_STORE_KINDS = Object.freeze(new Set(['wagon', 'bag', 'storage']));

const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });
/** The row's own name, as the pack prints it (itemInfo.js itemNameParts: an unidentified piece by what it shows). */
const rowName = (it) => itemNameParts(it).name || it?.name || '';

function keyOf(it, at, nameOf) {
  if (!it) return { it, hole: true, quest: false, page: 0, rank: 0, name: '', value: 0, weight: 0, ratio: 0, cond: 999, at };
  const rawValue = itemValueOf(it);
  const value = !Number.isFinite(rawValue) ? 0 : rawValue;
  const rawWeight = itemWeight(it);
  const weight = Number.isFinite(rawWeight) && rawWeight > 0 ? rawWeight : 0;
  const rawCond = Number.isFinite(it.maxCondition) && it.maxCondition > 0 ? conditionPercentage(it) : NaN;
  const cond = Number.isFinite(rawCond) ? rawCond : 999;
  // The horses' order is which one is ridden (horseCoats.js activeHorseItem, the first) - they tie
  const horse = isHorseItem(it);
  const v = horse ? 0 : value;
  const w = horse ? 0 : weight;
  const ratio = w > 0 ? v / w : (v > 0 ? Infinity : 0);
  return {
    it, hole: false, quest: !!it.questItem, at,
    page: PAGE_IDS.indexOf(pageOf(it)),
    rank: horse ? 0 : RARITY_ORDER.indexOf(rarityOf(it)),
    name: horse ? '' : String(nameOf(it) ?? ''),
    value: v,
    weight: w,
    ratio,
    cond,
  };
}

/** The sort's comparison over two items' keys. A hole (a list's stray null) goes last. */
function compareKeys(a, b, mode = 'default') {
  if (a.hole !== b.hole) return a.hole ? 1 : -1;
  if (a.quest !== b.quest) return a.quest ? -1 : 1;
  if (a.quest || a.hole) return a.at - b.at;
  switch (mode) {
    case 'value':
      return b.value - a.value || collator.compare(a.name, b.name) || a.at - b.at;
    case 'weight':
      return b.weight - a.weight || collator.compare(a.name, b.name) || a.at - b.at;
    case 'ratio':
      return b.ratio - a.ratio || b.value - a.value || collator.compare(a.name, b.name) || a.at - b.at;
    case 'condition':
      return a.cond - b.cond || a.page - b.page || collator.compare(a.name, b.name) || a.at - b.at;
    case 'name':
      return collator.compare(a.name, b.name) || b.value - a.value || a.at - b.at;
    default:
      return a.page - b.page || b.rank - a.rank || collator.compare(a.name, b.name) || b.value - a.value || a.at - b.at;
  }
}

/**
 * The list in the sort's order, as a new array. `nameOf` is the row's own name (enhancedInventory.js lineOf), so the
 * order a player reads is by the name the row says. Pure.
 * @param {any[]} items
 * @param {{ nameOf?: (it: any) => string, mode?: string }} [opts]
 */
export function sortedItems(items, { nameOf = rowName, mode = 'default' } = {}) {
  const sortMode = SORT_MODE_SET.has(mode) ? mode : 'default';
  const keyed = (items ?? []).map((it, at) => keyOf(it, at, nameOf));
  keyed.sort((a, b) => compareKeys(a, b, sortMode));
  // Each quickslot kind's records dealt back, in their old order, into the places the sort gave them
  const kinds = new Map();
  keyed.forEach((k, i) => { const q = k.hole ? null : quickslotKey(k.it); if (q != null) { if (!kinds.has(q)) kinds.set(q, []); kinds.get(q).push(i); } });
  for (const places of kinds.values()) {
    if (places.length < 2) continue;
    const old = places.map((i) => keyed[i]).sort((a, b) => a.at - b.at);
    places.forEach((i, n) => { keyed[i] = old[n]; });
  }
  return keyed.map((k) => k.it);
}

/**
 * Sorts `list` IN PLACE - the array the save, every page and a later drag read - and answers whether anything moved.
 * @param {any[]} list
 * @param {{ nameOf?: (it: any) => string, mode?: string }} [opts]
 */
export function sortInPlace(list, opts = {}) {
  if (!Array.isArray(list) || list.length < 2) return false;
  const order = sortedItems(list, opts);
  let moved = false;
  for (let i = 0; i < order.length; i++) {
    if (list[i] !== order[i]) { list[i] = order[i]; moved = true; }
  }
  return moved;
}
