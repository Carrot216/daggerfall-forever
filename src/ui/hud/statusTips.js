// STATUS-TIPS (2026-10-20, Dudey: "make every other icon of debuffs, buffs, hunger etc hoverable when hovering over
// it with the mouse so it tells you in a toolbox like in the inventory what it does") - WHAT A TILE OF THE STATUS WIDGET
// SAYS UNDER THE POINTER. Pure: a tile (ui/hud/hudStatus.js statusTiles) and the entity in, a tip out -
// `{ title, meta, lines, foot }`, which ui/hud/hudTip.js draws as the pack's own hover card.
//
// A spell says what each of its effects does, from the live entries that carry its bundle (systems/effects.js - the
// entry's kind and, where it has them, its attribute and magnitude); a need says what it is and what it costs now (the
// one survival entry's attribute changes, needs.js applySurvivalMods); a disease what it wears down (diseases.js
// DISEASE_DATA's own columns). Nothing here is drawn: no colour, no node.

import { DISEASE_NAMES, DISEASE_DATA } from '../../systems/diseases.js';
import { BOON, activeDrinkBuff } from '../../systems/survival/needs.js';
import { t } from '../../systems/textManager.js'; // L10N4: HEARTY-MEAL's line in the player's language
import { LEVEL_WORDS, drinkBuffEffect } from '../../systems/survival/status.js';
import { STIFF_PENALTY } from '../../systems/survival/rest.js';
import { WILD_TEXT, zoneWord } from '../../systems/wild/wildZone.js';
import { zoneSafe, ZONE_SAFE_TEXT } from '../../systems/wild/zoneSafe.js'; // ZONE-SAFE: a settlement's streets are peace
import { madeLevelRule } from '../../systems/madeLevel.js'; // EVENT-RULES: what a world event's made level holds
import { REGEN_HELD_HURT_MS, regenHeldNow } from '../../systems/courtRules.js';
import { PVP_POTION_MS } from '../../combat/pvpPotions.js'; // POTION-CLOCK: the wait a made level's potions keep
import { SD_REZ_MS } from '../../net/superDungeon/sdLaw.js'; // SD-REZ: the Hour's window for a friend's Resurrect
import { SD_REZ_PAGE_SLACK_MS } from '../../systems/superDungeon/sdSlots.js'; // AUDIT WORLD-EVENTS L1-5: the page's own part of it
import { mentorTipCard } from '../../systems/mentorText.js'; // MENTOR2: the mentor's tile, in its own words
import { EG_DOWN_MS } from '../../net/eliteGates/egBrain.js'; // AUDIT WORLD-EVENTS L1-4: a fall's window to be raised in (the Ketch's KT_DOWN_MS pinned equal)
import { LIVING_WORDS } from '../../systems/living/livingWords.js';
import { chronoHasteBonuses } from '../../systems/skills/builtinChronomancy.js';
import { shownSpellName } from '../../systems/loot/loot.js';
import { calculateCastCost } from '../../systems/spellcost.js';
import { resolveCastPayment } from '../../systems/spell/castPayment.js';
import { ELEMENT_DESCRIPTIONS, targetDescriptionOf } from '../spell/spellIcons.js';
import { itemNameParts, conditionPercentage, alchemyBottleLines, weaponPoisonLines } from '../../systems/item/itemInfo.js';
import { isEnchanted } from '../../systems/inventory.js';
import { itemIsIdentified } from '../../systems/tradeModes.js';
import { magicPowersLines } from '../../systems/item/itemPowers.js';

/** The attributes as the sheet names them. */
export const STAT_WORDS = Object.freeze({
  strength: 'Strength',
  intelligence: 'Intelligence',
  willpower: 'Willpower',
  agility: 'Agility',
  endurance: 'Endurance',
  personality: 'Personality',
  speed: 'Speed',
  luck: 'Luck',
});
const statWord = (k) => STAT_WORDS[k] ?? String(k ?? '');
/** ElementalResistance's subtypes (DFU ElementTypes order for the resist family). */
const RESIST_WORDS = Object.freeze(['fire', 'frost', 'poison', 'shock', 'magic']);

/** The words for a tile's frame kind. */
export const TIP_KIND_WORDS = Object.freeze({
  buff: 'Buff',
  debuff: 'Debuff',
  set: 'Set power',
  warn: 'Need',
  danger: 'Need',
  more: 'More effects',
});

/** What one live effect entry does, in a sentence - or null for an entry that says nothing a player can use. */
export const ENTRY_WORDS = Object.freeze({
  fortifyAttribute: (a) =>
    Number.isFinite(a.magnitude) ? `Raises ${statWord(a.stat)} by ${a.magnitude}.` : `Raises ${statWord(a.stat)}.`,
  drainAttribute: (a) =>
    Number.isFinite(a.magnitude) ? `Lowers ${statWord(a.stat)} by ${a.magnitude}.` : `Lowers ${statWord(a.stat)}.`,
  transferAttribute: (a) => `Takes ${statWord(a.stat)} from you.`,
  continuousDamage: () => 'Damages your health every round.',
  continuousDamageFatigue: () => 'Drains your fatigue every round.',
  continuousDamageSpellPoints: () => 'Drains your magicka every round.',
  regenerate: () =>
    regenHeldNow()
      ? t(
          'madeRules.regenTip',
          'Restores health every round - held here: half, and none for {s} seconds after you are hurt.',
          { s: REGEN_HELD_HURT_MS / 1000 },
        )
      : 'Restores health every round.', // EVENT-RULES: never a promise the place breaks
  paralyze: () => 'You cannot move.',
  shield: (a) =>
    Number.isFinite(a.shieldRemaining)
      ? t('status.absorbsMore', 'Absorbs {n} more damage.', { n: Math.max(0, Math.round(a.shieldRemaining)) })
      : t('status.absorbs', 'Absorbs damage.'),
  boneArmor: (a) => ENTRY_WORDS.shield(a),
  elementalResistance: (a) =>
    `Resists ${RESIST_WORDS[a.element] ?? 'the element'}${Number.isFinite(a.chance) ? ` (${a.chance}% chance)` : ''}.`,
  slowfall: () => 'You fall slowly and take no damage from a fall.',
  waterWalking: () => 'You can walk on water.',
  waterBreathing: () => 'You can breathe under water.',
  levitate: () => 'You float and can move through the air.',
  chameleonNormal: () => 'You blend in: enemies find it harder to see you.',
  chameleonTrue: () => 'You blend in: enemies find it harder to see you.',
  invisNormal: () => 'You are invisible.',
  invisTrue: () => 'You are invisible.',
  shadeNormal: () => 'You are a shade: enemies find it harder to see you.',
  shadeTrue: () => 'You are a shade: enemies find it harder to see you.',
  freeAction: () => 'You cannot be paralyzed.',
  jumping: () => 'You jump higher.',
  climbing: () => 'You climb more easily.',
  detectMagic: () => 'Shows magic items nearby on your compass.',
  detectEnemy: () => 'Shows enemies nearby on your compass.',
  detectTreasure: () => 'Shows treasure nearby on your compass.',
  silenced: () => 'You cannot cast spells.',
  light: () => 'A light follows you.',
  soulTrap: () => 'A creature that dies under it gives up its soul to an empty soul gem.',
  disguise: () => t('necro.tip.disguise', 'Masks your undead nature and necromantic taint from mortals.'),
  chronoHaste: (a) => {
    const b = chronoHasteBonuses(a?.magnitude ?? 25);
    return t('status.chronoHaste', 'Speed +{speed}, Agility +{agility}, run speed +{run}%, cast speed +{cast}%.', {
      speed: b.speed,
      agility: b.agility,
      run: b.runPct,
      cast: b.castPct,
    });
  },
  chronoSlow: () => t('status.chronoSlow', 'Time dilated: Speed -25, Agility -20, cast speed -30%.'),
  chronoStasis: () => t('status.chronoStasis', 'Frozen in temporal stasis: cannot move, attack, or cast.'),
  planarVolley: (a) =>
    t('status.planarVolley', 'Planar Volley: bows deal +{dmg} magic damage and pierce material immunities.', {
      dmg: Math.max(2, Math.round((a?.magnitude ?? 8) * 0.25)),
    }),
  spellReflection: (a) =>
    Number.isFinite(a?.chance)
      ? t('status.spellReflectionChance', 'Reflects incoming spells back at the caster ({chance}% chance).', {
          chance: Math.round(a.chance),
        })
      : t('status.spellReflection', 'Reflects incoming spells back at the caster.'),
  openArmed: () => null,
  lockArmed: () => null,
});

const _customEntryWords = new Map();
export function registerStatusTip(kind, fn) {
  if (typeof kind === 'string' && kind && typeof fn === 'function') _customEntryWords.set(kind, fn);
}
export function unregisterStatusTip(kind) {
  _customEntryWords.delete(kind);
}
/** An entry kind with no sentence of its own, said from its name ("waterWalkingSilent" - "Water walking silent"). */
export const kindSaid = (kind) => {
  const s = String(kind ?? '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .trim();
  return s ? `${s.charAt(0).toUpperCase()}${s.slice(1)}.` : null;
};

/** Target-perspective wording for live effect entries shown on enemy HUD/Inspect. */
export const TARGET_ENTRY_WORDS = Object.freeze({
  fortifyAttribute: (a) =>
    Number.isFinite(a.magnitude)
      ? t('foeFx.fortifyAttrVal', 'Raises target {stat} by {n}.', { stat: statWord(a.stat), n: a.magnitude })
      : t('foeFx.fortifyAttr', 'Raises target {stat}.', { stat: statWord(a.stat) }),
  drainAttribute: (a) =>
    Number.isFinite(a.magnitude)
      ? t('foeFx.drainAttrVal', 'Lowers target {stat} by {n}.', { stat: statWord(a.stat), n: a.magnitude })
      : t('foeFx.drainAttr', 'Lowers target {stat}.', { stat: statWord(a.stat) }),
  transferAttribute: (a) =>
    t('foeFx.transferAttr', 'Drains {stat} from the target.', { stat: statWord(a.stat) }),
  continuousDamage: () => t('foeFx.contDmg', 'Deals health damage every round.'),
  continuousDamageFatigue: () => t('foeFx.contFat', 'Drains fatigue every round.'),
  continuousDamageSpellPoints: () => t('foeFx.contMp', 'Drains magicka every round.'),
  regenerate: () => t('foeFx.regen', 'Restores target health every round.'),
  paralyze: () => t('foeFx.paralyze', 'Target cannot move or act.'),
  shield: (a) =>
    Number.isFinite(a.shieldRemaining)
      ? t('foeFx.shieldVal', 'Absorbs {n} more damage.', { n: Math.max(0, Math.round(a.shieldRemaining)) })
      : t('foeFx.shield', 'Absorbs incoming damage.'),
  boneArmor: (a) => TARGET_ENTRY_WORDS.shield(a),
  elementalResistance: (a) =>
    t('foeFx.elemResist', 'Resists {elem}{chance}.', {
      elem: RESIST_WORDS[a.element] ?? 'elemental',
      chance: Number.isFinite(a.chance) ? ` (${a.chance}%)` : '',
    }),
  chameleonNormal: () => t('foeFx.chameleon', 'Target blends into surroundings.'),
  chameleonTrue: () => t('foeFx.chameleon', 'Target blends into surroundings.'),
  invisNormal: () => t('foeFx.invis', 'Target is invisible.'),
  invisTrue: () => t('foeFx.invis', 'Target is invisible.'),
  shadeNormal: () => t('foeFx.shade', 'Target is veiled in shadow.'),
  shadeTrue: () => t('foeFx.shade', 'Target is veiled in shadow.'),
  freeAction: () => t('foeFx.freeAction', 'Target cannot be paralyzed.'),
  silenced: () => t('foeFx.silenced', 'Target cannot cast spells.'),
  soulTrap: () => t('foeFx.soulTrap', 'If slain while active, captures soul into an empty soul gem.'),
  spellReflection: (a) =>
    Number.isFinite(a?.chance)
      ? t('foeFx.reflectChance', 'Reflects incoming spells ({chance}% chance).', { chance: Math.round(a.chance) })
      : t('foeFx.reflect', 'Reflects incoming spells.'),
  openArmed: () => null,
  lockArmed: () => null,
});

/** The sentences a spell's live entries say - each once, in their order. */
export function spellTipLines(entity, bundleId, { perspective = 'player' } = {}) {
  const out = [];
  if (bundleId == null) return out;
  const wordTable = perspective === 'target' ? TARGET_ENTRY_WORDS : ENTRY_WORDS;
  for (const a of entity?.activeEffects ?? []) {
    if (!a || a.ended || a.bundleId !== bundleId || a.instant) continue;
    if (a.kind === 'racialOverride') {
      if (a.racial === 'ancient_lichdom') {
        const lichLines = [
          t('necro.tip.ancientLich.vitals', 'Vitals: +250 Health, +500 Spell Points, +15 Magicka regen per round.'),
          t('necro.tip.ancientLich.stats', 'Attributes: +50 Intelligence & Willpower, -40 Personality.'),
          t('necro.tip.ancientLich.skills', 'Skills: +30 Mysticism, Destruction, Alteration.'),
          t('necro.tip.ancientLich.combat', 'Combat: Immune to weapons below Mithril; 80% arrow mitigation; Immune to Paralysis, Disease, Poison.'),
          t('necro.tip.ancientLich.survival', 'Undeath: No need to eat, drink, breathe or sleep; immune to climate exposure.'),
          t('necro.tip.holy', 'Weakness: Holy ground burns the undead soul.'),
          t('necro.tip.phylactery', 'Phylactery: Bound soul reconstitutes upon mortal destruction.'),
        ];
        for (const line of lichLines) {
          if (!out.includes(line)) out.push(line);
        }
        continue;
      }
      if (a.racial === 'lichdom') {
        const lichLines = [
          t('necro.tip.lich.vitals', 'Vitals: +100 Health, +250 Spell Points, +5 Magicka regen per round.'),
          t('necro.tip.lich.stats', 'Attributes: +25 Intelligence & Willpower, -20 Personality.'),
          t('necro.tip.lich.skills', 'Skills: +15 Mysticism, Destruction, Alteration.'),
          t('necro.tip.lich.combat', 'Combat: Immune to normal weapons (Silver+ required); 50% arrow mitigation; Immune to Paralysis, Disease, Poison.'),
          t('necro.tip.lich.survival', 'Undeath: No need to eat, drink, breathe or sleep; immune to climate exposure.'),
          t('necro.tip.holy', 'Weakness: Holy ground burns the undead soul.'),
          t('necro.tip.phylactery', 'Phylactery: Bound soul reconstitutes upon mortal destruction.'),
        ];
        for (const line of lichLines) {
          if (!out.includes(line)) out.push(line);
        }
        continue;
      }
    }
    let say = null;
    if (_customEntryWords.has(a.kind)) {
      try {
        say = _customEntryWords.get(a.kind)(a);
      } catch {
        say = null;
      }
    } else if (Object.hasOwn(wordTable, a.kind)) {
      say = wordTable[a.kind](a);
    } else if (perspective === 'target' && Object.hasOwn(ENTRY_WORDS, a.kind)) {
      say = ENTRY_WORDS[a.kind](a);
    } else {
      say = kindSaid(a.kind);
    }
    if (say && !out.includes(say)) out.push(say);
  }
  return out;
}

/** A disease's columns in words: what it wears down each day. */
export function diseaseLines(id) {
  const d = DISEASE_DATA[id];
  if (!d) return [];
  const stats = [
    ['STR', 'strength'],
    ['INT', 'intelligence'],
    ['WIL', 'willpower'],
    ['AGI', 'agility'],
    ['END', 'endurance'],
    ['PER', 'personality'],
    ['SPD', 'speed'],
    ['LUC', 'luck'],
  ]
    .filter(([c]) => d[c])
    .map(([, k]) => statWord(k));
  const pools = [
    ['HEA', 'health'],
    ['FAT', 'fatigue'],
    ['SPL', 'magicka'],
  ]
    .filter(([c]) => d[c])
    .map(([, w]) => w);
  const all = [...stats, ...pools];
  const list = all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all[all.length - 1]}` : (all[0] ?? '');
  return [
    list ? `Each day it wears down your ${list}.` : 'It wears you down each day.',
    'A temple healer, a potion or a Cure Disease spell cures it.',
  ];
}

/** A need's own words, by its key (survival/status.js survivalHudChips). */
const NEED_LINES = Object.freeze({
  hunger: 'Your body needs food. Eat something to ease it.',
  thirst: 'Your body needs water. Drink to ease it.',
  sleep: 'You need sleep. Rest in a bed or by a fire.',
  wet: 'Your clothes are wet. A fire or dry weather dries them, and wet clothes let the cold in.',
  temp: 'How hot or cold you feel. Clothing, shelter and a fire change it.',
  stiff: `A rough night left you stiff: Speed and Agility are ${STIFF_PENALTY} lower until it wears off.`,
  drunk: 'Lowers Agility, Intelligence, Willpower and Speed, and makes you a little friendlier.',
});
/** A boon's own words (needs.js BOON's numbers, and the hearth's). */
function boonLines(id, entity) {
  if (id === 'hearth') return ['A lit fire close by gives back fatigue while you are awake.'];
  if (id === 'meal') {
    const out = [t('survival.boon.mealTip', 'A hearty tavern meal: you stay fed and your thirst is held while it lasts.')];
    const pct = Math.round((entity?.survival?._heartyBonus ?? 0) * 100);
    if (pct > 0) out.push(t('survival.boon.mealCombatTip', '+{pct}% max fatigue and +2 HP per hour of rest.', { pct }));
    return out;
  }
  if (id === 'drink') {
    const db = activeDrinkBuff(entity?.survival);
    if (!db) return [];
    return [
      `${drinkBuffEffect(db)}.`,
      t('survival.drink.replaceTip', 'Drinking another tavern beverage replaces this bonus.'),
    ];
  }
  const b = BOON[id];
  if (!b) return [];
  return [
    `${Object.entries(b)
      .map(([k, n]) => `${n > 0 ? '+' : ''}${n} ${statWord(k)}`)
      .join(', ')}.`,
  ];
}
/** What every felt need takes from or adds to the attributes right now (the one survival entry), or null. */
export function needCostLine(entity) {
  const e = (entity?.activeEffects ?? []).find((a) => a?.kind === 'survival');
  const mods = Object.entries(e?.statMods ?? {}).filter(([, n]) => n);
  if (!mods.length) return null;
  const list = mods.map(([k, n]) => `${statWord(k)} ${n > 0 ? '+' : ''}${n}`).join(', ');
  return t('survival.tip.needsLeadTo', 'Your needs lead to: {mods}.', { mods: list });
}

/**
 * THE TIP for one tile. `extra` the widget's own words: `endHint` (the right-click to end a spell, where it may be
 * ended), `setLine(tile)` (a set power's tier in words - the HUD's, which knows the worn sets).
 * @param {any} tile  @param {any} entity  @param {{ endHint?: string, setLine?: (tile: any) => string|null }} [extra]
 */
export function statusTip(tile, entity, extra = {}) {
  if (!tile) return null;
  const meta = TIP_KIND_WORDS[tile.kind] ?? '';
  const lines = [];
  let foot = null;
  let title = String(tile.name ?? '');
  if (tile.key === 'more') {
    return {
      title,
      meta,
      lines: ['Not every effect fits on the screen. Make room or open your character sheet to see them all.'],
      foot: null,
    };
  }
  if (tile.key === 'wild') {
    title = zoneSafe() ? ZONE_SAFE_TEXT.chip : WILD_TEXT.chip;
    lines.push(String(tile.name ?? ''), zoneWord('chipTip')); // ETHER-WILD: the ground's own tip (the sea's past the Veil)
    lines.push(zoneSafe() ? ZONE_SAFE_TEXT.enter : ZONE_SAFE_TEXT.rule); // ZONE-SAFE: in a settlement's streets, their peace; elsewhere, where it is
    return { title, meta: 'Zone', lines, foot: tile.foot ? `Ring ${tile.foot}` : null };
  }
  if (tile.key === 'mentor') {
    // MENTOR2: what mentoring does now - the level fought at, the powers' share, the pupil's bonus
    const card = mentorTipCard(entity);
    return { title, meta: card.meta, lines: card.lines, foot: tile.foot ?? null };
  }
  if (tile.key === 'rules') {
    // EVENT-RULES: the made level's rules, every one it holds
    lines.push(...madeRulesLines(tile.level));
    return {
      title,
      meta: t('madeRules.meta', 'Event rules'),
      lines,
      foot: tile.foot ? t('madeRules.foot', 'Regeneration resumes in {foot}', { foot: tile.foot }) : null,
    };
  }
  if (tile.key === 'rested') {
    lines.push('You have slept through a night. This is how long until another night of sleep counts.');
    return { title, meta, lines, foot: tile.foot ? `${tile.foot} left` : null };
  }
  if (tile.key === 'road_intel') {
    lines.push(LIVING_WORDS.roadIntelHudTipAmbush());
    lines.push(LIVING_WORDS.roadIntelHudTipStealth());
    if (tile.regionName) lines.push(LIVING_WORDS.roadIntelHudTipRegion(tile.regionName));
    return {
      title: title || LIVING_WORDS.roadIntelHudName(),
      meta: LIVING_WORDS.roadIntelHudMeta(),
      lines,
      foot: tile.foot ? LIVING_WORDS.roadIntelHudFoot(tile.foot) : null,
    };
  }
  if (tile.key === 'sanctum_communion' || tile.key === 'road_blessing' || tile.key === 'apotheosis_apostasy' || tile.key === 'encumbrance' || tile.key === 'worn_gear') {
    const outLines = Array.isArray(tile.modLines) && tile.modLines.length ? tile.modLines : (tile.say ? [String(tile.say)] : []);
    return { title, meta: tile.modMeta || meta, lines: outLines, foot: tile.modFoot ?? tile.foot ?? null };
  }
  if (tile.key === 'poison') {
    lines.push('Poison is in your blood and works on you over time.', 'A Cure Poison spell or potion stops it.');
    return { title, meta, lines, foot: null };
  }
  if (tile.key === 'bleed') {
    lines.push('An open wound: you lose health with each tick.');
    return { title, meta, lines, foot: tile.foot ? `${tile.foot} ticks left` : null };
  }
  if (tile.key === 'staggered') {
    lines.push(t('hud.status.staggeredTip', 'Staggered: brief weapon/spell interruption and +15% damage taken.'));
    return { title, meta, lines, foot: tile.foot ? `${tile.foot} left` : null };
  }
  if (String(tile.key).startsWith('disease:')) {
    const id = Number(String(tile.key).slice(8));
    title = DISEASE_NAMES[id] ?? title;
    lines.push(...diseaseLines(id));
    return { title, meta: 'Disease', lines, foot: null };
  }
  if (String(tile.key).startsWith('need:')) {
    const k = String(tile.key).slice(5);
    if (k.startsWith('boon:')) {
      lines.push(...boonLines(k.slice(5), entity));
      const cost = needCostLine(entity);
      if (cost) lines.push(cost);
      return { title, meta: 'Boon', lines, foot: tile.foot ? `${tile.foot} left` : null };
    }
    if (NEED_LINES[k]) lines.push(NEED_LINES[k]);
    const level = tile.kind === 'danger' ? LEVEL_WORDS.danger : LEVEL_WORDS.warn;
    lines.push(`${level.charAt(0).toUpperCase()}${level.slice(1)}.`);
    const cost = needCostLine(entity);
    if (cost) lines.push(cost);
    return { title, meta, lines, foot: tile.foot && /\//.test(tile.foot) ? `Stage ${tile.foot}` : null };
  }
  if (String(tile.key).startsWith('set:')) {
    const said = extra.setLine?.(tile) ?? null;
    if (said) lines.push(said);
    lines.push(tile.recovering ? 'Recovering.' : 'Active.');
    return {
      title,
      meta: tile.set === 'technique' ? 'Weapon technique' : tile.set === 'martial' ? 'Specialization' : meta,
      lines,
      foot: tile.foot ? (tile.recovering ? `Ready in ${tile.foot}` : tile.foot) : null,
    }; // RPT1026-PROGRESS: a martial path's passive
  }
  if (String(tile.key).startsWith('spell')) {
    lines.push(...spellTipLines(entity, tile.bundle));
    if (!lines.length) lines.push(tile.kind === 'buff' ? 'A spell on you.' : 'A spell cast on you.');
    if (tile.item) foot = 'Lasts while you wear the item.';
    else if (tile.permanent || tile.foot === '∞') foot = t('necro.tip.permanent', 'Permanent');
    else if (tile.foot) foot = `${tile.foot} ${tile.foot === '1' ? 'round' : 'rounds'} left`;
    if (tile.endable && extra.endHint) lines.push(extra.endHint);
    return { title, meta, lines, foot };
  }
  if (String(tile.key).startsWith('mod:')) {
    const modLines = Array.isArray(tile.modLines) && tile.modLines.length
      ? tile.modLines
      : tile.say
        ? [String(tile.say)]
        : [];
    return {
      title,
      meta: tile.modMeta || t('hud.modEffect', 'Mod effect'),
      lines: modLines,
      foot: tile.modFoot ?? tile.foot ?? null,
    };
  }
  return { title, meta, lines, foot: tile.foot ?? null };
}

// ── EVENT-RULES: a world event's rules, said (2026-10-25) ─────────────────────────────────────────────────────────────
// The owner: "A lot of people are unhappy with the world event restrictions including the regen not working". The made
// levels (systems/madeLevel.js - the Burning Court, the Shattered Hour, the Spire, the Sky-Ketch) each hold a handful of
// the game's ways, and said so only as each was refused - a regeneration not at all. Now one tile stands first on the
// status widget while the player stands in one (ui/enhanced/enhancedHud.js), its name the place's, its tip every rule
// the place holds in plain words off the law's own table, and its foot the regeneration's pause while it runs.

/** The places, as the tile names them. */
export const MADE_LEVEL_PLACE = Object.freeze({
  court: () => t('madeRules.place.court', 'The Burning Court'),
  hour: () => t('madeRules.place.hour', 'The Shattered Hour'),
  spire: () => t('madeRules.place.spire', 'The Spire'),
  ketch: () => t('madeRules.place.ketch', 'The Sky-Ketch'),
});

/** Every rule a made level holds, in the law's order, as a player reads it - none for no level. Pure but for the language.
 *  @param {string|null|undefined} level @returns {string[]} */
export function madeRulesLines(level) {
  const r = (k) => madeLevelRule(level, k);
  if (!level || !Object.hasOwn(MADE_LEVEL_PLACE, level)) return [];
  const out = [];
  if (r('regen') === 'held')
    out.push(
      t('madeRules.regen', 'Regeneration heals at half strength, and not at all for {s} seconds after you are hurt.', {
        s: REGEN_HELD_HURT_MS / 1000,
      }),
    );
  if (r('save') === 'refused' && r('rest') === 'refused')
    out.push(t('madeRules.noSaveRest', 'No saving and no resting.'));
  if (r('automap') === 'off') out.push(t('madeRules.noMap', 'No map.'));
  if (r('mark') === 'refused')
    out.push(
      r('recall') === 'refused'
        ? t('madeRules.noMarkRecall', 'Mark and Recall do not work here.')
        : t('madeRules.noMark', 'Mark does not work here.'),
    );
  if (r('portalStone') === 'refused') out.push(t('madeRules.noPortal', 'No Portal Stone.'));
  if (r('companions') === 'out') out.push(t('madeRules.companions', 'Companions wait outside.'));
  if (r('potions') === 'timed')
    out.push(
      t('madeRules.potionClock', 'Each kind of potion waits {s} seconds after the last one.', {
        s: PVP_POTION_MS / 1000,
      }),
    );
  if (r('levitate') === 'banned')
    out.push(
      r('slowfall') === 'banned'
        ? t('madeRules.noFlightFall', 'No Levitate and no Slowfall.')
        : t('madeRules.noFlight', 'No Levitate.'),
    );
  if (r('techFlight') === 'refused')
    out.push(t('madeRules.techFlight', 'A weapon technique cannot carry you over a gap.'));
  if (r('runLeap') === 'refused') out.push(t('madeRules.runLeap', 'No running leap: every gap is a plain jump.'));
  if (r('avoidDeath') === 'refused') out.push(t('madeRules.avoidDeath', "Stendarr's mercy does not reach here."));
  if (r('unstuck') === 'refused') out.push(t('madeRules.noUnstuck', 'No /unstuck.')); // AUDIT WORLD-EVENTS L5-14: every rule the place holds - this one was never said
  if (r('unstuck') === 'wayHome') out.push(t('madeRules.unstuckHome', '/unstuck takes you out by the way home.'));
  const death = r('death');
  if (death === 'castOut') out.push(t('madeRules.castOut', 'A death casts you out before the gate.'));
  if (death === 'final')
    out.push(
      t(
        'madeRules.finalIn',
        'A death is final for this Abyss Dungeon - unless a party member raises you within {s} seconds.',
        { s: (SD_REZ_MS - SD_REZ_PAGE_SLACK_MS) / 1000 },
      ),
    ); // AUDIT WORLD-EVENTS L1-5: the page's minute, the body's (it said two minutes; the body was gone at one)
  if (death === 'fall')
    out.push(
      t(
        'madeRules.fallDown',
        'A death lays you down for {s} seconds: a party member can raise you there. Past it, you fall.',
        { s: EG_DOWN_MS / 1000 },
      ),
    ); // AUDIT WORLD-EVENTS L1-4: raise before the fall (the Spire's and the Ketch's window, one minute each)
  if (r('deathPenalty') === 'none') out.push(t('madeRules.noPenalty', 'A death costs you no gold.'));
  return out;
}

/** The made level's tile, or null for none: the place's name, and the regeneration's pause at its foot while it runs.
 *  @param {string|null|undefined} level @param {number} pausedMs @returns {{ level: string, name: string, foot: string|null }|null} */
export function madeRulesTile(level, pausedMs = 0) {
  if (!level || !Object.hasOwn(MADE_LEVEL_PLACE, level)) return null;
  return {
    level,
    name: MADE_LEVEL_PLACE[/** @type {'court'|'hour'|'spire'|'ketch'} */ (level)](),
    foot: pausedMs > 0 ? `${Math.ceil(pausedMs / 1000)}s` : null,
  };
}

/** Build a hover tip `{ title, meta, lines, foot }` for an enemy effect chip. */
export function foeEffectTip(chip, entity) {
  if (!chip) return null;
  if (chip.key === 'more') {
    return {
      title: chip.name || t('foeFx.moreTitle', 'More effects'),
      meta: t('foeFx.moreMeta', 'Status'),
      lines: [t('foeFx.moreLine', 'Open Unit Inspect to view all active effects on this target.')],
      foot: null,
    };
  }
  const meta = chip.meta || (chip.kind === 'buff'
    ? t('foeFx.metaBuff', 'Enemy Buff')
    : chip.kind === 'debuff'
      ? t('foeFx.metaDebuff', 'Enemy Debuff')
      : t('foeFx.metaStatus', 'Status'));
  const lines = [];
  if (chip.bundleId != null && entity) {
    lines.push(...spellTipLines(entity, chip.bundleId, { perspective: 'target' }));
  }
  if (!lines.length && chip.description) lines.push(String(chip.description));
  if (!lines.length && chip.sourceKind) {
    const s = Object.hasOwn(TARGET_ENTRY_WORDS, chip.sourceKind)
      ? TARGET_ENTRY_WORDS[chip.sourceKind]({})
      : kindSaid(chip.sourceKind);
    if (s) lines.push(s);
  }
  const foot = chip.permanent
    ? t('foeFx.permanent', 'Permanent')
    : chip.foot
      ? t('foeFx.remaining', 'Remaining: {time}', { time: chip.foot })
      : null;
  return { title: String(chip.name ?? ''), meta, lines, foot };
}

/** Build a hover tip `{ title, meta, lines, foot }` for a hotbar slot entry. */
export function hotbarSlotTip(viewEntry, entity = null) {
  if (!viewEntry || viewEntry.empty) return null;
  if (viewEntry.type === 'spell') {
    const sp = viewEntry.spell ?? viewEntry;
    const title = String(shownSpellName(sp) ?? viewEntry.name ?? '');
    const target = targetDescriptionOf(sp?.rangeType ?? viewEntry.rangeType ?? -1);
    const elem = ELEMENT_DESCRIPTIONS[sp?.element ?? viewEntry.element ?? -1] ?? null;
    let costMeta = null;
    if (viewEntry.spell && entity) {
      const spRes = calculateCastCost(viewEntry.spell, entity);
      const spCost = spRes?.freeCast ? 0 : (Number.isFinite(spRes?.sp) ? spRes.sp : 0);
      const pay = resolveCastPayment(entity, viewEntry.spell, spCost, { free: !!spRes?.freeCast, isFreeCast: !!spRes?.freeCast });
      costMeta = pay.health > 0 && pay.magicka === 0
        ? t('hud.hotbar.costHp', '{n} HP', { n: pay.health })
        : t('hud.hotbar.costSp', '{n} SP', { n: pay.magicka });
    }
    const meta = [target, elem, costMeta].filter(Boolean).join(' · ');
    const lines = [];
    if (viewEntry.ghost) lines.push(t('hud.hotbar.spellGone', 'No longer in spellbook.'));
    const foot = t('hud.hotbar.spellFoot', 'Press key to cast · Right-click to clear');
    return { title, meta, lines, foot };
  }
  if (viewEntry.type === 'kit') {
    return { title: String(viewEntry.name ?? ''), meta: t('hud.hotbar.kitMeta', 'Toolkit'), lines: [], foot: null };
  }
  const it = viewEntry.item;
  const title = it ? (itemNameParts(it).name || viewEntry.name || '') : String(viewEntry.name ?? '');
  const metaParts = [];
  if (viewEntry.count != null) metaParts.push(`×${viewEntry.count}`);
  if (Number.isFinite(viewEntry.condition)) metaParts.push(`${Math.round(viewEntry.condition)}%`);
  else if (it && Number.isFinite(it.maxCondition) && it.maxCondition > 0) metaParts.push(`${conditionPercentage(it)}%`);
  const lines = [];
  if (it) {
    if (isEnchanted(it) && !itemIsIdentified(it)) {
      lines.push(t('inventory.search.tagUnidentified', 'Unidentified'));
    } else if (isEnchanted(it)) {
      try {
        lines.push(...magicPowersLines(it, { identified: true }).slice(0, 4));
      } catch { /* ignore */ }
    }
    lines.push(...alchemyBottleLines(it).slice(0, 4));
    lines.push(...weaponPoisonLines(it).slice(0, 4));
  } else if (viewEntry.ghost) {
    lines.push(t('hud.hotbar.itemGone', 'Out of stock in pack.'));
  }
  const foot = t('hud.hotbar.itemFoot', 'Press key to use or equip · Right-click to clear');
  return { title, meta: metaParts.join(' · '), lines, foot };
}
