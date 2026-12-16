// Parley & Tongues — Stage 3 Companion Store, Slot Caps, Persistence & Party Adapter.
// Stored strictly in modData['dff.parley'] (v: 1); never mutates root save schema.

import { skillValue, skillName, tallySkill } from '../skills.js';
import { liveStat } from '../statMods.js';
import { registerModSaveData } from '../modSaveData.js';
import { addItem } from '../inventory.js';
import { getRandomFullName, monsterName, GENDERS } from '../../characters/nameHelper.js';
import { SOUND } from '../soundClips.js';
import { t } from '../textManager.js';
import {
  PARLEY_COMPANION_PREFIX,
  PARLEY_REST_MINUTES,
  PARLEY_SAVE_VENDOR,
  parleyEnabled,
  parleyRecruitingEnabled,
} from './parleyConfig.js';
import {
  canParleyInteract,
  parleyLanguageSkill,
  parleyArchetype,
  parleyFoeName,
  ensureParleyState,
  parleyActionChance,
  adjustParleyRapport,
} from './parleyCore.js';

export const PARLEY_STANCES = Object.freeze(['follow', 'wait', 'defensive', 'aggressive']);

const TINY_VERMIN_CAREERS = new Set([0, 3, 4, 6, 20]); // Rat, Giant Bat, Giant Rat, Spider, Giant Scorpion
const BOSS_TIER_CAREERS = new Set([31, 33]); // Daedra Lord, Ancient Lich

const EPITHET_KEYS = Object.freeze([
  null,
  'parley.epithet.1',
  'parley.epithet.2',
  'parley.epithet.3',
  'parley.epithet.4',
  'parley.epithet.5',
  'parley.epithet.6',
]);
const EPITHET_DEFAULTS = Object.freeze([
  '',
  'the Bold',
  'the Steadfast',
  'the Keen',
  'the Fierce',
  'the Loyal',
  'the Silent',
]);

let _state = { v: 1, nextId: 1, companions: [] };
let _standReasonProvider = null;

export function setParleyStandReasonProvider(fn) {
  _standReasonProvider = typeof fn === 'function' ? fn : null;
}

export function parleyWaitingReason(comp, { ignoreState = false } = {}) {
  if (!comp || !_standReasonProvider) return null;
  if (!ignoreState && comp.state !== 'with') return null;
  return _standReasonProvider(comp) ?? null;
}

export const isParleyCompanionKey = (key) => typeof key === 'string' && key.startsWith(PARLEY_COMPANION_PREFIX);
export const parleyIdOfKey = (key) => (isParleyCompanionKey(key) ? key.slice(PARLEY_COMPANION_PREFIX.length) : null);
export const isMonsterCompanion = (comp) => !comp?.isClass;
export const isPackCapable = (comp) => !TINY_VERMIN_CAREERS.has(Number(comp?.careerIndex));

export function parleyDisplayName(comp) {
  if (!comp) return '';
  const base = String(comp.baseName || 'Companion');
  const idx = Number(comp.epithetIdx) | 0;
  if (idx > 0 && idx < EPITHET_KEYS.length) {
    const ep = t(EPITHET_KEYS[idx], EPITHET_DEFAULTS[idx]);
    if (ep) return `${base} ${ep}`;
  }
  return base;
}

export function parleyStanceLabel(stance) {
  switch (stance) {
    case 'wait':
      return t('parley.stance.wait', 'Wait Here');
    case 'defensive':
      return t('parley.stance.defensive', 'Defensive');
    case 'aggressive':
      return t('parley.stance.aggressive', 'Aggressive');
    default:
      return t('parley.stance.follow', 'Follow');
  }
}

/**
 * Total Parley companion cap from live Personality (1..4):
 * <40: 1, 40-69: 2, 70-99: 3, 100+: 4.
 */
export function parleyPersonalityCap(playerEntity) {
  const per = liveStat(playerEntity, 'personality');
  return Math.max(1, Math.min(4, Math.floor((per + 20) / 30)));
}

/**
 * Per-tongue Parley companion cap from governing language skill:
 * <35: 0, 35-64: 1, 65-94: 2, 95+: 3.
 */
export function parleyLanguageCap(playerEntity, langSkill) {
  if (langSkill == null || langSkill < 0) return 0;
  const sk = skillValue(playerEntity, langSkill);
  if (sk < 35) return 0;
  if (sk < 65) return 1;
  if (sk < 95) return 2;
  return 3;
}

export function parleySlotStatus(playerEntity, langSkill) {
  const totalCap = parleyPersonalityCap(playerEntity);
  const langCap = parleyLanguageCap(playerEntity, langSkill);
  const totalActive = _state.companions.length;
  const langActive =
    langSkill != null && langSkill >= 0
      ? _state.companions.filter((c) => c.langSkill === langSkill).length
      : 0;
  const canRecruitSlot = langCap > 0 && langActive < langCap && totalActive < totalCap;
  return { totalActive, totalCap, langActive, langCap, canRecruitSlot };
}

function sanitizeItems(rawItems) {
  if (!Array.isArray(rawItems)) return [];
  const out = [];
  for (const it of rawItems) {
    if (!it || typeof it !== 'object') continue;
    const copy = structuredClone(it);
    delete copy.equipSlot;
    out.push(copy);
  }
  return out;
}

function sanitizeCompanion(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : null;
  const mobile = Number(raw.mobile);
  if (!id || !Number.isInteger(mobile) || mobile < 0) return null;
  const maxHealth = Math.max(10, Math.round(Number(raw.maxHealth) || 40));
  const rawHp = raw.health == null ? maxHealth : Number(raw.health);
  const health = Number.isFinite(rawHp) && rawHp > 0 ? Math.min(maxHealth, Math.round(rawHp)) : null;
  const stance = PARLEY_STANCES.includes(raw.stance) ? raw.stance : 'follow';
  const state = ['with', 'away', 'resting'].includes(raw.state) ? raw.state : 'with';
  const until = state === 'resting' && Number.isFinite(raw.until) ? Math.round(raw.until) : null;
  return {
    id,
    mobile,
    careerIndex: Number.isInteger(raw.careerIndex) ? raw.careerIndex : mobile,
    isClass: Boolean(raw.isClass),
    gender: raw.gender === 'female' ? 'female' : 'male',
    baseName: typeof raw.baseName === 'string' && raw.baseName.trim() ? raw.baseName.trim().slice(0, 40) : 'Companion',
    epithetIdx: Math.max(0, Math.min(EPITHET_KEYS.length - 1, Number(raw.epithetIdx) | 0)),
    langSkill: Number.isInteger(raw.langSkill) ? raw.langSkill : -1,
    archetype: typeof raw.archetype === 'string' ? raw.archetype : 'humanoid',
    level: Math.max(1, Math.round(Number(raw.level) || 1)),
    xp: Math.max(0, Math.round(Number(raw.xp) || 0)),
    health,
    maxHealth,
    loyalty: Math.max(0, Math.min(100, Math.round(Number(raw.loyalty) || 60))),
    stance,
    state,
    until,
    person: Number.isInteger(raw.person) ? raw.person >>> 0 : null,
    folk: raw.folk ?? null,
    items: sanitizeItems(raw.items),
  };
}

export function sanitizeParleySaveData(raw) {
  if (!raw || typeof raw !== 'object' || Number(raw.v) !== 1) {
    return { v: 1, nextId: 1, companions: [] };
  }
  const companions = [];
  const seen = new Set();
  if (Array.isArray(raw.companions)) {
    for (const c of raw.companions) {
      const clean = sanitizeCompanion(c);
      if (clean && !seen.has(clean.id)) {
        seen.add(clean.id);
        companions.push(clean);
      }
    }
  }
  const nextId = Math.max(companions.length + 1, Math.round(Number(raw.nextId) || 1));
  return { v: 1, nextId, companions };
}

registerModSaveData(PARLEY_SAVE_VENDOR, {
  newSaveData: () => ({ v: 1, nextId: 1, companions: [] }),
  getSaveData: () => structuredClone(_state),
  restoreSaveData: (raw) => {
    _state = sanitizeParleySaveData(raw);
  },
});

export const getParleyCompanions = () => _state.companions;
export const getParleyCompanion = (id) => _state.companions.find((c) => c.id === id) ?? null;

export function _resetParleyPartyForTests() {
  _state = { v: 1, nextId: 1, companions: [] };
  _standReasonProvider = null;
}

/**
 * Checks whether a pacified foe can be recruited right now.
 */
export function canRecruitParleyFoe(foe, playerEntity) {
  if (!parleyEnabled() || !parleyRecruitingEnabled()) {
    return { ok: false, reason: 'disabled', chance: 0, message: '' };
  }
  if (!canParleyInteract(foe) || foe.ai?.isHostile !== false) {
    return { ok: false, reason: 'ineligible', chance: 0, message: '' };
  }
  const lang = parleyLanguageSkill(foe.entity);
  if (lang < 0) {
    return {
      ok: false,
      reason: 'noLanguage',
      chance: 0,
      message: t('parley.recruit.noLang', 'You lack a shared tongue to bind them to your service.'),
    };
  }
  const slots = parleySlotStatus(playerEntity, lang);
  if (slots.langCap <= 0) {
    return {
      ok: false,
      reason: 'skillTooLow',
      chance: 0,
      message: t('parley.recruit.needSkill', 'Requires {skill} 35+ to recruit this creature.', {
        skill: skillName(lang),
      }),
    };
  }
  if (slots.langActive >= slots.langCap) {
    return {
      ok: false,
      reason: 'langSlotsFull',
      chance: 0,
      message: t('parley.recruit.langFull', 'Your {skill} companion slots are full ({cur}/{max}).', {
        skill: skillName(lang),
        cur: slots.langActive,
        max: slots.langCap,
      }),
    };
  }
  if (slots.totalActive >= slots.totalCap) {
    return {
      ok: false,
      reason: 'totalSlotsFull',
      chance: 0,
      message: t('parley.recruit.totalFull', 'Your Personality companion slots are full ({cur}/{max}).', {
        cur: slots.totalActive,
        max: slots.totalCap,
      }),
    };
  }

  const pLvl = Math.max(1, Number(playerEntity?.level) || 1);
  const fLvl = Math.max(1, Number(foe.entity?.level) || 1);
  if (fLvl > pLvl + 3) {
    return {
      ok: false,
      reason: 'levelTooHigh',
      chance: 0,
      message: t('parley.recruit.tooStrong', 'They are far too seasoned to follow you (Lv.{lvl}).', { lvl: fLvl }),
    };
  }
  if (BOSS_TIER_CAREERS.has(foe.entity?.careerIndex) && skillValue(playerEntity, lang) < 75) {
    return {
      ok: false,
      reason: 'tooPowerful',
      chance: 0,
      message: t('parley.recruit.needMastery', 'Requires {skill} 75+ to command such a mighty entity.', {
        skill: skillName(lang),
      }),
    };
  }

  const state = ensureParleyState(foe, playerEntity);
  if (state.rapport < 50) {
    return {
      ok: false,
      reason: 'lowRapport',
      chance: 0,
      message: t('parley.recruit.lowRapport', 'Requires at least 50% Rapport (Friendly) to recruit.'),
    };
  }

  const chance = parleyActionChance(playerEntity, foe, 25);
  return { ok: true, reason: 'ready', chance, message: '' };
}

const isFemaleFoe = (foe) => {
  const g = foe?.gender ?? foe?.entity?.gender;
  return g === 'female' || g === GENDERS.Female;
};

function generateCompanionName(foe, regionIndex) {
  try {
    const g = isFemaleFoe(foe) ? GENDERS.Female : GENDERS.Male;
    if (foe?.entity?.isClass) {
      const n = getRandomFullName(Number.isInteger(regionIndex) ? regionIndex : 0);
      if (n && n.trim()) return n.trim();
    } else {
      const n = monsterName(g);
      if (n && n.trim()) return n.trim();
    }
  } catch {
    /* headless unit test fallback when NameGen banks aren't initialized */
  }
  return parleyFoeName(foe);
}

/**
 * Recruits a pacified foe into the persistent Parley party.
 * Caller is responsible for retiring the original room foe cleanly (no corpse/loot).
 */
export function recruitParleyCompanion(
  foe,
  playerEntity,
  { regionIndex = 0, playerFeet = null, roll01 = Math.random() } = {},
) {
  const gate = canRecruitParleyFoe(foe, playerEntity);
  if (!gate.ok) {
    return { ok: false, broken: false, companion: null, message: gate.message };
  }

  const name = parleyFoeName(foe);
  if (roll01 * 100 >= gate.chance) {
    const adj = adjustParleyRapport(foe, playerEntity, -12, { playerFeet });
    return {
      ok: false,
      broken: adj.broken,
      companion: null,
      message: adj.broken
        ? t('parley.passage.broken', '{name} loses patience and attacks!', { name })
        : t('parley.recruit.failed', '{name} declines to join your company. Rapport drops to {rapport}%.', {
            name,
            rapport: adj.rapport,
          }),
    };
  }

  const lang = parleyLanguageSkill(foe.entity);
  const state = ensureParleyState(foe, playerEntity);
  const id = `p${_state.nextId++}`;
  const maxHp = Math.max(15, Math.round(Number(foe.entity?.maxHealth) || 40));
  const hp = Math.max(1, Math.min(maxHp, Math.round(Number(foe.entity?.health) || maxHp)));
  const baseName = generateCompanionName(foe, regionIndex);

  const comp = {
    id,
    mobile: foe.mobileType ?? foe.entity?.mobileType ?? 7,
    careerIndex: foe.entity?.careerIndex ?? foe.mobileType ?? 7,
    isClass: Boolean(foe.entity?.isClass),
    gender: isFemaleFoe(foe) ? 'female' : 'male',
    baseName,
    epithetIdx: 0,
    langSkill: lang,
    archetype: parleyArchetype(foe.entity, lang),
    level: Math.max(1, Math.round(Number(foe.entity?.level) || 1)),
    xp: 0,
    health: hp,
    maxHealth: maxHp,
    loyalty: Math.max(60, Math.min(100, state.rapport)),
    stance: 'follow',
    state: 'with',
    until: null,
    person: Number.isInteger(foe.person) ? foe.person >>> 0 : null,
    folk: foe.folk ?? null,
    items: [],
  };

  _state.companions.push(comp);
  if (lang >= 0) tallySkill(playerEntity, lang, 3);

  return {
    ok: true,
    broken: false,
    companion: comp,
    sound: SOUND.LevelUp,
    message: t('parley.recruit.success', '{name} joins you as a companion!', {
      name: parleyDisplayName(comp),
    }),
  };
}

export function setParleyCompanionStance(id, stance) {
  const c = getParleyCompanion(id);
  if (!c || !PARLEY_STANCES.includes(stance)) return false;
  c.stance = stance;
  return true;
}

export function cycleParleyCompanionEpithet(id) {
  const c = getParleyCompanion(id);
  if (!c) return null;
  c.epithetIdx = (c.epithetIdx + 1) % EPITHET_KEYS.length;
  return parleyDisplayName(c);
}

export function sendParleyCompanionAway(id) {
  const c = getParleyCompanion(id);
  if (!c || c.state !== 'with') return false;
  c.state = 'away';
  return true;
}

export function callParleyCompanion(id, nowMinutes = 0) {
  const c = getParleyCompanion(id);
  if (!c) return { ok: false, reason: 'missing' };
  if (c.state === 'resting') {
    if (c.until != null && nowMinutes < c.until) {
      return { ok: false, reason: 'resting', minsLeft: Math.max(1, Math.ceil(c.until - nowMinutes)) };
    }
    c.until = null;
    c.health = c.maxHealth;
  }
  c.state = 'with';
  return { ok: true };
}

function transferItemsToPlayer(comp, playerEntity) {
  if (!comp || !Array.isArray(comp.items) || !comp.items.length || !playerEntity) return 0;
  playerEntity.items ??= [];
  let moved = 0;
  for (const it of comp.items) {
    if (!it || typeof it !== 'object') continue;
    delete it.equipSlot;
    addItem(playerEntity.items, it);
    moved += 1;
  }
  comp.items.length = 0;
  return moved;
}

export function dismissParleyCompanion(id, playerEntity) {
  const idx = _state.companions.findIndex((c) => c.id === id);
  if (idx < 0) return { ok: false, returnedCount: 0, name: '' };
  const [comp] = _state.companions.splice(idx, 1);
  const returnedCount = transferItemsToPlayer(comp, playerEntity);
  return { ok: true, returnedCount, name: parleyDisplayName(comp) };
}

/**
 * Safely returns all items from all Parley companion packs into playerEntity.items
 * when the feature or recruiting is toggled OFF mid-game.
 */
export function rescueAllParleyCompanionItems(playerEntity) {
  if (!playerEntity) return { returnedCount: 0 };
  let returnedCount = 0;
  for (const c of _state.companions) {
    returnedCount += transferItemsToPlayer(c, playerEntity);
  }
  return { returnedCount };
}

/**
 * Awards combat XP to a companion and levels it up (strictly capped at playerLevel).
 */
export function awardParleyCompanionXp(id, xpGain, playerEntity) {
  const c = getParleyCompanion(id);
  if (!c || !(xpGain > 0)) return false;
  c.xp += Math.round(xpGain);
  const pLvl = Math.max(1, Number(playerEntity?.level) || 1);
  let leveled = false;
  while (c.xp >= 100 && c.level < pLvl) {
    c.xp -= 100;
    c.level += 1;
    c.maxHealth += 8;
    c.health = Math.min(c.maxHealth, (c.health ?? c.maxHealth) + 8);
    c.loyalty = Math.min(100, c.loyalty + 5);
    leveled = true;
  }
  if (c.level >= pLvl && c.xp > 100) c.xp = 100;
  return leveled;
}

/**
 * Returns the createCrewAshore-compatible party adapter for Parley companions.
 */
export function createParleyPartyAdapter({ onWake = null, shouldStand = null } = {}) {
  const _members = new Map();
  const memberOf = (c) => {
    let m = _members.get(c.id);
    if (!m) {
      m = { key: `${PARLEY_COMPANION_PREFIX}${c.id}`, boat: 'parley', name: c.id };
      _members.set(c.id, m);
    }
    m.title = parleyDisplayName(c);
    m.mobile = c.mobile;
    m.gender = c.gender;
    m.health = c.health ?? c.maxHealth;
    m.maxHealth = c.maxHealth;
    m.person = c.person;
    m.folk = c.folk;
    m._parleyComp = c;
    return m;
  };

  return {
    get party() {
      const liveIds = new Set(_state.companions.map((c) => c.id));
      for (const id of _members.keys()) {
        if (!liveIds.has(id)) _members.delete(id);
      }
      return _state.companions
        .filter((c) => c.state === 'with' && (!shouldStand || shouldStand(c)))
        .map(memberOf);
    },
    wake(now) {
      for (const c of _state.companions) {
        if (c.state === 'resting' && c.until != null && now >= c.until) {
          c.state = 'with';
          c.until = null;
          c.health = c.maxHealth;
          onWake?.(c);
        }
      }
    },
    knock(_boat, id, now) {
      const c = getParleyCompanion(id);
      if (!c || c.state !== 'with') return false;
      c.state = 'resting';
      c.until = now + PARLEY_REST_MINUTES;
      c.health = null;
      c.loyalty = Math.max(10, c.loyalty - 10);
      return true;
    },
    hurt(_boat, id, health, maxHealth) {
      const c = getParleyCompanion(id);
      if (!c) return;
      if (Number.isFinite(maxHealth) && maxHealth > 0) c.maxHealth = Math.round(maxHealth);
      if (Number.isFinite(health) && health > 0) {
        c.health = Math.min(c.maxHealth, Math.round(health));
      }
    },
    isAshore(_boat, id) {
      const c = getParleyCompanion(id);
      return !!c && c.state === 'with' && (!shouldStand || shouldStand(c));
    },
    packOf(id) {
      const c = getParleyCompanion(id);
      return c ? (c.items ??= []) : null;
    },
  };
}
