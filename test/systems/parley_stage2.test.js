import '../modsOff.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { SKILLS } from '../../src/systems/skills.js';
import { RACES } from '../../src/systems/races.js';
import { setItemFields, mintCondition } from '../../src/systems/item/itemTemplates.js';
import { TEMPLATES } from '../../src/systems/item/itemKinds.js';
import { createWeapon } from '../../src/combat/enemyEquipment.js';
import { WEAPONS, WEAPON_MATERIALS } from '../../src/characters/weapons.js';
import { ensureParleyState } from '../../src/systems/parley/parleyCore.js';
import { tryLanguagePacification } from '../../src/scenes/hostCombat.js';
import { equipTableOf } from '../../src/systems/equip.js';
import {
  getParleyBarterOffers,
  executeParleyBarter,
  canParleyIntimidate,
  parleyIntimidateTribute,
  getParleySpeciesService,
  executeParleySpeciesService,
} from '../../src/systems/parley/parleyServices.js';
import {
  buildParleyMainSpec,
  buildParleyDealsSpec,
  buildParleyBarterSpec,
} from '../../src/systems/parley/parleyDialog.js';

function makePlayer({
  level = 8,
  skill = 60,
  personality = 60,
  strength = 60,
  gold = 500,
  raceId = RACES.Breton,
  items = [],
  extra = {},
} = {}) {
  const skills = new Array(35).fill(skill);
  const skillUses = new Array(35).fill(0);
  return {
    isPlayer: true,
    level,
    raceId,
    health: 80,
    maxHealth: 100,
    magicka: 20,
    maxMagicka: 100,
    fatigue: 40,
    maxFatigue: 100,
    goldPieces: gold,
    items: [...items],
    skills,
    skillUses,
    stats: {
      strength,
      intelligence: 60,
      willpower: 60,
      agility: 60,
      endurance: 60,
      personality,
      speed: 50,
      luck: 50,
    },
    activeEffects: [],
    career: {},
    ...extra,
  };
}

function makeFoe({
  careerIndex = 7, // Orc
  mobileType = 7,
  isClass = false,
  isHostile = false,
  team = 'Orcs',
  level = 4,
  feet = [0, 0, 0],
  items = [],
  entityExtra = {},
} = {}) {
  return {
    dead: false,
    mobileType,
    ai: {
      isHostile,
      feet: new Float32Array(feet),
      target: null,
      secondaryTarget: null,
      inSight: false,
      detected: false,
      giveUpTimer: 0,
      makeEnemyHostileToAttacker() {
        this.isHostile = true;
      },
    },
    entity: {
      isClass,
      careerIndex,
      mobileType,
      level,
      health: 50,
      maxHealth: 50,
      team,
      mobileTeam: team,
      items: [...items],
      activeEffects: [],
      ...entityExtra,
    },
  };
}

test('Curated Field Barter: humanoid item transfer hygiene, orc food swap, daedra soul gem swap, undead discount', () => {
  const sword = createWeapon(WEAPONS.Longsword, WEAPON_MATERIALS.Steel, () => 0.5);
  sword.equipSlot = 'RightHand';
  const bandit = makeFoe({ isClass: true, careerIndex: 10, mobileType: 138, items: [sword] });
  const p = makePlayer({ gold: 500, skill: 80 });
  ensureParleyState(bandit, p).rapport = 40;

  const offers = getParleyBarterOffers(bandit, p);
  assert.equal(offers.length, 2);
  assert.equal(offers[0].id, 'foe_item');

  const buyRes = executeParleyBarter(bandit, p, 'foe_item');
  assert.equal(buyRes.ok, true);
  assert.equal(bandit.entity.items.length, 0, 'item removed from foe inventory');
  assert.equal(sword.equipSlot, undefined, 'equipSlot stripped on transfer');
  assert.ok(p.items.includes(sword), 'item added to player');
  assert.ok(p.goldPieces < 500);
  assert.deepEqual(getParleyBarterOffers(bandit, p), [], 'cannot double-barter same foe');

  // Orc food-for-potion trade
  const food = mintCondition(setItemFields({ group: 'MiscItems', templateIndex: 533, name: 'Dried Meat', stackCount: 2 }));
  const orc = makeFoe({ careerIndex: 7, mobileType: 7 });
  const p2 = makePlayer({ gold: 0, items: [food] });
  ensureParleyState(orc, p2).rapport = 40;
  const orcOffers = getParleyBarterOffers(orc, p2);
  assert.ok(orcOffers.some((o) => o.id === 'trade_food_potion'));
  const swapRes = executeParleyBarter(orc, p2, 'trade_food_potion');
  assert.equal(swapRes.ok, true);
  assert.equal(food.stackCount, 1, 'consumed 1 food from stack');
  const brewed = p2.items.find((it) => it.templateIndex === TEMPLATES.Glass_Bottle);
  assert.ok(
    brewed && brewed.maxCondition > 0 && brewed.currentCondition > 0 && brewed.potionRecipeKey != null,
    'canonical potion minted',
  );

  // Daedra soul gem trade + low Rapport refusal
  const gem = mintCondition(setItemFields({ group: 'MiscItems', templateIndex: TEMPLATES.Soul_trap, name: 'Soul Gem' }));
  const dremora = makeFoe({ careerIndex: 26, mobileType: 26, team: 'Daedra' });
  const p3 = makePlayer({ items: [gem] });
  ensureParleyState(dremora, p3).rapport = 15;
  assert.equal(executeParleyBarter(dremora, p3, 'trade_gem_healtrue').ok, false, 'refuses below 25% rapport');
  ensureParleyState(dremora, p3).rapport = 30;
  assert.equal(executeParleyBarter(dremora, p3, 'trade_gem_healtrue').ok, true);
  assert.equal(ensureParleyState(dremora, p3).rapport, 40, '+10 swap rapport');

  // Undead Necromancer discount vs mortal + beast returns []
  const lich = makeFoe({ careerIndex: 32, mobileType: 32, team: 'Undead' });
  const mortal = makePlayer({ skill: 20 });
  const necro = makePlayer({ skill: 20, extra: { NecroGrimoireRead: true } });
  assert.ok(
    getParleyBarterOffers(lich, necro)[0].goldCost < getParleyBarterOffers(lich, mortal)[0].goldCost,
    'Necromancer gets extra undead barter discount',
  );
  const wolf = makeFoe({ careerIndex: 5, mobileType: 5, team: 'Bears' });
  assert.deepEqual(getParleyBarterOffers(wolf, mortal), []);
});

test('Intimidate / Demand Tribute: success grants gold, failure breaks truce', () => {
  const p = makePlayer({ level: 10, strength: 80, skill: 80, gold: 0 });
  const orc = makeFoe({ level: 3 });
  assert.equal(canParleyIntimidate(orc), true);
  assert.equal(canParleyIntimidate(makeFoe({ careerIndex: 5, mobileType: 5, team: 'Bears' })), false);

  const ok = parleyIntimidateTribute(orc, p, { roll01: 0 });
  assert.equal(ok.ok, true);
  assert.equal(ok.broken, false);
  assert.ok(ok.gold > 0 && p.goldPieces === ok.gold);
  assert.equal(ensureParleyState(orc, p).truceGiven, true);

  const orc2 = makeFoe({ level: 3 });
  const fail = parleyIntimidateTribute(orc2, p, { roll01: 0.999 });
  assert.equal(fail.ok, false);
  assert.equal(fail.broken, true);
  assert.equal(orc2.ai.isHostile, true);
  assert.equal(ensureParleyState(orc2, p).rapport, 0);
});

test('All 7 Species Services work safely and enforce thresholds & anti-exploit guards', () => {
  // 1. Sylvan Blessing (Bosmer threshold 25, cures poison/disease, restores HP/Fatigue/thirst)
  const spriggan = makeFoe({ careerIndex: 2, mobileType: 2, team: 'Spriggans' });
  const bosmer = makePlayer({
    raceId: RACES.WoodElf,
    extra: {
      health: 50,
      maxHealth: 100,
      fatigue: 20,
      maxFatigue: 100,
      survival: { thirst: 50 },
      activeEffects: [
        { kind: 'poison', ended: false },
        { kind: 'disease', ended: false },
      ],
    },
  });
  ensureParleyState(spriggan, bosmer).rapport = 25;
  assert.equal(getParleySpeciesService(spriggan, bosmer).available, true);
  const sRes = executeParleySpeciesService(spriggan, bosmer);
  assert.equal(sRes.ok, true);
  assert.equal(bosmer.health, 75);
  assert.equal(bosmer.survival.thirst, 30);
  assert.ok(bosmer.activeEffects.every((e) => e.ended));

  // 2. Orc Field Sharpen & Mend (refuses when gear pristine, repairs when damaged)
  const orc = makeFoe({ careerIndex: 7, mobileType: 7 });
  const blade = createWeapon(WEAPONS.Dagger, WEAPON_MATERIALS.Iron, () => 0.5);
  blade.equipSlot = 'RightHand';
  const pOrc = makePlayer({ items: [blade], gold: 100 });
  ensureParleyState(orc, pOrc).rapport = 50;
  assert.equal(executeParleySpeciesService(orc, pOrc).ok, false, 'pristine gear does not waste service');
  assert.equal(ensureParleyState(orc, pOrc).serviceUsed, false);
  blade.currentCondition = Math.max(1, blade.maxCondition - 40);
  const beforeCond = blade.currentCondition;
  assert.equal(executeParleySpeciesService(orc, pOrc).ok, true);
  assert.ok(blade.currentCondition > beforeCond);
  assert.equal(pOrc.goldPieces, 75);

  // 3. Daedra Dark Pact (refuses when HP <= 15, non-lethal sacrifice otherwise)
  const daedra = makeFoe({ careerIndex: 26, mobileType: 26, team: 'Daedra' });
  const weakP = makePlayer({ extra: { health: 12, maxHealth: 100 } });
  ensureParleyState(daedra, weakP).rapport = 45;
  assert.equal(executeParleySpeciesService(daedra, weakP).ok, false);
  const fitP = makePlayer({ extra: { health: 80, maxHealth: 100, magicka: 10, maxMagicka: 100 } });
  ensureParleyState(daedra, fitP).rapport = 45;
  assert.equal(executeParleySpeciesService(daedra, fitP).ok, true);
  assert.equal(fitP.health, 64);
  assert.equal(fitP.magicka, 60);
  assert.ok(fitP.items.some((it) => it.templateIndex === TEMPLATES.Glass_Bottle));

  // 4. Giant Thunderous Roar (calms cross-species foes within 18m, skips bosses)
  const giant = makeFoe({ careerIndex: 16, mobileType: 16, team: 'Giants', feet: [0, 0, 0] });
  const nearBeast = makeFoe({ careerIndex: 5, mobileType: 5, isHostile: true, team: 'Bears', feet: [10, 0, 0] });
  const boss = makeFoe({ isHostile: true, feet: [5, 0, 0], entityExtra: { bossTraits: ['wrath'] } });
  const pGiant = makePlayer();
  ensureParleyState(giant, pGiant).rapport = 45;
  const gRes = executeParleySpeciesService(giant, pGiant, { foes: [giant, nearBeast, boss] });
  assert.equal(gRes.ok, true);
  assert.equal(gRes.calmedCount, 1);
  assert.equal(nearBeast.ai.isHostile, false);
  assert.equal(boss.ai.isHostile, true);

  // 5. Beast Keen Scent (Float32Array player position)
  const wolf = makeFoe({ careerIndex: 5, mobileType: 5, team: 'Bears' });
  const predator = makeFoe({ isHostile: true, feet: [0, 0, 25] });
  const pBeast = makePlayer();
  ensureParleyState(wolf, pBeast).rapport = 35;
  const bRes = executeParleySpeciesService(wolf, pBeast, {
    foes: [wolf, predator],
    playerFeet: new Float32Array([0, 0, 0]),
  });
  assert.equal(bRes.ok, true);
  assert.ok(bRes.message.includes('north'));

  // 6. Humanoid Insider Tip
  const mage = makeFoe({ isClass: true, careerIndex: 0, mobileType: 128 });
  const pHum = makePlayer();
  ensureParleyState(mage, pHum).rapport = 40;
  assert.equal(executeParleySpeciesService(mage, pHum, { inDungeon: false, regionIndex: 0 }).ok, true);

  // 7. Undead Commune in Dark Lore (Lich synergy)
  const lich = makeFoe({ careerIndex: 32, mobileType: 32, team: 'Undead' });
  const pNecro = makePlayer({ extra: { magicka: 10, maxMagicka: 100, NecroGrimoireRead: true } });
  ensureParleyState(lich, pNecro).rapport = 25;
  assert.equal(executeParleySpeciesService(lich, pNecro).ok, true);
  assert.equal(pNecro.magicka, 70);
  assert.equal(pNecro.skillUses[SKILLS.Mysticism], 3);
});

test('Dialog specs stay strictly <= 6 options across Main, Deals, and Barter screens', () => {
  const sword = createWeapon(WEAPONS.Longsword, WEAPON_MATERIALS.Steel, () => 0.5);
  const foe = makeFoe({ isClass: true, careerIndex: 10, mobileType: 138, items: [sword] });
  const p = makePlayer({ gold: 500 });
  ensureParleyState(foe, p).rapport = 50;

  const ctx = { foe, playerEntity: p, inDungeon: true };
  const main = buildParleyMainSpec(ctx);
  const deals = buildParleyDealsSpec(ctx);
  const barter = buildParleyBarterSpec(ctx);

  assert.ok(main.options.length <= 6, `main options ${main.options.length} <= 6`);
  assert.ok(deals.options.length <= 6, `deals options ${deals.options.length} <= 6`);
  assert.ok(barter.options.length <= 6, `barter options ${barter.options.length} <= 6`);
});

test('Stage 2 regression guards: UselessItems2 survival food, Waterskin exclusion, equipTable clear, Revenant/Boss pacify skip', () => {
  // 1. UselessItems2 Rations (531) accepted as food; Waterskin (539) excluded
  const orc = makeFoe({ careerIndex: 7, mobileType: 7, team: 'Orcs' });
  const p = makePlayer({
    items: [
      { group: 'UselessItems2', templateIndex: 539, name: 'Waterskin', stackCount: 1 },
      { group: 'UselessItems2', templateIndex: 531, name: 'Dry Travel Pack', stackCount: 1 },
    ],
  });
  ensureParleyState(orc, p).rapport = 45;
  const offers = getParleyBarterOffers(orc, p);
  const swap = offers.find((o) => o.id === 'trade_food_potion');
  assert.ok(swap, 'UselessItems2 Rations (531) must be detected as food');
  assert.equal(swap.giveItem.templateIndex, 531, 'Waterskin (539) must not be consumed as food');

  // 2. Purchasing foeItem clears matching equipTable slot
  const axe = createWeapon(WEAPONS.Battle_Axe, WEAPON_MATERIALS.Steel, () => 0.5);
  const bandit = makeFoe({ isClass: true, careerIndex: 10, mobileType: 138, items: [axe] });
  equipTableOf(bandit.entity)[19] = axe;
  ensureParleyState(bandit, p).rapport = 50;
  const res = executeParleyBarter(bandit, p, 'foe_item');
  assert.equal(res.ok, true);
  assert.equal(equipTableOf(bandit.entity)[19], null, 'equipTable slot must clear on foeItem purchase');

  // 3. tryLanguagePacification skips Revenants & Boss-Trait Elites
  const revAi = { justEncountered: true, isHostile: true };
  assert.equal(
    tryLanguagePacification(revAi, { isClass: true, careerIndex: 17, revenant: { id: 'r1' } }, 145, p, {
      enemyLanguageSkill: () => SKILLS.Etiquette,
      calculateEnemyPacification: () => true,
    }),
    null,
  );
  assert.equal(revAi.isHostile, true, 'Revenant must remain hostile');

  const bossAi = { justEncountered: true, isHostile: true };
  assert.equal(
    tryLanguagePacification(bossAi, { isClass: false, careerIndex: 7, bossTraits: ['mighty'] }, 7, p, {
      enemyLanguageSkill: () => SKILLS.Orcish,
      calculateEnemyPacification: () => true,
    }),
    null,
  );
  assert.equal(bossAi.isHostile, true, 'Boss-Trait elite must remain hostile');
});
