// @ts-check
// ═══════════════════════════════════════════════════════════════════════════════
// LIVING TAMRIEL LOCALIZATION WORDS (L10N)
//
// Centralized text accessors for Living Tamriel notifications and dialogue lines.
// All strings route through the text core (t(), Port_Strings) with English fallbacks.
// ═══════════════════════════════════════════════════════════════════════════════

import { t } from '../textManager.js';

export const LIVING_WORDS = Object.freeze({
  // Quarantine & Gates
  quarantineGateClosed: () =>
    t('living.quarantine.gateClosed', 'The city gates are barred due to an outbreak of plague.'),
  quarantineReliefTent: () =>
    t('living.quarantine.reliefTent', 'A relief healer tent stands outside the locked walls.'),

  // Travel Interruption Events
  travelCaravan: () =>
    t('living.travel.caravan', 'A traveling caravan has made camp along the road.'),
  travelAmbush: () =>
    t('living.travel.ambush', 'You are ambushed along the road!'),
  travelDilemma: () =>
    t('living.travel.dilemma', 'A stranded traveler waves for assistance.'),

  // Nemesis Rival
  nemesisApproach: () =>
    t('living.nemesis.approach', 'A grim hunter confronts you, holding a contract with your name.'),
  nemesisHonor: () =>
    t('living.nemesis.honor', 'Honor prevails today; our paths may cross again under fairer stars.'),
  nemesisBribe: () =>
    t('living.nemesis.bribe', 'Gold speaks louder than blood today. Watch your back.'),

  // Naval Encounters
  navalBattleNotice: () =>
    t('living.naval.battleNotice', 'A naval skirmish rages between patrol ships and pirates!'),
  navalChoiceLaw: () =>
    t('living.naval.choiceLaw', 'Stand with the Crown fleet! (+Regional reputation, fight pirates)'),
  navalChoicePirates: () =>
    t('living.naval.choicePirates', 'Join the pirates! (+Pirate ally, -Regional reputation)'),
  navalChoiceNeutral: () =>
    t('living.naval.choiceNeutral', 'Remain neutral and observe. (No intervention)'),

  // Urban Skirmishes
  urbanSkirmishStart: () =>
    t('living.urban.skirmishStart', 'A skirmish erupts in the streets! Townsfolk flee for cover.'),
  urbanSkirmishPrompt: () =>
    t('living.urban.skirmishPrompt', 'A violent skirmish erupts in the streets! Watchmen clash with Insurgents.'),
  urbanSkirmishOptionWatch: () =>
    t('living.urban.optionWatch', 'Stand with the City Watch (+5 Rep, Watchmen allied, Insurgents hostile)'),
  urbanSkirmishOptionRebels: () =>
    t('living.urban.optionRebels', 'Join the Insurgents (-15 Rep, Insurgents allied, Watch hostile)'),
  urbanSkirmishOptionChaos: () =>
    t('living.urban.optionChaos', 'Chaos Mode / Remain Neutral (Both sides damagable, no friendly fire bounty)'),
  urbanOrderRestored: () =>
    t('living.urban.orderRestored', 'The guards have restored order in the district.'),

  // Road Checkpoints
  checkpointHalt: () =>
    t('living.checkpoint.halt', 'Halt! State your business at this military checkpoint.'),
  checkpointKnightPass: () =>
    t('living.checkpoint.knightPass', 'Hail, noble Knight! The road is yours; pass freely.'),
  checkpointTollDemand: (gold) =>
    t('living.checkpoint.tollDemand', 'Wartime transit requires an inspection toll of {gold} gold.', { gold }),
  checkpointPassed: () =>
    t('living.checkpoint.passed', 'Papers are in order. Move along, traveller.'),
  checkpointRefused: () =>
    t('living.checkpoint.refused', 'Halt! You shall not pass without authorization!'),

  // Regional Economy
  economyWarShortage: () =>
    t('living.economy.warShortage', 'Weapons and armor are in short supply due to the ongoing conflict.'),
  economyFamineFood: () =>
    t('living.economy.famineFood', 'Grain is scarce and provisions fetch a heavy price this season.'),
  economyPlaguePotions: () =>
    t('living.economy.plaguePotions', 'Remedies and alchemy ingredients are in high demand due to the plague.'),

  // Regional Crisis Status Lines (Map Hover & Town Panel)
  crisisStatusWarStart: () =>
    t('living.crisis.status.warStart', 'Crisis: Border Skirmishes (War brewing)'),
  crisisStatusWarMid: () =>
    t('living.crisis.status.warMid', 'Crisis: Open Warfare (Martial Law)'),
  crisisStatusWarEnd: () =>
    t('living.crisis.status.warEnd', 'Crisis: Fragile Truce (War subsiding)'),
  crisisStatusPlagueStart: () =>
    t('living.crisis.status.plagueStart', 'Crisis: Fever Outbreak (Early signs)'),
  crisisStatusPlagueMid: () =>
    t('living.crisis.status.plagueMid', 'Crisis: Plague Quarantine (Gates barred)'),
  crisisStatusPlagueEnd: () =>
    t('living.crisis.status.plagueEnd', 'Crisis: Fading Contagion (Quarantine lifting)'),
  crisisStatusFamineStart: () =>
    t('living.crisis.status.famineStart', 'Crisis: Crop Blight (Food scarce)'),
  crisisStatusFamineMid: () =>
    t('living.crisis.status.famineMid', 'Crisis: Severe Famine (Rationing)'),
  crisisStatusFamineEnd: () =>
    t('living.crisis.status.famineEnd', 'Crisis: Relief Caravans (Famine easing)'),
  crisisStatusStrifeStart: () =>
    t('living.crisis.status.strifeStart', 'Crisis: Civil Unrest (Protests & riots)'),
  crisisStatusStrifeMid: () =>
    t('living.crisis.status.strifeMid', 'Crisis: Armed Insurrection (Street clashes)'),
  crisisStatusStrifeEnd: () =>
    t('living.crisis.status.strifeEnd', 'Crisis: Order Restoring (Unrest subsiding)'),

  // Settlement Entry Notifications
  crisisEntryWar: (town) =>
    t('living.crisis.entry.war', '{town} is under martial law as war rages across the region.', { town }),
  crisisEntryPlague: (town) =>
    t('living.crisis.entry.plague', 'Fever warnings hang at the gates of {town}. Plague stalks the region.', { town }),
  crisisEntryFamine: (town) =>
    t('living.crisis.entry.famine', 'Gaunt townsfolk line the streets of {town}. Famine grips the region.', { town }),
  crisisEntryStrife: (town) =>
    t('living.crisis.entry.strife', 'Armed patrols march through {town} amid civil strife.', { town }),

  // Regional Crisis Rumors (Notice Boards & NPC Rumors)
  rumorWarStart: (region) =>
    t('living.rumor.warStart', 'Scouts report border clashes in {region}. Smiths are already raising prices on steel.', { region }),
  rumorWarMid: (region) =>
    t('living.rumor.warMid', 'Open war engulfs {region}! Soldiers inspect travelers at road checkpoints and blades cost a fortune.', { region }),
  rumorWarEnd: (region) =>
    t('living.rumor.warEnd', 'A fragile truce holds in {region}, though bands of deserters still roam the highways.', { region }),
  rumorPlagueStart: (region) =>
    t('living.rumor.plagueStart', 'Healers warn of a dark fever spreading through {region}. Best stock up on potions.', { region }),
  rumorPlagueMid: (region) =>
    t('living.rumor.plagueMid', 'Plague has locked the city gates of {region} under strict quarantine! Only relief tents stand outside.', { region }),
  rumorPlagueEnd: (region) =>
    t('living.rumor.plagueEnd', 'The worst of the plague in {region} has passed, and the quarantine cordons are finally lifting.', { region }),
  rumorFamineStart: (region) =>
    t('living.rumor.famineStart', 'Blighted harvests in {region} have driven up the cost of grain and tavern meals.', { region }),
  rumorFamineMid: (region) =>
    t('living.rumor.famineMid', 'Severe famine starves {region}! Granaries are empty and desperate beggars plead for coin on every road.', { region }),
  rumorFamineEnd: (region) =>
    t('living.rumor.famineEnd', 'Relief caravans have reached {region}, easing the famine at last.', { region }),
  rumorStrifeStart: (region) =>
    t('living.rumor.strifeStart', 'Angry mobs and agitators stir unrest in the streets of {region}.', { region }),
  rumorStrifeMid: (region) =>
    t('living.rumor.strifeMid', 'Insurgents clash openly with the city watch across {region}!', { region }),
  rumorStrifeEnd: (region) =>
    t('living.rumor.strifeEnd', 'The city watch has quelled the worst of the uprising in {region}.', { region }),

  // Adventurers 2.0 (Duels, Dares, Rivalry, Quest Interceptions)
  adventurerDuelChallenge: () =>
    t('living.adventurer.duelChallenge', 'I challenge thee to single combat to test thy blade!'),
  adventurerDareChallenge: (gold) =>
    t('living.adventurer.dareChallenge', 'Think you have what it takes? {gold} gold says you cannot best me in a duel!', { gold }),
  adventurerEnviousTaunt: () =>
    t('living.adventurer.enviousTaunt', 'Another strutting \'hero\' thinking they own Tamriel. Step aside before I make you!'),
  adventurerDuelWon: () =>
    t('living.adventurer.duelWon', 'A well-fought contest! You have earned my respect and the wager.'),
  adventurerDuelLost: () =>
    t('living.adventurer.duelLost', 'Yield! Better luck next time, wanderer. The gold stays with me.'),
  adventurerAssaultCrime: () =>
    t('living.adventurer.assaultCrime', 'Crime reported: Assault! You struck a surrendered sparring opponent!'),
  adventurerYieldedTag: () => t('living.adventurer.yieldedTag', 'yielded'),
  adventurerReTalkAfterWin: () =>
    t('living.adventurer.reTalkAfterWin', 'A fair bout - you bested me cleanly. What else is on your mind?'),
  adventurerReTalkAfterLoss: () =>
    t('living.adventurer.reTalkAfterLoss', 'You held your own, though the wager is mine. Need something else?'),
  adventurerReTalkPeaceful: () =>
    t('living.adventurer.reTalkPeaceful', 'Still here, traveler? What else did you want to discuss?'),
  adventurerSettledCold: (name = 'Adventurer') =>
    t('living.adventurer.settledCold', '{name} gives a brief nod: "Our business here is finished, traveler."', { name }),
  adventurerQuestIntercepted: () =>
    t('living.adventurer.questIntercepted', 'A rival adventurer cleared the dungeon ahead of you and claimed the objective!'),
  adventurerReclaimSuccess: () =>
    t('living.adventurer.reclaimSuccess', 'You have successfully recovered the quest objective from your rival!'),
  adventurerReclaimFailed: () =>
    t('living.adventurer.reclaimFailed', 'The rival adventurer refused to yield the prize and walked away.'),

  // Nemesis 2.0 (Motives & Reactions)
  nemesisMotiveBounty: () =>
    t('living.nemesis.motive.bounty', 'There is a fat bounty on your head, criminal. Dead or alive, I collect!'),
  nemesisMotiveAssassin: () =>
    t('living.nemesis.motive.assassin', 'The Dark Brotherhood sends its regards. You were marked for death.'),
  nemesisMotiveGlory: () =>
    t('living.nemesis.motive.glory', 'They say you are the fiercest warrior in the land. Let us see if you bleed like one!'),
  nemesisMotiveGrudge: () =>
    t('living.nemesis.motive.grudge', 'Remember me?! You humiliated me, and now I have returned to pay the blood debt!'),
  nemesisMotiveArcane: () =>
    t('living.nemesis.motive.arcane', 'Such powerful artifacts belong in the hands of a master, not an ignorant amateur!'),
  nemesisMotiveMarauder: () =>
    t('living.nemesis.motive.marauder', 'Drop your weapons and empty your purse, traveler! Every coin or your life!'),
  nemesisTauntSuccess: () =>
    t('living.nemesis.tauntSuccess', 'The rival sneers and waves their retinue back: \'Stay out of this, fools! This dog is mine alone!\''),
  nemesisIntimidated: () =>
    t('living.nemesis.intimidated', 'The challenger shrinks back before your grim gaze and reconsiders their life choices.'),

  // Plea Encounters (NPCs asking for help)
  pleaPlague: () =>
    t('living.plea.plague', 'Merciful traveler! My kin is burning with the plague fever. Do you have a healing remedy to spare?'),
  pleaFamine: () =>
    t('living.plea.famine', 'Alms, kind stranger! The granaries are empty and my children weep from hunger. Spare a coin for bread?'),
  pleaWar: () =>
    t('living.plea.war', 'The village was put to the torch by marauders! Please, help us with passage far from this bloodshed!'),
  pleaEscort: () =>
    t('living.plea.escort', 'The roads crawl with bandits. Might an able blade walk with me to the next crossroads?'),
  pleaDrunkenBrawler: () =>
    t('living.plea.drunk', 'Hey, traveler! My coin purse is bone dry and this ale mug is empty. Buy a round before I get grumpy?'),
  pleaBrokenCart: () =>
    t('living.plea.cart', 'Blasted cobblestones snapped my wagon axle clean in two! Lend 30 gold for a smith, and I will repay your kindness.'),
  pleaStrayHound: () =>
    t('living.plea.hound', 'Please, my hunting hound caught an iron snare on the road! Spare a healing draught or coin to bind his wounds.'),
  pleaStreetPreacher: () =>
    t('living.plea.preacher', 'Give alms for Stendarr\'s shrine, friend! Spare 20 gold for the chapel poor, and receive a full blessing of vigor.'),
  pleaAccusedUrchin: () =>
    t('living.plea.urchin', 'Hold! That baker wants my hide over a stolen loaf. Pay off the 25 gold debt before his thugs catch me!'),
  pleaBoastfulDuelist: () =>
    t('living.plea.duelist', 'Seek a wager with a true blade? Put up 25 gold for a duel purse, or admit you are outmatched.'),
  pleaHelped: () =>
    t('living.plea.helped', 'Blessings of the Divines upon you! Tamriel still knows true virtue.'),
  pleaParted: () =>
    t('living.plea.parted', 'May Stendarr watch over your journey nonetheless.'),
  pleaRebuffed: () =>
    t('living.plea.rebuffed', 'Curse your cold heart! May misfortune dog your footsteps!'),
  pleaProvokedSay: () =>
    t('living.plea.provokedSay', 'You dare insult me to my face?! Draw steel, then!'),
  pleaMerchantPotionSay: () =>
    t('living.plea.merchantPotionSay', 'Thank the Divines! Take this healing draught from my stores for your trouble.'),
  pleaPreacherBlessSay: () =>
    t('living.plea.preacherBlessSay', 'Stendarr\'s light warms your bones. Your wounds and weariness fade away!'),

  // Wandering Road & Wilderness Adventurers (Non-Seeking)
  roadAdvTraveling: (name) =>
    t('living.roadAdv.traveling', '{name} nods along the highway: "Bound for the next dungeon. Keep your steel sharp on these roads."', { name }),
  roadAdvCamp: (name) =>
    t('living.roadAdv.camp', '{name} tends a roadside campfire: "Rest your feet by the embers, traveler, if you come in peace."', { name }),
  roadAdvSkirmish: (name) =>
    t('living.roadAdv.skirmish', '{name} wipes blood from their blade: "Well met! These beasts nearly had the drop on me!"', { name }),
  roadAdvSpoils: (name) =>
    t('living.roadAdv.spoils', '{name} guards a heavy chest of dungeon spoils: "Cleared the crypt ahead. A profitable day for bold steel!"', { name }),
  roadAdvOptionIntel: () =>
    t('living.roadAdv.optionIntel', 'Trade road news, dungeon intel, and share the camp.'),
  roadAdvOptionIntelCamp: () =>
    t('living.roadAdv.optionIntelCamp', 'Rest by the fire, share road news, and trade dungeon intel.'),
  roadAdvOptionIntelSkirmish: () =>
    t('living.roadAdv.optionIntelSkirmish', 'Discuss the ambush, trade road news, and claim thanks.'),
  roadAdvOptionIntelSpoils: () =>
    t('living.roadAdv.optionIntelSpoils', 'Trade road news and ask about cleared dungeons.'),
  roadAdvOptionIntelRoad: () =>
    t('living.roadAdv.optionIntelRoad', 'Trade road news and dungeon intel.'),
  roadAdvOptionIntelFor: (situation) => {
    if (situation === 'ROADSIDE_CAMP') return LIVING_WORDS.roadAdvOptionIntelCamp();
    if (situation === 'SKIRMISH_WITH_MONSTERS') return LIVING_WORDS.roadAdvOptionIntelSkirmish();
    if (situation === 'RETURNING_WITH_SPOILS') return LIVING_WORDS.roadAdvOptionIntelSpoils();
    return LIVING_WORDS.roadAdvOptionIntelRoad();
  },
  roadAdvOptionRecruit: (gold = 200) =>
    t('living.roadAdv.optionRecruit', 'Hire to travel and fight alongside you ({gold}g/day).', { gold }),
  roadAdvOptionSpar: (gold) =>
    t('living.roadAdv.optionSpar', 'Propose a friendly wager match of blades ({gold}g).', { gold }),
  roadAdvOptionExtort: () =>
    t('living.roadAdv.optionExtort', 'Intimidate (Streetwise + Personality roll): demand a share of their dungeon spoils.'),
  roadAdvIntelShared: () =>
    t('living.roadAdv.intelShared', 'You exchange maps and road warnings over the fire, feeling refreshed for the journey ahead.'),
  roadAdvIntelCamp: (name = 'Adventurer') =>
    t('living.roadAdv.intelCamp', "You share a warm meal by {name}'s campfire and compare notes on the region.", { name }),
  roadAdvIntelSkirmish: (name = 'Adventurer') =>
    t('living.roadAdv.intelSkirmish', '{name} claps your shoulder in gratitude, sharing coin and warnings about the road ahead.', { name }),
  roadAdvIntelSpoils: (name = 'Adventurer') =>
    t('living.roadAdv.intelSpoils', '{name} unrolls a stained parchment, pointing out recent delves and dangers nearby.', { name }),
  roadAdvIntelRoad: (name = 'Adventurer') =>
    t('living.roadAdv.intelRoad', 'You pause along the road with {name} to swap travel warnings and local rumors.', { name }),
  roadAdvIntelGuarded: (name = 'Adventurer') =>
    t('living.roadAdv.intelGuarded', '{name} eyes you warily and offers only brief word of the road ahead.', { name }),
  roadAdvIntelFallen: (fallen = 'Adventurer', level = 1, dungeon = 'Dungeon') =>
    t('living.roadAdv.intelFallen', 'Dungeon intel: {fallen} (Lv.{level}) perished in {dungeon}; their gear may still lie inside.', { fallen, level, dungeon }),
  roadAdvIntelCleared: (dungeon = 'Dungeon', days = 1) =>
    t('living.roadAdv.intelCleared', 'Dungeon intel: {dungeon} was recently cleared (fewer foes for ~{days}d).', { dungeon, days }),
  roadAdvIntelDiscovered: (dungeon = 'Dungeon') =>
    t('living.roadAdv.intelDiscovered', 'Dungeon intel: {dungeon} has been marked on your regional map.', { dungeon }),
  roadAdvIntelIntercepted: (rival = 'Rival', dungeon = 'Dungeon') =>
    t('living.roadAdv.intelIntercepted', 'Rival intel: {rival} was spotted carrying a prize from {dungeon}.', { rival, dungeon }),
  roadAdvNewsLine: (rumor = 'Roads are quiet.') =>
    t('living.roadAdv.newsLine', 'Road news: {rumor}', { rumor }),
  roadAdvNotifyMapUpdated: (dungeon = 'Dungeon') =>
    t('living.roadAdv.notifyMapUpdated', 'Map updated: {dungeon}', { dungeon }),
  roadAdvNotifySafeRoad: (hours = 24) =>
    t('living.roadAdv.notifySafeRoad', 'Road warnings active: lower ambush risk for {hours}h', { hours }),
  roadAdvNotifySkill: (skill = 'Etiquette') =>
    t('living.roadAdv.notifySkill', 'Skill practiced: {skill}', { skill }),
  roadIntelHudName: () =>
    t('living.roadIntel.hudName', 'Road Intel'),
  roadIntelHudMeta: () =>
    t('living.roadIntel.hudMeta', 'Road Buff'),
  roadIntelHudTipAmbush: () =>
    t('living.roadIntel.hudTipAmbush', 'Halves road ambush and travel interruption risk.'),
  roadIntelHudTipStealth: () =>
    t('living.roadIntel.hudTipStealth', '+15 Stealth bonus when spotting road ambushes.'),
  roadIntelHudTipRegion: (region = 'Region') =>
    t('living.roadIntel.hudTipRegion', 'Extra road safety while traveling in {region}.', { region }),
  roadIntelHudFoot: (left = '24h') =>
    t('living.roadIntel.hudFoot', '{left} remaining', { left }),
  roadIntelTimerHours: (hours = 24) =>
    t('living.roadIntel.timerHours', '{hours}h', { hours }),
  roadIntelTimerMinutes: (minutes = 30) =>
    t('living.roadIntel.timerMinutes', '{minutes}m', { minutes }),
  roadIntelHudAria: (left = '24h') =>
    t('living.roadIntel.hudAria', 'Road Intel ({left}): halves ambush risk, +15 Stealth vs ambushes.', { left }),
  roadIntelHudAriaRegion: (region = 'Region', left = '24h') =>
    t('living.roadIntel.hudAriaRegion', 'Road Intel ({region}, {left}): halves ambush risk, +15 Stealth vs ambushes.', { region, left }),
  roadAdvRecruited: (name = 'Adventurer') =>
    t('living.roadAdv.recruited', '{name} salutes and falls in beside you: "My blade is with you along this road!"', { name }),
  roadAdvNoGold: (gold = 200) =>
    t('living.roadAdv.noGold', 'I cannot pledge my blade without the retainer fee ({gold} gold).', { gold }),
  roadAdvExpired: (name = 'Adventurer') =>
    t('living.roadAdv.contractExpired', "{name}'s contract has expired. They bid you farewell and return to the road.", { name }),
  roadAdvHireTitle: (name = 'Adventurer', className = 'Warrior', level = 1, gold = 200, base = 200) =>
    t('living.roadAdv.hireTitle', '{name} ({className}, Lv.{level}) - {gold}g/day (base {base}g). Choose contract:', { name, className, level, gold, base }),
  roadAdvHireDays: (days = 1, gold = 200) =>
    t('living.roadAdv.hireDays', 'Hire for {days} day(s) ({gold}g total)', { days, gold }),
  roadAdvHireTagFestival: () =>
    t('living.roadAdv.hireTagFestival', 'Merchants Festival: 50% off!'),
  roadAdvHireTagWartime: () =>
    t('living.roadAdv.hireTagWartime', 'Wartime demand: higher mercenary rates.'),
  roadAdvReplaceWarn: (oldName = 'Companion', hours = 1) =>
    t('living.roadAdv.replaceWarn', 'Active companion {oldName} ({hours}h left) will be dismissed without refund.', { oldName, hours }),
  roadAdvReplaceConfirm: (oldName = 'Companion', newName = 'Adventurer', days = 1, gold = 200) =>
    t('living.roadAdv.replaceConfirm', 'Confirm: replace {oldName} with {newName} ({days}d, {gold}g)', { oldName, newName, days, gold }),
  roadAdvOptCancel: () =>
    t('living.roadAdv.optCancel', 'Cancel'),
  roadAdvCompStatus: (name = 'Adventurer', className = 'Warrior', level = 1, hours = 24, gold = 200) =>
    t('living.roadAdv.compStatus', '{name} ({className}, Lv.{level}) - {hours}h remaining ({gold}g/day).', { name, className, level, hours, gold }),
  roadAdvCompExtend: (days = 1, gold = 200) =>
    t('living.roadAdv.compExtend', 'Extend contract by {days} day(s) ({gold}g)', { days, gold }),
  roadAdvCompExtended: (name = 'Adventurer', days = 1, gold = 200) =>
    t('living.roadAdv.compExtended', "{name}'s contract extended by {days} day(s) (-{gold}g).", { name, days, gold }),
  roadAdvCompMaxDays: (maxDays = 14) =>
    t('living.roadAdv.compMaxDays', 'Contract cannot exceed {maxDays} days in total.', { maxDays }),
  roadAdvCompDismiss: () =>
    t('living.roadAdv.compDismiss', 'Dismiss companion (no refund)'),
  roadAdvCompDismissed: (name = 'Adventurer') =>
    t('living.roadAdv.compDismissed', '{name} bids you farewell and returns to the road.', { name }),
  roadAdvCompFallen: (name = 'Adventurer') =>
    t('living.roadAdv.compFallen', '{name} has fallen in battle.', { name }),
  roadAdvExtorted: (name) =>
    t('living.roadAdv.extorted', '{name} backs down with a scowl and tosses you a pouch of dungeon spoils.', { name }),
  roadAdvExtortedCold: (name = 'Adventurer') =>
    t('living.roadAdv.extortedCold', '{name} glares at you coldly: "You already took what you came for. Move along."', { name }),
  roadAdvDeclined: () =>
    t('living.roadAdv.declined', '"I walk my own path today, wanderer. Perhaps when your purse or renown is heavier."'),
  roadAdvParted: () =>
    t('living.roadAdv.parted', 'You exchange a respectful nod and continue along the road.'),

  // Stealth Ambush Detection
  travelStealthSpotted: () =>
    t('living.travel.stealthSpotted', 'Your keen stealth spots highwaymen lying in ambush ahead before they notice you!'),
  travelStealthEvadeOption: () =>
    t('living.travel.stealthEvadeOption', 'Slip past the ambush undetected through the brush (Stealth).'),
  travelStealthSurpriseOption: () =>
    t('living.travel.stealthSurpriseOption', 'Strike first from the shadows! (Surprise bonus)'),
  travelStealthEvaded: () =>
    t('living.travel.stealthEvaded', 'You slip silently around the highwaymen without a sound.'),

  // Crisis Radiant Contracts & Naval Salvage
  crisisContractWarTitle: () =>
    t('living.contract.warTitle', 'Regional Contract: Eliminate the Deserter Warlord'),
  crisisContractPlagueTitle: () =>
    t('living.contract.plagueTitle', 'Regional Contract: Recover Stolen Plague Remedies'),
  crisisContractFamineTitle: () =>
    t('living.contract.famineTitle', 'Regional Contract: Seize Black-Market Grain Cache'),
  crisisContractStrifeTitle: () =>
    t('living.contract.strifeTitle', 'Regional Contract: Suppress Insurgent Ringleader'),
  crisisContractOptionAccept: (title, gold) =>
    t('living.contract.optionAccept', 'Accept regional crisis contract ({gold}g reward): {title}', { title, gold }),
  crisisContractAccepted: (title) =>
    t('living.contract.accepted', 'Crisis contract accepted: {title}. Track the target in regional camps or dungeons.', { title }),
  crisisContractCompleted: (gold) =>
    t('living.contract.completed', 'Crisis contract fulfilled! Earned {gold}g, regional reputation, and eased tensions across the land.', { gold }),
  navalScavenged: (gold) =>
    t('living.naval.scavenged', 'You salvage {gold}g worth of floating cargo from the naval wreckage.', { gold }),

  // Composite helpers for 3D scene interactions (ChoiceWindow)
  urbanSkirmishAlert: () => LIVING_WORDS.urbanSkirmishStart(),
  checkpointOptionKnight: () =>
    t('living.checkpoint.optKnight', 'Present Knight credentials or Regional reputation (Etiquette + Personality roll if unranked)'),
  checkpointOptionToll: (gold = 50) =>
    t('living.checkpoint.optToll', 'Pay wartime transit toll of {gold}g (+Safe passage)', { gold }),
  checkpointOptionDiplomacy: () =>
    t('living.checkpoint.optDiplomacy', 'Persuade the guard (Etiquette + Personality + Luck roll)'),
  checkpointOptionForce: () =>
    t('living.checkpoint.optForce', 'Refuse authorization and draw weapon (+Fight guards)'),
  checkpointCompromise: (gold = 25) =>
    t('living.checkpoint.compromise', 'The guard sighs: "Your story barely holds, but pay a reduced toll ({gold}g) and move along."', { gold }),
  nemesisArchetypeLabel: (archetype) => {
    if (archetype === 'SHADOW_ASSASSIN') return t('living.nemesis.archetype.assassin', 'Shadow Assassin');
    if (archetype === 'GLORY_CHALLENGER') return t('living.nemesis.archetype.glory', 'Glory Challenger');
    if (archetype === 'GRUDGE_AVENGER') return t('living.nemesis.archetype.grudge', 'Grudge Avenger');
    if (archetype === 'ARCANE_RIVAL') return t('living.nemesis.archetype.arcane', 'Arcane Rival');
    if (archetype === 'CHAOTIC_MARAUDER') return t('living.nemesis.archetype.marauder', 'Chaotic Marauder');
    return t('living.nemesis.archetype.bounty', 'Bounty Hunter');
  },
  nemesisMotive: (archetype) => {
    if (archetype === 'SHADOW_ASSASSIN') return LIVING_WORDS.nemesisMotiveAssassin();
    if (archetype === 'GLORY_CHALLENGER') return LIVING_WORDS.nemesisMotiveGlory();
    if (archetype === 'GRUDGE_AVENGER') return LIVING_WORDS.nemesisMotiveGrudge();
    if (archetype === 'ARCANE_RIVAL') return LIVING_WORDS.nemesisMotiveArcane();
    if (archetype === 'CHAOTIC_MARAUDER') return LIVING_WORDS.nemesisMotiveMarauder();
    return LIVING_WORDS.nemesisMotiveBounty();
  },
  nemesisOptionTaunt: () =>
    t('living.nemesis.optTaunt', 'Taunt rival into single combat (Streetwise + Personality roll, minions stay back)'),
  nemesisOptionEtiquette: () =>
    t('living.nemesis.optEtiquette', 'Appeal to warrior honor (Etiquette + Personality + Luck roll to pacify)'),
  nemesisOptionStreetwise: () =>
    t('living.nemesis.optStreetwise', 'Bargain or intimidate (Streetwise + Personality roll, discount or stand-down)'),
  nemesisOptionFight: () =>
    t('living.nemesis.optFight', 'Draw steel and attack! (+Immediate battle)'),
  nemesisOptionYield: (gold = 250) =>
    t('living.nemesis.optYield', '[Yield] Buy out contract in full ({gold}g)', { gold }),
  nemesisYieldPaid: (name = 'Rival') =>
    t('living.nemesis.yieldPaid', '{name} accepts your gold: "Your debt is settled. Pray our paths do not cross again."', { name }),
  nemesisYieldBroke: (name = 'Rival') =>
    t('living.nemesis.yieldBroke', '{name} sneers at your empty purse: "You cannot afford your own life! Die, cur!"', { name }),
  adventurerGreeting: (trait, gold = 50) => {
    if (trait === 'ENVIOUS' || trait === 'CUTTHROAT') return LIVING_WORDS.adventurerEnviousTaunt();
    if (trait === 'ARROGANT' || trait === 'MERCENARY') return LIVING_WORDS.adventurerDareChallenge(gold);
    return LIVING_WORDS.adventurerDuelChallenge();
  },
  adventurerOptionDuel: (gold = 50) =>
    t('living.adventurer.optDuel', 'Accept wager duel for {gold}g (+Combat & Luck roll)', { gold }),
  adventurerOptionEtiquette: () =>
    t('living.adventurer.optEtiquette', 'Propose peaceful parley (Etiquette + Personality roll)'),
  adventurerPeaceParted: (name = 'Adventurer') =>
    t('living.adventurer.peaceParted', '{name} nods with respect and sheathes their steel.', { name }),
  adventurerOptionIntimidate: () =>
    t('living.adventurer.optIntimidate', 'Intimidate to back down (Streetwise + Personality roll)'),
  adventurerOptionDecline: () =>
    t('living.adventurer.optDecline', 'Politely decline and walk away (Leave peacefully)'),
  adventurerOptionLeaveAfterDuel: () =>
    t('living.adventurer.optLeaveAfterDuel', 'Part ways peacefully (Leave)'),
  adventurerOutcome: (outcome, _name, _gold) => {
    if (outcome === 'PLAYER_WON' || outcome === 'LUCK_REVERSAL' || outcome === 'DIPLOMACY_PEACE') {
      return LIVING_WORDS.adventurerDuelWon();
    }
    if (outcome === 'PLAYER_LOST') return LIVING_WORDS.adventurerDuelLost();
    if (outcome === 'HOSTILE_DRAW') return LIVING_WORDS.adventurerEnviousTaunt();
    return LIVING_WORDS.adventurerReclaimFailed();
  },
  roadAdvExtortPartial: (name = 'Adventurer') =>
    t('living.roadAdv.extortPartial', '{name} tosses a small pouch of coins to avoid bloodshed, keeping the main spoils.', { name }),
  pleaPrompt: (type, _gold) => {
    if (type === 'PLAGUE_CURE') return LIVING_WORDS.pleaPlague();
    if (type === 'FAMINE_BREAD') return LIVING_WORDS.pleaFamine();
    if (type === 'WAR_REFUGEE') return LIVING_WORDS.pleaWar();
    if (type === 'DRUNKEN_BRAWLER') return LIVING_WORDS.pleaDrunkenBrawler();
    if (type === 'BROKEN_CART_MERCHANT') return LIVING_WORDS.pleaBrokenCart();
    if (type === 'STRAY_HOUND_HANDLER') return LIVING_WORDS.pleaStrayHound();
    if (type === 'STREET_PREACHER') return LIVING_WORDS.pleaStreetPreacher();
    if (type === 'ACCUSED_URCHIN') return LIVING_WORDS.pleaAccusedUrchin();
    if (type === 'BOASTFUL_DUELIST') return LIVING_WORDS.pleaBoastfulDuelist();
    return LIVING_WORDS.pleaEscort();
  },
  pleaOptionHelp: (gold = 25) =>
    t('living.plea.optHelp', 'Offer assistance and alms (-{gold}g, +Reputation)', { gold }),
  pleaOptionHelpFor: (type, gold = 25) => {
    if (type === 'DRUNKEN_BRAWLER') return t('living.plea.optHelp.drunk', 'Buy the brawler a round (-{gold}g, +Reputation)', { gold });
    if (type === 'BROKEN_CART_MERCHANT') return t('living.plea.optHelp.cart', 'Fund the wagon repair (-{gold}g, +Rep, +Potion)', { gold });
    if (type === 'STRAY_HOUND_HANDLER') return t('living.plea.optHelp.hound', 'Treat the injured hound (-{gold}g or Potion, +Rep)', { gold });
    if (type === 'STREET_PREACHER') return t('living.plea.optHelp.preacher', 'Donate to the chapel poor (-{gold}g, Full Heal & Rep)', { gold });
    if (type === 'ACCUSED_URCHIN') return t('living.plea.optHelp.urchin', 'Pay the shopkeeper debt (-{gold}g, +Rep, +Skill)', { gold });
    if (type === 'BOASTFUL_DUELIST') return t('living.plea.optHelp.duelist', 'Praise his blade and back his wager (-{gold}g, +Rep, +Skill)', { gold });
    return LIVING_WORDS.pleaOptionHelp(gold);
  },
  pleaOptionPolite: () =>
    t('living.plea.optPolite', 'Politely decline assistance (Etiquette + Personality + Luck roll)'),
  pleaOptionRude: () =>
    t('living.plea.optRude', 'Bruskly brush them off (Risk provoking confrontation)'),
  pleaOptionProvokeFor: (type) => {
    if (type === 'DRUNKEN_BRAWLER') return t('living.plea.optRude.drunk', 'Shove him aside and insult his drinking (+Fight)');
    if (type === 'BROKEN_CART_MERCHANT') return t('living.plea.optRude.cart', 'Kick his crates and demand a road toll (+Fight)');
    if (type === 'STRAY_HOUND_HANDLER') return t('living.plea.optRude.hound', 'Threaten to put the hound down yourself (+Fight)');
    if (type === 'STREET_PREACHER') return t('living.plea.optRude.preacher', 'Mock his sermons and kick the alms bowl (+Fight)');
    if (type === 'ACCUSED_URCHIN') return t('living.plea.optRude.urchin', 'Shakedown the thief and call him a rat (+Fight)');
    if (type === 'BOASTFUL_DUELIST') return t('living.plea.optRude.duelist', 'Call his armor a rusted bucket (+Fight)');
    return LIVING_WORDS.pleaOptionRude();
  },
  pleaOutcome: (outcome) => {
    if (outcome === 'HELPED') return LIVING_WORDS.pleaHelped();
    if (outcome === 'PARTED_PEACEFULLY') return LIVING_WORDS.pleaParted();
    return LIVING_WORDS.pleaRebuffed();
  },

  // Typed Roleplay Roll Degree Outcomes (Crisis & Encounter Checks)
  rollTriumph: (score = 80, dc = 50, _xp = 0) =>
    t('living.roll.triumph', '[Triumph: {score} vs {dc}] Brilliant mastery! Conflict resolved with honor!', { score, dc }),
  rollSuccess: (score = 60, dc = 50, _xp = 0) =>
    t('living.roll.success', '[Success: {score} vs {dc}] Negotiations succeeded peacefully!', { score, dc }),
  rollPartial: (score = 45, dc = 50, _xp = 0) =>
    t('living.roll.partial', '[Partial Success: {score} vs {dc}] Bloodshed averted through a hard compromise.', { score, dc }),
  rollFailure: (score = 30, dc = 50) =>
    t('living.roll.failure', '[Check Failed: {score} vs {dc}] Neither side heeds your words; the clash continues without you.', { score, dc }),
  rollCriticalFailure: (score = 10, dc = 50) =>
    t('living.roll.criticalFailure', '[Critical Failure: {score} vs {dc}] Your words enrage both factions — they turn their weapons on you!', { score, dc }),

  // Surrender, Yield, and Forfeit Interactions
  surrenderOptionPurse: (gold = 50) =>
    t('living.surrender.optPurse', '[Surrender] Hand over your purse ({gold} gold).', { gold }),
  surrenderOptionConcedeClaim: () =>
    t('living.surrender.optConcede', '[Yield] Concede the dungeon claim to your rival.'),
  surrenderOptionForfeitDuel: (gold = 50) =>
    t('living.surrender.optForfeit', '[Yield] Forfeit the duel and pay the wager ({gold} gold).', { gold }),
  surrenderOptionSubmitGuard: (gold = 100) =>
    t('living.surrender.optSubmit', '[Surrender] Submit to the watch and pay the fine ({gold} gold).', { gold }),
  surrenderOutcomeRobbed: () =>
    t('living.surrender.robbed', 'The bandits take your gold and vanish into the wilderness, sparing your life.'),
  surrenderRobbedDetails: (gold = 0) =>
    t('living.surrender.robbedDetails', 'Surrender: Bandits seized {gold} gold pieces and spared your life.', { gold }),
  surrenderOutcomeBeaten: () =>
    t('living.surrender.beaten', 'Finding only empty pockets, they beat you senseless and leave you in the dirt.'),
  surrenderBeatenDetails: (hp = 0, fatigue = 0) =>
    t('living.surrender.beatenDetails', 'Surrender: You were brutally beaten (-{hp} Health, -{fatigue} Fatigue) and left in the dirt.', { hp, fatigue }),
  surrenderOutcomeConceded: () =>
    t('living.surrender.conceded', 'Your rival nods in satisfaction, takes the prize, and departs in peace.'),

  // Event Choice Consequences & Notifications
  notifyGoldSpent: (gold) =>
    t('living.notify.goldSpent', '-{gold} Gold Pieces', { gold }),
  notifyGoldGained: (gold) =>
    t('living.notify.goldGained', '+{gold} Gold Pieces', { gold }),
  notifyRepGained: (faction, delta) =>
    t('living.notify.repGained', '+{delta} Reputation: {faction}', { faction, delta }),
  notifyRepLost: (faction, delta) =>
    t('living.notify.repLost', '{delta} Reputation: {faction}', { faction, delta }),
  notifyFatigueLost: (fatigue = 0) =>
    t('living.notify.fatigueLost', '-{fatigue} Fatigue', { fatigue }),
  notifyFatigueGained: (fatigue = 0) =>
    t('living.notify.fatigueGained', '+{fatigue} Fatigue', { fatigue }),
  notifyHealthLost: (health = 0) =>
    t('living.notify.healthLost', '-{health} Health', { health }),
  notifyHealthGained: (health = 0) =>
    t('living.notify.healthGained', '+{health} Health', { health }),

  // Factions & Urban Skirmishes
  skirmishAlert: (event, f1, f2) =>
    t('living.skirmish.alert', '[Living Tamriel] {event}: [{f1}] vs [{f2}]!', { event, f1, f2 }),
  factionDefenders: (region) =>
    t('living.faction.defenders', '{region} Defenders', { region }),
  factionVanguard: (region) =>
    t('living.faction.vanguard', '{region} Vanguard', { region }),
  factionGarrison: (region) =>
    t('living.faction.garrison', '{region} Garrison', { region }),
  factionWarband: () =>
    t('living.faction.warband', 'Orsinium Warband'),
  factionCaptives: (region) =>
    t('living.faction.captives', '{region} Captives', { region }),
  factionCityWatch: () =>
    t('living.faction.cityWatch', 'City Watch'),
  factionRebels: () =>
    t('living.faction.rebels', 'Rebels'),
  factionDefendersGeneric: () =>
    t('living.faction.defendersGeneric', 'Defenders'),
  factionAttackersGeneric: () =>
    t('living.faction.attackersGeneric', 'Attackers'),

  // Matrix Event Choice Window & Results
  eventChoiceTitle: (name) =>
    t('living.event.choiceTitle', '[EVENT: {name}]', { name }),
  eventChoiceSides: (f1, f2) =>
    t('living.event.choiceSides', 'Conflicting sides: [{f1}] vs [{f2}]. Make your choice:', { f1, f2 }),
  eventJoinedF1: (f1) =>
    t('living.event.joinedF1', 'You sided with [{f1}]! Defend the order!', { f1 }),
  eventJoinedF2: (f2) =>
    t('living.event.joinedF2', 'You sided with [{f2}]! Overthrow the guards!', { f2 }),
  eventRewardGold: (gold) =>
    t('living.event.rewardGold', 'Received reward: {gold} gold coins!', { gold }),
  eventPeaceResolved: (f1, f2) =>
    t('living.event.peaceResolved', 'The dispute between [{f1}] and [{f2}] is settled peacefully. Both sides stand down.', { f1, f2 }),
  eventNeutral: () =>
    t('living.event.neutral', 'You chose not to intervene. The skirmish runs its course.'),
  eventJoinedWatch: () =>
    t('living.event.joinedWatch', 'You joined the City Watch! Defend the town against the rebels!'),
  eventJoinedRebels: () =>
    t('living.event.joinedRebels', 'You joined the Insurgents! Overthrow the guards!'),
  eventRewardPending: (summary = 'reward') =>
    t('living.event.rewardPending', 'Reward upon victory: {summary}.', { summary }),
  eventRewardPendingNone: () =>
    t('living.event.rewardPendingNone', 'Resolve the conflict to complete this event.'),
  eventResolvedHeader: (name = 'Event') =>
    t('living.event.resolvedHeader', 'EVENT COMPLETED: {name}', { name }),
  eventResolvedVictory: (side = 'Defenders') =>
    t('living.event.resolvedVictory', 'The conflict is resolved — [{side}] prevailed!', { side }),
  eventResolvedVictorySole: () =>
    t('living.event.resolvedVictorySole', 'The foes are defeated and the conflict is resolved!'),
  eventResolvedPeace: (f1 = 'Defenders', f2 = 'Attackers') =>
    t('living.event.resolvedPeace', 'The conflict between [{f1}] and [{f2}] has been settled peacefully.', { f1, f2 }),
  eventRewardsHeading: () =>
    t('living.event.rewardsHeading', 'Rewards received:'),
  eventAbandoned: () =>
    t('living.event.abandoned', 'You left the skirmish unfinished — the promised reward is lost.'),
  eventChosenChaos: () =>
    t('living.event.chosenChaos', 'You choose Chaos! Both sides remain neutral to you unless struck, and crossfire is not a crime.'),
  skirmishStatueToppled: () =>
    t('living.urban.statueToppled', 'With a thunderous crash, the ruler statue topples and shatters on the cobbles!'),
  skirmishWellSmashed: () =>
    t('living.urban.wellSmashed', 'The panicked mob tears down the stone wellhead in a hail of splinters!'),

  // Speaker Titles & Dialogues
  speakerTitle: (type) => {
    if (type === 'HEALER') return t('living.speaker.healer', 'Plague Relief Healer');
    if (type === 'PLAGUE_CURE') return t('living.speaker.afflicted', 'Afflicted Villager');
    if (type === 'FAMINE_BREAD') return t('living.speaker.refugee', 'Starving Refugee');
    if (type === 'WAR_REFUGEE') return t('living.speaker.displaced', 'Displaced Citizen');
    if (type === 'ESCORT' || type === 'ESCORT_REQUEST') return t('living.speaker.stranded', 'Stranded Traveller');
    if (type === 'DRUNKEN_BRAWLER') return t('living.speaker.drunk', 'Rowdy Drunkard');
    if (type === 'BROKEN_CART_MERCHANT') return t('living.speaker.cartMerchant', 'Stranded Merchant');
    if (type === 'STRAY_HOUND_HANDLER') return t('living.speaker.houndHandler', 'Huntsman');
    if (type === 'STREET_PREACHER') return t('living.speaker.preacher', 'Street Preacher');
    if (type === 'ACCUSED_URCHIN') return t('living.speaker.urchin', 'Cornered Pickpocket');
    if (type === 'BOASTFUL_DUELIST') return t('living.speaker.duelist', 'Boastful Duelist');
    return t('living.speaker.traveller', 'Traveller');
  },
  contractTarget: (type) => {
    if (type === 'WAR') return t('living.target.deserterWarlord', 'Deserter Warlord');
    if (type === 'PLAGUE') return t('living.target.plagueSmuggler', 'Plague Contraband Smuggler');
    if (type === 'FAMINE') return t('living.target.grainHoarder', 'Grain Syndicate Hoarder');
    return t('living.target.insurgentLeader', 'Insurgent Ringleader');
  },
  checkpointSpeaker: () =>
    t('living.checkpoint.speaker', 'Checkpoint Guard'),
  checkpointTollLabel: () =>
    t('living.checkpoint.tollLabel', 'Inspection Toll'),
  nemesisBountyHunter: () =>
    t('living.nemesis.bountyHunter', 'Bounty Hunter'),
  nemesisDemands: () =>
    t('living.nemesis.demands', 'Demands: Settle the contract or draw steel!'),

  // Traveler\'s Rest Camp
  travelerRestTitle: () =>
    t('living.travelerRest.title', "=== TRAVELER'S REST ==="),
  travelerRestDesc: () =>
    t('living.travelerRest.desc', 'You come upon a traveling merchant and their armed outrider resting beside a warm campfire along the road.'),
  travelerRestWelcome: () =>
    t('living.travelerRest.welcome', '"Welcome to our camp, traveler. Rest your feet, or inspect the goods I have brought from across the province."'),
  travelerRestOptBuy: () =>
    t('living.travelerRest.optBuy', '1. [Buy] Inspect traveling merchant wares'),
  travelerRestBuySay: () =>
    t('living.travelerRest.buySay', 'The merchant opens their traveling trunk for barter.'),
  travelerRestOptSell: () =>
    t('living.travelerRest.optSell', '2. [Sell] Sell spoils and equipment to merchant'),
  travelerRestSellSay: () =>
    t('living.travelerRest.sellSay', 'The merchant weighs your goods and prepares coin.'),
  travelerRestOptRest: () =>
    t('living.travelerRest.optRest', '3. [Rest] Rest by the campfire to recover fatigue and health'),
  travelerRestRestSay: () =>
    t('living.travelerRest.restSay', 'You warm your hands by the fire and share a cup of tea with the travelers, feeling refreshed.'),
  travelerRestOptDepart: () =>
    t('living.travelerRest.optDepart', '4. [Depart] Nod politely and continue on your way'),
  travelerRestDepartSay: () =>
    t('living.travelerRest.departSay', '"Safe travels under the stars, friend."'),
  travelerRestOptRob: () =>
    t('living.travelerRest.optRob', '5. [Rob] Threaten the caravan and demand their gold!'),
  travelerRestRobSay: () =>
    t('living.travelerRest.robSay', '"Guards, to arms! A brigand attacks our camp!"'),

  // Dynamic Settlement Prosperity
  prosperityBooming: (delta) =>
    t('living.prosperity.booming', 'Local Trade: Booming (+{delta} Quality)', { delta }),
  prosperityDepressed: (delta) =>
    t('living.prosperity.depressed', 'Local Trade: Depressed ({delta} Quality)', { delta }),
  prosperityImproved: (town, delta) =>
    t('living.prosperity.improved', 'Trade in {town} improves ({delta} Prosperity).', {
      town,
      delta: delta > 0 ? `+${delta}` : `${delta}`,
    }),
  prosperityDeclined: (town, delta) =>
    t('living.prosperity.declined', 'Unrest hurts merchants in {town} ({delta} Prosperity).', {
      town,
      delta: delta > 0 ? `+${delta}` : `${delta}`,
    }),
  prosperityGenericImproved: (delta) =>
    t('living.prosperity.genericImproved', 'Local trade improves (+{delta} Prosperity).', { delta }),
  prosperityGenericDeclined: (delta) =>
    t('living.prosperity.genericDeclined', 'Unrest hurts local trade ({delta} Prosperity).', { delta }),

  // Undead Horde Invasion (crisis-independent)
  undeadHordeFaction: () =>
    t('living.horde.faction', 'Undead Horde'),
  hordeUrbanAlert: (bossName) =>
    t('living.horde.urbanAlert', 'An Undead Horde led by {boss} marches upon the settlement!', { boss: bossName }),
  hordeWildAlert: (bossName) =>
    t('living.horde.wildAlert', 'A necromantic horde led by {boss} blocks the wilds ahead!', { boss: bossName }),
  hordeWildTitle: (bossName, total) =>
    t('living.horde.wildTitle', '=== UNDEAD HORDE: {boss} ({total} undead) ===', { boss: bossName, total }),
  hordeWildDesc: () =>
    t('living.horde.wildDesc', 'Skeletal warriors and risen corpses surround a pulsing dark obelisk.'),
  hordeWildOptFight: () =>
    t('living.horde.wildOptFight', '1. Charge into the horde and slay the Necromancer'),
  hordeWildOptDuel: () =>
    t('living.horde.wildOptDuel', '2. Shatter the dark obelisk to banish the horde and duel the Necromancer 1-on-1 (Restoration / Mysticism)'),
  hordeWildOptDarkArts: () =>
    t('living.horde.wildOptDarkArts', '3. Invoke the Dark Arts and demand safe passage (Mysticism / Necromancer)'),
  hordeWildOptFlee: () =>
    t('living.horde.wildOptFlee', '4. Back away and leave the dead to their march'),
  hordeWaveRaised: (count, left) =>
    t('living.horde.waveRaised', 'The Necromancer raises {count} more undead from the earth! ({left} in reserve)', { count, left }),
  hordeBossFellHalf: (crumbled) =>
    t('living.horde.bossFellHalf', 'The Necromancer falls! {crumbled} undead crumble to dust as the dark binding snaps.', { crumbled }),
  hordeObeliskShatteredDuel: (bossName) =>
    t('living.horde.obeliskShatteredDuel', 'The ritual obelisk shatters! The horde turns to ash, leaving {boss} one-on-one!', { boss: bossName }),
  hordeDarkPactSuccess: (bossName) =>
    t('living.horde.darkPactSuccess', '{boss} recognizes a fellow master of death and bids the horde stand aside.', { boss: bossName }),
  hordeDarkPactFail: (bossName) =>
    t('living.horde.darkPactFail', '{boss} laughs at your feeble command and unleashes the horde!', { boss: bossName }),
  hordeWildCleared: (gold) =>
    t('living.horde.wildCleared', 'The Undead Horde is destroyed! (+{gold}g · +5 Rep)', { gold }),
  hordeReagentReceived: (item) =>
    t('living.horde.reagentReceived', 'Received dark reagent: {item}.', { item }),

  // Bandit Holdup / Nighttime Mugging
  holdupTitleHighway: () =>
    t('living.holdup.titleHighway', 'Highway Captain'),
  holdupTitleAlley: () =>
    t('living.holdup.titleAlley', 'Night Syndicate Boss'),
  holdupHeader: (name, title, count) =>
    t('living.holdup.header', '=== AMBUSH: {name} ({title}, {count} brigands) ===', { name, title, count }),
  holdupGreetRoadDay: () =>
    t('living.holdup.greetRoadDay', '"Stand and deliver! Empty your purse and strip down to the skin, or bleed on the cobbles!"'),
  holdupGreetRoadNight: () =>
    t('living.holdup.greetRoadNight', '"Darkness is our ally, traveler. Drop every coin and every stitch of gear you wear — now!"'),
  holdupGreetTownNight: () =>
    t('living.holdup.greetTownNight', '"Wrong alley after curfew, friend. Leave your gold and everything on your back, or we carve you quiet!"'),
  holdupGreetWildNight: () =>
    t('living.holdup.greetWildNight', '"Far from any watchtower, wanderer! Strip off your armor and toss your purse in the dirt!"'),
  holdupOptSurrender: () =>
    t('living.holdup.optSurrender', 'Surrender everything (lose all gold and worn gear; keep quest items)'),
  holdupOptFight: () =>
    t('living.holdup.optFight', 'Draw steel and fight the gang!'),
  holdupOptStreetwise: () =>
    t('living.holdup.optStreetwise', 'Talk underworld terms (Streetwise + Personality + Luck)'),
  holdupOptIntimidate: () =>
    t('living.holdup.optIntimidate', 'Intimidate them to back off (Strength + Weapon/Streetwise + Level)'),
  holdupOptBribe: (gold) =>
    t('living.holdup.optBribe', 'Buy them off with a cut ({gold}g, Mercantile + Personality)', { gold }),
  holdupOptDuel: () =>
    t('living.holdup.optDuel', 'Challenge the leader 1-on-1 (Etiquette / Long Blade + Personality)'),
  holdupOptMagic: (cost) =>
    t('living.holdup.optMagic', 'Unleash an arcane flash ({cost} Magicka, Destruction / Illusion)', { cost }),
  holdupOptEscape: () =>
    t('living.holdup.optEscape', 'Dash into the shadows (Stealth / Running + Agility)'),
  holdupResStripped: (gold, items) =>
    t('living.holdup.resStripped', 'They strip you bare and vanish into the dark (-{gold}g, -{items} worn items).', { gold, items }),
  holdupResPauper: (hp, fatigue) =>
    t('living.holdup.resPauper', 'Finding nothing to steal, they beat you in the dirt and leave (-{hp} HP, -{fatigue} Fatigue).', { hp, fatigue }),
  holdupResFight: () =>
    t('living.holdup.resFight', 'The brigands bare their blades and close in!'),
  holdupResStreetTriumph: (gold) =>
    t('living.holdup.resStreetTriumph', 'They recognize your underworld clout, back down, and share a cut (+{gold}g, +Potion, +2 Underworld Rep)!', { gold }),
  holdupResStreetSuccess: () =>
    t('living.holdup.resStreetSuccess', 'You speak their language. The leader nods and calls the gang off.'),
  holdupResStreetPartialGold: (gold) =>
    t('living.holdup.resStreetPartialGold', 'They let you pass after a token cut for ale (-{gold}g).', { gold }),
  holdupResStreetPartialSlap: (fatigue) =>
    t('living.holdup.resStreetPartialSlap', 'With your pockets empty, they cuff you aside and let you go (-{fatigue} Fatigue).', { fatigue }),
  holdupResStreetFail: () =>
    t('living.holdup.resStreetFail', 'The leader scoffs at your bluster — the gang attacks!'),
  holdupResStreetCrit: (fatigue) =>
    t('living.holdup.resStreetCrit', 'Your insult enrages the gang! They rush you before you can steady yourself (-{fatigue} Fatigue).', { fatigue }),
  holdupResIntimTriumph: (gold) =>
    t('living.holdup.resIntimTriumph', 'Terrified by your presence, the gang flees and drops a stolen purse (+{gold}g, +2 Rep)!', { gold }),
  holdupResIntimSuccess: () =>
    t('living.holdup.resIntimSuccess', 'The leader sizes you up, spits, and orders a retreat.'),
  holdupResIntimPartial: (fled) =>
    t('living.holdup.resIntimPartial', '{fled} cowards bolt into the night! Only the leader and core thugs stay to fight.', { fled }),
  holdupResIntimFail: () =>
    t('living.holdup.resIntimFail', 'They laugh in your face and draw steel!'),
  holdupResIntimCrit: (fatigue) =>
    t('living.holdup.resIntimCrit', 'They see right through your bluff and strike first (-{fatigue} Fatigue)!', { fatigue }),
  holdupResBribeTriumph: (gold, hours) =>
    t('living.holdup.resBribeTriumph', 'You haggle the toll in half (-{gold}g) and gain their road mark ({hours}h Road Intel)!', { gold, hours }),
  holdupResBribeSuccess: (gold) =>
    t('living.holdup.resBribeSuccess', 'They pocket your coin (-{gold}g) and melt back into the shadows.', { gold }),
  holdupResBribePartial: (gold) =>
    t('living.holdup.resBribePartial', 'They squeeze a heavier cut (-{gold}g), but leave your gear untouched.', { gold }),
  holdupResBribeFail: () =>
    t('living.holdup.resBribeFail', '"Not enough coin for our trouble!" The gang attacks!'),
  holdupResDuelTriumph: () =>
    t('living.holdup.resDuelTriumph', 'The gang steps back to watch a 1-on-1 duel — the overconfident leader leaves an opening!'),
  holdupResDuelSuccess: () =>
    t('living.holdup.resDuelSuccess', 'The leader accepts your challenge and waves the gang back for a 1-on-1 duel!'),
  holdupResDuelPartial: (count) =>
    t('living.holdup.resDuelPartial', 'Most of the gang holds back, leaving only the leader and {count} bodyguards!', { count }),
  holdupResDuelFail: () =>
    t('living.holdup.resDuelFail', '"Honor? We are cutthroats!" The whole gang charges!'),
  holdupResDuelCrit: (fatigue) =>
    t('living.holdup.resDuelCrit', 'They mock your challenge and rush you all at once (-{fatigue} Fatigue)!', { fatigue }),
  holdupResMagicTriumph: (gold) =>
    t('living.holdup.resMagicTriumph', 'Your arcane blast scatters the superstitious brigands in panic, leaving loot behind (+{gold}g)!', { gold }),
  holdupResMagicSuccess: () =>
    t('living.holdup.resMagicSuccess', 'Blinded by eldritch light, the gang breaks and flees!'),
  holdupResMagicPartial: (fled) =>
    t('living.holdup.resMagicPartial', 'Your spell scatters {fled} brigands and scorches the rest!', { fled }),
  holdupResMagicFail: () =>
    t('living.holdup.resMagicFail', 'Your spell singes a few foes, but the gang charges through the smoke!'),
  holdupResMagicCrit: (fatigue) =>
    t('living.holdup.resMagicCrit', 'Your spell fizzles! The brigands rush you (-{fatigue} Fatigue).', { fatigue }),
  holdupResEscapeTriumph: (gold) =>
    t('living.holdup.resEscapeTriumph', 'You vanish into the dark and lift a heavy purse on your way out (+{gold}g)!', { gold }),
  holdupResEscapeSuccess: (fatigue) =>
    t('living.holdup.resEscapeSuccess', 'You slip past their encirclement into the shadows (-{fatigue} Fatigue).', { fatigue }),
  holdupResEscapePartial: (hp, fatigue) =>
    t('living.holdup.resEscapePartial', 'You break free through the brush, taking a grazing blow (-{hp} HP, -{fatigue} Fatigue).', { hp, fatigue }),
  holdupResEscapeFail: (fatigue) =>
    t('living.holdup.resEscapeFail', 'They cut off your escape route! Stand and fight (-{fatigue} Fatigue).', { fatigue }),
  holdupCleared: (name) =>
    t('living.holdup.cleared', 'You defeated {name} and their brigand gang! (+2 Regional Rep)', { name }),
  holdupKinGreet: () =>
    t('living.holdup.kinGreet', '"Hold your blades! One of our own — we don\'t rob our kin. Walk in peace, friend."'),
  holdupKingpinGreet: (gold) =>
    t('living.holdup.kingpinGreet', '"By the shadows — it\'s you! Forgive the ambush, boss. Take this cut ({gold}g) as tribute, and pass in peace!"', { gold }),
  holdupKinOptPeace: () =>
    t('living.holdup.kinOptPeace', 'Nod and part ways in peace'),
  holdupKingpinOptPeace: (gold) =>
    t('living.holdup.kingpinOptPeace', 'Accept the tribute ({gold}g) and part ways in peace', { gold }),
  holdupKinOptAttack: () =>
    t('living.holdup.kinOptAttack', 'Betray them and attack anyway! (-20 Underworld / Thieves Guild Rep)'),
  holdupKinResPeace: () =>
    t('living.holdup.kinResPeace', 'The brigands salute, sheathe their blades, and melt back into the shadows.'),
  holdupKingpinResTribute: (gold) =>
    t('living.holdup.kingpinResTribute', 'The leader hands over a heavy tribute purse (+{gold}g) and withdraws the gang with respect.', { gold }),
  holdupKinResBetray: () =>
    t('living.holdup.kinResBetray', '"Traitor! You dare turn on your own?!" The enraged gang attacks! (-20 Underworld / Thieves Guild Rep)'),
});

