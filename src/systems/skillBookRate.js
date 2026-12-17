// @ts-check
// SKILL-BOOKS: Leaf helpers shared by skills.js, advancement.js, books.js, and skillBooks.js.
// Kept separate from skillBooks.js so skills.js and advancement.js stay cycle-free.

import { getPref } from './uiPrefs.js';
import {
  SKILL_BOOK_TIERS,
  canonicalBookId,
  skillBookMeta,
  skillManualPrice,
} from './skillBooksData.js';

export const SKILL_BOOKS_PREF = 'dffSkillBooks';
export const SKILL_BOOK_HINTS_PREF = 'dffSkillBookHints';
export const MAX_SKILL_BOOK_RATE_COUNT = 5;

const VALID_MODES = new Set(['off', 'balanced', 'passive', 'classic']);

/** Current Skill Books mode ('off' | 'balanced' | 'passive' | 'classic'). */
export function skillBooksMode() {
  const v = getPref(SKILL_BOOKS_PREF);
  return typeof v === 'string' && VALID_MODES.has(v) ? v : 'balanced';
}

export const skillBooksEnabled = () => skillBooksMode() !== 'off';
export const skillBookHintsShown = () => getPref(SKILL_BOOK_HINTS_PREF) !== 'hide';

/** Ensure canonical save-safe Skill Books fields exist on entity. */
export function ensureSkillBookState(entity) {
  if (!entity || typeof entity !== 'object') return;
  if (!Array.isArray(entity.booksStudied)) {
    entity.booksStudied = [];
  } else {
    const clean = [];
    const seen = new Set();
    for (const raw of entity.booksStudied) {
      const id = canonicalBookId(raw);
      if (id != null && !seen.has(id)) {
        seen.add(id);
        clean.push(id);
      }
    }
    entity.booksStudied = clean;
  }
  if (!entity.pendingBookInsight || typeof entity.pendingBookInsight !== 'object' || Array.isArray(entity.pendingBookInsight)) {
    entity.pendingBookInsight = {};
  } else {
    const cleanMap = {};
    for (const [k, v] of Object.entries(entity.pendingBookInsight)) {
      const n = Number(v);
      if (Number.isFinite(n) && n > 0) cleanMap[k] = Math.trunc(n);
    }
    entity.pendingBookInsight = cleanMap;
  }
}

/** Count how many unique skill books the character has studied for `skillId`. */
export function studiedCountForSkill(entity, skillId) {
  const list = entity?.booksStudied;
  if (!Array.isArray(list) || !list.length) return 0;
  let count = 0;
  for (const raw of list) {
    const meta = skillBookMeta(raw);
    if (meta && meta.skillId === skillId) count++;
  }
  return count;
}

/**
 * Permanent passive learning-rate multiplier for `tallySkill`:
 * - Returns 1 immediately if no books studied or mode is 'off' / 'classic'.
 * - Below 100: +5% per studied book (+8% in 'passive' mode; +15% for Language skills).
 * - Above 100 (Master Skills): +2% per studied book (+3% in 'passive' mode; +5% for Language skills).
 */
export function bookSkillRateBonus(entity, skillId, overcap = false) {
  const list = entity?.booksStudied;
  if (!Array.isArray(list) || !list.length) return 1;
  const mode = skillBooksMode();
  if (mode === 'off' || mode === 'classic') return 1;
  let count = 0;
  let isLanguage = false;
  for (const raw of list) {
    const meta = skillBookMeta(raw);
    if (meta && meta.skillId === skillId) {
      count++;
      if (meta.isLanguage) isLanguage = true;
    }
  }
  if (!count) return 1;
  const perBook = overcap
    ? (isLanguage ? 0.05 : mode === 'passive' ? 0.03 : 0.02)
    : (isLanguage ? 0.15 : mode === 'passive' ? 0.08 : 0.05);
  const effectiveCount = Math.min(MAX_SKILL_BOOK_RATE_COUNT, count);
  return 1 + effectiveCount * perBook;
}

/**
 * Called by advancement.js immediately after a skill rises and resets its `uses` counter to 0.
 * Moves any buffered overflow insight uses into `entity.skillUses` / `entity.customSkills[id].uses`.
 */
export function drainPendingBookInsight(entity, skillId, clampMax = 20000) {
  const map = entity?.pendingBookInsight;
  if (!map || typeof map !== 'object') return 0;
  const key = String(skillId);
  const banked = Number(map[key] ?? 0);
  if (!(banked > 0)) return 0;
  delete map[key];
  const amount = Math.min(clampMax, Math.trunc(banked));
  if (typeof skillId === 'string') {
    const entry = entity.customSkills?.[skillId];
    if (entry && typeof entry === 'object') {
      entry.uses = Math.min(clampMax, (entry.uses ?? 0) + amount);
      return amount;
    }
    return 0;
  }
  if (Array.isArray(entity.skillUses) && skillId >= 0 && skillId < entity.skillUses.length) {
    entity.skillUses[skillId] = Math.min(clampMax, (entity.skillUses[skillId] ?? 0) + amount);
    return amount;
  }
  return 0;
}

/**
 * Price override for Tier II / Tier III skill books when Skill Books is enabled.
 * Keeps BookFile.load's classic price law untouched.
 */
export function skillBookPriceOverride(bookId, basePrice) {
  const id = canonicalBookId(bookId);
  if (id == null) return basePrice;
  const manual = skillManualPrice(id);
  if (!skillBooksEnabled()) return manual ?? basePrice;
  const meta = skillBookMeta(id);
  if (!meta) return manual ?? basePrice;
  const tierDef = SKILL_BOOK_TIERS[meta.tier];
  if (!tierDef) return manual ?? basePrice;
  const floor = tierDef.priceMin;
  const raw = manual ?? basePrice ?? floor;
  return Math.max(floor, raw);
}
