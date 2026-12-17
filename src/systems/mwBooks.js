// @ts-check
// Stage 4: Runtime Morrowind Library (`feat:mw-books`).
// Lazy byte-offset index over attached Morrowind/Tribunal/Bloodmoon .esm/.esp files,
// save-safe book item minting (`mwBookId` + `mwBookTitle` + classic `message` fallback),
// and on-demand HTML + `bookart/` illustration loading.

import { isEnhanced } from './uiSkin.js';
import { getPref } from './uiPrefs.js';
import { REGION_NAMES } from '../formats/mapsTables.js';
import {
  morrowindDataCount,
  morrowindDataGeneration,
  loadMorrowindBookIndex,
  loadMorrowindFileSlice,
  loadMorrowindArchives,
} from '../scenes/dataSource.js';
import { BOOK_ID_TITLES } from './booksData.js';
import { templateByIndex, setItemFields, mintCondition } from './item/itemTemplates.js';
import { decodeMwText, parseMwBookHtml } from '../formats/morrowind/mwBooksFormat.js';
import { correctBookArtPath, decodeTextureImage } from '../formats/morrowind/mwTexture.js';
import { setMwSkillBookResolver, skillBookCategory, LANGUAGE_SKILL_IDS } from './skillBooksData.js';
import { skillBookPriceOverride } from './skillBookRate.js';
import { isSkillActive } from './skills/skillRegistry.js';

const MW_BOOK_TEMPLATE = 277;
const FALLBACK_CLASSIC_BOOK_IDS = Object.freeze(
  [...BOOK_ID_TITLES.keys()].filter((id) => id !== 112 && id !== 113),
);

export const MW_BOOKS_MODES = Object.freeze(['off', 'morrowind', 'all']);

let _indexGen = -1;
let _indexById = new Map();
let _indexList = [];
let _skillTierById = new Map();
let _warming = null;
let _overrideForTests = false;

function rebuildSkillTiers() {
  const tiers = new Map();
  const bySkill = new Map();
  for (const e of _indexList) {
    if (e && Number.isInteger(e.skill) && e.skill >= 0 && e.skill <= 26) {
      let arr = bySkill.get(e.skill);
      if (!arr) {
        arr = [];
        bySkill.set(e.skill, arr);
      }
      arr.push(e);
    }
  }
  for (const list of bySkill.values()) {
    list.sort((a, b) => ((a.value | 0) - (b.value | 0)) || String(a.id).localeCompare(String(b.id)));
    const n = list.length;
    if (n === 1) {
      const val = list[0].value | 0;
      tiers.set(list[0].id, /** @type {1 | 2 | 3} */ (val >= 300 ? 3 : val >= 225 ? 2 : 1));
    } else if (n === 2) {
      tiers.set(list[0].id, 1);
      tiers.set(list[1].id, 2);
    } else {
      const t1End = Math.max(1, Math.floor(n * 0.4));
      const t2End = Math.max(t1End + 1, Math.floor(n * 0.8));
      for (let i = 0; i < n; i++) {
        tiers.set(list[i].id, /** @type {1 | 2 | 3} */ (i < t1End ? 1 : i < t2End ? 2 : 3));
      }
    }
  }
  _skillTierById = tiers;
}

function syncGeneration() {
  if (_overrideForTests) return;
  const gen = morrowindDataGeneration();
  if (_indexGen !== -1 && _indexGen !== gen) {
    _indexById = new Map();
    _indexList = [];
    _skillTierById = new Map();
    _warming = null;
  }
  _indexGen = gen;
}

export function setMwBookIndexForTests(entries) {
  _overrideForTests = true;
  _indexGen = morrowindDataGeneration();
  _indexById = new Map();
  for (const e of entries ?? []) {
    if (e?.id) _indexById.set(String(e.id).toLowerCase(), e);
  }
  _indexList = [..._indexById.values()];
  rebuildSkillTiers();
}

export function _resetMwBooksForTests() {
  _overrideForTests = false;
  _indexGen = -1;
  _indexById = new Map();
  _indexList = [];
  _skillTierById = new Map();
  _warming = null;
}

export function mwBooksMode() {
  if (!isEnhanced() || (!_overrideForTests && morrowindDataCount() <= 0)) return 'off';
  const raw = getPref('mwBooks');
  if (raw === 'off' || raw === 'morrowind' || raw === 'all') return raw;
  return 'all';
}

export function isMorrowindRegion(regionIndex) {
  return Number.isInteger(regionIndex) && REGION_NAMES[regionIndex] === 'Morrowind';
}

export function mwBooksActiveInRegion(regionIndex = null) {
  const mode = mwBooksMode();
  if (mode === 'off') return false;
  if (mode === 'all') return true;
  return isMorrowindRegion(regionIndex);
}

export async function warmMwBookIndex() {
  if (_overrideForTests) return _indexList;
  syncGeneration();
  if (morrowindDataCount() <= 0) return [];
  const gen = morrowindDataGeneration();
  if (_indexList.length && _indexGen === gen) return _indexList;
  if (_warming && _warming.gen === gen) return _warming.promise;

  const promise = (async () => {
    try {
      const list = await loadMorrowindBookIndex();
      if (morrowindDataGeneration() !== gen) return [];
      const map = new Map();
      for (const e of list ?? []) {
        if (e?.id) map.set(e.id, e);
      }
      _indexGen = gen;
      _indexById = map;
      _indexList = [...map.values()];
      rebuildSkillTiers();
      return _indexList;
    } catch {
      return [];
    } finally {
      if (_warming?.gen === gen) _warming = null;
    }
  })();
  _warming = { gen, promise };
  return promise;
}

export function mwBookCount() {
  syncGeneration();
  return _indexList.length;
}

export function mwBookList() {
  syncGeneration();
  return _indexList;
}

export function mwBookMeta(id) {
  syncGeneration();
  if (!id) return null;
  return _indexById.get(String(id).toLowerCase()) ?? null;
}

export function mwBookTitle(id) {
  return mwBookMeta(id)?.title ?? null;
}

export function pickRandomMwBookId(rolls = Math.random) {
  syncGeneration();
  if (!_indexList.length) return null;
  const idx = Math.floor(rolls() * _indexList.length) % _indexList.length;
  return _indexList[idx]?.id ?? null;
}

function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

/**
 * Map Morrowind's 27 skill indices (0..26) to Daggerfall / CSF skill IDs with dynamic CSF fallbacks.
 * @param {number} mwSkillIdx
 * @param {string} [mwBookId]
 * @returns {number | string | null}
 */
export function mwSkillToDffSkill(mwSkillIdx, mwBookId = '') {
  switch (mwSkillIdx) {
    case 0: return 20; // Block -> Dodging
    case 1: return 34; // Armorer -> CriticalStrike
    case 2: return isSkillActive('dff:medium_armor') ? 'dff:medium_armor' : 20; // MediumArmor
    case 3: return isSkillActive('dff:heavy_armor') ? 'dff:heavy_armor' : 34; // HeavyArmor
    case 4: return 32; // BluntWeapon
    case 5: return 29; // LongBlade
    case 6: return 31; // Axe
    case 7: return 29; // Spear -> LongBlade
    case 8: return 21; // Athletics -> Running
    case 9: return 26; // Enchant -> Thaumaturgy
    case 10: return 22; // Destruction
    case 11: return 25; // Alteration
    case 12: return 24; // Illusion
    case 13: return isSkillActive('dff:conjuration') ? 'dff:conjuration' : 26; // Conjuration
    case 14: return 27; // Mysticism
    case 15: return 23; // Restoration
    case 16: return isSkillActive('dff:alchemy') ? 'dff:alchemy' : 0; // Alchemy -> dff:alchemy / Medical
    case 17: return 20; // Unarmored -> Dodging
    case 18: return 13; // Security -> Lockpicking
    case 19: return 16; // Sneak -> Stealth
    case 20: return 3; // Acrobatics -> Jumping
    case 21: return isSkillActive('dff:light_armor') ? 'dff:light_armor' : 20; // LightArmor
    case 22: return 28; // ShortBlade
    case 23: return 33; // Marksman -> Archery
    case 24: return 14; // Mercantile
    case 25: return (hashString(String(mwBookId)) & 1) === 0 ? 1 : 2; // Speechcraft -> Etiquette / Streetwise
    case 26: return 30; // HandToHand
    default: return null;
  }
}

/**
 * Resolve DFF Skill Books metadata for a Morrowind book ID (`rawId`, without `mw:` prefix).
 * @param {string} rawId
 */
export function resolveMwSkillBookMeta(rawId) {
  const meta = mwBookMeta(rawId);
  if (!meta || !Number.isInteger(meta.skill) || meta.skill < 0 || meta.skill > 26) return null;
  const skillId = mwSkillToDffSkill(meta.skill, meta.id);
  if (skillId == null) return null;
  const tier = _skillTierById.get(meta.id) ?? 1;
  return Object.freeze({
    bookId: `mw:${meta.id}`,
    skillId,
    tier,
    isLanguage: typeof skillId === 'number' && LANGUAGE_SKILL_IDS.has(skillId),
    category: skillBookCategory(skillId),
    isMwBook: true,
  });
}

setMwSkillBookResolver(resolveMwSkillBookMeta);

export function mwSkillBookList() {
  syncGeneration();
  return _indexList.filter((e) => e && Number.isInteger(e.skill) && e.skill >= 0 && e.skill <= 26);
}

/**
 * Create a save-safe Books item backed by a Morrowind book (`mwBookId` + `mwBookTitle`),
 * carrying a deterministic classic `message` ID fallback if Morrowind files are later removed.
 * @param {string} mwBookId
 * @param {() => number} [rolls]
 */
export function createMwBookItem(mwBookId, rolls = Math.random) {
  const meta = mwBookMeta(mwBookId);
  if (!meta) return null;
  const t = templateByIndex(MW_BOOK_TEMPLATE);
  const variant = Math.floor(rolls() * (t?.variants ?? 0));
  const fallbackClassicId = FALLBACK_CLASSIC_BOOK_IDS[hashString(meta.id) % FALLBACK_CLASSIC_BOOK_IDS.length] ?? 0;
  const baseValue = Math.max(150, Math.min(2500, (meta.value | 0) || 300));
  const value = skillBookPriceOverride(`mw:${meta.id}`, baseValue);
  return mintCondition(
    setItemFields({
      group: 'Books',
      templateIndex: MW_BOOK_TEMPLATE,
      variant,
      name: t?.name,
      message: fallbackClassicId,
      value,
      mwBookId: meta.id,
      mwBookTitle: meta.title,
    }),
  );
}

function rgbaToBitmap(rgba, width, height) {
  if (!rgba || !(width > 0) || !(height > 0)) return null;
  if (typeof document !== 'undefined') {
    const cv = document.createElement('canvas');
    cv.width = width;
    cv.height = height;
    const ctx = cv.getContext('2d');
    if (ctx) {
      const clamped = rgba instanceof Uint8ClampedArray
        ? rgba
        : new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.byteLength);
      ctx.putImageData(new ImageData(clamped, width, height), 0, 0);
      return cv;
    }
  }
  return { width, height, data: rgba };
}

/**
 * Lazily read and parse a Morrowind book's TEXT subrecord and decode any inline `bookart/` images.
 * @param {string} mwBookId
 * @param {{ readSlice?: ((meta: any) => Promise<Uint8Array|null>) | null, archives?: any[] | null }} [opts]
 */
export async function openMwBook(mwBookId, { readSlice = null, archives = null } = {}) {
  if (!mwBookId) return null;
  let meta = mwBookMeta(mwBookId);
  if (!meta && !_overrideForTests) {
    await warmMwBookIndex();
    meta = mwBookMeta(mwBookId);
  }
  if (!meta) return null;

  const bytes = readSlice
    ? await readSlice(meta)
    : await loadMorrowindFileSlice(meta.file, meta.offset, meta.len);
  if (!bytes || !bytes.length) return null;

  const html = decodeMwText(bytes);
  const parsed = parseMwBookHtml(html, { title: meta.title });

  if (parsed.images.length) {
    try {
      const arcs = archives ?? await loadMorrowindArchives();
      if (arcs?.length) {
        const has = (p) => arcs.some((a) => a.has(p));
        const resolved = new Map();
        const paths = [];
        for (const rawSrc of parsed.images) {
          const p = correctBookArtPath(rawSrc, has);
          if (p) {
            resolved.set(rawSrc, p);
            paths.push(p);
          }
        }
        if (paths.length) {
          const { loadFromArchives } = await import('../combat/fpArm.js');
          await loadFromArchives(arcs, paths);
          const bitmaps = new Map();
          for (const [rawSrc, path] of resolved.entries()) {
            const arc = arcs.find((a) => a.has(path));
            if (!arc) continue;
            try {
              const rawBytes = arc.get(path);
              if (!rawBytes) continue;
              const dec = decodeTextureImage(path, rawBytes.slice(), { levels: 1 });
              const m0 = dec?.mips?.[0];
              const bmp = m0 ? rgbaToBitmap(m0.rgba, m0.width, m0.height) : null;
              if (bmp) bitmaps.set(rawSrc, { bitmap: bmp, width: m0.width, height: m0.height });
            } catch {
              /* ignore undecodable illustration */
            }
          }
          for (const row of parsed.lines) {
            if (row.image?.src && bitmaps.has(row.image.src)) {
              const b = bitmaps.get(row.image.src);
              row.image.bitmap = b.bitmap;
              if (!row.image.width) row.image.width = b.width;
              if (!row.image.height) row.image.height = b.height;
            }
          }
        }
      }
    } catch {
      /* illustrations optional; book text still opens */
    }
  }

  return {
    title: meta.title,
    author: '',
    mwBookId: meta.id,
    _bookId: `mw:${meta.id}`,
    lines: parsed.lines,
    isMwBook: true,
  };
}
