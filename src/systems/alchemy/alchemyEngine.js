// @ts-check
// ═══════════════════════════════════════════════════════════════════
// SKYRIM-LIKE ALCHEMY — CORE ENGINE (Daggerfall Forever)
//
// Pure mixing, skill scaling, Purity passive, anti-exploit pricing,
// canonical Glass Bottle (#83) minting, and safe Inspect action.
// ═══════════════════════════════════════════════════════════════════

import { getPref } from '../uiPrefs.js';
import { SKILLS, skillValue, ensureCustomSkillEntry, tallySkill } from '../skills.js';
import { liveStat } from '../statMods.js';
import {
  isOfflineProfessionsActive,
  getActiveOfflineRecord,
  grantOfflineAlchemyXp,
  grantOfflineHerbalismXp,
} from '../offlineProfessions.js';
import { brewCount, DISTILLER, MASTER_ALCHEMIST } from '../../net/alchemyLaw.js';
import {
  ALCHEMY_SKILL,
  alchemyBasePowerCurve,
  alchemyReagentSaveChance,
  alchemyBasePotentChance,
} from '../skills/builtinAlchemy.js';
import { ELIXIR_OF_UNLIFE_KEY, potionKeyFromCauldron, potionRecipeByKey } from '../potions.js';
import { CLASSIC_RECIPE_KEYS } from '../loot/loot.js';
import { setItemFields, mintCondition } from '../item/itemTemplates.js';
import { isEnchanted } from '../inventory.js';
import { t } from '../textManager.js';
import { alchemyEffectById, alchemyEffectName } from './alchemyEffects.js';
import { ingredientEffectsOf, ingredientPowerMult } from './alchemyIngredients.js';
import { alchemyBottleArt } from './alchemyArt.js';
import {
  knownEffectsOf,
  knownMask,
  discoverEffect,
  discoverEffectsById,
  recordFailedPairs,
} from './alchemyStore.js';

export const SKYRIM_CAULDRON_LIMIT = 3;
export const ALCHEMY_MAX_PRICE = 650;
export const ALCHEMY_MIN_PRICE = 15;

/** Live toggle read: Skyrim-like alchemy ON by default. */
export const isSkyrimAlchemyOn = () => getPref('skyrimAlchemy') !== false;

/** Live progression mode: `'csf'` (built-in Alchemy skill, default) or `'professions'` (Herbalism + Provisioning). */
export const alchemyProgressionMode = () => (getPref('alchemyProgression') === 'professions' ? 'professions' : 'csf');

/**
 * Derive current alchemy ranks (0..100/200), specs, skillPower multiplier, and reagent save chance.
 * @param {any} playerEntity
 */
export function getAlchemySkillContext(playerEntity) {
  const intel = playerEntity ? liveStat(playerEntity, 'intelligence') : 50;
  const safeInt = Number.isFinite(intel) ? Math.max(10, Math.min(200, intel)) : 50;
  const mode = alchemyProgressionMode();

  let brewRank = 0;
  let herbRank = 0;
  let brewer = false;
  let distiller = false;
  let masterAlchemist = false;
  let source = 'classic';

  if (mode === 'csf') {
    if (playerEntity) {
      ensureCustomSkillEntry(playerEntity, ALCHEMY_SKILL);
      brewRank = Math.max(0, Math.min(200, Math.trunc(skillValue(playerEntity, ALCHEMY_SKILL) || 0)));
    } else {
      brewRank = 5;
    }
    herbRank = brewRank;
    masterAlchemist = brewRank >= 100;
    source = 'csf';
  } else if (isOfflineProfessionsActive()) {
    const rec = getActiveOfflineRecord();
    const prov = rec?.tracks?.provisioning ?? rec?.tracks?.alchemy ?? null;
    const herb = rec?.tracks?.herbalism ?? null;
    brewRank = prov && Number.isFinite(prov.rank) ? Math.max(0, Math.min(100, Math.trunc(prov.rank))) : 0;
    herbRank = herb && Number.isFinite(herb.rank) ? Math.max(0, Math.min(100, Math.trunc(herb.rank))) : 0;
    const specs = prov?.specs ?? {};
    brewer = specs[50] === 'brewer';
    distiller = specs[50] === DISTILLER;
    masterAlchemist = specs[100] === MASTER_ALCHEMIST;
    source = 'professions';
  }

  if (source === 'classic' && playerEntity) {
    const med = skillValue(playerEntity, SKILLS.Medical) || 0;
    brewRank = Math.max(0, Math.min(100, Math.round((med + safeInt) / 2)));
    herbRank = brewRank;
  }

  const baseCurve = alchemyBasePowerCurve(brewRank);
  const intBonus = ((safeInt - 50) / 100) * 0.35;
  const herbPurityMult = source === 'professions' ? 1 + (Math.min(100, herbRank) / 100) * 0.2 : 1.0;
  const skillPower = Math.max(0.5, (baseCurve + intBonus) * herbPurityMult);
  const purity = brewRank >= 75 || masterAlchemist;
  const reagentSaveChance = alchemyReagentSaveChance(herbRank);
  const inspectSlots = inspectSlotsForRank(herbRank);

  return {
    mode,
    source,
    rank: brewRank,
    brewRank,
    herbRank,
    intel: safeInt,
    brewer,
    distiller,
    masterAlchemist,
    purity,
    skillPower,
    herbPurityMult,
    reagentSaveChance,
    inspectSlots,
  };
}

/**
 * Progressive Potent brew chance (%) across all progression modes.
 * @param {ReturnType<typeof getAlchemySkillContext>} ctx
 * @param {{ atStation?: boolean }} [opts]
 */
export function computeAlchemyPotentChance(ctx, { atStation = false } = {}) {
  const base = alchemyBasePotentChance(ctx?.rank ?? 0);
  const stationBonus = atStation ? 10 : 0;
  const distillerBonus = ctx?.distiller ? 10 : 0;
  const herbBonus = ctx?.source === 'professions' ? Math.floor((Math.min(100, ctx.herbRank ?? 0) / 100) * 10) : 0;
  return Math.max(0, Math.min(100, base + stationBonus + distillerBonus + herbBonus));
}

/** Max ingredient effect slot (1..4) unlockable via Inspect at `rank`. */
export function inspectSlotsForRank(rank) {
  const r = Number.isFinite(rank) ? rank : 0;
  if (r >= 75) return 4;
  if (r >= 50) return 3;
  if (r >= 25) return 2;
  return 1;
}

/**
 * Timed weapon poison duration in real unpaused combat seconds.
 * Scales 45..105s by rank + 15s Brewer + Potent bonus.
 */
export function computePoisonDurationS(rank, { brewer = false, potent = 0 } = {}) {
  const r = Number.isFinite(rank) ? rank : 0;
  let base = 45;
  if (r >= 100) base = 105;
  else if (r >= 75) base = 90;
  else if (r >= 50) base = 75;
  else if (r >= 25) base = 60;
  if (brewer) base += 15;
  if (potent > 0) base = Math.round((base * (100 + potent)) / 100);
  return base;
}

/**
 * Check if cauldron exactly matches a special recipe (Elixir of Unlife or mod recipe).
 * Classic 20 recipes match when `allowClassicRecipes` is true.
 */
function matchExactRecipe(templateIndices, allowClassicRecipes = false) {
  if (!Array.isArray(templateIndices) || templateIndices.length === 0) return null;
  const key = potionKeyFromCauldron(templateIndices);
  const recipe = potionRecipeByKey(key);
  if (!recipe) return null;
  const sortedIn = [...templateIndices].sort((a, b) => a - b).join(',');
  const sortedRec = [...recipe.ingredients].sort((a, b) => a - b).join(',');
  if (sortedIn !== sortedRec) return null;

  const isElixir = key === ELIXIR_OF_UNLIFE_KEY;
  const isModRecipe = !CLASSIC_RECIPE_KEYS.includes(key) && !isElixir;
  if (isElixir || isModRecipe || allowClassicRecipes) {
    return { recipe, key };
  }
  return null;
}

function buildCompactSig(kind, effects, durationS, potent) {
  const prefix = kind === 'poison' ? 'x' : 'p';
  const body = effects
    .map((e) => `${e.id}:${e.mag}:${e.dur}${Number.isInteger(e.chance) ? `:c${e.chance}` : ''}`)
    .join('|');
  const tail = `${durationS ? `:d${durationS}` : ''}${potent ? `:t${potent}` : ''}`;
  const full = `${prefix}:${body}${tail}`;
  if (full.length <= 120) return full;
  // Deterministic FNV-1a fallback if custom mod names make sig long
  let h = 2166136261;
  for (let i = 0; i < full.length; i++) {
    h ^= full.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `${prefix}:${full.slice(0, 100)}#${(h >>> 0).toString(36)}`;
}

function computeAntiExploitPrice(effects, rank, potent) {
  if (!effects.length) return ALCHEMY_MIN_PRICE;
  const weights = [1.0, 0.45, 0.2, 0.1];
  let sum = 0;
  for (let i = 0; i < effects.length; i++) {
    const def = alchemyEffectById(effects[i].id);
    const val = def?.baseValue ?? 25;
    sum += val * (weights[i] ?? 0.08);
  }
  const rankMult = 1.0 + Math.min(100, rank) * 0.0055;
  const potentMult = potent > 0 ? (100 + potent) / 100 : 1.0;
  return Math.max(ALCHEMY_MIN_PRICE, Math.min(ALCHEMY_MAX_PRICE, Math.round(sum * rankMult * potentMult)));
}

function formatBottleName(kind, primaryDef, effectCount, potent) {
  const effName = alchemyEffectName(primaryDef.id);
  const potentPrefix = potent > 0 ? `${t('alch.potent', 'Potent')} ` : '';
  if (kind === 'poison') {
    return effectCount > 1
      ? `${potentPrefix}${t('alch.poisonMixedName', 'Venom of {effect}', { effect: effName })}`
      : `${potentPrefix}${t('alch.poisonName', 'Poison of {effect}', { effect: effName })}`;
  }
  return effectCount > 1
    ? `${potentPrefix}${t('alch.elixirName', 'Elixir of {effect}', { effect: effName })}`
    : `${potentPrefix}${t('alch.potionName', 'Potion of {effect}', { effect: effName })}`;
}

/**
 * Preview or resolve a Skyrim-style mix from 2–3 distinct ingredients.
 * @param {number[]} templateIndices
 * @param {{ playerEntity?: any, atStation?: boolean, onlyKnown?: boolean, allowClassicRecipes?: boolean, potentPctOverride?: number }} [opts]
 */
export function evaluateSkyrimMix(
  templateIndices,
  { playerEntity = null, atStation = false, onlyKnown = false, allowClassicRecipes = false, potentPctOverride = 0 } = {},
) {
  const raw = (templateIndices ?? []).filter(Number.isInteger);
  if (raw.length === 0) return { kind: 'empty' };

  const special = matchExactRecipe(raw, allowClassicRecipes);
  if (special) {
    return { kind: 'recipe', recipe: special.recipe, key: special.key };
  }

  const unique = [...new Set(raw)];
  if (unique.length < 2) {
    return { kind: 'failed', reason: unique.length !== raw.length ? 'duplicate' : 'needTwo' };
  }
  if (unique.length > SKYRIM_CAULDRON_LIMIT) {
    return { kind: 'failed', reason: 'tooMany' };
  }

  // Gather effect occurrences across cauldron ingredients
  /** @type {Map<string, { count: number, maxMult: number, participants: number[] }>} */
  const counts = new Map();
  for (const tid of unique) {
    const slots = ingredientEffectsOf(tid);
    if (!slots) continue;
    const allowed = onlyKnown ? new Set(knownEffectsOf(tid)) : null;
    const pMult = ingredientPowerMult(tid);
    const seenInThis = new Set();
    for (const effId of slots) {
      if (!effId || seenInThis.has(effId)) continue;
      if (allowed && !allowed.has(effId)) continue;
      seenInThis.add(effId);
      const cur = counts.get(effId) ?? { count: 0, maxMult: 1.0, participants: [] };
      cur.count += 1;
      if (pMult > cur.maxMult) cur.maxMult = pMult;
      cur.participants.push(tid);
      counts.set(effId, cur);
    }
  }

  const shared = [...counts.entries()].filter(([, v]) => v.count >= 2);
  if (shared.length === 0) {
    return { kind: 'failed', reason: 'noMatch' };
  }

  const ctx = getAlchemySkillContext(playerEntity);
  const potent = potentPctOverride > 0 ? potentPctOverride : 0;
  const potentScale = potent > 0 ? (100 + potent) / 100 : 1.0;

  let resolved = shared
    .map(([id, info]) => {
      const def = alchemyEffectById(id);
      if (!def) return null;
      const concentrated = info.count >= 3;
      const tripleMult = concentrated ? 1.25 : 1.0;
      const mult = ctx.skillPower * info.maxMult * tripleMult * potentScale;
      const mag = def.baseMag > 0 ? Math.max(1, Math.round(def.baseMag * mult)) : 0;
      let dur = def.baseDur > 0 ? Math.max(1, Math.round(def.baseDur * (0.8 + Math.min(120, ctx.rank) * 0.008) * potentScale)) : 0;
      if (Number.isFinite(def.maxDur)) dur = Math.min(def.maxDur, dur);
      let chance;
      if (Number.isFinite(def.chanceMin) && Number.isFinite(def.chanceMax)) {
        const tNorm = Math.min(100, Math.max(0, ctx.rank)) / 100;
        const rawChance = def.chanceMin + (def.chanceMax - def.chanceMin) * tNorm;
        chance = Math.max(1, Math.min(100, Math.round(rawChance * potentScale)));
      }
      const score = def.baseValue * info.maxMult * (concentrated ? 1.15 : 1.0);
      return {
        id: def.id,
        def,
        mag,
        dur,
        chance,
        concentrated,
        score,
        polarity: def.polarity,
        participants: info.participants,
      };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score);

  if (resolved.length === 0) {
    return { kind: 'failed', reason: 'noMatch' };
  }
  const primary = resolved[0];
  const primaryPolarity = primary.polarity;
  let purified = false;

  if (ctx.purity && resolved.some((e) => e.polarity !== primaryPolarity)) {
    resolved = resolved.filter((e) => e.polarity === primaryPolarity);
    purified = true;
  }

  const impure = resolved.some((e) => e.polarity !== primaryPolarity);
  const bottleKind = primaryPolarity === 'negative' ? 'poison' : 'potion';
  const compactEffects = resolved.map((e) => ({
    id: e.id,
    mag: e.mag,
    dur: e.dur,
    ...(Number.isInteger(e.chance) ? { chance: e.chance } : {}),
  }));
  const durationS = bottleKind === 'poison' ? computePoisonDurationS(ctx.rank, { brewer: ctx.brewer, potent }) : 0;
  const value = computeAntiExploitPrice(compactEffects, ctx.rank, potent);
  const count =
    ctx.source === 'csf'
      ? (ctx.rank >= 75 ? 3 : 2)
      : brewCount(ctx.rank, ctx.brewer ? 'brewer' : null, null);
  const potentOdds = computeAlchemyPotentChance(ctx, { atStation });
  const art = alchemyBottleArt(primary.def.tint);
  const name = formatBottleName(bottleKind, primary.def, compactEffects.length, potent);
  const sig = buildCompactSig(bottleKind, compactEffects, durationS, potent);

  return {
    kind: 'mixed',
    bottleKind,
    name,
    sig,
    effects: compactEffects,
    participantsByEffect: resolved.map((e) => ({ id: e.id, participants: e.participants })),
    durationS,
    potent,
    potentOdds,
    count,
    value,
    purified,
    impure,
    hasConcentrated: resolved.some((e) => e.concentrated),
    reagentSaveChance: ctx.reagentSaveChance,
    art,
    ctx,
  };
}

/**
 * Execute a Skyrim mix: rolls Potent, discovers all shared effects on participating
 * ingredients (or records failed pairs), and returns the final result + minted bottles.
 * @param {number[]} templateIndices
 * @param {{ playerEntity?: any, atStation?: boolean, rolls?: () => number }} [opts]
 */
export function resolveSkyrimMix(templateIndices, { playerEntity = null, atStation = false, rolls = Math.random } = {}) {
  const pre = evaluateSkyrimMix(templateIndices, { playerEntity, atStation, onlyKnown: false });
  if (pre.kind !== 'mixed') {
    if (pre.kind === 'failed' && pre.reason === 'noMatch') {
      recordFailedPairs(templateIndices);
    }
    return pre;
  }

  // Roll Potent chance
  const isPotent = pre.potentOdds > 0 && rolls() * 100 < pre.potentOdds;
  const potentBonusPct = pre.ctx.masterAlchemist || (pre.ctx.source === 'csf' && pre.ctx.rank >= 100) ? 40 : 25;
  const finalResult = isPotent
    ? evaluateSkyrimMix(templateIndices, {
        playerEntity,
        atStation,
        onlyKnown: false,
        potentPctOverride: potentBonusPct,
      })
    : pre;

  if (finalResult.kind !== 'mixed') return finalResult;

  // Roll reagent conservation (Herbalism in Professions mode, Alchemy skill in CSF mode)
  let savedIndex = -1;
  if (finalResult.reagentSaveChance > 0 && templateIndices.length > 0 && rolls() * 100 < finalResult.reagentSaveChance) {
    savedIndex = Math.max(0, Math.min(templateIndices.length - 1, Math.floor(rolls() * templateIndices.length)));
  }

  // Discover shared effects on participating ingredients
  let newlyDiscovered = 0;
  for (const { id, participants } of finalResult.participantsByEffect) {
    for (const tid of participants) {
      newlyDiscovered += discoverEffectsById(tid, id);
    }
  }

  return {
    ...finalResult,
    savedIndex,
    newlyDiscovered,
  };
}

/**
 * Mint a canonical Glass Bottle (#83) item carrying flat `alch` payload (`depth <= 3`).
 * @param {any} mixResult
 */
export function mintAlchemyBottle(mixResult) {
  const alch = {
    sig: String(mixResult.sig).slice(0, 120),
    kind: mixResult.bottleKind === 'poison' ? 'poison' : 'potion',
    name: String(mixResult.name).slice(0, 120),
    effects: mixResult.effects.map((e) => ({
      id: String(e.id),
      mag: Math.trunc(Number(e.mag) || 0),
      dur: Math.trunc(Number(e.dur) || 0),
      ...(Number.isInteger(e.chance) ? { chance: e.chance } : {}),
    })),
    ...(mixResult.durationS > 0 ? { durationS: Math.trunc(mixResult.durationS) } : {}),
    ...(mixResult.potent > 0 ? { potent: Math.trunc(mixResult.potent) } : {}),
  };

  return mintCondition(
    setItemFields({
      group: 'UselessItems1',
      templateIndex: 83,
      potionRecipeKey: 0,
      value: Math.max(1, Math.trunc(mixResult.value || ALCHEMY_MIN_PRICE)),
      worldTextureArchive: mixResult.art?.archive ?? 205,
      worldTextureRecord: mixResult.art?.record ?? 11,
      stackCount: 1,
      alch,
    }),
  );
}

/**
 * Check if `item` can currently be inspected to unlock a new effect slot.
 * @param {any} item
 * @param {any} playerEntity
 */
export function canInspectIngredient(item, playerEntity) {
  if (!item || item.questItem || item.locked || isEnchanted(item)) return false;
  const slots = ingredientEffectsOf(item.templateIndex);
  if (!slots) return false;
  const { herbRank } = getAlchemySkillContext(playerEntity);
  const maxSlots = inspectSlotsForRank(herbRank);
  const mask = knownMask(item.templateIndex);
  for (let i = 0; i < maxSlots; i++) {
    if ((mask & (1 << i)) === 0) return true;
  }
  return false;
}

/**
 * Inspect/Taste 1 unit of an ingredient to reveal its next effect slot within rank cap.
 * Applies a non-lethal 25%-strength effect on the player (never drops HP below 1).
 * @param {any} item
 * @param {any[]} collection
 * @param {{ playerEntity?: any, applySelfEffect?: (effectDef: any, mag: number, dur: number) => void }} [opts]
 */
export function inspectIngredient(item, collection, { playerEntity, applySelfEffect = null } = {}) {
  if (!item || item.questItem || item.locked || isEnchanted(item)) {
    return {
      ok: false,
      reason: 'protected',
      text: t('alch.inspect.protected', 'Protected or enchanted reagents cannot be inspected.'),
    };
  }
  const slots = ingredientEffectsOf(item.templateIndex);
  if (!slots) {
    return {
      ok: false,
      reason: 'notIngredient',
      text: t('alch.inspect.invalid', 'This item has no alchemical properties.'),
    };
  }
  const { herbRank } = getAlchemySkillContext(playerEntity);
  const maxSlots = inspectSlotsForRank(herbRank);
  const mask = knownMask(item.templateIndex);
  let targetSlot = -1;
  for (let i = 0; i < maxSlots; i++) {
    if ((mask & (1 << i)) === 0) {
      targetSlot = i;
      break;
    }
  }
  if (targetSlot < 0) {
    const allKnown = (mask & 15) === 15;
    return {
      ok: false,
      reason: allKnown ? 'allKnown' : 'rankCap',
      text: allKnown
        ? t('alch.inspect.allKnown', 'You already know all four properties of this reagent.')
        : t('alch.inspect.rankCap', 'Your alchemy skill is too low to discern further properties.'),
    };
  }

  // Consume 1 unit from collection
  if (Array.isArray(collection)) {
    const idx = collection.indexOf(item);
    if (idx >= 0) {
      if ((item.stackCount ?? 1) > 1) item.stackCount--;
      else collection.splice(idx, 1);
    }
  }

  const effectId = slots[targetSlot];
  discoverEffect(item.templateIndex, targetSlot);
  const def = alchemyEffectById(effectId);
  const effName = alchemyEffectName(effectId);

  if (def && applySelfEffect) {
    const mag = def.baseMag > 0 ? Math.max(1, Math.round(def.baseMag * 0.25)) : 0;
    const dur = def.baseDur > 0 ? Math.max(1, Math.round(def.baseDur * 0.25)) : 0;
    const prevHp = playerEntity?.health;
    applySelfEffect(def, mag, dur);
    if (playerEntity && Number.isFinite(prevHp) && playerEntity.health < 1 && prevHp >= 1) {
      playerEntity.health = 1;
    }
  }

  return {
    ok: true,
    slotIndex: targetSlot,
    effectId,
    effectName: effName,
    text: t('alch.inspect.discovered', 'Discovered property: {effect}.', { effect: effName }),
  };
}

/**
 * Award alchemy progression (CSF Alchemy skill uses or Herbalism + Provisioning XP).
 * @param {any} playerEntity
 * @param {{ action?: 'brew'|'inspect', atStation?: boolean, newlyDiscovered?: number }} [opts]
 */
export function awardAlchemyProgression(playerEntity, { action = 'brew', atStation = false, newlyDiscovered = 0 } = {}) {
  if (alchemyProgressionMode() === 'csf') {
    const uses = action === 'inspect' ? 3 : (atStation ? 4 : 2) + Math.max(0, newlyDiscovered | 0) * 3;
    if (playerEntity) tallySkill(playerEntity, ALCHEMY_SKILL, uses);
    return;
  }
  if (action === 'inspect') {
    grantOfflineHerbalismXp(35);
    return;
  }
  grantOfflineAlchemyXp((atStation ? 25 : 12) + Math.max(0, newlyDiscovered | 0) * 35);
  grantOfflineHerbalismXp(atStation ? 10 : 6);
}
