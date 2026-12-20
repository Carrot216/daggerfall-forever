// Parley & Tongues — Core eligibility, language resolution, archetypes, Rapport,
// and active/passive pacification.
// Keeps vanilla formulas.js and hostCombat.tryLanguagePacification untouched.

import { SKILLS, skillValue, skillName, tallySkill } from '../skills.js';
import { liveStat } from '../statMods.js';
import { enemyLanguageSkill, calculateEnemyPacification } from '../../combat/formulas.js';
import { ENEMY_GROUPS, enemyEntityGroup } from '../../combat/enemyGroups.js';
import { comprehendLanguagesChance } from '../effects.js';
import { bestiaryMasteryPacifyBonus, recordBestiaryPacify } from '../bestiary/bestiaryStore.js';
import { mobileTeamOf, inBout, PLAYER_TARGET, resetAllyTeamOnPlayerAttack } from '../../characters/enemy/enemyTargets.js';
import { isGreenPactProtected } from '../racialOverhaulData.js';
import { isAnyLich } from '../necromancy/lichdomStatus.js';
import { enemyDisplayName } from '../../characters/enemy/enemyBasics.js';
import { getLocalizedEnemyName, t } from '../textManager.js';
import {
  parleyEnabled,
  parleyMaxAttempts,
  parleyBeastsEnabled,
  PARLEY_REACH,
  PARLEY_COOLDOWN_MS,
} from './parleyConfig.js';

export const PARLEY_ARCHETYPES = Object.freeze([
  'humanoid',
  'orc',
  'sylvan',
  'daedra',
  'giant',
  'beast',
  'undead',
]);

const SLAUGHTERFISH_CAREER = 11;

/**
 * Resolves the effective language skill for an enemy entity in Parley.
 * Falls back to SKILLS.Spriggan for land animals when `beastsEnabled` is true.
 * Never mutates vanilla `enemyLanguageSkill`.
 */
export function parleyLanguageSkill(entity, { beastsEnabled = parleyBeastsEnabled() } = {}) {
  if (!entity) return -1;
  const base = enemyLanguageSkill(entity);
  if (base != null && base >= 0) return base;
  if (beastsEnabled && !entity.isClass) {
    const career = entity.careerIndex;
    if (career !== SLAUGHTERFISH_CAREER && entity.basics?.team !== 'Aquatic') {
      if (enemyEntityGroup(career) === ENEMY_GROUPS.Animals) {
        return SKILLS.Spriggan;
      }
    }
  }
  return -1;
}

/**
 * Maps an enemy entity to one of the 7 Parley roleplay archetypes.
 */
export function parleyArchetype(entity, lang = parleyLanguageSkill(entity)) {
  if (!entity) return 'humanoid';
  if (entity.isClass) return 'humanoid';
  if (lang === SKILLS.Orcish) return 'orc';
  if (lang === SKILLS.Daedric || lang === SKILLS.Impish) return 'daedra';
  if (lang === SKILLS.Giantish || lang === SKILLS.Dragonish) return 'giant';
  const grp = enemyEntityGroup(entity.careerIndex);
  if (grp === ENEMY_GROUPS.Undead) return 'undead';
  if (grp === ENEMY_GROUPS.Animals) return 'beast';
  if (
    lang === SKILLS.Spriggan ||
    lang === SKILLS.Nymph ||
    lang === SKILLS.Centaurian ||
    lang === SKILLS.Harpy
  ) {
    return 'sylvan';
  }
  return 'humanoid';
}

/** Localized display name for a live foe. */
export function parleyFoeName(foe) {
  const own = foe?.entity?.name;
  if (typeof own === 'string' && own.trim()) return own.trim();
  const mt = foe?.mobileType ?? foe?.entity?.mobileType ?? -1;
  const fallback = enemyDisplayName(mt) ?? 'Creature';
  return getLocalizedEnemyName(mt, fallback) || fallback;
}

/** Localized '(Pacified)' hover tag for tooltips. */
export const parleyPacifiedTag = () => t('parley.tooltip.pacified', 'Pacified');

/** Localized label for an archetype. */
export function parleyArchetypeLabel(archetype) {
  switch (archetype) {
    case 'orc':
      return t('parley.arch.orc', 'Orcish');
    case 'sylvan':
      return t('parley.arch.sylvan', 'Sylvan');
    case 'daedra':
      return t('parley.arch.daedra', 'Daedric');
    case 'giant':
      return t('parley.arch.giant', 'Giantkin');
    case 'beast':
      return t('parley.arch.beast', 'Beast');
    case 'undead':
      return t('parley.arch.undead', 'Undead');
    default:
      return t('parley.arch.humanoid', 'Humanoid');
  }
}

/**
 * Strict exclusion gate: quest foes, bosses, elites, arena fighters, guards,
 * companions, and Living Tamriel special actors are never eligible for Parley.
 */
export function canParleyInteract(foe) {
  if (!foe || foe.dead || !foe.entity || !foe.ai) return false;
  if (foe.puppet || foe.questBehaviour || foe.isQuestFoe || foe.src?.questSpawn) return false;
  if (foe.companion != null || foe.shipmate === true || foe.defender === true || foe.refugee === true) return false;
  if (foe.raidKey != null) return false;
  if (foe.livingRole != null || foe.living?.res != null || foe.yielded || foe._isSparring) return false;
  if (foe.elite || (Array.isArray(foe.entity.bossTraits) && foe.entity.bossTraits.length > 0)) return false;
  if (
    foe.entity.pacifyImmune ||
    foe.entity.revenant ||
    foe.entity.apotheosisAvatar ||
    foe.entity.apotheosisEnemyChampion ||
    foe.entity.apotheosisChampion
  ) {
    return false;
  }
  if (inBout(foe)) return false;
  const team = mobileTeamOf(foe.entity);
  if (team === 'CityWatch' || foe.entity.team === 'CityWatch') return false;

  // Eligible if it has a valid parley language OR is already pacified (e.g., via Pacify/Charm spell)
  if (parleyLanguageSkill(foe.entity) >= 0) return true;
  return foe.ai.isHostile === false;
}

/**
 * Whether the player can attempt active talk-down on a currently hostile foe.
 */
export function canActivePacify(foe) {
  return (
    parleyEnabled() &&
    parleyMaxAttempts() > 0 &&
    canParleyInteract(foe) &&
    foe.ai.isHostile === true &&
    parleyLanguageSkill(foe.entity) >= 0
  );
}

/**
 * Lazily initializes ephemeral per-foe parley state (never serialized to saves).
 */
export function ensureParleyState(foe, playerEntity) {
  if (foe._parley && typeof foe._parley === 'object') return foe._parley;
  const lang = parleyLanguageSkill(foe.entity);
  const sk = lang >= 0 ? skillValue(playerEntity, lang) : 0;
  const per = liveStat(playerEntity, 'personality');
  const baseRapport = Math.max(15, Math.min(70, Math.round(20 + (lang >= 0 ? sk * 0.35 : 15) + per * 0.2)));
  foe._parley = {
    attemptsUsed: 0,
    lastAttemptAt: 0,
    rapport: baseRapport,
    studied: false,
    gifted: false,
    truceGiven: false,
    guidanceUsed: false,
    bartered: false,
    serviceUsed: false,
    tributeUsed: false,
    pacifiedBy: foe.ai?.isHostile === false ? 'existing' : null,
  };
  return foe._parley;
}

/** Whether the player has Bosmer Green Pact affinity (Racial Overhaul). */
export const isBosmerGreenPact = (playerEntity) =>
  isGreenPactProtected({ isQuestFoe: false, entity: {} }, playerEntity, true);

export function rapportTierKey(rapport) {
  const r = Number(rapport) || 0;
  if (r >= 75) return 'devoted';
  if (r >= 50) return 'friendly';
  if (r >= 25) return 'neutral';
  return 'wary';
}

export function rapportTierLabel(rapport) {
  const key = rapportTierKey(rapport);
  switch (key) {
    case 'devoted':
      return t('parley.rapport.devoted', 'Devoted');
    case 'friendly':
      return t('parley.rapport.friendly', 'Friendly');
    case 'neutral':
      return t('parley.rapport.neutral', 'Neutral');
    default:
      return t('parley.rapport.wary', 'Wary');
  }
}

/**
 * Computes situational roleplay bonuses on top of Comprehend Languages & Bestiary Mastery.
 */
export function activePacifyBonus(playerEntity, foe, lang) {
  let bonus = 0;
  bonus += comprehendLanguagesChance(playerEntity);
  bonus += bestiaryMasteryPacifyBonus(playerEntity, foe?.entity).langBonus;

  const arch = parleyArchetype(foe?.entity, lang);
  const hp = Number(foe?.entity?.health) || 0;
  const maxHp = Number(foe?.entity?.maxHealth) || 0;
  if (maxHp > 0 && hp > 0 && hp / maxHp < 0.35 && arch !== 'beast') {
    bonus += 15;
  }

  const isAnimal = enemyEntityGroup(foe?.entity?.careerIndex) === ENEMY_GROUPS.Animals;
  if (isGreenPactProtected(foe, playerEntity, isAnimal)) {
    bonus += 20;
  }

  if (arch === 'undead' && isAnyLich(playerEntity)) {
    bonus += 15;
  }

  return bonus;
}

/**
 * Attempts active talk-down on a hostile enemy via Interact.
 * Never opens a modal window on its own (zero-freeze combat UX).
 */
export function attemptActivePacify(
  foe,
  playerEntity,
  { distance = 0, sheathed = false, nowMs = Date.now(), roll01 = Math.random(), regionIndex = null } = {},
) {
  if (!canActivePacify(foe) || !(distance <= PARLEY_REACH)) {
    return { handled: false, pacified: false, reason: 'ineligible', message: null, lang: -1 };
  }
  const lang = parleyLanguageSkill(foe.entity);
  const maxAttempts = parleyMaxAttempts();
  const state = ensureParleyState(foe, playerEntity);
  const name = parleyFoeName(foe);
  const skName = skillName(lang);

  if (state.attemptsUsed >= maxAttempts) {
    return {
      handled: true,
      pacified: false,
      reason: 'exhausted',
      lang,
      message: t('parley.active.exhausted', '{name} refuses to listen any further.', { name }),
    };
  }
  if (state.lastAttemptAt > 0 && nowMs - state.lastAttemptAt < PARLEY_COOLDOWN_MS) {
    return {
      handled: true,
      pacified: false,
      reason: 'cooldown',
      lang,
      message: t('parley.active.cooldown', 'Wait a moment before speaking to {name} again.', { name }),
    };
  }

  state.attemptsUsed += 1;
  state.lastAttemptAt = nowMs;

  const bonus = activePacifyBonus(playerEntity, foe, lang);
  const ok = calculateEnemyPacification(playerEntity, lang, sheathed, roll01, bonus);

  if (ok) {
    foe.ai.isHostile = false;
    foe.ai.target = null;
    foe.ai.secondaryTarget = null;
    foe.ai.inSight = false;
    foe.ai.detected = false;
    foe.ai.giveUpTimer = 0;
    state.pacifiedBy = 'active';
    tallySkill(playerEntity, lang, 3);
    recordBestiaryPacify(playerEntity, foe.entity, { regionIndex: regionIndex ?? playerEntity?.regionIndex ?? null });
    return {
      handled: true,
      pacified: true,
      reason: 'success',
      lang,
      message: t('parley.active.success', 'Your {skill} calms {name}. Interact again to parley.', {
        skill: skName,
        name,
      }),
    };
  }

  if (lang !== SKILLS.Etiquette && lang !== SKILLS.Streetwise) {
    tallySkill(playerEntity, lang, 1);
  }
  const left = Math.max(0, maxAttempts - state.attemptsUsed);
  return {
    handled: true,
    pacified: false,
    reason: 'failed',
    lang,
    message:
      left > 0
        ? t('parley.active.failedLeft', '{name} ignores your {skill} ({left} left).', { name, skill: skName, left })
        : t('parley.active.failedNone', '{name} rejects your {skill} and will not listen again.', {
            name,
            skill: skName,
          }),
  };
}

/**
 * Passive first-encounter Spriggan pacification for land beasts.
 * Called right after `tryLanguagePacification` when `enemyLanguageSkill` returned -1
 * and the encounter edge (`_hadEdge`) was just consumed.
 */
export function tryPassiveBeastPacify(
  ai,
  entity,
  mobileType,
  playerEntity,
  { sheathed = false, say = () => {}, isQuestFoe = false, roll01 = Math.random() } = {},
) {
  if (!parleyEnabled() || !parleyBeastsEnabled()) return null;
  if (!ai || ai._parleyBeastChecked || !ai.isHostile) return null;
  ai._parleyBeastChecked = true;
  if (isQuestFoe || entity?.pacifyImmune) return null;
  if (enemyLanguageSkill(entity) >= 0) return null;
  const lang = parleyLanguageSkill(entity, { beastsEnabled: true });
  if (lang !== SKILLS.Spriggan) return null;

  const bonus =
    comprehendLanguagesChance(playerEntity) +
    bestiaryMasteryPacifyBonus(playerEntity, entity).langBonus +
    (isGreenPactProtected({ isQuestFoe, entity }, playerEntity, true) ? 20 : 0);

  if (calculateEnemyPacification(playerEntity, lang, sheathed, roll01, bonus)) {
    ai.isHostile = false;
    recordBestiaryPacify(playerEntity, entity, { regionIndex: playerEntity?.regionIndex ?? null });
    const name = getLocalizedEnemyName(mobileType, enemyDisplayName(mobileType) ?? 'The beast');
    say(
      t('parley.passive.beastCalmed', '{name} is calmed by your {skill} skill.', {
        name,
        skill: skillName(lang),
      }),
    );
    tallySkill(playerEntity, lang, 3);
    return { pacified: true, lang };
  }

  tallySkill(playerEntity, lang, 1);
  return { pacified: false, lang };
}

/**
 * Hybrid transparent success chance (5..100%) for Parley dialogue actions.
 */
export function parleyActionChance(playerEntity, foe, baseDifficulty = 40) {
  const lang = parleyLanguageSkill(foe?.entity);
  const state = ensureParleyState(foe, playerEntity);
  const per = liveStat(playerEntity, 'personality');
  const langTerm = lang >= 0 ? skillValue(playerEntity, lang) : Math.trunc(per / 2);
  const perTerm = Math.trunc(per / 5);
  const rapportTerm = Math.trunc((state.rapport - 30) * 0.6);
  const bonus = comprehendLanguagesChance(playerEntity) + bestiaryMasteryPacifyBonus(playerEntity, foe?.entity).langBonus;
  return Math.max(5, Math.min(100, Math.round(langTerm + perTerm + rapportTerm + bonus - baseDifficulty)));
}

/**
 * Adjusts foe Rapport (0..100). If a negative change drops Rapport to 0,
 * the truce breaks and the foe turns hostile again.
 */
export function adjustParleyRapport(foe, playerEntity, delta, { playerFeet = null } = {}) {
  const state = ensureParleyState(foe, playerEntity);
  state.rapport = Math.max(0, Math.min(100, Math.round(state.rapport + delta)));
  if (delta < 0 && state.rapport <= 0 && foe?.ai) {
    foe.ai.isHostile = true;
    foe.ai.makeEnemyHostileToAttacker?.(PLAYER_TARGET, playerFeet ?? null);
    resetAllyTeamOnPlayerAttack(foe.ai, foe.entity, foe.mobileType);
    return { broken: true, rapport: 0 };
  }
  return { broken: false, rapport: state.rapport };
}
