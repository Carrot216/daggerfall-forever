// @ts-check
// Stage 3: Non-equipment Daggerfall item -> Morrowind ESM record mapping
// (potions, books, scrolls, gold, soul gems, lockpicks, mortar, lights, gems, ingredients, drugs, religious, jewellery).
// Purely visual icon lookup — never mutates items and returns null for unmapped / custom mod items.

import { isPotion, TEMPLATES } from '../../systems/item/itemKinds.js';
import { LOCKPICK_TEMPLATE } from '../../systems/lockpick/lockpickRow.js';
import { GEM_IDS, GEM_GRADE_TEMPLATES } from '../../systems/loot/gemGrades.js';
import { correctIconPath } from './mwTexture.js';
import { MW_CLOTHING_TYPE } from './mwItemMap.js';

const MORTAR_PESTLE_TEMPLATE = 586;
const NECRO_GRIMOIRE_TEMPLATE = 585;
const SPELL_TOME_TEMPLATE = 587;

const POTION_CANDIDATE_IDS = Object.freeze([
  'p_restore_health_s',
  'p_restore_health_q',
  'p_restore_health_e',
  'p_restore_health_b',
  'p_restore_health_c',
  'p_almsivi_intervention_s',
]);

const SCROLL_CANDIDATE_IDS = Object.freeze([
  'bk_seniliasreport',
  'bk_itermerelsnotes',
  'bk_gnisiseggminepass',
  "bk_notefromj'zhirr",
  'bk_notefromsondaale',
]);

const GEM_CANDIDATES = Object.freeze({
  0: ['ingred_ruby_01'], // Ruby
  1: ['ingred_emerald_01'], // Emerald
  2: ['ingred_raw_glass_01', 'ingred_diamond_01'], // Sapphire
  3: ['ingred_diamond_01'], // Diamond
  4: ['ingred_emerald_01'], // Jade
  5: ['ingred_raw_glass_01', 'ingred_pearl_01'], // Turquoise
  6: ['ingred_raw_glass_01'], // Malachite
  7: ['ingred_resin_01', 'ingred_shalk_resin_01'], // Amber
});

const INGREDIENT_CANDIDATES = Object.freeze({
  // PlantIngredients1 & 2 (8..32)
  8: ['ingred_trama_root_01'], // Twigs
  9: ['ingred_hackle-lo_leaf_01'], // Green Leaves
  10: ['ingred_fire_petal_01', 'ingred_heather_01'], // Red Flowers
  11: ['ingred_gold_kanet_01', 'ingred_wickwheat_01'], // Yellow Flowers
  12: ['ingred_trama_root_01', 'ingred_corkbulb_root_01'], // Root Tendrils
  13: ['ingred_corkbulb_root_01', 'ingred_ash_yam_01'], // Root Bulb
  14: ['ingred_holly_01', 'ingred_green_lichen_01'], // Pine Branch
  15: ['ingred_bc_ampoule_pod', 'ingred_chokeweed_01'], // Green Berries
  16: ['ingred_comberry_01', 'ingred_holly_01'], // Red Berries
  17: ['ingred_comberry_01', 'ingred_marshmerrow_01'], // Yellow Berries
  18: ['ingred_heather_01', 'ingred_roobrush_01'], // Clover
  19: ['ingred_fire_petal_01', 'ingred_red_lichen_01'], // Red Rose
  20: ['ingred_gold_kanet_01', 'ingred_willow_anther_01'], // Yellow Rose
  21: ['ingred_black_anther_01', 'ingred_black_lichen_01'], // Black Rose
  22: ['ingred_stoneflower_petals_01', 'ingred_willow_anther_01'], // White Rose
  23: ['ingred_fire_petal_01', 'ingred_bittergreen_petals_01'], // Red Poppy
  24: ['ingred_black_anther_01', 'ingred_black_lichen_01'], // Black Poppy
  25: ['ingred_gold_kanet_01', 'ingred_stoneflower_petals_01'], // Golden Poppy
  26: ['ingred_stoneflower_petals_01', 'ingred_saltrice_01'], // White Poppy
  27: ['ingred_hackle-lo_leaf_01', 'ingred_green_lichen_01'], // Ginkgo Leaves
  28: ['ingred_marshmerrow_01', 'ingred_wickwheat_01'], // Bamboo
  29: ['ingred_kresh_fiber_01', 'ingred_marshmerrow_01'], // Palm
  30: ['ingred_bittergreen_petals_01', 'ingred_scathecraw_01'], // Aloe
  31: ['ingred_ash_yam_01', 'ingred_comberry_01'], // Fig
  32: ['ingred_scathecraw_01', 'ingred_roobrush_01'], // Cactus
  // CreatureIngredients1..3 (33..54, 61)
  33: ['ingred_rat_meat_01', 'ingred_hound_meat_01'], // Werewolf's Blood
  34: ['ingred_horker_tusk_01', 'ingred_bonemeal_01'], // Wereboar's Tusk
  35: ['ingred_scales_01'], // Fairy Dragon's Scales
  36: ['ingred_kresh_fiber_01', 'ingred_willow_anther_01'], // Nymph Hair
  37: ['ingred_horker_tusk_01', 'ingred_bonemeal_01'], // Unicorn Horn
  38: ['ingred_ectoplasm_01'], // Wraith Essence
  39: ['ingred_ectoplasm_01'], // Ectoplasm
  40: ['ingred_ghoul_heart_01'], // Ghoul's Tongue
  41: ['ingred_scrib_jelly_01', 'ingred_kwama_cuttle_01'], // Spider's Venom
  42: ['ingred_rat_meat_01', 'ingred_corprus_weepings_01'], // Troll's Blood
  43: ['ingred_scrib_jelly_01', 'ingred_kwama_cuttle_01'], // Snake Venom
  44: ['ingred_scales_01', 'ingred_kwama_cuttle_01'], // Gorgon Snake
  45: ['ingred_gravedust_01', 'ingred_vampire_dust_01'], // Lich Dust
  46: ['ingred_scales_01', 'ingred_daedra_skin_01'], // Dragon's Scales
  47: ['ingred_shalk_resin_01', 'ingred_kwama_cuttle_01'], // Giant Scorpion Stinger
  48: ['ingred_kwama_cuttle_01', 'ingred_crab_meat_01'], // Small Scorpion Stinger
  49: ['ingred_netch_leather_01', 'ingred_kresh_fiber_01'], // Mummy Wrappings
  50: ['ingred_hound_meat_01', 'ingred_rat_meat_01'], // Giant's Blood
  51: ['ingred_eyeball', 'ingred_pearl_01'], // Basilisk's Eye
  52: ['ingred_racer_plumes_01'], // Gryphon's Feather
  53: ['ingred_daedras_heart_01'], // Daedra's Heart
  54: ['ingred_willow_anther_01', 'ingred_vampire_dust_01'], // Saint's Hair
  // MiscellaneousIngredients1 & 2 (55..64, 76..77)
  55: ['ingred_bonemeal_01', 'ingred_gravedust_01'], // Holy Relic
  56: ['ingred_bonemeal_01'], // Big Tooth
  57: ['ingred_bonemeal_01'], // Medium Tooth
  58: ['ingred_bonemeal_01'], // Small Tooth
  59: ['ingred_ectoplasm_01', 'ingred_pearl_01'], // Pure Water
  60: ['ingred_ectoplasm_01', 'ingred_scrib_jelly_01'], // Rain Water
  61: ['ingred_hound_meat_01', 'ingred_rat_meat_01'], // Orc's Blood
  62: ['ingred_corprus_weepings_01', 'ingred_resin_01'], // Elixir Vitae
  63: ['ingred_scuttle_01', 'ingred_resin_01'], // Nectar
  64: ['ingred_corprus_weepings_01', 'ingred_void_salts_01'], // Ichor
  // MetalIngredients (65..75)
  65: ['ingred_void_salts_01', 'ingred_scrap_metal_01'], // Mercury
  66: ['ingred_scrap_metal_01'], // Tin
  67: ['ingred_scrap_metal_01'], // Brass
  68: ['ingred_raw_ebony_01', 'ingred_ash_salts_01'], // Lodestone
  69: ['ingred_fire_salts_01', 'ingred_ash_salts_01'], // Sulphur
  70: ['ingred_raw_ebony_01', 'ingred_scrap_metal_01'], // Lead
  71: ['ingred_scrap_metal_01'], // Iron
  72: ['ingred_scrap_metal_01'], // Copper
  73: ['ingred_frost_salts_01', 'ingred_pearl_01'], // Silver
  74: ['gold_001', 'ingred_scrap_metal_01'], // Gold
  75: ['ingred_frost_salts_01', 'ingred_raw_glass_01'], // Platinum
  76: ['ingred_bonemeal_01'], // Ivory
  77: ['ingred_pearl_01'], // Pearl
});

const DRUG_CANDIDATES = Object.freeze({
  78: ['ingred_moon_sugar_01'], // Indulcet
  79: ['potion_skooma_01'], // Sursum
  80: ['ingred_bloat_01', 'ingred_ash_salts_01'], // Quaesto Vil
  81: ['potion_local_liquor_01', 'potion_cyro_brandy_01'], // Aegrotat
});

const CONTAINER_CANDIDATES = Object.freeze({
  82: ['misc_de_pot_glass_peach_01', 'misc_com_bottle_01'], // Glass Jar
  84: ['misc_com_bottle_06', 'misc_com_bottle_01'], // Decanter
  85: ['misc_de_pot_redware_01', 'misc_com_redware_bowl'], // Clay Jar
});

const RING_TIERS = Object.freeze([
  ['common_ring_01', 'common_ring_02', 'common_ring_03', 'common_ring_04', 'common_ring_05'],
  ['expensive_ring_01', 'expensive_ring_02', 'expensive_ring_03'],
  ['extravagant_ring_01', 'extravagant_ring_02'],
  ['exquisite_ring_01'],
]);

const AMULET_TIERS = Object.freeze([
  ['common_amulet_01', 'common_amulet_02', 'common_amulet_03', 'common_amulet_04', 'common_amulet_05'],
  ['expensive_amulet_01', 'expensive_amulet_02', 'expensive_amulet_03'],
  ['extravagant_amulet_01', 'extravagant_amulet_02'],
  ['exquisite_amulet_01'],
]);

const _indexCache = new WeakMap();

function getIndex(cat) {
  const items = Array.isArray(cat?.items) ? cat.items : [];
  let idx = _indexCache.get(items);
  if (idx) return idx;
  const byId = new Map();
  const bookModels = new Map();
  const scrollModels = new Map();
  const potions = [];
  const locks = [];
  const mortars = [];
  for (const r of items) {
    if (!r || !r.id) continue;
    byId.set(r.id, r);
    if (r.kind === 'BOOK' && r.model) {
      if (r.scroll) {
        if (!scrollModels.has(r.model)) scrollModels.set(r.model, r);
      } else if (!bookModels.has(r.model)) {
        bookModels.set(r.model, r);
      }
    } else if (r.kind === 'ALCH') {
      potions.push(r);
    } else if (r.kind === 'LOCK') {
      locks.push(r);
    } else if (r.kind === 'APPA' && r.appaType === 0) {
      mortars.push(r);
    }
  }
  const byIdSort = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  idx = {
    byId,
    books: [...bookModels.values()].sort(byIdSort),
    scrolls: [...scrollModels.values()].sort(byIdSort),
    potions: potions.sort(byIdSort),
    locks: locks.sort(byIdSort),
    mortars: mortars.sort(byIdSort),
  };
  _indexCache.set(items, idx);
  return idx;
}

function recordUsable(rec, { has = null, needIcon = false } = {}) {
  if (!rec) return false;
  if (needIcon) {
    if (!rec.icon) return false;
    return has ? !!correctIconPath(rec.icon, has, { big: false }) : true;
  }
  if (!rec.model) return false;
  return has ? has(`meshes/${rec.model}`) : true;
}

function pickFromMap(map, ids, opts) {
  for (const id of ids) {
    const rec = map.get(id);
    if (recordUsable(rec, opts)) return rec;
  }
  return null;
}

function pickFromList(list, ids, opts) {
  for (const id of ids) {
    const rec = (list ?? []).find((r) => r?.id === id);
    if (recordUsable(rec, opts)) return rec;
  }
  return null;
}

function pickDeterministic(pool, seed, opts) {
  if (!pool?.length) return null;
  const start = Math.abs(seed | 0) % pool.length;
  for (let i = 0; i < pool.length; i++) {
    const rec = pool[(start + i) % pool.length];
    if (recordUsable(rec, opts)) return rec;
  }
  return null;
}

function goldTierKey(item) {
  const n = Number(item?.stackCount ?? 1) || 1;
  if (n <= 1) return 'gold_001';
  if (n <= 5) return 'gold_005';
  if (n <= 15) return 'gold_010';
  if (n <= 50) return 'gold_025';
  return 'gold_100';
}

function soulGemKey(item) {
  const val = Number(item?.value ?? 0) || 0;
  const trapped = Number(item?.trappedSoulType ?? -1);
  if (trapped < 0 && val <= 100) return 'misc_soulgem_petty';
  if (val <= 500) return 'misc_soulgem_lesser';
  if (val <= 2000) return 'misc_soulgem_common';
  if (val <= 8000) return 'misc_soulgem_greater';
  return 'misc_soulgem_grand';
}

function jewelleryTier(item) {
  const val = Number(item?.value ?? 0) || 0;
  if (val >= 1500) return 3;
  if (val >= 500) return 2;
  if (val >= 150) return 1;
  return 0;
}

/**
 * Extra cache-key discriminator for fpArm.itemIcon so distinct books, potions,
 * gold stack sizes, soul gems, and jewellery tiers do not collide in askKey.
 * @param {any} item
 * @returns {string}
 */
export function mwCatalogAskDiscriminator(item) {
  if (!item) return '';
  if (isPotion(item)) return `p:${item.potionRecipeKey ?? item.message ?? 0}`;
  if (item.group === 'Books') return `b:${item.message ?? 0}`;
  if (item.group === 'Currency' || (item.group === 'MiscItems' && item.templateIndex === 276)) {
    return goldTierKey(item);
  }
  if (item.group === 'MiscItems' && item.templateIndex === TEMPLATES.Soul_trap) {
    return soulGemKey(item);
  }
  if (item.group === 'Jewellery') {
    return `j:${jewelleryTier(item)}`;
  }
  return '';
}

/**
 * Resolve a non-equipment Daggerfall item (or regular non-artifact Jewellery)
 * to a Morrowind ESM record from `cat.items`, `cat.lights`, `cat.clothes`, or `cat.weapons`.
 * Returns `null` for unmapped/custom items or artifacts (Stage 1 owns artifacts).
 * @param {any} cat
 * @param {any} item
 * @param {{ has?: ((p: string) => boolean) | null, needIcon?: boolean }} [opts]
 * @returns {any | null}
 */
export function mwCatalogItemRecord(cat, item, { has = null, needIcon = false } = {}) {
  if (!cat || !item) return null;
  if (item.esArtifact || item.artifact === true) return null;

  const opts = { has, needIcon };
  const idx = getIndex(cat);
  const g = item.group;
  const t = item.templateIndex;

  // 1. Potions (UselessItems1 + Glass_Bottle 83)
  if (isPotion(item)) {
    const seed = Number(item.potionRecipeKey ?? item.message ?? 0) | 0;
    const pool = POTION_CANDIDATE_IDS.map((id) => idx.byId.get(id)).filter(Boolean);
    return pickDeterministic(pool, seed, opts) ?? pickDeterministic(idx.potions, seed, opts);
  }

  // 2. Books (Books group, Spellbook 132, Grimoire 585, Spell Tome 587, Holy Tome 271)
  if (
    g === 'Books' ||
    (g === 'MiscItems' && (t === TEMPLATES.Spellbook || t === NECRO_GRIMOIRE_TEMPLATE || t === SPELL_TOME_TEMPLATE)) ||
    (g === 'ReligiousItems' && t === 271)
  ) {
    if (typeof item.mwBookId === 'string' && item.mwBookId) {
      const exact = idx.byId.get(item.mwBookId.toLowerCase());
      if (recordUsable(exact, opts)) return exact;
    }
    const seed = Number(item.message ?? t ?? 0) | 0;
    return pickDeterministic(idx.books, seed, opts);
  }

  // 3. Scrolls, Parchments, Maps, Recipes, Letters, Deeds (real deed templates 99/100/101/285/286; never legacy 0..2 Gems)
  if (
    g === 'Maps' ||
    (g === 'Deeds' && (t === 99 || t === 100 || t === 101 || t === TEMPLATES.House_Deed || t === TEMPLATES.Ship_Deed)) ||
    (g === 'UselessItems2' && t === TEMPLATES.Parchment) ||
    (g === 'MiscItems' &&
      (t === TEMPLATES.Letter_of_credit ||
        t === TEMPLATES.Potion_recipe ||
        t === TEMPLATES.House_Deed ||
        t === TEMPLATES.Ship_Deed ||
        t === TEMPLATES.Map))
  ) {
    return (
      pickFromMap(idx.byId, SCROLL_CANDIDATE_IDS, opts) ??
      pickDeterministic(idx.scrolls, Number(t ?? 0) | 0, opts)
    );
  }

  // 4. Gold Pieces (Currency or MiscItems 276)
  if (g === 'Currency' || (g === 'MiscItems' && t === 276)) {
    return pickFromMap(idx.byId, [goldTierKey(item), 'gold_001'], opts);
  }

  // 5. Soul Trap (MiscItems 274)
  if (g === 'MiscItems' && t === TEMPLATES.Soul_trap) {
    return pickFromMap(idx.byId, [soulGemKey(item), 'misc_soulgem_common', 'misc_soulgem_petty'], opts);
  }

  // 6. Lockpick (584) & Mortar and Pestle (586)
  if (t === LOCKPICK_TEMPLATE) {
    return pickFromMap(idx.byId, ['pick_apprentice_01'], opts) ?? pickDeterministic(idx.locks, 0, opts);
  }
  if (t === MORTAR_PESTLE_TEMPLATE) {
    return pickFromMap(idx.byId, ['apparatus_a_mortar_01'], opts) ?? pickDeterministic(idx.mortars, 0, opts);
  }

  // 7. Light Sources & UselessItems2 (Torch 247, Lantern 248, Candle 253, Holy Candle 269, Oil 252, Bandage 249)
  if ((g === 'UselessItems2' && t === TEMPLATES.Torch) || t === TEMPLATES.Torch) {
    return pickFromList(cat.lights, ['light_com_torch_01', 'torch', 'light_com_torch_02'], opts);
  }
  if (g === 'UselessItems2' && t === TEMPLATES.Lantern) {
    return pickFromList(cat.lights, ['light_com_lantern_01', 'light_com_lantern_02'], opts);
  }
  if ((g === 'UselessItems2' && t === TEMPLATES.Candle) || (g === 'ReligiousItems' && t === TEMPLATES.Holy_candle)) {
    return pickFromList(cat.lights, ['light_com_candle_01', 'light_de_candle_red_01', 'light_com_candle_02'], opts);
  }
  if (g === 'UselessItems2' && t === TEMPLATES.Oil) {
    return pickFromMap(idx.byId, ['misc_com_bottle_01', 'misc_de_pot_glass_peach_01'], opts);
  }
  if (g === 'UselessItems2' && t === TEMPLATES.Bandage) {
    return pickFromMap(idx.byId, ['misc_de_foldedcloth00', 'misc_de_cloth10'], opts);
  }

  // 8. UselessItems1 non-potion containers (Glass Jar 82, Decanter 84, Clay Jar 85)
  if (g === 'UselessItems1' && t in CONTAINER_CANDIDATES) {
    return pickFromMap(idx.byId, CONTAINER_CANDIDATES[t], opts);
  }

  // 9. Gems (0..7, graded 1900..1931, and backwards-compat for legacy Deeds 0..2 Ruby/Emerald/Sapphire)
  if (g === 'Gems' || (g === 'Deeds' && t >= 0 && t <= 2)) {
    const gemIdx = t in GEM_CANDIDATES
      ? t
      : GEM_GRADE_TEMPLATES.includes(t)
        ? GEM_GRADE_TEMPLATES.indexOf(t) % GEM_IDS.length
        : -1;
    if (gemIdx in GEM_CANDIDATES) {
      return pickFromMap(idx.byId, GEM_CANDIDATES[gemIdx], opts);
    }
  }

  // 10. Alchemy Ingredients (8..77)
  if (
    (g === 'PlantIngredients1' ||
      g === 'PlantIngredients2' ||
      g === 'CreatureIngredients1' ||
      g === 'CreatureIngredients2' ||
      g === 'CreatureIngredients3' ||
      g === 'MetalIngredients' ||
      g === 'MiscellaneousIngredients1' ||
      g === 'MiscellaneousIngredients2') &&
    t in INGREDIENT_CANDIDATES
  ) {
    return pickFromMap(idx.byId, INGREDIENT_CANDIDATES[t], opts);
  }

  // 11. Drugs (78..81)
  if (g === 'Drugs' && t in DRUG_CANDIDATES) {
    return pickFromMap(idx.byId, DRUG_CANDIDATES[t], opts);
  }

  // 12. ReligiousItems (Holy Water 262, Statues 265/266, Holy Dagger 270, Symbols/Beads/Talisman/Scarab; Bell 261 stays classic)
  if (g === 'ReligiousItems') {
    if (t === 261) return null;
    if (t === 262) return pickFromMap(idx.byId, ['p_almsivi_intervention_s', 'p_restore_health_s'], opts);
    if (t === 265 || t === 266) return pickFromMap(idx.byId, ['misc_6th_ash_statue_01', 'misc_dwrv_artifact00'], opts);
    if (t === 270) return pickFromList(cat.weapons, ['silver dagger', 'iron dagger'], opts);
    if (t >= 258 && t <= 268) {
      const amuletPool = [
        'common_amulet_01', 'common_amulet_02', 'common_amulet_03', 'common_amulet_04', 'common_amulet_05',
        'expensive_amulet_01', 'expensive_amulet_02', 'expensive_amulet_03',
        'extravagant_amulet_01', 'extravagant_amulet_02',
      ]
        .map((id) => (cat.clothes ?? []).find((c) => c?.id === id))
        .filter(Boolean);
      return pickDeterministic(amuletPool, Number(t ?? 0) | 0, opts);
    }
  }

  // 13. Regular Non-Artifact Jewellery (133..139; leave 140 Wand classic)
  if (g === 'Jewellery' && t >= 133 && t <= 139) {
    const tier = jewelleryTier(item);
    const isAmulet = t === 133 || t === 138 || t === 139;
    const tiers = isAmulet ? AMULET_TIERS : RING_TIERS;
    const mwType = isAmulet ? MW_CLOTHING_TYPE.Amulet : MW_CLOTHING_TYPE.Ring;
    const seed = Number(t ?? 0) | 0;
    for (let d = 0; d < tiers.length; d++) {
      const idxTier = Math.max(0, tier - d);
      const pool = tiers[idxTier].map((id) => (cat.clothes ?? []).find((c) => c?.id === id)).filter(Boolean);
      const hit = pickDeterministic(pool, seed, opts);
      if (hit) return hit;
    }
    const fallback = (cat.clothes ?? []).filter((c) => c && c.type === mwType && !c.enchanted);
    return pickDeterministic(fallback, seed, opts);
  }

  return null;
}
