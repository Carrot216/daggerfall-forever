// @ts-check
// SKILL-BOOKS: Core Scholarly Study mechanics, host bridge, bookshelf/shop/loot
// integration, and UI model helpers for all 35 classic + 5 built-in CSF skills.

import {
  SKILL_BOOK_TIERS,
  SKILL_BOOK_BY_ID,
  SKILL_BOOK_SERIES,
  canonicalBookId,
  skillBookMeta,
  skillBooksForSkill,
  skillBookIdsByTier,
  completedLoreSeriesCount,
} from './skillBooksData.js';
import {
  SKILL_BOOKS_PREF,
  SKILL_BOOK_HINTS_PREF,
  MAX_SKILL_BOOK_RATE_COUNT,
  skillBooksMode,
  skillBooksEnabled,
  skillBookHintsShown,
  ensureSkillBookState,
  studiedCountForSkill,
  bookSkillRateBonus,
  drainPendingBookInsight,
  skillBookPriceOverride,
} from './skillBookRate.js';
import { mwBooksMode } from './mwBooks.js';
import {
  permanentSkillValue,
  displaySkillName,
  setSkillRecentlyIncreased,
  ensureCustomSkillEntry,
  levelUpSkillSum,
  isSkillActive,
} from './skills.js';
import {
  skillUsesForAdvancement,
  skillAdvancementMultiplier,
  raisePriceLevel,
  skillAdvanceProgress,
  checkForLevelUp,
} from './advancement.js';
import { usesVirtueLeveling, addSkillProgress, levelingSettings, checkForVirtueLevelUp } from './oblivionLeveling.js';
import { liveStat, maxFatigue } from './statMods.js';
import { recordBookRead } from './apotheosis/apotheosisCore.js';
import { recordSkillAdvance, recordGameLog } from './gameLog.js';
import { playerEntity, surfacePlayer } from '../characters/playerEntity.js';
import { BUILDING_TYPES } from '../world/buildingNames.js';
import { createBook, bookTitle } from './books.js';
import { registerEnemyLootExtra, registerTabledLootHandler } from './loot/loot.js';
import { registerContainerLootHandler } from './containerLoot.js';
import { regionRiskTierOf } from './regionRisk.js';
import { t } from './textManager.js';

export {
  SKILL_BOOKS_PREF,
  SKILL_BOOK_HINTS_PREF,
  skillBooksMode,
  skillBooksEnabled,
  skillBookHintsShown,
  ensureSkillBookState,
  studiedCountForSkill,
  bookSkillRateBonus,
  drainPendingBookInsight,
  skillBookPriceOverride,
};

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

const PLACE_MODS = Object.freeze({
  home: Object.freeze({ insight: 1.15, fatigue: 0.50 }),
  library: Object.freeze({ insight: 1.10, fatigue: 0.75 }),
  guild: Object.freeze({ insight: 1.10, fatigue: 0.75 }),
  temple: Object.freeze({ insight: 1.10, fatigue: 0.75 }),
  tavern: Object.freeze({ insight: 1.00, fatigue: 1.00 }),
  camp: Object.freeze({ insight: 1.00, fatigue: 1.00 }),
  dungeon: Object.freeze({ insight: 0.85, fatigue: 1.00 }),
  wild: Object.freeze({ insight: 0.85, fatigue: 1.00 }),
  exterior: Object.freeze({ insight: 0.85, fatigue: 1.00 }),
});

/** Module-level host bridge (avoids altering makeOpenBookHook signatures). */
let _host = null;
export function setSkillBookHost(deps) {
  _host = deps && typeof deps === 'object' ? deps : null;
  registerSkillBookLoot();
}
export const getSkillBookHost = () => _host;

export function isBookStudied(entity, bookId) {
  const id = canonicalBookId(bookId);
  if (id == null || !Array.isArray(entity?.booksStudied)) return false;
  return entity.booksStudied.includes(id);
}

export function isBookOpened(entity, bookId) {
  const id = canonicalBookId(bookId);
  if (id == null || !Array.isArray(entity?.booksRead)) return false;
  return entity.booksRead.includes(id);
}

export function hasActivePoison(entity) {
  return Array.isArray(entity?.activeEffects) && entity.activeEffects.some((e) => e?.kind === 'poison' && e?.state === 'active' && !e?.ended);
}

export function studyIntMod(entity) {
  const intel = liveStat(entity, 'intelligence');
  return clamp(0.65 + ((intel - 20) / 80) * 0.65, 0.65, 1.30);
}

export function studyPlaceMod(placeKind = 'exterior') {
  return PLACE_MODS[placeKind] ?? PLACE_MODS.exterior;
}

export function studyFatigueCost(entity, tier, placeKind = 'exterior') {
  const tierDef = SKILL_BOOK_TIERS[tier] ?? SKILL_BOOK_TIERS[1];
  const place = studyPlaceMod(placeKind);
  const seriesDiscount = Math.min(0.30, completedLoreSeriesCount(entity) * 0.10);
  const maxF = Math.max(100, maxFatigue(entity) || 100);
  return Math.max(1, Math.round(maxF * tierDef.fatigueFrac * place.fatigue * (1 - seriesDiscount)));
}

function resolvePlaceKind(ctx) {
  if (typeof ctx?.placeKind === 'function') return ctx.placeKind() || 'exterior';
  if (typeof ctx?.placeKind === 'string') return ctx.placeKind;
  if (typeof _host?.placeKind === 'function') return _host.placeKind() || 'exterior';
  if (typeof _host?.placeKind === 'string') return _host.placeKind;
  return 'exterior';
}

function resolveEnemiesNearby(ctx) {
  if (typeof ctx?.enemiesNearby === 'function') return !!ctx.enemiesNearby();
  if (ctx?.enemiesNearby != null) return !!ctx.enemiesNearby;
  if (typeof _host?.enemiesNearby === 'function') return !!_host.enemiesNearby();
  return false;
}

/**
 * Full preview & validation for studying `bookId`.
 * @returns {any}
 */
export function studyBookPreview(entity, bookId, ctx = {}) {
  const id = canonicalBookId(bookId);
  const meta = id != null ? skillBookMeta(id) : null;
  if (!meta) return { ok: false, reason: 'notSkillBook', reasonText: '' };

  const mode = skillBooksMode();
  if (mode === 'off') {
    return { ok: false, reason: 'disabled', reasonText: t('skillbooks.err.disabled', 'Skill Books are disabled in settings.') };
  }
  if (typeof meta.skillId === 'string' && !isSkillActive(meta.skillId)) {
    return { ok: false, reason: 'inactiveSkill', reasonText: t('skillbooks.err.inactive', 'This skill is currently disabled.') };
  }

  const tierDef = SKILL_BOOK_TIERS[meta.tier];
  const skillId = meta.skillId;
  const sName = displaySkillName(skillId);
  const curSkill = permanentSkillValue(entity, skillId);
  const tierCap = meta.isLanguage ? tierDef.langCap : tierDef.cap;
  const intel = liveStat(entity, 'intelligence');
  const placeKind = resolvePlaceKind(ctx);
  const placeMod = studyPlaceMod(placeKind);
  const intMod = studyIntMod(entity);
  const fatigueCost = studyFatigueCost(entity, meta.tier, placeKind);
  const curRatePct = Math.round((bookSkillRateBonus(entity, skillId, false) - 1) * 100);
  const atRateCap = studiedCountForSkill(entity, skillId) >= MAX_SKILL_BOOK_RATE_COUNT;
  const stepPct = (mode === 'classic' || atRateCap) ? 0 : meta.isLanguage ? 15 : mode === 'passive' ? 8 : 5;
  const aboveCap = curSkill >= tierCap;

  const base = {
    meta,
    tierDef,
    bookId: id,
    skillId,
    skillName: sName,
    curSkill,
    tierCap,
    aboveCap,
    intel,
    minInt: tierDef.minInt,
    minSkill: tierDef.minSkill,
    hours: tierDef.hours,
    fatigueCost,
    placeKind,
    placeMod,
    intMod,
    rateBonusPct: curRatePct,
    nextRateBonusPct: curRatePct + stepPct,
    stepPct,
    mode,
  };

  if (isBookStudied(entity, id)) {
    return { ...base, ok: false, reason: 'alreadyStudied', reasonText: t('skillbooks.err.studied', 'Already studied') };
  }
  if (resolveEnemiesNearby(ctx)) {
    return { ...base, ok: false, reason: 'enemiesNearby', reasonText: t('skillbooks.err.enemies', 'Enemies are nearby') };
  }
  if (hasActivePoison(entity)) {
    return { ...base, ok: false, reason: 'poisoned', reasonText: t('skillbooks.err.poison', 'Cannot concentrate while poisoned') };
  }
  if ((entity?.fatigue ?? 0) < fatigueCost) {
    return { ...base, ok: false, reason: 'lowFatigue', reasonText: t('skillbooks.err.fatigue', 'Too exhausted to study') };
  }
  if (tierDef.minInt > 0 && intel < tierDef.minInt && curSkill < tierDef.minSkill) {
    return {
      ...base,
      ok: false,
      reason: 'requirements',
      reasonText: t('skillbooks.err.req', 'Requires INT {0} or {1} {2}', String(tierDef.minInt), sName, String(tierDef.minSkill)),
    };
  }
  if (mode === 'classic' && aboveCap) {
    return {
      ...base,
      ok: false,
      reason: 'aboveCap',
      reasonText: t('skillbooks.err.cap', 'Skill exceeds this tome’s limit ({0})', String(tierCap)),
    };
  }

  let rawUses = 0;
  let rawNeeded = 0;
  let langGain = 0;
  let readyPending = false;

  if (mode !== 'passive' && !aboveCap) {
    if (meta.isLanguage) {
      langGain = Math.min(tierDef.langGain, tierCap - curSkill);
    } else {
      const needed = skillUsesForAdvancement(
        curSkill,
        skillAdvancementMultiplier(skillId),
        entity?.career?.advancementMultiplier ?? 1,
        raisePriceLevel(entity),
      );
      const reflexesMod = 0x10000 - (((entity?.reflexes ?? 2) - 2) << 13);
      rawNeeded = Math.min(20000, Math.max(1, Math.ceil((needed * 0x10000) / Math.max(1, reflexesMod))));
      const targetCalcUses = Math.max(1, Math.round(needed * tierDef.insightShare * intMod * placeMod.insight));
      rawUses = Math.min(20000, Math.max(1, Math.ceil((targetCalcUses * 0x10000) / Math.max(1, reflexesMod))));
      readyPending = skillAdvanceProgress(entity, skillId).ready;
    }
  }

  const insightPct = (rawUses > 0 && rawNeeded > 0)
    ? Math.min(200, Math.max(1, Math.round((rawUses / rawNeeded) * 100)))
    : 0;

  return {
    ...base,
    ok: true,
    rawUses,
    rawNeeded,
    insightPct,
    langGain,
    readyPending,
  };
}

export const canStudyBook = (entity, bookId, ctx = {}) => studyBookPreview(entity, bookId, ctx);

/**
 * Execute study of `bookId` on `entity`.
 * Advances clock via host, deducts fatigue, applies progression (or pendingBookInsight overflow),
 * marks `booksStudied` + `booksRead`, and logs to `gameLog.js`.
 */
export function performBookStudy(entity, bookId, hostOverride = null) {
  const host = hostOverride ?? _host ?? {};
  const preview = studyBookPreview(entity, bookId, host);
  if (!preview.ok) return preview;

  ensureSkillBookState(entity);
  const { skillId, meta, hours, fatigueCost, rawUses, rawNeeded, langGain, aboveCap, mode } = preview;

  entity.fatigue = Math.max(0, (entity.fatigue ?? 0) - fatigueCost);
  if (typeof host.advanceMinutes === 'function') {
    host.advanceMinutes(hours * 60);
  }

  if (!entity.booksStudied.includes(preview.bookId)) {
    entity.booksStudied.push(preview.bookId);
  }
  recordBookRead(entity, preview.bookId);

  let gainedPoints = 0;
  let addedUses = 0;
  let bankedUses = 0;

  if (mode !== 'passive' && !aboveCap) {
    if (meta.isLanguage && typeof skillId === 'number' && Array.isArray(entity.skills)) {
      const virtue = usesVirtueLeveling(entity);
      const vSettings = virtue ? levelingSettings() : null;
      for (let step = 0; step < langGain; step++) {
        if (virtue) addSkillProgress(entity, skillId, vSettings);
        entity.skills[skillId] += 1;
        gainedPoints += 1;
        setSkillRecentlyIncreased(entity, skillId);
        if (entity.isPlayer !== false) recordSkillAdvance(skillId, entity.skills[skillId]);
      }
      if (gainedPoints > 0 && entity.career) {
        const sum = levelUpSkillSum(entity);
        if (!(entity.currentLevelUpSkillSum >= sum)) entity.currentLevelUpSkillSum = sum;
        if (virtue ? checkForVirtueLevelUp(entity) : checkForLevelUp(entity)) {
          // Flag readyToLevelUp is raised on entity by checkForLevelUp / checkForVirtueLevelUp.
        }
      }
    } else if (rawUses > 0) {
      if (typeof skillId === 'string') {
        const entry = ensureCustomSkillEntry(entity, skillId);
        if (entry) {
          const cur = entry.uses ?? 0;
          const room = Math.max(0, rawNeeded - cur);
          const direct = Math.min(room, rawUses);
          entry.uses = Math.min(20000, cur + direct);
          addedUses = direct;
          const overflow = Math.min(rawNeeded, Math.max(0, rawUses - direct));
          if (overflow > 0) {
            entity.pendingBookInsight[skillId] = Math.min(rawNeeded, (entity.pendingBookInsight[skillId] ?? 0) + overflow);
            bankedUses = overflow;
          }
        }
      } else if (Array.isArray(entity.skillUses)) {
        const cur = entity.skillUses[skillId] ?? 0;
        const room = Math.max(0, rawNeeded - cur);
        const direct = Math.min(room, rawUses);
        entity.skillUses[skillId] = Math.min(20000, cur + direct);
        addedUses = direct;
        const overflow = Math.min(rawNeeded, Math.max(0, rawUses - direct));
        if (overflow > 0) {
          const k = String(skillId);
          entity.pendingBookInsight[k] = Math.min(rawNeeded, (entity.pendingBookInsight[k] ?? 0) + overflow);
          bankedUses = overflow;
        }
      }
    }
  }

  const ratePct = Math.round((bookSkillRateBonus(entity, skillId, false) - 1) * 100);
  const title = bookTitle(preview.bookId) ?? t('skillbooks.unknownBook', 'Tome');
  let summary;
  if (gainedPoints > 0) {
    summary = t(
      'skillbooks.studiedLang',
      'Studied {0}: +{1} {2} ({3}% learning speed)',
      title,
      String(gainedPoints),
      preview.skillName,
      `+${ratePct}`,
    );
  } else if (addedUses > 0 || bankedUses > 0) {
    const pct = Math.max(1, Math.round(((addedUses + bankedUses) / Math.max(1, rawNeeded)) * 100));
    summary = t(
      'skillbooks.studiedInsightPct',
      'Studied {0}: +{1}% {2} progress — rest to advance ({3}% speed)',
      title,
      String(pct),
      preview.skillName,
      `+${ratePct}`,
    );
  } else if (aboveCap && mode !== 'passive') {
    summary = t(
      'skillbooks.studiedAboveCap',
      'Studied {0}: {1} above cap ({2}), learning speed is now +{3}%',
      title,
      preview.skillName,
      String(preview.tierCap),
      String(ratePct),
    );
  } else {
    summary = t(
      'skillbooks.studiedPassive',
      'Studied {0}: {1} learning speed is now +{2}%',
      title,
      preview.skillName,
      String(ratePct),
    );
  }

  recordGameLog({
    cat: 'world',
    kind: 'skillBook',
    tone: 'good',
    data: {
      bookId: preview.bookId,
      title,
      skillId,
      skillName: preview.skillName,
      tier: meta.tier,
      gainedPoints,
      addedUses,
      bankedUses,
      ratePct,
      hours,
    },
  });

  surfacePlayer();
  host.say?.(summary);
  host.onAfterStudy?.({ ok: true, summary, skillId, tier: meta.tier, ratePct, gainedPoints, addedUses, bankedUses, hours });
  return { ok: true, summary, skillId, tier: meta.tier, ratePct, gainedPoints, addedUses, bankedUses, hours };
}

/** Resolve the canonical bookId for a Books item (preferring `mw:<mwBookId>` when Morrowind Library is active). */
export function bookIdOfItem(item) {
  if (!item || item.group !== 'Books') return null;
  if (typeof item.mwBookId === 'string' && item.mwBookId && mwBooksMode() !== 'off') {
    return canonicalBookId(`mw:${item.mwBookId}`);
  }
  return canonicalBookId(item.message);
}

/** Inventory / shop tooltip lines for a book item. */
export function skillBookCardLines(item, entity = playerEntity) {
  if (!skillBooksEnabled() || item?.group !== 'Books') return [];
  const id = bookIdOfItem(item);
  if (id == null) return [];
  const meta = skillBookMeta(id);
  const studied = isBookStudied(entity, id);
  const opened = isBookOpened(entity, id);

  if (!meta) {
    return opened ? [t('skillbooks.card.loreRead', 'Lore book · Already read')] : [];
  }

  if (!skillBookHintsShown() && !opened && !studied) {
    return [t('skillbooks.card.unopened', 'Unopened book · Open to inspect contents')];
  }

  const tierDef = SKILL_BOOK_TIERS[meta.tier];
  const sName = displaySkillName(meta.skillId);
  const tierName = t(tierDef.nameKey, tierDef.nameFallback);
  const tierCap = meta.isLanguage ? tierDef.langCap : tierDef.cap;
  const lines = [
    t('skillbooks.card.header', '{0} · Tier {1} ({2})', sName, String(meta.tier), tierName),
  ];

  const mode = skillBooksMode();
  if (mode === 'classic') {
    lines.push(t('skillbooks.card.capOnly', 'Practice cap: {0}', String(tierCap)));
  } else {
    const pct = meta.isLanguage ? 15 : mode === 'passive' ? 8 : 5;
    lines.push(t('skillbooks.card.bonus', 'Cap: {0} · Permanent +{1}% learning speed', String(tierCap), String(pct)));
  }

  if (studied) {
    lines.push(t('skillbooks.card.studied', '✓ Studied'));
  } else {
    if (mode !== 'passive') {
      const curSkill = permanentSkillValue(entity, meta.skillId);
      if (curSkill >= tierCap) {
        lines.push(t('skillbooks.card.aboveCap', 'Skill {0} ≥ Cap {1} · Speed bonus only', String(curSkill), String(tierCap)));
      }
    }
    if (tierDef.minInt > 0) {
      const curSkill = permanentSkillValue(entity, meta.skillId);
      const intel = liveStat(entity, 'intelligence');
      const meets = intel >= tierDef.minInt || curSkill >= tierDef.minSkill;
      lines.push(
        meets
          ? t('skillbooks.card.reqMet', 'Requires INT {0} or {1} {2} (Met)', String(tierDef.minInt), sName, String(tierDef.minSkill))
          : t('skillbooks.card.reqNeed', 'Requires INT {0} or {1} {2}', String(tierDef.minInt), sName, String(tierDef.minSkill)),
      );
    }
  }
  return lines;
}

/** Compact inventory icon badge info for a book item. */
export function skillBookBadge(item, entity = playerEntity) {
  if (!skillBooksEnabled() || item?.group !== 'Books') return null;
  const id = bookIdOfItem(item);
  if (id == null) return null;
  const meta = skillBookMeta(id);
  if (!meta) return null;
  const studied = isBookStudied(entity, id);
  const opened = isBookOpened(entity, id);
  if (!skillBookHintsShown() && !opened && !studied) return null;
  return { category: meta.category, tier: meta.tier, studied };
}

/** Character sheet bibliography summary for a skill. */
export function skillBibliographySummary(entity, skillId) {
  if (!skillBooksEnabled()) return null;
  const books = skillBooksForSkill(skillId);
  if (!books.length) return null;
  let studied = 0;
  const lines = books.map((b) => {
    const isSt = isBookStudied(entity, b.bookId);
    if (isSt) studied++;
    const mark = isSt ? '✓' : '○';
    const title = bookTitle(b.bookId) ?? `#${b.bookId}`;
    return `${mark} [T${b.tier}] ${title}`;
  });
  for (const raw of entity?.booksStudied ?? []) {
    if (typeof raw !== 'string' || !raw.startsWith('mw:')) continue;
    const m = skillBookMeta(raw);
    if (m && m.skillId === skillId) {
      const title = bookTitle(raw) ?? raw.slice(3);
      lines.push(`✓ [MW·T${m.tier}] ${title}`);
    }
  }
  const ratePct = Math.round((bookSkillRateBonus(entity, skillId, false) - 1) * 100);
  return { studied, total: books.length, ratePct, lines };
}

// ── Deterministic Bookshelf & Shop / Loot Rolls ─────────────────────────────────

function hashSeed(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function makeRng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t0 = Math.imul(s ^ (s >>> 15), 1 | s);
    t0 = (t0 + Math.imul(t0 ^ (t0 >>> 7), 61 | t0)) ^ t0;
    return ((t0 ^ (t0 >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deterministically enrich a bookshelf's `shelf.books` array in place (weekly seed)
 * when Skill Books is enabled:
 * - Public Library: up to 3 Tier I skill books + classic lore.
 * - GuildHall / Temple: Tier I + Tier II skill books (never Tier III!).
 */
export function applySmartBookshelf(shelf, building, { locationKey = '', shelfIndex = null, gameMinutes = 0 } = {}) {
  if (!skillBooksEnabled() || !shelf || !Array.isArray(shelf.books)) return shelf?.books ?? [];
  const week = Math.floor(Math.max(0, gameMinutes) / (7 * 1440));
  const bKey = building?.buildingKey ?? building?.nameSeed ?? 0;
  const sIdx = Number.isInteger(shelfIndex) ? shelfIndex : (shelf?.record ?? shelf?.x ?? 0);
  const sig = `${locationKey}:${bKey}:${sIdx}:${week}`;
  if (shelf._skillBookSig === sig) return shelf.books;
  shelf._skillBookSig = sig;

  const roll = makeRng(hashSeed(sig));
  const bType = building?.buildingType;
  const isGuildOrTemple = bType === BUILDING_TYPES.GuildHall || bType === BUILDING_TYPES.Temple;
  const tier1 = skillBookIdsByTier(1, { activeOnly: true });
  const tier2 = isGuildOrTemple ? skillBookIdsByTier(2, { activeOnly: true }) : [];

  // Replace up to 3 slots (never Tier III) deterministically.
  const slots = Math.min(3, shelf.books.length);
  const used = new Set(shelf.books);
  for (let i = 0; i < slots; i++) {
    const pool = isGuildOrTemple && tier2.length && roll() < 0.55 ? tier2 : tier1;
    if (!pool.length) continue;
    const pick = pool[Math.floor(roll() * pool.length)];
    if (!used.has(pick)) {
      used.delete(shelf.books[i]);
      shelf.books[i] = pick;
      used.add(pick);
    }
  }
  return shelf.books;
}

/** Format bookshelf picker rows with ● / ✓ and [Skill · Tier] tags. */
export function formatBookshelfPickerTitles(books, entity = playerEntity) {
  const showHints = skillBooksEnabled() && skillBookHintsShown();
  return (books ?? []).map((id) => {
    const title = bookTitle(id) ?? '';
    if (!skillBooksEnabled()) return title;
    const meta = skillBookMeta(id);
    const studied = isBookStudied(entity, id);
    const opened = isBookOpened(entity, id);
    if (!meta) {
      return `${opened ? '✓' : '○'} ${title}`;
    }
    const mark = studied ? '✓' : '●';
    if (!showHints && !opened && !studied) return `${mark} ${title}`;
    const sName = displaySkillName(meta.skillId);
    return `${mark} ${title} [${sName} · ${meta.tier === 1 ? 'I' : meta.tier === 2 ? 'II' : 'III'}]`;
  });
}

/** Shop stock roll: Tier I in any shop; Tier II chance when shop quality >= 12. Never Tier III. */
export function rollShopSkillBookId(shopQuality = 10, rolls = Math.random) {
  if (!skillBooksEnabled()) return null;
  const tier = shopQuality >= 12 && rolls() < 0.45 ? 2 : 1;
  const pool = skillBookIdsByTier(tier, { activeOnly: true });
  if (!pool.length) return null;
  return pool[Math.floor(rolls() * pool.length)];
}

/** Dungeon / enemy loot roll: Tier III only in Risk Tier III-IV or on bosses. */
export function rollDungeonSkillBookId({ riskTier = 1, isBoss = false, entity = playerEntity, rolls = Math.random } = {}) {
  if (!skillBooksEnabled()) return null;
  let tier = 1;
  if (riskTier >= 3 || isBoss) {
    const r = rolls();
    tier = r < 0.35 ? 3 : r < 0.75 ? 2 : 1;
  } else if (riskTier === 2) {
    tier = rolls() < 0.45 ? 2 : 1;
  }
  const pool = skillBookIdsByTier(tier, { activeOnly: true });
  if (!pool.length) return null;
  const unstudied = pool.filter((id) => !isBookStudied(entity, id));
  const pickPool = unstudied.length && rolls() < 0.75 ? unstudied : pool;
  return pickPool[Math.floor(rolls() * pickPool.length)];
}

let _lootRegistered = false;
export function registerSkillBookLoot() {
  if (_lootRegistered) return;
  _lootRegistered = true;

  registerEnemyLootExtra('skill-books', ({ items, basics, rolls = Math.random }) => {
    if (!skillBooksEnabled() || !Array.isArray(items) || !basics) return;
    if (items.some((it) => it?.group === 'Books' && skillBookMeta(it.message))) return;
    const isBoss = Boolean(basics.isBoss || basics.castsMagic === true);
    const chance = isBoss ? 0.08 : 0.015;
    if (rolls() >= chance) return;
    const riskTier = regionRiskTierOf(playerEntity?.regionIndex ?? 0);
    const id = rollDungeonSkillBookId({ riskTier, isBoss, entity: playerEntity, rolls });
    if (id == null) return;
    const book = createBook(id);
    if (book) items.push(book);
  });

  registerTabledLootHandler('skill-books', ({ key, items, rolls = Math.random }) => {
    if (!skillBooksEnabled() || !Array.isArray(items) || !key || key === '-') return;
    if (items.some((it) => it?.group === 'Books' && skillBookMeta(it.message))) return;
    const ch = String(key).charAt(0).toUpperCase();
    const chance = ch === 'U' || ch === 'S' || ch === 'L' ? 0.07 : 0.025;
    if (rolls() >= chance) return;
    const riskTier = regionRiskTierOf(playerEntity?.regionIndex ?? 0);
    const id = rollDungeonSkillBookId({ riskTier, isBoss: false, entity: playerEntity, rolls });
    if (id == null) return;
    const book = createBook(id);
    if (book) items.push(book);
  });

  registerContainerLootHandler('skill-books', ({ containerType, items, buildingType, quality = 10, rolls = Math.random }) => {
    if (!skillBooksEnabled() || !Array.isArray(items)) return;
    if (containerType !== 4) return; // LOOT_CONTAINER_TYPES.ShopShelves
    if (
      buildingType !== BUILDING_TYPES.Bookseller &&
      buildingType !== BUILDING_TYPES.GeneralStore &&
      buildingType !== BUILDING_TYPES.PawnShop
    ) {
      return;
    }
    const extraBooks = quality >= 12 ? 2 : 1;
    for (let k = 0; k < extraBooks; k++) {
      const sbId = rollShopSkillBookId(quality, rolls);
      if (sbId != null) {
        const book = createBook(sbId);
        if (book) items.push(book);
      }
    }
  });
}
