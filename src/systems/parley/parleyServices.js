// Parley & Tongues — Roleplay interactions & services for pacified creatures.
// Stage 1: Converse & Study, Offer Gift, Negotiate Safe Passage, Dungeon/World Guidance.

import { SKILLS, skillValue, tallySkill } from '../skills.js';
import { liveStat } from '../statMods.js';
import { recordBestiaryPacify } from '../bestiary/bestiaryStore.js';
import { isPotion, TEMPLATES } from '../item/itemKinds.js';
import { addItem, addGoldPieces } from '../inventory.js';
import { setItemFields, mintCondition, itemValueOf } from '../item/itemTemplates.js';
import { equipTableOf } from '../equip.js';
import { isFood } from '../survival/food.js';
import { itemLongName } from '../item/itemInfo.js';
import { makePotion, POTION_RECIPES, potionRecipeKey } from '../potions.js';
import { cureAllDiseases, cureAllPoisons, maxFatigue } from '../effects.js';
import { computeEntityMods } from '../entityMods.js';
import { isAnyLich } from '../necromancy/lichdomStatus.js';
import { hasReadGrimoire } from '../necromancy/necroGrimoire.js';
import { SOUND } from '../soundClips.js';
import { getRegionState, getActiveCrises } from '../living/regionState.js';
import { t } from '../textManager.js';
import { SAFE_PASSAGE_RADIUS } from './parleyConfig.js';
import {
  parleyArchetype,
  parleyFoeName,
  parleyLanguageSkill,
  canParleyInteract,
  ensureParleyState,
  parleyActionChance,
  adjustParleyRapport,
  isBosmerGreenPact,
} from './parleyCore.js';

const isPos3 = (p) =>
  p != null &&
  typeof p.length === 'number' &&
  p.length >= 3 &&
  Number.isFinite(p[0]) &&
  Number.isFinite(p[1]) &&
  Number.isFinite(p[2]);

function isGiftableFood(item) {
  if (!item || item.questItem || item.isQuestItem || item.equipSlot != null) return false;
  if (isFood(item)) return true;
  const n = String(item.shortName || item.name || '').toLowerCase();
  return /\b(meat|rations|apple|orange|bread|fish|cheese|salted|ale|mead|wine|stew|tart|supper)\b/.test(n);
}

function isGiftableSoulGem(item) {
  if (!item || item.questItem || item.isQuestItem || item.equipSlot != null) return false;
  return item.templateIndex === TEMPLATES.Soul_trap && (!item.group || item.group === 'MiscItems' || item.group === 'MagicItems');
}

function isGiftablePotion(item) {
  if (!item || item.questItem || item.isQuestItem || item.equipSlot != null) return false;
  return isPotion(item) || Boolean(item.potionRecipeKey || (Array.isArray(item.alchemyEffects) && item.alchemyEffects.length > 0));
}

function consumeOneItem(list, item) {
  if (!Array.isArray(list) || !item) return false;
  const idx = list.indexOf(item);
  if (idx < 0) return false;
  if ((item.stackCount ?? 1) > 1) item.stackCount -= 1;
  else list.splice(idx, 1);
  return true;
}

/**
 * 1. Converse & Study: flavor response, +8 Rapport, +1 Bestiary study once per foe.
 */
export function parleyConverse(foe, playerEntity, { regionIndex = null } = {}) {
  const arch = parleyArchetype(foe?.entity);
  const name = parleyFoeName(foe);
  const state = ensureParleyState(foe, playerEntity);
  const lang = parleyLanguageSkill(foe?.entity);

  let studiedNow = false;
  if (!state.studied) {
    state.studied = true;
    studiedNow = true;
    recordBestiaryPacify(playerEntity, foe.entity, { regionIndex: regionIndex ?? playerEntity?.regionIndex ?? null });
    if (lang >= 0) tallySkill(playerEntity, lang, 1);
    adjustParleyRapport(foe, playerEntity, 8);
  }

  let text;
  switch (arch) {
    case 'orc':
      text = t('parley.greet.orc', '{name} grunts in grudging respect, resting a hand near its weapon.', { name });
      break;
    case 'sylvan':
      text = t('parley.greet.sylvan', '{name} inclines its head, listening to the cadence of your voice.', { name });
      break;
    case 'daedra':
      text = t('parley.greet.daedra', '{name} regards you with cold amusement from across the threshold.', { name });
      break;
    case 'giant':
      text = t('parley.greet.giant', '{name} rumbles low, watching your hands carefully.', { name });
      break;
    case 'beast':
      text = t('parley.greet.beast', '{name} lowers its stance, ears twitching calmly as you speak.', { name });
      break;
    case 'undead':
      text = t('parley.greet.undead', '{name} pauses in eerie stillness, hollow eyes fixed upon you.', { name });
      break;
    default:
      text = t('parley.greet.humanoid', '{name} keeps a guarded distance, willing to hear your terms.', { name });
      break;
  }

  return { text, studiedNow, rapport: state.rapport };
}

/**
 * 2. Builds up to 3 real gift options available in the player's inventory/wallet.
 */
export function getParleyGiftOptions(foe, playerEntity) {
  const state = ensureParleyState(foe, playerEntity);
  if (state.gifted) return [];

  const arch = parleyArchetype(foe?.entity);
  const gold = Math.max(0, Number(playerEntity?.goldPieces) || 0);
  const items = Array.isArray(playerEntity?.items) ? playerEntity.items : [];
  const opts = [];

  if (arch === 'humanoid' || arch === 'orc' || arch === 'daedra' || arch === 'giant' || arch === 'undead') {
    if (gold >= 50) {
      opts.push({
        id: 'gold50',
        kind: 'gold',
        amount: 50,
        rapportGain: 18,
        label: t('parley.gift.gold', 'Offer {amount} gold (+{gain} Rapport)', { amount: 50, gain: 18 }),
      });
    }
    if (gold >= 150) {
      opts.push({
        id: 'gold150',
        kind: 'gold',
        amount: 150,
        rapportGain: 32,
        label: t('parley.gift.gold', 'Offer {amount} gold (+{gain} Rapport)', { amount: 150, gain: 32 }),
      });
    }
  }

  if (arch === 'beast' || arch === 'sylvan' || arch === 'orc' || arch === 'giant') {
    const food = items.find(isGiftableFood);
    if (food) {
      const itemName = food.shortName || food.name || t('parley.gift.foodFallback', 'Provisions');
      opts.push({
        id: 'food',
        kind: 'item',
        item: food,
        rapportGain: 28,
        label: t('parley.gift.item', 'Offer {item} (+{gain} Rapport)', { item: itemName, gain: 28 }),
      });
    }
  }

  if (arch === 'daedra' || arch === 'undead' || arch === 'humanoid' || arch === 'sylvan') {
    const gem = (arch === 'daedra' || arch === 'undead') ? items.find(isGiftableSoulGem) : null;
    const pot = !gem ? items.find(isGiftablePotion) : null;
    const picked = gem || pot;
    if (picked) {
      const itemName = picked.shortName || picked.name || t('parley.gift.arcaneFallback', 'Arcane Offering');
      opts.push({
        id: gem ? 'soulgem' : 'potion',
        kind: 'item',
        item: picked,
        rapportGain: gem ? 34 : 24,
        label: t('parley.gift.item', 'Offer {item} (+{gain} Rapport)', { item: itemName, gain: gem ? 34 : 24 }),
      });
    }
  }

  return opts.slice(0, 3);
}

/**
 * Executes a chosen gift, safely deducting gold or removing one item.
 */
export function executeParleyGift(foe, playerEntity, giftId) {
  const state = ensureParleyState(foe, playerEntity);
  if (state.gifted) {
    return { ok: false, message: t('parley.gift.already', 'They have already accepted your offering.'), sound: null };
  }
  const opts = getParleyGiftOptions(foe, playerEntity);
  const chosen = opts.find((o) => o.id === giftId);
  if (!chosen) {
    return { ok: false, message: t('parley.gift.unavailable', 'You no longer have that offering.'), sound: null };
  }

  if (chosen.kind === 'gold') {
    const cur = Math.max(0, Number(playerEntity?.goldPieces) || 0);
    if (cur < chosen.amount) {
      return { ok: false, message: t('parley.gift.noGold', 'Not enough gold.'), sound: null };
    }
    playerEntity.goldPieces = Math.max(0, cur - chosen.amount);
  } else if (chosen.kind === 'item') {
    if (!consumeOneItem(playerEntity?.items, chosen.item)) {
      return { ok: false, message: t('parley.gift.unavailable', 'You no longer have that offering.'), sound: null };
    }
  }

  state.gifted = true;
  const res = adjustParleyRapport(foe, playerEntity, chosen.rapportGain);
  const name = parleyFoeName(foe);
  return {
    ok: true,
    rapport: res.rapport,
    sound: chosen.kind === 'gold' ? SOUND.GoldPieces : SOUND.MakeItem,
    message: t('parley.gift.accepted', '{name} accepts your offering. Rapport rises to {rapport}%.', {
      name,
      rapport: res.rapport,
    }),
  };
}

/**
 * 3. Negotiate Safe Passage: secures truce and calms nearby hostile kin within 12m.
 */
export function parleySafePassage(
  foe,
  playerEntity,
  { foes = [], playerFeet = null, roll01 = Math.random() } = {},
) {
  const state = ensureParleyState(foe, playerEntity);
  const name = parleyFoeName(foe);
  const lang = parleyLanguageSkill(foe?.entity);
  const chance = parleyActionChance(playerEntity, foe, 35);

  if (roll01 * 100 < chance) {
    state.truceGiven = true;
    adjustParleyRapport(foe, playerEntity, 10);
    if (lang >= 0) tallySkill(playerEntity, lang, 2);

    let calmedCount = 0;
    const origin = foe?.ai?.feet;
    if (Array.isArray(foes) && isPos3(origin) && lang >= 0) {
      for (const other of foes) {
        if (!other || other === foe || other.dead || !other.ai?.isHostile) continue;
        if (!canParleyInteract(other)) continue;
        if (parleyLanguageSkill(other.entity) !== lang) continue;
        const of = other.ai?.feet;
        if (!isPos3(of)) continue;
        const dist = Math.hypot(of[0] - origin[0], of[1] - origin[1], of[2] - origin[2]);
        if (dist <= SAFE_PASSAGE_RADIUS) {
          other.ai.isHostile = false;
          other.ai.target = null;
          other.ai.secondaryTarget = null;
          other.ai.inSight = false;
          other.ai.detected = false;
          other.ai.giveUpTimer = 0;
          ensureParleyState(other, playerEntity).truceGiven = true;
          calmedCount += 1;
        }
      }
    }

    const message =
      calmedCount > 0
        ? t('parley.passage.successKin', '{name} agrees to a truce and calms {count} nearby kin.', {
            name,
            count: calmedCount,
          })
        : t('parley.passage.success', '{name} agrees to let you pass in peace.', { name });
    return { ok: true, broken: false, calmedCount, chance, message };
  }

  const adj = adjustParleyRapport(foe, playerEntity, -15, { playerFeet });
  if (adj.broken) {
    return {
      ok: false,
      broken: true,
      calmedCount: 0,
      chance,
      message: t('parley.passage.broken', '{name} loses patience and attacks!', { name }),
    };
  }
  return {
    ok: false,
    broken: false,
    calmedCount: 0,
    chance,
    message: t('parley.passage.failed', '{name} refuses your terms. Rapport drops to {rapport}%.', {
      name,
      rapport: adj.rapport,
    }),
  };
}

/**
 * Formats an 8-point compass bearing + elevation + distance from `fromFeet` to `targetPos`.
 * Engine world convention (hud.js): +Z is North (yaw=0), +X is East (yaw=pi/2).
 */
export function formatDirectionHint(fromFeet, targetPos) {
  if (!isPos3(fromFeet) || !isPos3(targetPos)) return null;
  const dx = targetPos[0] - fromFeet[0];
  const dy = targetPos[1] - fromFeet[1];
  const dz = targetPos[2] - fromFeet[2];
  const horiz = Math.hypot(dx, dz);
  const dist = Math.max(1, Math.round(Math.hypot(dx, dy, dz)));

  // atan2(dx, dz): 0 = +Z (North), +90 = +X (East), +-180 = -Z (South), -90 = -X (West)
  const deg = ((Math.atan2(dx, dz) * 180) / Math.PI + 360) % 360;
  const dirs = [
    t('parley.dir.n', 'north'),
    t('parley.dir.ne', 'northeast'),
    t('parley.dir.e', 'east'),
    t('parley.dir.se', 'southeast'),
    t('parley.dir.s', 'south'),
    t('parley.dir.sw', 'southwest'),
    t('parley.dir.w', 'west'),
    t('parley.dir.nw', 'northwest'),
  ];
  const dir = dirs[Math.round(deg / 45) % 8];

  let elev = t('parley.elev.same', 'on this level');
  if (dy > 2.5) elev = t('parley.elev.above', 'above you');
  else if (dy < -2.5) elev = t('parley.elev.below', 'below you');

  return { dir, elev, dist, horiz: Math.round(horiz) };
}

function nearestPosition(fromFeet, candidates) {
  if (!isPos3(fromFeet) || !Array.isArray(candidates) || !candidates.length) return null;
  let best = null;
  let bestDist = Infinity;
  for (const c of candidates) {
    const pos = Array.isArray(c) || ArrayBuffer.isView(c) ? c : c?.pos;
    if (!isPos3(pos)) continue;
    const d = Math.hypot(pos[0] - fromFeet[0], pos[1] - fromFeet[1], pos[2] - fromFeet[2]);
    if (d < bestDist) {
      bestDist = d;
      best = pos;
    }
  }
  return best;
}

/**
 * 4. Ask for Guidance:
 * - In dungeons: exit, nearest unsearched loot pile, or living quest target.
 * - Outdoors: active regional crisis / tension rumor from Living Tamriel.
 */
export function parleyGuidance(
  foe,
  playerEntity,
  {
    inDungeon = false,
    playerFeet = null,
    dungeonInfo = null,
    regionIndex = null,
    roll01 = Math.random(),
    targetKind = 'exit',
  } = {},
) {
  const state = ensureParleyState(foe, playerEntity);
  const name = parleyFoeName(foe);
  const lang = parleyLanguageSkill(foe?.entity);

  if (!inDungeon) {
    const reg = Number.isInteger(regionIndex) ? regionIndex : (playerEntity?.currentRegionIndex ?? 0);
    const rs = getRegionState(reg);
    const crisis = rs?.activeCrisis;
    const tension = Math.round(Number(rs?.tension) || 0);
    if (lang >= 0) tallySkill(playerEntity, lang, 1);
    if (crisis && crisis !== 'NONE') {
      return {
        ok: true,
        broken: false,
        message: t('parley.guidance.worldCrisis', '{name} warns of {crisis} gripping this region (tension {tension}).', {
          name,
          crisis: String(crisis).toLowerCase().replaceAll('_', ' '),
          tension,
        }),
      };
    }
    return {
      ok: true,
      broken: false,
      message: t('parley.guidance.worldCalm', '{name} senses no great upheaval nearby, only the usual wilds (tension {tension}).', {
        name,
        tension,
      }),
    };
  }

  const origin = isPos3(playerFeet) ? playerFeet : foe?.ai?.feet;
  const difficulty = targetKind === 'quest' ? 45 : targetKind === 'treasure' ? 35 : state.rapport >= 25 ? 0 : 20;
  const chance = difficulty === 0 ? 100 : parleyActionChance(playerEntity, foe, difficulty);

  if (roll01 * 100 >= chance) {
    const adj = adjustParleyRapport(foe, playerEntity, -10, { playerFeet });
    return {
      ok: false,
      broken: adj.broken,
      message: adj.broken
        ? t('parley.passage.broken', '{name} loses patience and attacks!', { name })
        : t('parley.guidance.failed', '{name} refuses to share what it knows.', { name }),
    };
  }

  let list = [];
  let label = t('parley.guidance.target.exit', 'the way out');
  if (targetKind === 'treasure') {
    list = dungeonInfo?.lootPiles ?? [];
    label = t('parley.guidance.target.treasure', 'unclaimed treasure');
  } else if (targetKind === 'quest') {
    list = dungeonInfo?.questTargets ?? [];
    label = t('parley.guidance.target.quest', 'your quarry');
  } else {
    list = dungeonInfo?.exitPositions ?? [];
  }

  const target = nearestPosition(origin, list);
  if (!target) {
    return {
      ok: true,
      broken: false,
      message: t('parley.guidance.none', '{name} cannot sense {target} nearby.', { name, target: label }),
    };
  }

  const hint = formatDirectionHint(origin, target);
  if (!hint) {
    return {
      ok: true,
      broken: false,
      message: t('parley.guidance.none', '{name} cannot sense {target} nearby.', { name, target: label }),
    };
  }

  if (lang >= 0) tallySkill(playerEntity, lang, 1);
  return {
    ok: true,
    broken: false,
    message: t('parley.guidance.found', '{name} points {dir}, {elev} (~{dist}m) toward {target}.', {
      name,
      dir: hint.dir,
      elev: hint.elev,
      dist: hint.dist,
      target: label,
    }),
  };
}

// ── Stage 2: Curated Field Barter ──────────────────────────────────────────────────────────

function mintNamedPotion(recipeName) {
  const recipe = POTION_RECIPES.find((r) => r.name === recipeName);
  if (!recipe) return null;
  const key = potionRecipeKey(recipe.ingredients);
  return mintCondition(setItemFields(makePotion(key)));
}

function mercDiscountFor(playerEntity) {
  const merc = skillValue(playerEntity, SKILLS.Mercantile);
  return Math.min(0.25, Math.max(0, (merc - 20) * 0.003));
}

function priceWithMerc(basePrice, playerEntity, extraDiscount = 0) {
  const d = Math.min(0.45, mercDiscountFor(playerEntity) + extraDiscount);
  return Math.max(15, Math.round(basePrice * (1 - d)));
}

/**
 * 5. Curated Field Barter: up to 2 lore-fitting offers per creature.
 */
export function getParleyBarterOffers(foe, playerEntity) {
  const state = ensureParleyState(foe, playerEntity);
  if (state.bartered) return [];
  const arch = parleyArchetype(foe?.entity);
  if (arch === 'beast' || arch === 'giant') return [];

  const items = Array.isArray(playerEntity?.items) ? playerEntity.items : [];
  const offers = [];

  if (arch === 'humanoid') {
    const foeItems = Array.isArray(foe?.entity?.items) ? foe.entity.items : [];
    const realItem = foeItems.find(
      (it) => it && it.group !== 'Currency' && !it.questItem && !it.isQuestItem,
    );
    if (realItem) {
      const labelName = itemLongName(realItem) || realItem.shortName || realItem.name || t('parley.barter.itemFallback', 'Gear');
      const cost = Math.max(25, priceWithMerc(Math.max(30, itemValueOf(realItem)), playerEntity));
      offers.push({
        id: 'foe_item',
        kind: 'foeItem',
        item: realItem,
        goldCost: cost,
        label: t('parley.barter.buyGold', 'Buy {item} ({gold}g)', { item: labelName, gold: cost }),
      });
    }
    const healCost = Math.max(35, priceWithMerc(65, playerEntity));
    offers.push({
      id: 'buy_healing',
      kind: 'potion',
      recipe: 'healing',
      goldCost: healCost,
      label: t('parley.barter.buyGold', 'Buy {item} ({gold}g)', {
        item: t('parley.barter.potHealing', 'Potion of Healing'),
        gold: healCost,
      }),
    });
  } else if (arch === 'orc') {
    const strCost = Math.max(35, priceWithMerc(60, playerEntity));
    offers.push({
      id: 'buy_orc_str',
      kind: 'potion',
      recipe: 'orcStrength',
      goldCost: strCost,
      label: t('parley.barter.buyGold', 'Buy {item} ({gold}g)', {
        item: t('parley.barter.potOrcStr', 'Potion of Orc Strength'),
        gold: strCost,
      }),
    });
    const food = items.find(isGiftableFood);
    if (food) {
      const foodName = food.shortName || food.name || t('parley.gift.foodFallback', 'Provisions');
      offers.push({
        id: 'trade_food_potion',
        kind: 'swap',
        giveItem: food,
        recipe: 'healing',
        goldCost: 0,
        rapportGain: 5,
        label: t('parley.barter.tradeItem', 'Trade {give} for {get}', {
          give: foodName,
          get: t('parley.barter.potHealing', 'Potion of Healing'),
        }),
      });
    }
  } else if (arch === 'sylvan') {
    const cpCost = Math.max(35, priceWithMerc(65, playerEntity));
    offers.push({
      id: 'buy_cure_poison',
      kind: 'potion',
      recipe: 'curePoison',
      goldCost: cpCost,
      label: t('parley.barter.buyGold', 'Buy {item} ({gold}g)', {
        item: t('parley.barter.potCurePoison', 'Potion of Cure Poison'),
        gold: cpCost,
      }),
    });
    const stamCost = Math.max(20, priceWithMerc(40, playerEntity));
    offers.push({
      id: 'buy_stamina',
      kind: 'potion',
      recipe: 'stamina',
      goldCost: stamCost,
      label: t('parley.barter.buyGold', 'Buy {item} ({gold}g)', {
        item: t('parley.barter.potStamina', 'Potion of Stamina'),
        gold: stamCost,
      }),
    });
  } else if (arch === 'daedra') {
    const rpCost = Math.max(55, priceWithMerc(95, playerEntity));
    offers.push({
      id: 'buy_restore_power',
      kind: 'potion',
      recipe: 'restorePower',
      goldCost: rpCost,
      label: t('parley.barter.buyGold', 'Buy {item} ({gold}g)', {
        item: t('parley.barter.potRestorePower', 'Potion of Restore Power'),
        gold: rpCost,
      }),
    });
    const gem = items.find(isGiftableSoulGem);
    if (gem) {
      const gemName = gem.shortName || gem.name || t('parley.gift.arcaneFallback', 'Arcane Offering');
      offers.push({
        id: 'trade_gem_healtrue',
        kind: 'swap',
        giveItem: gem,
        recipe: 'healTrue',
        goldCost: 0,
        rapportGain: 10,
        label: t('parley.barter.tradeItem', 'Trade {give} for {get}', {
          give: gemName,
          get: t('parley.barter.potHealTrue', 'Potion of Heal True'),
        }),
      });
    }
  } else if (arch === 'undead') {
    const necroBonus = isAnyLich(playerEntity) || hasReadGrimoire(playerEntity) ? 0.25 : 0;
    const pCost = priceWithMerc(85, playerEntity, necroBonus);
    const hCost = priceWithMerc(100, playerEntity, necroBonus);
    offers.push({
      id: 'buy_undead_power',
      kind: 'potion',
      recipe: 'restorePower',
      goldCost: pCost,
      label: t('parley.barter.buyGold', 'Buy {item} ({gold}g)', {
        item: t('parley.barter.potRestorePower', 'Potion of Restore Power'),
        gold: pCost,
      }),
    });
    offers.push({
      id: 'buy_undead_heal',
      kind: 'potion',
      recipe: 'healTrue',
      goldCost: hCost,
      label: t('parley.barter.buyGold', 'Buy {item} ({gold}g)', {
        item: t('parley.barter.potHealTrue', 'Potion of Heal True'),
        gold: hCost,
      }),
    });
  }

  return offers.slice(0, 2);
}

export function executeParleyBarter(foe, playerEntity, offerId) {
  const state = ensureParleyState(foe, playerEntity);
  if (state.bartered) {
    return { ok: false, sound: null, message: t('parley.barter.already', 'They have nothing else to trade.') };
  }
  if (state.rapport < 25) {
    return { ok: false, sound: null, message: t('parley.barter.lowRapport', 'Their trust is too low to trade (need 25% Rapport).') };
  }

  const offers = getParleyBarterOffers(foe, playerEntity);
  const chosen = offers.find((o) => o.id === offerId);
  if (!chosen) {
    return { ok: false, sound: null, message: t('parley.barter.unavailable', 'That trade is no longer available.') };
  }

  playerEntity.items ??= [];

  if (chosen.kind === 'foeItem') {
    const cur = Math.max(0, Number(playerEntity.goldPieces) || 0);
    if (cur < chosen.goldCost) {
      return { ok: false, sound: null, message: t('parley.gift.noGold', 'Not enough gold.') };
    }
    const foeList = foe?.entity?.items;
    const idx = Array.isArray(foeList) ? foeList.indexOf(chosen.item) : -1;
    if (idx < 0) {
      return { ok: false, sound: null, message: t('parley.barter.unavailable', 'That trade is no longer available.') };
    }
    playerEntity.goldPieces = Math.max(0, cur - chosen.goldCost);
    foeList.splice(idx, 1);
    const eq = equipTableOf(foe.entity);
    if (eq) {
      for (const k of Object.keys(eq)) {
        if (eq[k] === chosen.item) eq[k] = null;
      }
    }
    delete chosen.item.equipSlot;
    addItem(playerEntity.items, chosen.item);
  } else if (chosen.kind === 'potion') {
    const cur = Math.max(0, Number(playerEntity.goldPieces) || 0);
    if (cur < chosen.goldCost) {
      return { ok: false, sound: null, message: t('parley.gift.noGold', 'Not enough gold.') };
    }
    const pot = mintNamedPotion(chosen.recipe);
    if (!pot) {
      return { ok: false, sound: null, message: t('parley.barter.unavailable', 'That trade is no longer available.') };
    }
    playerEntity.goldPieces = Math.max(0, cur - chosen.goldCost);
    addItem(playerEntity.items, pot);
  } else if (chosen.kind === 'swap') {
    const pot = mintNamedPotion(chosen.recipe);
    if (!pot) {
      return { ok: false, sound: null, message: t('parley.barter.unavailable', 'That trade is no longer available.') };
    }
    if (!consumeOneItem(playerEntity.items, chosen.giveItem)) {
      return { ok: false, sound: null, message: t('parley.gift.unavailable', 'You no longer have that offering.') };
    }
    addItem(playerEntity.items, pot);
  }

  state.bartered = true;
  tallySkill(playerEntity, SKILLS.Mercantile, 1);
  adjustParleyRapport(foe, playerEntity, chosen.rapportGain ?? 5);
  const name = parleyFoeName(foe);
  return {
    ok: true,
    sound: SOUND.GoldPieces,
    message: t('parley.barter.done', '{name} concludes the trade with you.', { name }),
  };
}

// ── Stage 2: Intimidate / Demand Tribute ───────────────────────────────────────────────────

export function canParleyIntimidate(foe) {
  const arch = parleyArchetype(foe?.entity);
  const isImp = foe?.mobileType === 1 || foe?.entity?.careerIndex === 1;
  return arch === 'humanoid' || arch === 'orc' || isImp;
}

export function parleyIntimidateChance(playerEntity, foe) {
  const pLvl = Number(playerEntity?.level) || 1;
  const fLvl = Number(foe?.entity?.level) || 1;
  const str = liveStat(playerEntity, 'strength');
  const lang = parleyLanguageSkill(foe?.entity);
  const sk = lang >= 0 ? skillValue(playerEntity, lang) : 0;
  return Math.max(5, Math.min(95, Math.round((pLvl - fLvl) * 6 + str * 0.45 + sk * 0.45 - 20)));
}

export function parleyIntimidateTribute(
  foe,
  playerEntity,
  { playerFeet = null, roll01 = Math.random() } = {},
) {
  const state = ensureParleyState(foe, playerEntity);
  const name = parleyFoeName(foe);
  const chance = parleyIntimidateChance(playerEntity, foe);
  state.tributeUsed = true;

  if (roll01 * 100 < chance) {
    const fLvl = Math.max(1, Number(foe?.entity?.level) || 1);
    const amt = Math.max(15, Math.min(200, fLvl * 18));
    addGoldPieces(playerEntity, amt);
    state.truceGiven = true;
    const drop = Math.min(20, Math.max(0, state.rapport - 5));
    if (drop > 0) adjustParleyRapport(foe, playerEntity, -drop);
    const arch = parleyArchetype(foe?.entity);
    tallySkill(playerEntity, arch === 'orc' ? SKILLS.Orcish : SKILLS.Streetwise, 2);
    return {
      ok: true,
      broken: false,
      gold: amt,
      chance,
      sound: SOUND.GoldPieces,
      message: t('parley.tribute.success', '{name} backs down and hands over {gold} gold in tribute.', {
        name,
        gold: amt,
      }),
    };
  }

  adjustParleyRapport(foe, playerEntity, -100, { playerFeet });
  return {
    ok: false,
    broken: true,
    gold: 0,
    chance,
    sound: null,
    message: t('parley.tribute.failed', '{name} snarls at your threat and attacks!', { name }),
  };
}

// ── Stage 2: 7 Archetype Species Services ──────────────────────────────────────────────────

export function getParleySpeciesService(foe, playerEntity) {
  const state = ensureParleyState(foe, playerEntity);
  if (state.serviceUsed) return null;

  const arch = parleyArchetype(foe?.entity);
  const greenPact = isBosmerGreenPact(playerEntity);
  const necro = isAnyLich(playerEntity) || hasReadGrimoire(playerEntity);

  switch (arch) {
    case 'sylvan': {
      const minRapport = greenPact ? 25 : 40;
      return {
        id: 'sylvan_blessing',
        arch,
        minRapport,
        goldCost: 0,
        available: state.rapport >= minRapport,
        label: t('parley.svc.sylvan.label', 'Ask for Sylvan Blessing'),
      };
    }
    case 'orc': {
      const minRapport = 40;
      const goldCost = state.rapport >= 65 ? 0 : 25;
      return {
        id: 'orc_mend',
        arch,
        minRapport,
        goldCost,
        available: state.rapport >= minRapport,
        label:
          goldCost > 0
            ? t('parley.svc.orc.labelCost', 'Field Sharpen & Mend ({gold}g)', { gold: goldCost })
            : t('parley.svc.orc.labelFree', 'Field Sharpen & Mend (Free)'),
      };
    }
    case 'daedra': {
      const minRapport = 35;
      return {
        id: 'daedra_pact',
        arch,
        minRapport,
        goldCost: 0,
        available: state.rapport >= minRapport,
        label: t('parley.svc.daedra.label', 'Dark Pact (Blood for Power)'),
      };
    }
    case 'giant': {
      const minRapport = 40;
      return {
        id: 'giant_roar',
        arch,
        minRapport,
        goldCost: 0,
        available: state.rapport >= minRapport,
        label: t('parley.svc.giant.label', 'Thunderous Roar (Calm Area)'),
      };
    }
    case 'beast': {
      const minRapport = greenPact ? 20 : 30;
      return {
        id: 'beast_scent',
        arch,
        minRapport,
        goldCost: 0,
        available: state.rapport >= minRapport,
        label: t('parley.svc.beast.label', 'Keen Scent (Sense Threats)'),
      };
    }
    case 'undead': {
      const minRapport = necro ? 20 : 40;
      return {
        id: 'undead_lore',
        arch,
        minRapport,
        goldCost: 0,
        available: state.rapport >= minRapport,
        label: t('parley.svc.undead.label', 'Commune in Dark Lore'),
      };
    }
    default: {
      const minRapport = 35;
      return {
        id: 'humanoid_tip',
        arch: 'humanoid',
        minRapport,
        goldCost: 0,
        available: state.rapport >= minRapport,
        label: t('parley.svc.humanoid.label', 'Ask for Insider Tip'),
      };
    }
  }
}

export function executeParleySpeciesService(
  foe,
  playerEntity,
  { foes = [], inDungeon = false, dungeonInfo = null, playerFeet = null, regionIndex = null } = {},
) {
  const state = ensureParleyState(foe, playerEntity);
  if (state.serviceUsed) {
    return { ok: false, sound: null, message: t('parley.svc.already', 'They have already granted you this favor.') };
  }
  const svc = getParleySpeciesService(foe, playerEntity);
  if (!svc) {
    return { ok: false, sound: null, message: t('parley.svc.already', 'They have already granted you this favor.') };
  }
  if (!svc.available) {
    return {
      ok: false,
      sound: null,
      message: t('parley.svc.lowRapport', 'Requires {min}% Rapport.', { min: svc.minRapport }),
    };
  }

  const name = parleyFoeName(foe);
  const items = Array.isArray(playerEntity?.items) ? playerEntity.items : [];

  if (svc.id === 'sylvan_blessing') {
    cureAllPoisons(playerEntity);
    cureAllDiseases(playerEntity);
    computeEntityMods(playerEntity);
    const maxHp = Math.max(1, Number(playerEntity.maxHealth) || 1);
    playerEntity.health = Math.min(maxHp, (Number(playerEntity.health) || 0) + Math.max(5, Math.round(maxHp * 0.25)));
    const maxFat = Math.max(1, maxFatigue(playerEntity));
    playerEntity.fatigue = Math.min(maxFat, (Number(playerEntity.fatigue) || 0) + Math.max(10, Math.round(maxFat * 0.4)));
    if (playerEntity.survival && Number.isFinite(playerEntity.survival.thirst)) {
      playerEntity.survival.thirst = Math.max(0, playerEntity.survival.thirst - 20);
    }
    state.serviceUsed = true;
    return {
      ok: true,
      sound: SOUND.SpellImpactMagic,
      message: t('parley.svc.sylvan.done', '{name} weaves a sylvan blessing, purging toxins and restoring your vigor.', { name }),
    };
  }

  if (svc.id === 'orc_mend') {
    const curGold = Math.max(0, Number(playerEntity.goldPieces) || 0);
    if (svc.goldCost > 0 && curGold < svc.goldCost) {
      return { ok: false, sound: null, message: t('parley.gift.noGold', 'Not enough gold.') };
    }
    const damaged =
      items.find(
        (it) =>
          it &&
          it.equipSlot != null &&
          (it.group === 'Weapons' || it.group === 'Armor') &&
          it.maxCondition > 0 &&
          it.currentCondition < it.maxCondition,
      ) ??
      items.find(
        (it) =>
          it &&
          (it.group === 'Weapons' || it.group === 'Armor') &&
          it.maxCondition > 0 &&
          it.currentCondition < it.maxCondition,
      );
    if (!damaged) {
      return { ok: false, sound: null, message: t('parley.svc.orc.nothing', 'Your weapons and armor are already in top condition.') };
    }
    if (svc.goldCost > 0) {
      playerEntity.goldPieces = Math.max(0, curGold - svc.goldCost);
    }
    const gain = Math.max(10, Math.round(damaged.maxCondition * 0.35));
    damaged.currentCondition = Math.min(damaged.maxCondition, damaged.currentCondition + gain);
    state.serviceUsed = true;
    const gearName = itemLongName(damaged) || damaged.shortName || damaged.name || t('parley.barter.itemFallback', 'Gear');
    return {
      ok: true,
      sound: SOUND.MakeItem,
      message: t('parley.svc.orc.done', '{name} hammers and hones your {item}.', { name, item: gearName }),
    };
  }

  if (svc.id === 'daedra_pact') {
    const curHp = Number(playerEntity.health) || 0;
    if (curHp <= 15) {
      return { ok: false, sound: null, message: t('parley.svc.daedra.tooWeak', 'Your mortal vessel is too weak to seal a blood pact.') };
    }
    const hpCost = Math.max(5, Math.min(curHp - 10, Math.round(curHp * 0.2)));
    playerEntity.health = Math.max(10, curHp - hpCost);
    const maxMp = Math.max(0, Number(playerEntity.maxMagicka) || 0);
    if (maxMp > 0) {
      playerEntity.magicka = Math.min(maxMp, (Number(playerEntity.magicka) || 0) + Math.round(maxMp * 0.5));
    }
    const pot = mintNamedPotion('restorePower');
    if (pot) {
      playerEntity.items ??= [];
      addItem(playerEntity.items, pot);
    }
    state.serviceUsed = true;
    return {
      ok: true,
      sound: SOUND.SpellImpactMagic,
      message: t('parley.svc.daedra.done', '{name} claims {hp} Health and infuses you with Oblivion power.', {
        name,
        hp: hpCost,
      }),
    };
  }

  if (svc.id === 'giant_roar') {
    let calmed = 0;
    const origin = foe?.ai?.feet;
    if (Array.isArray(foes) && isPos3(origin)) {
      for (const other of foes) {
        if (!other || other === foe || other.dead || !other.ai?.isHostile) continue;
        if (!canParleyInteract(other)) continue;
        const of = other.ai?.feet;
        if (!isPos3(of)) continue;
        const dist = Math.hypot(of[0] - origin[0], of[1] - origin[1], of[2] - origin[2]);
        if (dist <= 18) {
          other.ai.isHostile = false;
          other.ai.target = null;
          other.ai.secondaryTarget = null;
          other.ai.inSight = false;
          other.ai.detected = false;
          other.ai.giveUpTimer = 0;
          ensureParleyState(other, playerEntity).truceGiven = true;
          calmed += 1;
        }
      }
    }
    const maxFat = Math.max(1, maxFatigue(playerEntity));
    playerEntity.fatigue = Math.min(maxFat, (Number(playerEntity.fatigue) || 0) + Math.max(10, Math.round(maxFat * 0.25)));
    state.serviceUsed = true;
    return {
      ok: true,
      calmedCount: calmed,
      sound: SOUND.LevelUp,
      message: t('parley.svc.giant.done', '{name} unleashes a thunderous roar, intimidating {count} foes into standing down.', {
        name,
        count: calmed,
      }),
    };
  }

  if (svc.id === 'beast_scent') {
    const origin = isPos3(playerFeet) ? playerFeet : foe?.ai?.feet;
    let nearest = null;
    let bestDist = 60;
    if (Array.isArray(foes) && isPos3(origin)) {
      for (const other of foes) {
        if (!other || other === foe || other.dead || !other.ai?.isHostile) continue;
        const of = other.ai?.feet;
        if (!isPos3(of)) continue;
        const d = Math.hypot(of[0] - origin[0], of[1] - origin[1], of[2] - origin[2]);
        if (d < bestDist) {
          bestDist = d;
          nearest = of;
        }
      }
    }
    tallySkill(playerEntity, SKILLS.Spriggan, 2);
    state.serviceUsed = true;
    if (!nearest) {
      return {
        ok: true,
        sound: null,
        message: t('parley.svc.beast.clear', '{name} sniffs the air and senses no hostile predators nearby.', { name }),
      };
    }
    const hint = formatDirectionHint(origin, nearest);
    return {
      ok: true,
      sound: null,
      message: t('parley.svc.beast.found', '{name} growls softly toward a threat {dir}, {elev} (~{dist}m).', {
        name,
        dir: hint?.dir ?? 'nearby',
        elev: hint?.elev ?? '',
        dist: hint?.dist ?? Math.round(bestDist),
      }),
    };
  }

  if (svc.id === 'undead_lore') {
    const necro = isAnyLich(playerEntity) || hasReadGrimoire(playerEntity);
    const maxMp = Math.max(0, Number(playerEntity.maxMagicka) || 0);
    const ratio = necro ? 0.6 : 0.35;
    if (maxMp > 0) {
      playerEntity.magicka = Math.min(maxMp, (Number(playerEntity.magicka) || 0) + Math.round(maxMp * ratio));
    }
    tallySkill(playerEntity, SKILLS.Mysticism, necro ? 3 : 2);
    state.serviceUsed = true;
    return {
      ok: true,
      sound: SOUND.SpellImpactMagic,
      message: necro
        ? t('parley.svc.undead.doneNecro', '{name} bows before your dark mastery, channeling deep arcane power.', { name })
        : t('parley.svc.undead.doneMortal', '{name} whispers forbidden truths, replenishing your Magicka.', { name }),
    };
  }

  // humanoid_tip
  const lang = parleyLanguageSkill(foe?.entity);
  if (lang >= 0) tallySkill(playerEntity, lang, 2);
  adjustParleyRapport(foe, playerEntity, 10);
  state.serviceUsed = true;
  if (inDungeon) {
    return parleyGuidance(foe, playerEntity, {
      inDungeon: true,
      playerFeet,
      dungeonInfo,
      targetKind: 'treasure',
      roll01: 0,
    });
  }
  const reg = Number.isInteger(regionIndex) ? regionIndex : (playerEntity?.currentRegionIndex ?? 0);
  const rs = getRegionState(reg);
  const crises = getActiveCrises(reg);
  const crisisText = crises?.length ? crises.map((c) => c.type).join(', ').toLowerCase() : String(rs?.activeCrisis || 'none').toLowerCase();
  return {
    ok: true,
    sound: null,
    message: t('parley.svc.humanoid.done', '{name} shares local intelligence: prosperity {prosperity}, crises [{crisis}].', {
      name,
      prosperity: Math.round(Number(rs?.prosperity) || 0),
      crisis: crisisText,
    }),
  };
}
