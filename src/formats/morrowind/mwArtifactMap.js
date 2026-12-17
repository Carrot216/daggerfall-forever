// @ts-check
// Unique Morrowind/Tribunal/Bloodmoon 3D models & icons for iconic Elder Scrolls artifacts
// (both vanilla MAGIC.DEF artifacts and Daggerfall Forever's Elder Scrolls Relics).
// Pure data & lookup module with zero reverse dependencies on systems/ or ui/.

/**
 * Canonical DFU `artifactSubType` (0..22) -> Morrowind ESM record IDs.
 * @type {Readonly<Record<number, { kind: 'weapon' | 'armor' | 'clothing', ids: readonly string[] }>>}
 */
export const MW_VANILLA_ARTIFACT_MAP = Object.freeze({
  0: Object.freeze({ kind: 'armor', ids: Object.freeze(['daedric_helm_clavicusvile']) }), // Masque of Clavicus Vile
  1: Object.freeze({ kind: 'weapon', ids: Object.freeze(["mehrunes'_razor_unique", 'ebony_dagger_mehrunes']) }), // Mehrunes' Razor
  2: Object.freeze({ kind: 'weapon', ids: Object.freeze(['mace of molag bal_unique']) }), // Mace of Molag Bal
  3: Object.freeze({ kind: 'clothing', ids: Object.freeze(['bm_ring_hircine', 'ring_marara_unique', 'exquisite_ring_01']) }), // Hircine's Ring
  10: Object.freeze({ kind: 'weapon', ids: Object.freeze(['dwarven_hammer_volendrung']) }), // Volendrung
  11: Object.freeze({ kind: 'clothing', ids: Object.freeze(['ring_warlock_unique']) }), // Warlock's Ring
  12: Object.freeze({ kind: 'weapon', ids: Object.freeze(['ebony_bow_auriel']) }), // Auriel's Bow
  13: Object.freeze({ kind: 'clothing', ids: Object.freeze(['necromancers_amulet_uniq']) }), // Necromancer's Amulet
  14: Object.freeze({ kind: 'weapon', ids: Object.freeze(['claymore_chrysamere_unique']) }), // Chrysamere
  15: Object.freeze({ kind: 'armor', ids: Object.freeze(['lords_cuirass_unique', 'lords_cuirass_unique_x']) }), // Lord's Mail
  16: Object.freeze({ kind: 'weapon', ids: Object.freeze(['staff_magnus_unique']) }), // Staff of Magnus
  17: Object.freeze({ kind: 'clothing', ids: Object.freeze(['ring_khajiit_unique']) }), // Ring of Khajiit
  18: Object.freeze({ kind: 'armor', ids: Object.freeze(['ebon_plate_cuirass_unique']) }), // Ebony Mail
  19: Object.freeze({ kind: 'armor', ids: Object.freeze(['ebony_shield_auriel']) }), // Auriel's Shield
  20: Object.freeze({ kind: 'armor', ids: Object.freeze(['spell_breaker_unique']) }), // Spell Breaker
});

/**
 * Elder Scrolls Relics (`item.esArtifact`) -> Morrowind/Tribunal/Bloodmoon ESM record IDs.
 * @type {Readonly<Record<string, { kind: 'weapon' | 'armor' | 'clothing', ids?: readonly string[], pairs?: readonly (readonly string[])[] }>>}
 */
export const MW_ES_RELIC_MAP = Object.freeze({
  'goldbrand': Object.freeze({ kind: 'weapon', ids: Object.freeze(['katana_goldbrand_unique']) }),
  'umbra': Object.freeze({ kind: 'weapon', ids: Object.freeze(['longsword_umbra_unique']) }),
  'ice-blade-of-the-monarch': Object.freeze({ kind: 'weapon', ids: Object.freeze(['claymore_iceblade_unique']) }),
  'bow-of-shadows': Object.freeze({ kind: 'weapon', ids: Object.freeze(['longbow_shadows_unique']) }),
  'staff-of-hasedoki': Object.freeze({ kind: 'weapon', ids: Object.freeze(['staff_hasedoki_unique']) }),
  'scourge': Object.freeze({ kind: 'weapon', ids: Object.freeze(['daedric_scourge_unique']) }),
  'fang-of-haynekhtnamet': Object.freeze({ kind: 'weapon', ids: Object.freeze(['dagger_fang_unique']) }),
  'skull-crusher': Object.freeze({ kind: 'weapon', ids: Object.freeze(['warhammer_crusher_unique']) }),
  'daedric-crescent': Object.freeze({ kind: 'weapon', ids: Object.freeze(['daedric_crescent_unique']) }),
  'magebane': Object.freeze({ kind: 'weapon', ids: Object.freeze(['glass claymore_magebane']) }),
  'dagger-of-symmachus': Object.freeze({ kind: 'weapon', ids: Object.freeze(['glass dagger_symmachus_unique']) }), // Tribunal
  'cleaver-of-st-felms': Object.freeze({ kind: 'weapon', ids: Object.freeze(['cleaverstfelms']) }),
  'spear-of-bitter-mercy': Object.freeze({ kind: 'weapon', ids: Object.freeze(['spear_mercy_unique']) }),
  'stendarrs-hammer': Object.freeze({ kind: 'weapon', ids: Object.freeze(['stendar_hammer_unique', 'stendar_hammer_unique_x']) }), // Tribunal
  'eleidons-ward': Object.freeze({ kind: 'armor', ids: Object.freeze(['towershield_eleidon_unique']) }),
  'dragonbone-cuirass': Object.freeze({ kind: 'armor', ids: Object.freeze(['dragonbone_cuirass_unique']) }),
  'saviors-hide': Object.freeze({ kind: 'armor', ids: Object.freeze(['cuirass_savior_unique']) }),
  'boots-of-blinding-speed': Object.freeze({ kind: 'armor', ids: Object.freeze(['boots of blinding speed[unique]', 'boots of blinding speed_x']) }),
  'helm-of-oreyn-bearclaw': Object.freeze({ kind: 'armor', ids: Object.freeze(['helm_bearclaw_unique']) }),
  'fists-of-randagulf': Object.freeze({
    kind: 'armor',
    pairs: Object.freeze([
      Object.freeze(['gauntlet_fists_l_unique']),
      Object.freeze(['gauntlet_fists_r_unique']),
    ]),
  }),
  'boots-of-the-apostle': Object.freeze({ kind: 'armor', ids: Object.freeze(['boots_apostle_unique']) }),
  'bloodworm-helm': Object.freeze({ kind: 'armor', ids: Object.freeze(['bloodworm_helm_unique']) }),
  'mantle-of-woe': Object.freeze({ kind: 'clothing', ids: Object.freeze(['mantle of woe']) }), // Bloodmoon
  'ring-of-phynaster': Object.freeze({ kind: 'clothing', ids: Object.freeze(['ring_phynaster_unique']) }),
  'mentors-ring': Object.freeze({ kind: 'clothing', ids: Object.freeze(['ring_mentor_unique']) }),
  'denstagmers-ring': Object.freeze({ kind: 'clothing', ids: Object.freeze(['ring_denstagmer_unique']) }),
  'vampiric-ring': Object.freeze({ kind: 'clothing', ids: Object.freeze(['ring_vampiric_unique']) }),
  'amulet-of-shadows': Object.freeze({ kind: 'clothing', ids: Object.freeze(['amulet of shadows']) }),
  'barilzars-mazed-band': Object.freeze({ kind: 'clothing', ids: Object.freeze(['mazed_band_end', 'mazed_band']) }), // Tribunal
});

const normArtifactName = (s) =>
  String(s ?? '')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/^the\s+/, '');

const VANILLA_NAME_TO_SUBTYPE = Object.freeze({
  'masque of clavicus': 0,
  'masque of clavicus vile': 0,
  'mehrunes razor': 1,
  'mace of molag bal': 2,
  'hircine ring': 3,
  'hircines ring': 3,
  'volendrung': 10,
  'warlocks ring': 11,
  'auriels bow': 12,
  'necromancers amulet': 13,
  'chrysamere': 14,
  'lords mail': 15,
  'staff of magnus': 16,
  'ring of khajiit': 17,
  'ring of khajiiti': 17,
  'ebony mail': 18,
  'auriels shield': 19,
  'spell breaker': 20,
});

function vanillaSubTypeOf(item) {
  if (!item || item.artifact !== true) return -1;
  if (Number.isInteger(item.artifactSubType) && item.artifactSubType >= 0 && item.artifactSubType <= 22) {
    return item.artifactSubType;
  }
  const bitfield = item.artifactIndexBitfield | 0;
  if ((bitfield & 1) === 1) {
    const idx = bitfield >> 1;
    if (idx >= 0 && idx <= 22) return idx;
  }
  for (const list of [item.legacyMagic, item.enchantments]) {
    if (!Array.isArray(list)) continue;
    for (const m of list) {
      const param = m && (Number.isInteger(m.param) ? m.param : m.enchantParam);
      if (m && m.type === 26 && Number.isInteger(param) && param >= 0 && param <= 22) {
        return param;
      }
    }
  }
  const byName = VANILLA_NAME_TO_SUBTYPE[normArtifactName(item.shortName ?? item.name)];
  return byName !== undefined ? byName : -1;
}

/**
 * Canonical Morrowind artifact mapping key for an item (`'es:<id>'` or `'df:<subType>'`), or `null`.
 * @param {any} item
 * @returns {string|null}
 */
export function mwArtifactKeyOf(item) {
  if (!item || typeof item !== 'object') return null;
  if (typeof item.esArtifact === 'string' && Object.hasOwn(MW_ES_RELIC_MAP, item.esArtifact)) {
    return `es:${item.esArtifact}`;
  }
  const subType = vanillaSubTypeOf(item);
  if (subType >= 0 && Object.hasOwn(MW_VANILLA_ARTIFACT_MAP, subType)) {
    return `df:${subType}`;
  }
  return null;
}

/**
 * Resolve the artifact mapping entry from either an item object or an artifact key string.
 * @param {any} itemOrKey
 * @returns {{ kind: 'weapon' | 'armor' | 'clothing', ids?: readonly string[], pairs?: readonly (readonly string[])[] } | null}
 */
export function mwArtifactEntry(itemOrKey) {
  const key = typeof itemOrKey === 'string' ? itemOrKey : mwArtifactKeyOf(itemOrKey);
  if (!key) return null;
  if (key.startsWith('es:')) return MW_ES_RELIC_MAP[key.slice(3)] ?? null;
  if (key.startsWith('df:')) return MW_VANILLA_ARTIFACT_MAP[Number(key.slice(3))] ?? null;
  return null;
}

function findRecordByIds(records, ids, has = null) {
  if (!Array.isArray(records) || !Array.isArray(ids) || !ids.length) return null;
  const byId = new Map();
  for (const r of records) {
    const id = String(r?.id ?? '').toLowerCase();
    if (id) byId.set(id, r);
  }
  for (const rawId of ids) {
    const rec = byId.get(String(rawId).toLowerCase());
    if (!rec || !rec.model) continue;
    if (typeof has === 'function' && !has(`meshes/${rec.model}`)) continue;
    return rec;
  }
  return null;
}

/**
 * Resolve a unique Morrowind WEAP record (including enchanted records) for an artifact.
 * @param {any} itemOrKey
 * @param {any[]} allWeapons
 * @param {{ has?: ((path: string) => boolean) | null }} [opts]
 * @returns {any|null}
 */
export function pickArtifactWeaponRecord(itemOrKey, allWeapons, { has = null } = {}) {
  const entry = mwArtifactEntry(itemOrKey);
  if (!entry || entry.kind !== 'weapon' || !entry.ids) return null;
  return findRecordByIds(allWeapons, entry.ids, has);
}

/**
 * Resolve unique Morrowind ARMO record(s) (including paired L/R gauntlets) for an artifact.
 * @param {any} itemOrKey
 * @param {any[]} allArmors
 * @param {{ has?: ((path: string) => boolean) | null }} [opts]
 * @returns {{ records: any[], matched: boolean }}
 */
export function pickArtifactArmorRecords(itemOrKey, allArmors, { has = null } = {}) {
  const entry = mwArtifactEntry(itemOrKey);
  if (!entry || entry.kind !== 'armor') return { records: [], matched: false };
  if (entry.pairs) {
    const records = [];
    for (const sideIds of entry.pairs) {
      const rec = findRecordByIds(allArmors, sideIds, has);
      if (rec) records.push(rec);
    }
    return { records, matched: records.length > 0 };
  }
  const rec = entry.ids ? findRecordByIds(allArmors, entry.ids, has) : null;
  return { records: rec ? [rec] : [], matched: !!rec };
}

/**
 * Resolve a unique Morrowind CLOT record for an artifact garment/robe.
 * @param {any} itemOrKey
 * @param {any[]} allClothes
 * @param {{ has?: ((path: string) => boolean) | null }} [opts]
 * @returns {any|null}
 */
export function pickArtifactClothingRecord(itemOrKey, allClothes, { has = null } = {}) {
  const entry = mwArtifactEntry(itemOrKey);
  if (!entry || entry.kind !== 'clothing' || !entry.ids) return null;
  return findRecordByIds(allClothes, entry.ids, has);
}
