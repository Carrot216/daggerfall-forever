import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  executeConsoleLine,
  executeConsoleCommand,
  hasConsoleCommand,
  getConsoleCommand,
  setDebugSceneContext,
  getDebugSceneContext,
} from '../../src/systems/consoleCommands.js';
import { staffPowers, setStaffPowers, playerEntity, playerDamageWithheld } from '../../src/characters/playerEntity.js';
import { goldPiecesOf } from '../../src/systems/inventory.js';
import { liveStat } from '../../src/systems/statMods.js';
import { displaySkillValue } from '../../src/systems/skills.js';
import { itemFindings } from '../../src/systems/item/itemLaw.js';

test('Debug Console: tgm toggles god mode and invulnerability', () => {
  setStaffPowers({ god: false });
  assert.equal(staffPowers().god, false);
  assert.equal(playerDamageWithheld(), false);

  const res1 = executeConsoleLine('tgm');
  assert.equal(res1, 'God Mode: ON');
  assert.equal(staffPowers().god, true);
  assert.equal(playerDamageWithheld(), true);

  const res2 = executeConsoleLine('tgm');
  assert.equal(res2, 'God Mode: OFF');
  assert.equal(staffPowers().god, false);
  assert.equal(playerDamageWithheld(), false);
});

test('Debug Console: addgold increases player gold', () => {
  const initialGold = goldPiecesOf(playerEntity);
  const res = executeConsoleLine('addgold 250');
  assert.ok(res.includes('Added 250 gold'));
  assert.equal(goldPiecesOf(playerEntity), initialGold + 250);

  const resInvalid = executeConsoleLine('addgold');
  assert.equal(resInvalid, 'Usage: addgold <count>');

  const resNan = executeConsoleLine('addgold notanumber');
  assert.equal(resNan, 'Usage: addgold <count>');
});

test('Debug Console: teleport moves player coordinates', () => {
  let placed = null;
  setDebugSceneContext({
    setPlayerPos: (x, y, z) => { placed = [x, y, z]; },
  });

  const res = executeConsoleLine('teleport 12.5 34.0 -56.7');
  assert.deepEqual(placed, [12.5, 34.0, -56.7]);
  assert.ok(res.includes('Teleported to 12.50, 34.00, -56.70'));

  const resMissing = executeConsoleLine('teleport 10 20');
  assert.equal(resMissing, 'Usage: teleport <x> <y> <z>');

  const resInvalid = executeConsoleLine('teleport 10 abc 30');
  assert.equal(resInvalid, 'Usage: teleport <x> <y> <z>');
});

test('Debug Console: tele2loc teleports to named location', async () => {
  let targetLoc = null;
  setDebugSceneContext({
    tele2loc: async (name) => {
      targetLoc = name;
      return `Teleported to ${name} (100, 200)`;
    },
  });

  const res = await executeConsoleLine('tele2loc Daggerfall City');
  assert.equal(targetLoc, 'Daggerfall City');
  assert.equal(res, 'Teleported to Daggerfall City (100, 200)');

  const resMissing = await executeConsoleLine('tele2loc');
  assert.equal(resMissing, 'Usage: tele2loc <locationName>');
});

test('Debug Console: /tp and tp support pixel coordinates and location names', async () => {
  let targetPixel = null;
  let targetLoc = null;
  setDebugSceneContext({
    tele2pixel: async (x, y) => {
      targetPixel = [x, y];
      return `Teleported to 171, 169 (${x}, ${y})`;
    },
    tele2loc: async (name) => {
      targetLoc = name;
      return `Teleported to ${name} (100, 200)`;
    },
  });

  // Numeric pixel teleport with /tp
  const res1 = await executeConsoleLine('/tp 171 169');
  assert.deepEqual(targetPixel, [171, 169]);
  assert.equal(res1, 'Teleported to 171, 169 (171, 169)');

  // Numeric pixel teleport without slash
  targetPixel = null;
  const res2 = await executeConsoleLine('tp 100 195');
  assert.deepEqual(targetPixel, [100, 195]);
  assert.equal(res2, 'Teleported to 171, 169 (100, 195)');

  // Named location teleport with /tp
  const res3 = await executeConsoleLine('/tp Privateer\'s Hold');
  assert.equal(targetLoc, 'Privateer\'s Hold');
  assert.equal(res3, 'Teleported to Privateer\'s Hold (100, 200)');

  // Empty usage
  const resEmpty = await executeConsoleLine('/tp');
  assert.equal(resEmpty, 'Usage: tp <x> <y> | tp <locationName>');
});

test('Debug Console: killall destroys hostile mobs', () => {
  let killed = false;
  setDebugSceneContext({
    killAllFoes: () => {
      killed = true;
      return 5;
    },
  });

  const res = executeConsoleLine('killall');
  assert.equal(killed, true);
  assert.equal(res, 'Killed 5 hostile entities.');

  setDebugSceneContext({
    killAllFoes: () => 0,
  });
  const resEmpty = executeConsoleLine('killall');
  assert.equal(resEmpty, 'No hostile entities found.');
});

test('Debug Console: help lists all basic debug commands', () => {
  assert.equal(hasConsoleCommand('tgm'), true);
  assert.equal(hasConsoleCommand('killall'), true);
  assert.equal(hasConsoleCommand('addgold'), true);
  assert.equal(hasConsoleCommand('teleport'), true);
  assert.equal(hasConsoleCommand('tele2loc'), true);
  assert.equal(hasConsoleCommand('help'), true);

  const helpList = executeConsoleLine('help');
  assert.ok(helpList.includes('tgm'));
  assert.ok(helpList.includes('killall'));
  assert.ok(helpList.includes('addgold'));
  assert.ok(helpList.includes('teleport'));
  assert.ok(helpList.includes('tele2loc'));
  assert.ok(helpList.includes('HELP'));

  const tgmDetail = executeConsoleLine('help tgm');
  assert.ok(tgmDetail.includes('Toggle God Mode'));
});

test('Debug Console: suicide/kill forces player death', () => {
  playerEntity.health = 50;
  setStaffPowers({ god: true });

  const res = executeConsoleLine('kill');
  assert.equal(res, 'Player killed.');
  assert.equal(playerEntity.health, 0);
  assert.equal(staffPowers().god, false);

  const resSuicide = executeConsoleLine('suicide');
  assert.equal(resSuicide, 'Player is already dead.');

  playerEntity.health = 50;
  const resKillme = executeConsoleLine('killme');
  assert.equal(resKillme, 'Player killed.');
  assert.equal(playerEntity.health, 0);
});

test('Debug Console: spawnfoe / spawn creates mobs by ID or name', async () => {
  let spawnedMob = null;
  let spawnedCount = 0;
  setDebugSceneContext({
    spawnFoe: async (mobileType, count) => {
      spawnedMob = mobileType;
      spawnedCount = count;
      return count;
    },
  });

  // By ID
  const resId = await executeConsoleLine('spawnfoe 15');
  assert.equal(spawnedMob, 15);
  assert.equal(spawnedCount, 1);
  assert.ok(resId.includes('SkeletalWarrior (ID: 15)'));

  // By name
  const resName = await executeConsoleLine('spawn rat 3');
  assert.equal(spawnedMob, 0);
  assert.equal(spawnedCount, 3);
  assert.ok(resName.includes('3x Rat (ID: 0)'));

  // By alias
  const resAlias = await executeConsoleLine('spawn skeleton');
  assert.equal(spawnedMob, 15);
  assert.ok(resAlias.includes('SkeletalWarrior'));

  // Invalid mob
  const resInvalid = await executeConsoleLine('spawn unknown_creature');
  assert.ok(resInvalid.includes('Unknown mob'));

  // Missing args
  const resMissing = await executeConsoleLine('spawnfoe');
  assert.equal(resMissing, 'Usage: spawnfoe <id|name> [count]');

  // spawnlist
  const resList = executeConsoleLine('spawnlist');
  assert.ok(resList.includes('Monsters (0..42):'));
  assert.ok(resList.includes('SkeletalWarrior'));
  assert.ok(resList.includes('Classes (128..146):'));
});

test('Debug Console UI: toggle and state API', async () => {
  const { isDebugConsoleOpen, toggleDebugConsole, openDebugConsole, closeDebugConsole, submitConsoleInput } = await import('../../src/ui/debugConsole.js');
  assert.equal(typeof isDebugConsoleOpen, 'function');
  assert.equal(typeof toggleDebugConsole, 'function');
  assert.equal(typeof openDebugConsole, 'function');
  assert.equal(typeof closeDebugConsole, 'function');
  assert.equal(typeof submitConsoleInput, 'function');
  assert.equal(isDebugConsoleOpen(), false);
});

test('Debug Console: tcl / noclip toggles collision and flight', () => {
  const { staffNoclip } = playerEntity;
  setStaffPowers({ noclip: false, fly: false });
  assert.equal(staffPowers().noclip, false);

  const res1 = executeConsoleLine('tcl');
  assert.equal(res1, 'Collision: OFF (Noclip ON)');
  assert.equal(staffPowers().noclip, true);
  assert.equal(staffPowers().fly, true);

  const res2 = executeConsoleLine('noclip');
  assert.equal(res2, 'Collision: ON');
  assert.equal(staffPowers().noclip, false);
});

test('Debug Console: set_time / time modifies in-game clock', async () => {
  const { worldMinutes } = await import('../../src/systems/worldTick.js');
  const res = executeConsoleLine('set_time 14 30');
  assert.ok(res.includes('Time set to 14:30'));
  const current = worldMinutes();
  assert.equal(Math.floor(current % 1440), 14 * 60 + 30);

  const resAlias = executeConsoleLine('time 8 15');
  assert.ok(resAlias.includes('Time set to 08:15'));

  const resInvalid = executeConsoleLine('time 99 99');
  assert.ok(resInvalid.includes('Invalid time'));
});

test('Debug Console: set_weather / weather changes current weather', async () => {
  const { currentWeather } = await import('../../src/systems/weather/weatherSim.js');
  const resRain = executeConsoleLine('set_weather rain');
  assert.equal(resRain, 'Weather set to Rain.');
  assert.equal(currentWeather().toLowerCase(), 'rain');

  const resSnow = executeConsoleLine('weather 6');
  assert.equal(resSnow, 'Weather set to Snow.');
  assert.equal(currentWeather().toLowerCase(), 'snow');

  const resInvalid = executeConsoleLine('weather alien_storm');
  assert.ok(resInvalid.includes('Unknown weather'));
});

test('Debug Console: heal / player_heal restores player vitals', () => {
  playerEntity.maxHealth = 100;
  playerEntity.health = 20;
  playerEntity.stats = { strength: 60, endurance: 60, intelligence: 50 };
  playerEntity.fatigue = 500;

  const res = executeConsoleLine('heal');
  assert.ok(res.includes('Player fully healed'));
  assert.equal(playerEntity.health, 100);
  assert.equal(playerEntity.fatigue, (60 + 60) * 64);

  playerEntity.health = 10;
  const resAlias = executeConsoleLine('player_heal');
  assert.ok(resAlias.includes('Player fully healed'));
  assert.equal(playerEntity.health, 100);
});

test('Debug Console: additem / item spawns items into player inventory', () => {
  playerEntity.items = [];
  const resSword = executeConsoleLine('additem longsword 2');
  assert.ok(resSword.includes('Added 2x Longsword'));
  assert.equal(playerEntity.items.length, 1);
  assert.equal(playerEntity.items[0].stackCount, 2);

  const resById = executeConsoleLine('item 102 1'); // Cuirass
  assert.ok(resById.includes('Added 1x Cuirass'));
  assert.equal(playerEntity.items.length, 2);

  const resUnknown = executeConsoleLine('additem imaginary_widget_xyz');
  assert.ok(resUnknown.includes('Item template "imaginary_widget_xyz" not found.'));

  // Test material support: elven, daedric, numeric indices, and armor metals
  const resElven = executeConsoleLine('additem elven_dagger');
  assert.ok(resElven.includes('Added 1x Elven Dagger'));
  assert.equal(playerEntity.items.at(-1).material, 3);
  assert.equal(playerEntity.items.at(-1).group, 'Weapons');

  const resDaedricClaymore = executeConsoleLine('additem claymore 1 daedric');
  assert.ok(resDaedricClaymore.includes('Added 1x Daedric Claymore'));
  assert.equal(playerEntity.items.at(-1).material, 9);
  assert.equal(playerEntity.items.at(-1).group, 'Weapons');

  const resNumericMat = executeConsoleLine('additem 122 1 9');
  assert.ok(resNumericMat.includes('Added 1x Daedric Claymore'));
  assert.equal(playerEntity.items.at(-1).material, 9);

  const resDaedricCuirass = executeConsoleLine('additem daedric cuirass 1');
  assert.ok(resDaedricCuirass.includes('Added 1x Daedric Cuirass'));
  assert.equal(playerEntity.items.at(-1).material, 0x0209);
  assert.equal(playerEntity.items.at(-1).group, 'Armor');
});

test('Debug Console: set_attr and mod_attr alter player attributes', () => {
  playerEntity.stats = { strength: 50, agility: 50 };
  const resSet = executeConsoleLine('set_attr strength 85');
  assert.equal(resSet, 'Attribute strength set to 85.');
  assert.equal(playerEntity.stats.strength, 85);

  const resMod = executeConsoleLine('mod_attr strength -15');
  assert.equal(resMod, 'Attribute strength modified by -15 to 70.');
  assert.equal(playerEntity.stats.strength, 70);

  // Overcap test: set_attr above 100 lifts liveStat ceiling
  const resOvercap = executeConsoleLine('set_stat strength 140');
  assert.equal(resOvercap, 'Attribute strength set to 140.');
  assert.equal(playerEntity.stats.strength, 140);
  assert.equal(liveStat(playerEntity, 'strength'), 140);

  const resModOver = executeConsoleLine('mod_stat strength 10');
  assert.equal(resModOver, 'Attribute strength modified by +10 to 150.');
  assert.equal(playerEntity.stats.strength, 150);
  assert.equal(liveStat(playerEntity, 'strength'), 150);

  const resInvalid = executeConsoleLine('set_attr charisma 50');
  assert.ok(resInvalid.includes('Unknown attribute'));
});

test('Debug Console: set_skill and mod_skill alter skills', () => {
  playerEntity.skills = new Array(35).fill(30);
  playerEntity.masterSkills = false;
  playerEntity.masteredSkills = [];

  const resSet = executeConsoleLine('set_skill LongBlade 95');
  assert.equal(resSet, 'Skill LongBlade set to 95.');
  assert.equal(playerEntity.skills[29], 95);

  const resMod = executeConsoleLine('mod_skill LongBlade -10');
  assert.equal(resMod, 'Skill LongBlade modified by -10 to 85.');
  assert.equal(playerEntity.skills[29], 85);

  // Overcap test: set_skill above 100 (up to 200) activates masterSkills and masteredSkills
  const resOver = executeConsoleLine('set_skill LongBlade 150');
  assert.equal(resOver, 'Skill LongBlade set to 150.');
  assert.equal(playerEntity.skills[29], 150);
  assert.equal(playerEntity.masterSkills, true);
  assert.ok(playerEntity.masteredSkills.includes(29));
  assert.equal(displaySkillValue(playerEntity, 29), 150);

  const resModOver = executeConsoleLine('mod_skill LongBlade 20');
  assert.equal(resModOver, 'Skill LongBlade modified by +20 to 170.');
  assert.equal(playerEntity.skills[29], 170);
  assert.equal(displaySkillValue(playerEntity, 29), 170);

  // Clamped at 200
  const resClamp = executeConsoleLine('set_skill LongBlade 250');
  assert.equal(resClamp, 'Skill LongBlade set to 200.');
  assert.equal(playerEntity.skills[29], 200);

  const resUnknown = executeConsoleLine('set_skill BasketWeaving 100');
  assert.ok(resUnknown.includes('Unknown skill'));
});

test('Debug Console: set_level / level changes character level', () => {
  playerEntity.level = 1;
  const res = executeConsoleLine('set_level 12');
  assert.equal(res, 'Player level set to 12.');
  assert.equal(playerEntity.level, 12);

  const resAlias = executeConsoleLine('level 25');
  assert.equal(resAlias, 'Player level set to 25.');
  assert.equal(playerEntity.level, 25);
});

test('Debug Console: tdt toggles debug text HUD', () => {
  const res1 = executeConsoleLine('tdt');
  assert.ok(res1.includes('Debug text:'));
});

test('Debug Console: firmament / firm manages offline stars and renown', () => {
  const resStatus = executeConsoleLine('firmament status');
  assert.ok(resStatus.includes('Offline Firmament & Renown Status:'));

  const resStars = executeConsoleLine('firm addstars 5');
  assert.ok(resStars.includes('Added 5 bonus stars'));

  const resPoints = executeConsoleLine('firmament addpoints 3');
  assert.ok(resPoints.includes('Added 3 bonus craft points'));

  const resXp = executeConsoleLine('firm addxp 500');
  assert.ok(resXp.includes('Awarded 500 Renown XP'));

  const resReset = executeConsoleLine('firmament reset');
  assert.ok(resReset.includes('passive tree has been reset'));
});

test('Debug Console: housing / house manages offline player homes including Project Legacy inheritance', () => {
  executeConsoleLine('housing clear');
  const resListEmpty = executeConsoleLine('housing list');
  assert.equal(resListEmpty, 'No offline homes currently owned.');

  // Buy/claim house
  const resBuy = executeConsoleLine('housing buy 404 1234 17');
  assert.ok(resBuy.includes('Claimed offline house: MapID 1234, BuildingKey 404, Region 17'));

  // Project Legacy heir inheritance
  const resInherit = executeConsoleLine('housing inherit 9999 505 17');
  assert.ok(resInherit.includes('Project Legacy heir inherited offline house: MapID 9999, Key 505, Region 17'));

  const resList = executeConsoleLine('housing list');
  assert.ok(resList.includes('Owned Offline Homes (2)'));
  assert.ok(resList.includes('BuildingKey 404'));
  assert.ok(resList.includes('BuildingKey 505'));

  const resTp = executeConsoleLine('housing tp 404');
  assert.ok(resTp.includes('Teleported to offline home'));

  executeConsoleLine('housing clear');
});

test('Debug Console: prof / profession inspects and modifies crafting disciplines', () => {
  const resList = executeConsoleLine('prof list');
  assert.ok(resList.includes('Offline Professions (10):'));
  assert.ok(resList.includes('Mining'));
  assert.ok(resList.includes('Smithing'));

  const resSet = executeConsoleLine('prof set Mining 40');
  assert.ok(resSet.includes('Profession Mining set to Rank 40'));

  const resXp = executeConsoleLine('profession addxp Smithing 200');
  assert.ok(resXp.includes('Added 200 XP to Smithing'));
});

test('Debug Console: addmats gives materials into bag', () => {
  playerEntity.bagItems = [];
  const resOre = executeConsoleLine('addmats ore 10');
  assert.ok(resOre.includes('Added 50 items to Materials Bag'));

  const resAll = executeConsoleLine('addmats all 2');
  assert.ok(resAll.includes('items to Materials Bag'));
});

test('Debug Console: bank inspects and controls banking transactions', () => {
  playerEntity.goldPieces = 1000;
  playerEntity.bankAccounts = [{ regionIndex: 0, accountGold: 500, loanTotal: 0, loanDueDate: 0, hasDefaulted: false }];

  const resStatus = executeConsoleLine('bank status');
  assert.ok(resStatus.includes('Bank Status:'));
  assert.ok(resStatus.includes('Bank Account Balance: 500 gold'));

  const resDep = executeConsoleLine('bank deposit 300');
  assert.ok(resDep.includes('Deposited 300 gold'));
  assert.equal(playerEntity.bankAccounts[0].accountGold, 800);
  assert.equal(playerEntity.goldPieces, 700);

  const resWith = executeConsoleLine('bank withdraw 200');
  assert.ok(resWith.includes('Withdrew 200 gold'));
  assert.equal(playerEntity.bankAccounts[0].accountGold, 600);
  assert.equal(playerEntity.goldPieces, 900);

  const resLoan = executeConsoleLine('bank setloan 5000');
  assert.ok(resLoan.includes('Loan of 5000 gold'));
  assert.equal(playerEntity.bankAccounts[0].loanTotal, 5000);

  const resClear = executeConsoleLine('bank clearloans');
  assert.ok(resClear.includes('cleared'));
  assert.equal(playerEntity.bankAccounts[0].loanTotal, 0);
});

test('Debug Console: city247 toggles 24/7 city infrastructure', () => {
  const resOn = executeConsoleLine('city247 on');
  assert.ok(resOn.includes('24/7 City Infrastructure: ON'));

  const resOff = executeConsoleLine('city247 off');
  assert.ok(resOff.includes('24/7 City Infrastructure: OFF'));

  const resToggle = executeConsoleLine('city247');
  assert.ok(resToggle.includes('24/7 City Infrastructure: ON'));
});

test('Debug Console: bounty / legalrep inspects and modifies legal status', () => {
  playerEntity.legalRep = { 17: 0 };
  const resGet1 = executeConsoleLine('bounty get 17');
  assert.ok(resGet1.includes('NO ACTIVE BOUNTY'));

  const resSet = executeConsoleLine('bounty set 50 17');
  assert.ok(resSet.includes('Wanted Bounty of 50 gold placed on player'));

  const resGet2 = executeConsoleLine('bounty get 17');
  assert.ok(resGet2.includes('WANTED / GUARDS PURSUE'));

  const resClear = executeConsoleLine('bounty clear 17');
  assert.ok(resClear.includes('Bounty cleared'));
});

test('Debug Console: dynasty family model commands', () => {
  playerEntity.name = 'Tiber Septim';
  const resStatus = executeConsoleLine('dynasty status');
  assert.ok(resStatus.includes('Project Legacy Family Status:'));

  const resChild = executeConsoleLine('dynasty addchild');
  assert.ok(resChild.includes('Added child to dynasty:'));

  const resRenown = executeConsoleLine('dynasty addrenown 150');
  assert.ok(resRenown.includes('Added 150 renown'));

  const resRetire = executeConsoleLine('dynasty retire');
  assert.ok(resRetire.includes('Current head retired. Succession passed to heir:'));
});

test('Debug Console: crisis commands control regional crises', async () => {
  const resStart = await executeConsoleLine('crisis start plague 17');
  assert.ok(resStart.toUpperCase().includes('STARTED PLAGUE CRISIS IN REGION 17'));

  const resStatus = await executeConsoleLine('crisis status 17');
  assert.ok(resStatus.toUpperCase().includes('PLAGUE'));

  const resStop = await executeConsoleLine('crisis stop plague 17');
  assert.ok(resStop.toUpperCase().includes('STOPPED PLAGUE CRISIS IN REGION 17'));
});

test('Debug Console: revenant companion commands add_revenant, list_revenants, and finish_errand', async () => {
  const { _resetRevenantForTests } = await import('../../src/systems/revenant/revenant.js');
  const { _resetRetinueForTests, sendOnErrand } = await import('../../src/systems/revenant/revenantCompanions.js');
  _resetRevenantForTests();
  _resetRetinueForTests();

  const addRes1 = await executeConsoleLine('add_revenant');
  assert.ok(addRes1.includes('Sworn Revenant created:'));
  assert.ok(addRes1.includes('Rank 1 Orc'));

  const addRes2 = await executeConsoleLine('add_revenant knight 3');
  assert.ok(addRes2.includes('Sworn Revenant created:'));
  assert.ok(addRes2.includes('Rank 3 Knight'));

  const listRes = await executeConsoleLine('list_revenants');
  assert.ok(listRes.includes('Sworn Revenants Retinue (2/6):'));
  assert.ok(listRes.includes('Orc'));
  assert.ok(listRes.includes('Knight'));

  // Test errand workflow
  const { retinue } = await import('../../src/systems/revenant/revenantCompanions.js');
  const r = retinue()[0];
  const errandSent = sendOnErrand(r.id, 'HighRock', 'plunder', { now: 1000, seed: 42 });
  assert.equal(errandSent, null);

  const listErrandRes = await executeConsoleLine('list_revenants');
  assert.ok(listErrandRes.includes('Abroad (HighRock'));

  const finishRes = await executeConsoleLine('finish_errand');
  assert.ok(finishRes.includes('Finished errands:'));
  assert.ok(finishRes.includes('returned from HighRock'));

  const listAfterRes = await executeConsoleLine('list_revenants');
  assert.ok(!listAfterRes.includes('Abroad'));
});

test('Debug Console: additem 563 and additem hand_wraps mint Hand Wraps as Weapons (material 0, no itemLaw findings)', async () => {
  const savedItems = playerEntity.items;
  try {
    playerEntity.items = [];
    const res1 = await executeConsoleLine('additem 563 1');
    assert.ok(res1.includes('Hand Wraps'), res1);
    const res2 = await executeConsoleLine('additem hand_wraps');
    assert.ok(res2.includes('Hand Wraps'), res2);
    assert.equal(playerEntity.items.length, 2);
    for (const it of playerEntity.items) {
      assert.equal(it.templateIndex, 563);
      assert.equal(it.group, 'Weapons');
      assert.equal(it.material, 0);
      assert.deepEqual(itemFindings(it), []);
    }
  } finally {
    playerEntity.items = savedItems;
  }
});

test('Debug Console: unlock_wardrobe, wardrobe (status|unlock|reset|open), and appearances alias', () => {
  const savedAppearances = playerEntity.appearances;
  const savedItems = playerEntity.items;
  const savedCtx = getDebugSceneContext();
  try {
    playerEntity.appearances = [];
    playerEntity.items = [];

    assert.equal(hasConsoleCommand('wardrobe'), true);
    assert.equal(hasConsoleCommand('appearances'), true);
    assert.equal(hasConsoleCommand('unlock_wardrobe'), true);

    const st0 = executeConsoleLine('wardrobe status');
    assert.ok(st0.includes('0/473 collected'), st0);

    const stAlias = executeConsoleLine('appearances status');
    assert.ok(stAlias.includes('0/473 collected'), stAlias);

    const badKind = executeConsoleLine('wardrobe unlock dragon_wings');
    assert.ok(badKind.includes('Unknown Wardrobe kind'), badKind);

    const oneKind = executeConsoleLine('wardrobe unlock head');
    assert.ok(oneKind.includes('"head"'), oneKind);
    assert.ok(oneKind.includes('72/473 collected'), oneKind);

    const unlockAll = executeConsoleLine('unlock_wardrobe');
    assert.ok(unlockAll.includes('473/473 collected'), unlockAll);
    assert.equal(playerEntity.appearances.length, 473);

    const unlockAgain = executeConsoleLine('wardrobe unlock all');
    assert.ok(unlockAgain.includes('already unlocked'), unlockAgain);

    const resetEmpty = executeConsoleLine('wardrobe reset empty');
    assert.ok(resetEmpty.includes('0/473'), resetEmpty);
    assert.equal(playerEntity.appearances.length, 0);

    const resetGear = executeConsoleLine('wardrobe reset');
    assert.ok(resetGear.includes('Reset Wardrobe styles'), resetGear);

    // openWardrobe responses
    setDebugSceneContext({});
    assert.equal(executeConsoleLine('wardrobe open'), 'Wardrobe window is unavailable in this scene.');

    let openResult = { ok: true, reason: null };
    let seenOpts = null;
    setDebugSceneContext({
      openWardrobe: (opts) => {
        seenOpts = opts;
        return openResult;
      },
    });
    assert.equal(executeConsoleLine('wardrobe open'), 'Opened Wardrobe window.');
    assert.equal(typeof seenOpts?.closeConsole, 'function');

    openResult = { ok: false, reason: 'already_open' };
    assert.equal(executeConsoleLine('wardrobe open'), 'Wardrobe window is already open.');

    openResult = { ok: false, reason: 'busy' };
    assert.equal(executeConsoleLine('wardrobe open'), 'Close the current menu or overlay first before opening the Wardrobe.');
  } finally {
    playerEntity.appearances = savedAppearances;
    playerEntity.items = savedItems;
    setDebugSceneContext(savedCtx);
  }
});

