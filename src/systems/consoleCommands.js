// ROAD-E E3 - THE CONSOLE COMMAND DATABASE (Wenzil.Console).
//
// Four `src/` sites had registered console commands with nowhere to
// register them: ExteriorAutomap.cs:1779-1843's map_revealbuildings /
// map_hidebuildings, Automap.cs:2596-2688's map_revealall /
// map_hideall / map_teleportmode, and DaggerfallTravelMapWindow.cs
// :1788-1884's map_reveallocations / map_hidelocations /
// map_reveallocation. Each flag they set was already live and pinned;
// what was missing was the database they hang off, so no command could
// be NAMED, described, argument-parsed or run.
//
// This is that database, ported from the reference tree's own copy:
// `Assets/Game/Addons/UnityConsole/Console/Scripts/` -
// ConsoleCommandsDatabase.cs, ConsoleCommand.cs,
// NoSuchCommandException.cs, Console.cs, ConsoleInputHistory.cs,
// Commands/HelpCommand.cs, and ConsoleController.ExecuteCommand.
// Every string below is that source's, character for character,
// including the `<b>` rich-text tags HelpCommand writes (Unity's Text
// renders them; the port's door hands them on unchanged rather than
// inventing a formatting law DFU does not have).
//
// DEPARTURE - THE CONSOLE WINDOW ITSELF (Ledger A).
// The console's UI is not DFU source. ConsoleUI.cs / ConsoleController
// .cs are the third-party Wenzil UnityConsole addon under
// `Assets/Game/Addons/`, and they are a Unity uGUI front end: an
// InputField, a ScrollRect, a Scrollbar and a Text laid out in a
// PREFAB that is not in the reference tree at all, driven by
// EventSystem selection state (`EventSystem.current.alreadySelecting`),
// CanvasGroup raycast blocking and Unity's own text-mesh length cap
// (maxOutputLength 12000). There is nothing there to port 1:1 - a
// window drawn in the port's own idiom would be the port's design, not
// DFU's - so the WINDOW is recorded as a departure and the DATABASE
// ships whole. The door is `installConsoleProbe()`, the port's own
// global console seam, which every host mounts beside its other
// developer verbs; it carries ConsoleController.ExecuteCommand's law
// (the split, the "> " echo, the input history) so what a player would
// have typed is exactly what runs.
//
// What DOES ride the window in DFU and therefore rides the door here:
// `DaggerfallUnity.Settings.LypyL_GameConsole` (ConsoleUI.ToggleConsole
// :51-53) - the console is refused when the setting is off.

import { getBool } from './settings/settings.js';
import { lockpicks, LOCKPICK_TEMPLATE } from './lockpick/lockpickItem.js';
import { staffPowers, setStaffPowers, staffNoclip, playerEntity, surfacePlayer, forcePlayerDeath } from '../characters/playerEntity.js';
import { addGoldPieces, addItem, letterOfCredit } from './inventory.js';
import {
  getMiniLocationBlueprint,
  listMiniLocationBlueprints,
  registerExternalMiniLocation,
} from './miniDungeons/miniDungeonCatalog.js';
import { MOBILE_TYPES } from '../characters/mobile/mobileTypes.js';
import { customEnemyIds } from '../characters/enemy/customEnemies.js';
import { enemyDisplayName } from '../characters/enemy/enemyBasics.js';
import { worldMinutes, setWorldMinutes, advanceOwnMinutes } from './worldTick.js';
import { setSyntheticTimeIncrease } from './effectBroker.js';
import { dateFromClassicMinutes, dateTimeString, dayOfMonth, monthName, seasonName } from './gameDate.js';
import { HOLIDAYS, getHolidayId, holidayDayOfYear, MINUTES_PER_YEAR } from './holidays.js';
import { setWeather, setDivineWeatherOverride, currentWeather } from './weather/weatherSim.js';
import { templateByIndex, setItemFields, mintCondition, GROUP_TEMPLATE_INDICES, customTemplateRows, customItemGroupOf, registerCustomTemplates } from './item/itemTemplates.js';
import { HAND_WRAPS_TEMPLATE, createHandWraps } from './handWraps.js';
import { ELIXIR_OF_UNLIFE_KEY, ELIXIR_OF_UNLIFE_RECIPE, POTION_RECIPES, potionRecipeKey, makePotion } from './potions.js';
import { BANDAGE_TEMPLATE } from './roleplayRealismItems/rriRealism.js';
import { rriModule } from './roleplayRealismItems/rriItems.js';
import { tacticalConsumeDebugState } from '../combat/tacticalConsume.js';
import {
  TACTICAL_CAST_MODES,
  tacticalCastMode,
  computeTacticalCastProfile,
  setTacticalCastTuning,
  resetTacticalCastTuning,
  dumpTacticalCastTuning,
  tacticalCastDebugState,
} from '../combat/tacticalCast.js';
import { defineLiveMaxMagicka, defineLiveMaxHealth } from './chargen.js';
import { evenHpFloor } from './levelEven.js';
import { refreshOnlineLayer, keepFraction } from './renownLayer.js';
import { seedTestAscensionSpellsword } from './testRoom.js';
import { auditRacialOverhaulState, verifyRacialSaveRoundTrip, verifyRacialToggleRoundTrip, runAllRacesMatrixAudit } from './diagnostics/racialAudit.js';
import { recordTimelineEvent } from './diagnostics/eventTimeline.js';
import {
  animateDeadSpell,
  massAnimateDeadSpell,
  corpseExplosionSpell,
  lifeTapSpell,
  boneArmorSpell,
  archLichdomSpell,
  lichParalyzingTouchSpell,
  necroLevitateSpell,
  controlUndeadSpell,
  mortalDisguiseSpell,
  sutureCadaverSpell,
  fingerOfDeathSpell,
  castControlUndead,
} from './necromancy/necromanticSpells.js';
import { NECRO_GRIMOIRE_TEMPLATE } from './necromancy/necroGrimoire.js';
import {
  SPELL_TOME_TEMPLATE,
  SPELL_TOME_DROP_CHANCES,
  spellTomesEnabled,
  createSpellTome,
  useSpellTome,
  getEligibleTomeSpells,
  spellTomeLearnChance,
  classifySpellTomeEnemyTier,
  rollEnemySpellTome,
  rollPileSpellTome,
} from './spell/spellTome.js';
import { isNonDisguiseNecroSpell } from './necromancy/necromanticSpells.js';
import { ENEMY_BASICS } from '../characters/enemy/enemyBasics.js';
import {
  APOTHEOSIS_QUEST_STEPS,
  APOTHEOSIS_SOURCES,
  APOTHEOSIS_STAGES,
  REQUIRED_ARTIFACTS_COUNT,
  REQUIRED_FATE_WEIGHT,
  TOTAL_FATE_TRIGGERS,
  advanceApotheosisQuestStep,
  completeApotheosisQuestline,
  ensureApotheosisState,
  evaluateFateWeight,
  grantArtifactPack,
  isApotheosisStormActive,
  resetApotheosisForDebug,
  scanInventoryArtifactsForApotheosis,
  selectApotheosisPortfolio,
  setDebugFateWeight,
  startApotheosisFromMantella,
  startApotheosisQuestline,
  getFaithMax,
  registerAurbisRuntime,
  tickApotheosisMythicDecay,
  executeAurbisCommand,
  applyApotheosisDivineShield,
  summonApotheosisChampions,
  getActiveApotheosisChampions,
  clearApotheosisChampions,
  tickApotheosisChampions,
  getChampionAuraInfo,
  getApotheosisApostasyInfo,
  clearApotheosisApostasy,
  getChampionHuntStatus,
  clearChampionHuntCooldown,
  ensureEndgameState,
  evaluateEndgameCrisisState,
  abortAvatarTrialSession,
  releaseAllPantheonWars,
  triggerApotheosisCelebration,
  forgeSovereignGodWeapon,
  SOVEREIGN_WEAPON_TYPES,
  getPreachStatus,
  attemptTownsfolkPreach,
  resetPreachDailyForDebug,
  PANTHEON_DEITIES,
  ensurePantheonState,
  getPantheonDeity,
  getDeityGraceInfo,
  changeDeityRelation,
  getRegionInfluence,
  setRegionInfluenceShare,
  getGlobalInfluenceSummary,
  tickPantheonDay,
  computeDivineTruceCost,
  sendDivineOffering,
  proposeDivinePact,
  forgeDivineAlliance,
  sowDivineDiscord,
  declareHolyWar,
  offerDivineTruce,
  igniteRegionWar,
  enforceRegionPeace,
  queryPantheonChronicle,
  ensureCultState,
  ensureCityCultSites,
  getCityCultSites,
  getAllCultSites,
  getCultSite,
  attemptUnlockSanctuaryHatch,
  obtainSanctuaryKeyFromGatekeeper,
  clearSiteGuardians,
  consecrateSiteByForce,
  dedicateSitePeacefully,
  foundPlayerUndergroundSanctuary,
  upgradeCultSite,
  selectCultSiteBranch,
  proclaimRegionalEdict,
  getActiveRegionalEdict,
  getCultPassiveFaithPerDay,
  getActiveCultSieges,
  startCultSiteSiege,
  resolveCultSiegeOutcome,
  getActiveGodWars,
  startInterDeityWar,
  supportGodWarSide,
  enforceGodWarTruce,
  getActiveWarForRegion,
  setWarPlayerStance,
  resetMundaneWarProgress,
  resolveWarSkirmishPacify,
  getApotheosisSiegeConfig,
} from './apotheosis/apotheosisCore.js';
import { getAllPerks, getUnlockedPerks } from './perks/perkRegistry.js';
import { getAllRegisteredPerks, bindModConsoleBridge } from './mods/modPluginApi.js';
import { weaponOfMaterial, armorOfMaterial } from '../combat/enemyEquipment.js';
import { ARMOR_MATERIAL } from './armorMaterials.js';
import { MATERIAL_NAMES } from './mods/modDataSync.js';
import { computeEntityMods } from './entityMods.js';
import { SKILLS, getAllCustomSkills, skillName, skillValue, ensureCustomSkillEntry } from './skills.js';
import { builtinChainSpells } from './spell/chainSpell.js';
import { chronomancyEnabled, builtinChronomancySpells } from './skills/builtinChronomancy.js';
import { conjurationEnabled, builtinConjurationSpells, conjurationState, conjurationMaxSummons, activeConjurationSummons } from './skills/builtinConjuration.js';
import {
  bestiaryTier, unlockBestiarySpecies, resetBestiary,
} from './bestiary/bestiaryStore.js';
import { bestiarySpeciesList } from './bestiary/bestiaryCatalog.js';
import { expandedSpellsEnabled, builtinExpandedSpells } from './spell/builtinExpandedSpells.js';
import { getActiveRecord as getActiveFirmRecord, saveOfflineRecord as saveFirmRecord, addOfflineRenownXp, setOfflineRenownLevel } from './offlineFirmament.js';
import { renownForXp, renownXpFor, renownProgress } from '../net/renown.js';
import { setFirmamentTree } from './firmamentLive.js';
import { characterIdOf } from './characterId.js';
import { discoverLocation, snapshotDiscovery } from './discovery.js';
import { snapshotAutomap } from './automap/automap.js';
import { starsFor, craftPointsFor } from '../net/firmament/firmamentLaw.js';
import { allOfflineHomes, inheritOfflineHome, _resetForTests as resetOfflineHomes } from './offlineHomes.js';
import { getActiveOfflineRecord as getActiveProfRecord, saveOfflineRecord as saveProfRecord, createNewRecord as createNewProfRecord } from './offlineProfessions.js';
import { newDragonMount, hasDragon, DRAGON_MOUNT_TEMPLATE } from './dragon/dragonMount.js';
import { ridingDragon, mountDragon, landDragon, setDragonRideLook } from './staffDragon.js';
import { PROFESSIONS, rankOfXp, xpForRank } from '../net/professionLaw.js';
import { giveCarried, hasBag } from './materialsBag.js';
import { BAG_TEMPLATE } from '../net/bagLaw.js';
import { depositGold, withdrawGold, forgiveLoans, isUnifiedBankActive, SHIP_TYPES } from './banking.js';
import { getPref, setPref } from './uiPrefs.js';
import { parleyEnabled, parleyActiveMode, parleyBeastsEnabled } from './parley/parleyConfig.js';
import {
  parleyLanguageSkill,
  parleyArchetype,
  parleyFoeName,
  canParleyInteract,
  ensureParleyState,
  parleyActionChance,
} from './parley/parleyCore.js';
import {
  getParleyCompanions,
  parleyPersonalityCap,
  parleyDisplayName,
  dismissParleyCompanion,
  parleyWaitingReason,
} from './parley/parleyParty.js';
import {
  triggerCombatFeelDemo,
  _combatFeelDebugState,
  combatFeelTier,
  combatHitstopTier,
  combatBloodLensTier,
} from '../combat/combatFeel.js';
import { activeBlockOn, combatParryGlintMode, blockProfileFor, triggerActiveBlockDemo } from '../combat/activeBlock.js';
import { modernMouseCombatOn } from '../ui/input.js';
import { LOOK_KIND_ORDER } from '../net/appearanceLaw.js';
import { looksCount, lookGroups, unlockAllAppearances, resetAppearances } from './appearances.js';
import { bloodAtlas } from '../combat/blood/bloodArt.js';
import {
  COMBAT_LETHALITY_ORDER,
  COMBAT_LETHALITY_PREF,
  COMBAT_LETHALITY_PRESETS,
  combatLethalityMode,
} from './combatLethality.js';
import {
  REGION_RISK_MODES,
  REGION_RISK_PREF,
  regionRiskMode,
  regionRiskProfile,
} from './regionRisk.js';
import {
  DIFFICULTY_PRESETS,
  DIFFICULTY_PRESET_ROWS,
  difficultyPresetNow,
} from './difficultyPresets.js';
import {
  COMBAT_FEEL_PRESETS,
  COMBAT_FEEL_PRESET_ROWS,
  combatFeelPresetNow,
} from './combatFeelPresets.js';
import { FEATURES, resolveControl } from './features.js';
import { heroThreat } from './heroThreat.js';
import { legalRepOf, changeLegalRep, CRIMES, setCrimeCommitted } from './court.js';
import { REGION_NAMES } from '../formats/mapsTables.js';
import { foundFamily, addChild, recordDeath, successors, currentOf, fullNameOf } from './legacy/family.js';
import {
  setRegionCrisis,
  getRegionState,
  getActiveCrises,
  bindLivingRegionConditions,
  getActiveRegionFlags,
  CRISIS_TYPE,
  CRISIS_PHASE,
} from './living/regionState.js';
import {
  ADVENTURER_TRAITS,
  ensureAdventurerPool,
  tickAdventurerSimulation,
  killAdventurerInDungeon,
  setAdventurerLevel,
  setAdventurerTrait,
  calculateAdventurerHireQuote,
  getActiveAdventurerCompanion,
  getCompanionRemainingMinutes,
  dismissAdventurerCompanion,
  getAdventurerSimRegistry,
  getAdventurerEcosystemStats,
  ADVENTURER_STATUS,
} from './living/adventurerSim.js';
import { REGION_FLAGS, turnOnConditionFlag, turnOffConditionFlag } from './region/regionConditions.js';
import { regionPowerUpdate } from './region/regionPower.js';
import { applyLichdom, cureLichdom, isLich, applyAncientLichdom, cureAncientLichdom, isAncientLich, isPlayerDisguised, lichdomMagicRound } from './necromancy/lichdomStatus.js';
import { getPlayerTaint, getEffectiveTradeTaint, getTaintTier, addNecroTaint, setNecroTaint } from './necromancy/necroTaint.js';
import { allSpawnedMinions, spawnMinion, releaseAllControlledUndead } from './necromancy/minionController.js';
import { _resetUndeadCapacityForTests as clearUndeadPool, usedUndeadPoints, calculateUndeadCapacity } from './necromancy/undeadCapacity.js';
import { registerCorpse } from './necromancy/corpseRegistry.js';
import { generatePurifierParty } from './necromancy/witchHunters.js';
import { dumpSessionLog } from './diagnostics/sessionLogger.js';
import { dumpCombatLog, isInCombat } from './diagnostics/combatLogger.js';
import { dumpEncounterLog, getRecentSpawns } from './diagnostics/encounterLogger.js';
import { dumpAllDiagnostics } from './diagnostics/diagnosticsManager.js';
import { LivingTamrielConfig, PRESENCE } from './living/livingConfig.js';
import { applyPlayerStagger, clearPlayerStagger, playerStaggerState } from './blowEffects.js';
import { reflexesWindupMult, reflexesCooldownMult } from '../ai/tells.js';
import { BOSS_TRAITS } from './bossTraits.js';
import {
  getSocialRep,
  getFactionStanding,
  getReputationPriceModifier,
  inspectPlayerContraband,
  getReputationRumors,
  evaluateFactionNemesisPool,
  getCourtReputationBias,
} from './living/reputationConsequences.js';
import { clearRegionalCheckpointPass } from './living/roadCheckpointHost.js';
import { SOCIAL_GROUPS } from '../formats/factionFile.js';
import { changeReputation } from './faction/factionRep.js';
import { markStolen } from './stolenGoods.js';
import { equipTableOf } from './equip.js';
import { EQUIP_SLOTS } from '../characters/paperdoll/paperdoll.js';
import { itemLongName } from './item/itemInfo.js';
import { sigilActive, sigilRenown } from './sigil/sigil.js';
import { drinkWorn, wornSets } from './sigil/sigilSets.js';
import { AETHERIC_RECORDS, mintAetheric } from './aetheric.js';
import { applyRarity, legendaryById, AFFIX_RANGES, lootRarityOn } from './loot/lootRarity.js';
import { GILDED_RECORDS, mintGilded } from './gilded.js';
import { mintResonantMaul } from './pass/resonantMaul.js';
import { EG_LORD_ARMS, egLordArm } from './eliteGates/egLordArms.js';
import { BOSS_CARDS } from './bossCards.js';
import { mintIliacCard, giveBinderGift } from './iliac/iliacItems.js';
import { sigilStone, isSigilStone } from './gate/gateSpoils.js';
import { starglass, isStarglass } from './starfall/starglass.js';
import { createPellets, PELLET_TEMPLATE } from './thunderlock.js';
import { breachBookFor, BREACH_BOOK_TEXT } from './breachBook.js';
import { createBook } from './books.js';
import { SKILL_BOOK_BY_ID, skillBookIdsByTier, skillBooksForSkill } from './skillBooksData.js';
import { performBookStudy, skillBooksMode } from './skillBooks.js';
import { SKILL_NAMES } from './skills.js';
import { DUNGEON_TYPES } from '../formats/mapsFile.js';
import { SURVIVAL_STORED, SURVIVAL_TIER_IDS } from './survival/difficulty.js';
import { SURVIVAL_PREF, SURVIVAL_NO_WILD_SLEEP_PREF, survivalTier, noWildRoughRestOn } from './survival/switch.js';
import { survivalOf, heartyMeal, DRINK_CATEGORIES, DRINK_BUFF_MINUTES, activeDrinkBuff } from './survival/needs.js';
import { createSurvivalItem, TEMPLATE } from './survival/items.js';
import { rollOfflinePreApotheosisSpoils, mintOfflineGun, noteRelicFind } from './offlineRelicLoot.js';
import { createInfiniteArrow, INFINITE_ARROW_TEMPLATE } from './infiniteArrow.js';
import {
  isOfflineChaptersActive,
  offlineGameDay,
  offlineCurrentTurnedWeek,
  offlineSeasonOfWeek,
  offlineWeeksPerSeason,
  offlineRegionWritTable,
  ensureRegionChapterRecords,
  forceOfflineChapterTurning,
  setOfflineChapterStrength,
  setOfflineChapterEvent,
  setOfflineChapterShut,
  getOfflineChapterHistory,
  getOfflineMeritRow,
  recordOfflineDuty,
  setOfflineChapterSeat,
  setOfflineChapterFocus,
  setOfflineChapterPatron,
  setOfflineChapterHeraldry,
  getOfflineChapterHeraldry,
  claimOfflineChapterStipend,
  buyOfflineSupplierStockSync,
  setOfflineChapterMerit,
  offlineRegionCommissions,
  getOfflineMyChaptersOverview,
  LT_SETTLEMENT_DEFENSE_EVENTS,
  recordOfflineLtDefenseDuty,
} from './offlineChapters.js';
import { mintPiece } from './smithItems.js';
import { writPotionKey, craftProductOf } from '../net/craftWritLaw.js';
import { RECIPES } from '../net/recipeLaw.js';
import { createPotion } from './loot/loot.js';
import { hallPosterName, chapterBandOf } from '../net/npcChapterLaw.js';
import { createMortarAndPestle } from './mortarAndPestle.js';
import { getModCustomItemMeta, isModDataSynced, syncModData } from './mods/modDataSync.js';
import { discoverMods, isModsInitialized } from './mods/modRegistry.js';
import { isSkyrimAlchemyOn, getAlchemySkillContext, computeAlchemyPotentChance } from './alchemy/alchemyEngine.js';
import { setOfflineProfessionRank, creditOfflineStore } from './offlineProfessions.js';
import { allAlchemyIngredientIds } from './alchemy/alchemyIngredients.js';
import { revealAllAlchemyEffects, resetAlchemyKnowledge, alchemyDiscoveryStats } from './alchemy/alchemyStore.js';
import { equippedPoisonableWeapons } from './alchemy/weaponPoison.js';
import {
  ES_RELIC_RECORDS,
  ES_RELIC_BY_ID,
  DAEDRIC_RELIQUARY_EMBERS,
  DAEDRIC_RELIQUARY_STARGLASS,
  mintEsRelic,
  noteEsRelicFind,
  esRelicStatus,
  resetEsRelicCooldowns,
  rollEsRelicForContext,
  runDaedricReliquaryExchange,
  esRelicDebugSnapshot,
  triggerSteamguardsParry,
} from './esRelics/esRelics.js';
import { itemLawFindings, validLootItem } from './loot/loot.js';
import {
  AOE_SELF_FF_PREF,
  AOE_ALLY_FF_PREF,
  aoeSelfFriendlyFireEnabled,
  aoeAllyFriendlyFireEnabled,
} from '../combat/friendlyFire.js';

let _sceneContext = null;
/** Register active scene debug context (player control, enemy pools, travel). */
export function setDebugSceneContext(ctx) {
  _sceneContext = ctx;
}
export const registerConsoleSceneContext = setDebugSceneContext;
export function getDebugSceneContext() {
  return _sceneContext;
}

let _debugConsoleHooks = null;
export function registerDebugConsoleHooks(hooks) {
  _debugConsoleHooks = hooks ?? null;
}

/** ConsoleCommand's ctor (ConsoleCommand.cs:12-18): an empty or
 *  all-whitespace description/usage is replaced by the stand-in. */
export function makeConsoleCommand(name, description, usage, callback) {
  return Object.freeze({
    name,
    description: String(description ?? '').trim() === '' ? 'No description provided' : description,
    usage: String(usage ?? '').trim() === '' ? 'No usage information provided' : usage,
    callback,
  });
}

/** NoSuchCommandException (NoSuchCommandException.cs): carries the
 *  command it could not find, which HelpCommand's catch reads. */
export class NoSuchCommandError extends Error {
  constructor(message, command) {
    super(message);
    this.name = 'NoSuchCommandError';
    this.command = command;
  }
}

// `new Dictionary<string, ConsoleCommand>(StringComparer
// .OrdinalIgnoreCase)` - the lookup is case-insensitive, and the KEY
// the ordering reads is the one the first registration stored (C#'s
// indexer replaces the value and keeps the key).
const database = new Map(); // lowercased name -> { key, command }

/** RegisterCommand (:19-27). Both overloads: C# has one taking the
 *  callback second and one taking it last, and both land here. */
export function registerCommand(name, a, b, c) {
  const [description, usage, callback] = typeof a === 'function' ? [b ?? '', c ?? '', a] : [a ?? '', b ?? '', c];
  const key = String(name).toLowerCase();
  const existing = database.get(key);
  database.set(key, {
    key: existing ? existing.key : name,
    command: makeConsoleCommand(name, description, usage, callback),
    present: existing?.present ?? null,
  });
}

/** AUDIT 28 F7: A MOD'S COMMAND IS THERE ONLY WHILE THE MOD IS. DFU registers a mod's commands when the mod loads, so
 *  a mod switched off has none - no HELP line, no HasCommand, and "Command X not found." to its name. The port installs
 *  its mods once and switches them live, so the registration stays and `present` answers whether it is there now. */
export function gateConsoleCommand(name, present) {
  const e = database.get(String(name).toLowerCase());
  if (e) e.present = typeof present === 'function' ? present : null;
}
bindModConsoleBridge({ registerCommand, gateConsoleCommand });
const isPresent = (e) => !!e && (e.present == null || !!e.present());

/** `commands` (:14-17): every command in alphabetical order. C#'s
 *  OrderBy is over the dictionary KEY, which is the name as first
 *  registered. */
export function consoleCommands() {
  return [...database.values()]
    .filter(isPresent)
    .sort((x, y) => (x.key < y.key ? -1 : x.key > y.key ? 1 : 0))
    .map((e) => e.command);
}

/** HasCommand (:70-73). */
export const hasConsoleCommand = (name) => isPresent(database.get(String(name).toLowerCase()));

/** GetCommand (:57-68): the miss UPPERCASES the name before it builds
 *  the message, and the exception carries that uppercased name. */
export function getConsoleCommand(name) {
  if (hasConsoleCommand(name)) return database.get(String(name).toLowerCase()).command;
  const command = String(name).toUpperCase();
  throw new NoSuchCommandError(`Command ${command} not found.`, command);
}

/** TryGetCommand (:44-55). */
export function tryGetConsoleCommand(name) {
  try {
    return getConsoleCommand(name);
  } catch (e) {
    if (e instanceof NoSuchCommandError) return null;
    throw e;
  }
}

/** ExecuteCommand (:29-42): the callback's answer, or the exception's
 *  own message for a command that does not exist. ONLY
 *  NoSuchCommandException is caught - an exception thrown inside a
 *  command's callback propagates, exactly as it does in C#. */
export function executeConsoleCommand(name, args = []) {
  let command;
  try {
    command = getConsoleCommand(name);
  } catch (e) {
    if (e instanceof NoSuchCommandError) return e.message;
    throw e;
  }
  return command.callback(args);
}

/** Console.Log (Console.cs:14-19): the log line goes to the engine log
 *  AND to every listener the console UI installs. */
const logListeners = new Set();
export function onConsoleLog(fn) {
  logListeners.add(fn);
  return () => logListeners.delete(fn);
}
export function consoleLog(line) {
  console.log(line);
  for (const fn of logListeners) fn(line);
}

/** HelpCommand (Commands/HelpCommand.cs), whole. */
export const HELP_COMMAND = Object.freeze({
  name: 'HELP',
  description: 'Display the list of available commands or details about a specific command.',
  usage: 'HELP [command]',
  execute: (args = []) => (args.length === 0 ? displayAvailableCommands() : displayCommandDetails(args[0])),
});

/** DisplayAvailableCommands (:31-42). */
function displayAvailableCommands() {
  let commandList = '<b>Available Commands</b>\n';
  for (const command of consoleCommands()) commandList += `    <b>${command.name}</b> - ${command.description}\n`;
  commandList += "To display details about a specific command, type 'HELP' followed by the command name.";
  return commandList;
}

/** DisplayCommandDetails (:44-61), the verbatim three-line template. */
function displayCommandDetails(commandName) {
  try {
    const command = getConsoleCommand(commandName);
    return `<b>${command.name} Command</b>\n    <b>Description:</b> ${command.description}\n    <b>Usage:</b> ${command.usage}`;
  } catch (e) {
    if (!(e instanceof NoSuchCommandError)) throw e;
    return `Cannot find help information about ${e.command}. Are you sure it is a valid command?`;
  }
}

// DefaultCommands.Start (:35) registers HELP before anything else can
// run. The other ~50 rows of that file are DFU's debug commands, whose
// subjects this port either has no counterpart for or reaches through
// its own probe surface; HELP's subject is the database itself, so it
// registers here, with it.
registerCommand(HELP_COMMAND.name, HELP_COMMAND.description, HELP_COMMAND.usage, HELP_COMMAND.execute);

// Base debug commands for testing mods and quests
registerCommand(
  'tgm',
  'Toggle God Mode (invulnerability)',
  'tgm',
  () => {
    const current = staffPowers().god;
    const next = !current;
    setStaffPowers({ god: next });
    if (next && playerEntity) {
      playerEntity.health = playerEntity.maxHealth ?? playerEntity.health;
    }
    surfacePlayer?.();
    return `God Mode: ${next ? 'ON' : 'OFF'}`;
  }
);

registerCommand(
  'killall',
  'Kill all hostile mobs in scene',
  'killall',
  () => {
    const ctx = getDebugSceneContext();
    if (ctx?.killAllFoes) {
      const count = ctx.killAllFoes();
      return count > 0 ? `Killed ${count} hostile entities.` : 'No hostile entities found.';
    }
    return 'No active enemy pool found in current scene.';
  }
);

function handlePacifyAllCommand() {
  const ctx = getDebugSceneContext();
  if (ctx?.pacifyAllFoes) {
    const count = ctx.pacifyAllFoes();
    return count > 0
      ? `Pacified ${count} hostile entities.`
      : 'Calm radiates across the scene (0 active hostiles).';
  }
  return 'Calm radiates across the realm (0 active hostiles).';
}

for (const cmdName of ['pacifyall', 'pacify_all', 'pacify']) {
  registerCommand(
    cmdName,
    'Pacify all hostile enemies on the current map without harming or removing them',
    cmdName,
    handlePacifyAllCommand,
  );
}

function handleSummonChampionCommand(count = 1) {
  const res = summonApotheosisChampions(playerEntity, count, {
    faithAtCast: playerEntity?._aurbisFaithAtCast ?? playerEntity?.apotheosis?.faith,
    nowMinutes: worldMinutes(),
  });
  return res?.message || 'Summoned Divine Champion.';
}

for (const cmdName of ['summon_champion', 'champion', 'apotheosis_champion']) {
  registerCommand(
    cmdName,
    'Summon a Faith-scaled Portfolio Divine Champion companion for 24h',
    cmdName,
    () => handleSummonChampionCommand(1),
  );
}

for (const cmdName of ['summon_champions', 'champion_party', 'champions', 'summon_champion_party']) {
  registerCommand(
    cmdName,
    'Summon a party of 4 Faith-scaled Portfolio Divine Champions for 24h',
    cmdName,
    () => handleSummonChampionCommand(4),
  );
}

function handleDivineShieldCommand() {
  const res = applyApotheosisDivineShield(playerEntity);
  surfacePlayer?.();
  return res?.message || 'Divine Aegis applied.';
}

for (const cmdName of ['divine_shield', 'aegis', 'divine_aegis', 'apotheosis_shield']) {
  registerCommand(
    cmdName,
    'Wrap yourself in a 24-hour Divine Aegis shield (Level x 50 HP)',
    cmdName,
    handleDivineShieldCommand,
  );
}

registerCommand(
  'addgold',
  'Add gold to inventory',
  'addgold <count>',
  (args = []) => {
    if (!args || !args.length) return 'Usage: addgold <count>';
    const count = parseInt(args[0], 10);
    if (Number.isNaN(count)) return 'Usage: addgold <count>';
    addGoldPieces(playerEntity, count);
    surfacePlayer?.();
    return `Added ${count} gold. (Total: ${playerEntity.goldPieces ?? 0})`;
  }
);

function handleAddCreditCommand(args = []) {
  if (!args || !args.length) return 'Usage: add_credit <amount>';
  const amount = parseInt(args[0], 10);
  if (!Number.isFinite(amount) || amount <= 0) return 'Usage: add_credit <positive amount>';
  if (!playerEntity) return 'No player entity found.';
  playerEntity.items ??= [];
  const loc = mintCondition(setItemFields(letterOfCredit(amount)));
  addItem(playerEntity.items, loc);
  surfacePlayer?.();
  return `Added Letter of Credit worth ${amount} gold.`;
}
registerCommand('add_credit', 'Add a Letter of Credit to inventory: add_credit <amount>', 'add_credit <amount>', handleAddCreditCommand);
registerCommand('addcredit', 'Alias for add_credit <amount>', 'addcredit <amount>', handleAddCreditCommand);
registerCommand('give_credit', 'Alias for add_credit <amount>', 'give_credit <amount>', handleAddCreditCommand);

registerCommand(
  'teleport',
  'Teleport player to coordinates (x, y, z)',
  'teleport <x> <y> <z>',
  (args = []) => {
    if (!args || args.length < 3) return 'Usage: teleport <x> <y> <z>';
    const x = Number(args[0]), y = Number(args[1]), z = Number(args[2]);
    if (Number.isNaN(x) || Number.isNaN(y) || Number.isNaN(z)) return 'Usage: teleport <x> <y> <z>';
    const ctx = getDebugSceneContext();
    if (!ctx?.setPlayerPos) return 'Cannot teleport: player position setter unavailable in current scene.';
    ctx.setPlayerPos(x, y, z);
    return `Teleported to ${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)}`;
  }
);

registerCommand(
  'tele2loc',
  'Teleport player to named location',
  'tele2loc <locationName>',
  async (args = []) => {
    if (!args || !args.length) return 'Usage: tele2loc <locationName>';
    const locName = args.join(' ').trim();
    const ctx = getDebugSceneContext();
    if (!ctx?.tele2loc) return 'tele2loc is only available in world mode.';
    return await ctx.tele2loc(locName);
  }
);

async function handleTpCommand(args = []) {
  if (!args || !args.length) return 'Usage: tp <x> <y> | tp <locationName>';
  const ctx = getDebugSceneContext();
  if (!ctx) return 'Teleport is only available in world mode.';
  // Check if two numeric arguments: map pixel coordinates (e.g. 171 169)
  if (args.length === 2 && !Number.isNaN(Number(args[0])) && !Number.isNaN(Number(args[1]))) {
    if (!ctx.tele2pixel) return 'Map pixel teleport is unavailable in current scene.';
    return await ctx.tele2pixel(Number(args[0]), Number(args[1]));
  }
  // Otherwise treat as location name (e.g. Privateer's Hold)
  const locName = args.join(' ').trim();
  if (!ctx.tele2loc) return 'tele2loc is only available in world mode.';
  return await ctx.tele2loc(locName);
}

registerCommand(
  'tp',
  'Teleport to map pixel (tp <x> <y>) or named location (tp <locationName>)',
  'tp <x> <y> | tp <locationName>',
  handleTpCommand
);

registerCommand(
  '/tp',
  'Teleport to map pixel (/tp <x> <y>) or named location (/tp <locationName>)',
  '/tp <x> <y> | /tp <locationName>',
  handleTpCommand
);

registerCommand(
  'kill',
  'Kill player character (suicide / self-kill)',
  'kill',
  () => {
    setStaffPowers({ god: false });
    const died = forcePlayerDeath(playerEntity);
    return died ? 'Player killed.' : 'Player is already dead.';
  }
);

registerCommand(
  'suicide',
  'Kill player character (suicide / self-kill)',
  'suicide',
  () => {
    const cmd = getConsoleCommand('kill');
    return cmd.callback();
  }
);

registerCommand(
  'killme',
  'Kill player character (suicide / self-kill)',
  'killme',
  () => {
    const cmd = getConsoleCommand('kill');
    return cmd.callback();
  }
);

/**
 * Resolve enemy ID and canonical name from numeric ID or string name.
 */
export function resolveMobileType(arg) {
  if (arg == null || arg === '') return null;
  const num = parseInt(arg, 10);
  if (!Number.isNaN(num)) {
    const entry = Object.entries(MOBILE_TYPES).find(([, id]) => id === num);
    if (entry) return { id: num, name: entry[0] };
    if (num >= 0 && num <= 42) return { id: num, name: `Monster_${num}` };
    if (num >= 128 && num <= 146) return { id: num, name: `Class_${num}` };
    const customName = enemyDisplayName(num);
    if (customName) return { id: num, name: customName };
    return null;
  }
  const clean = String(arg).toLowerCase().replace(/[\s_'-]/g, '');
  if (clean === 'skeleton') return { id: 15, name: 'SkeletalWarrior' };
  if (clean === 'bear') return { id: 4, name: 'GrizzlyBear' };
  if (clean === 'bat') return { id: 3, name: 'GiantBat' };
  if (clean === 'tiger') return { id: 5, name: 'SabertoothTiger' };
  if (clean === 'scorpion') return { id: 20, name: 'GiantScorpion' };
  if (clean === 'guard') return { id: 146, name: 'Knight_CityWatch' };
  for (const [name, id] of Object.entries(MOBILE_TYPES)) {
    if (name.toLowerCase().replace(/[\s_'-]/g, '') === clean) {
      return { id, name };
    }
  }
  for (const id of customEnemyIds()) {
    const name = enemyDisplayName(id);
    if (name && name.toLowerCase().replace(/[\s_'-]/g, '') === clean) {
      return { id, name };
    }
  }
  return null;
}

registerCommand(
  'spawnfoe',
  'Spawn mob near player: spawnfoe <id|name> [count]',
  'spawnfoe <id|name> [count]',
  async (args = []) => {
    if (!args || !args.length) return 'Usage: spawnfoe <id|name> [count]';
    const mob = resolveMobileType(args[0]);
    if (!mob) return `Unknown mob "${args[0]}". Use mobile ID (0..42, 128..146) or name (e.g. rat, skeleton, lich). Type 'spawnlist' for all IDs.`;
    const count = args[1] ? Math.max(1, Math.min(20, parseInt(args[1], 10) || 1)) : 1;
    const ctx = getDebugSceneContext();
    if (!ctx?.spawnFoe) return 'Enemy spawning is unavailable in current scene.';
    const spawned = await ctx.spawnFoe(mob.id, count);
    return spawned > 0
      ? `Spawned ${spawned}x ${mob.name} (ID: ${mob.id}) near player.`
      : `Failed to spawn ${mob.name} (ID: ${mob.id}).`;
  }
);

registerCommand(
  'spawn',
  'Spawn mob near player: spawn <id|name> [count]',
  'spawn <id|name> [count]',
  async (args = []) => {
    const cmd = getConsoleCommand('spawnfoe');
    return await cmd.callback(args);
  }
);

registerCommand(
  'testtrait',
  'Spawn an elite foe with a specific Boss Trait: testtrait <trait> [mob]',
  'testtrait <trait> [mob]',
  async (args = []) => {
    const trait = args[0] ? String(args[0]).toLowerCase() : '';
    if (!trait || !BOSS_TRAITS.includes(trait)) {
      return `Usage: testtrait <trait> [mob]. Traits: ${BOSS_TRAITS.join(', ')}`;
    }
    const mobArg = args[1] || 'warrior';
    const mob = resolveMobileType(mobArg);
    if (!mob) return `Unknown mob "${mobArg}".`;
    const ctx = getDebugSceneContext();
    if (!ctx?.spawnFoe) return 'Enemy spawning is unavailable in current scene.';
    const spawned = await ctx.spawnFoe(mob.id, 1, {
      eliteFoe: true,
      allowThreatScaling: true,
      forcedBossTraits: [trait],
    });
    return spawned > 0
      ? `Spawned Elite ${mob.name} (ID: ${mob.id}) with trait [${trait}].`
      : `Failed to spawn ${mob.name} with trait [${trait}].`;
  }
);

registerCommand(
  'spawnlist',
  'List available mob IDs and names',
  'spawnlist',
  () => {
    const monsters = [];
    const classes = [];
    const custom = [];
    for (const [name, id] of Object.entries(MOBILE_TYPES)) {
      if (id <= 42) monsters.push(`${id}: ${name}`);
      else if (id >= 128 && id <= 146) classes.push(`${id}: ${name}`);
    }
    for (const id of customEnemyIds()) {
      const name = enemyDisplayName(id);
      if (name) custom.push(`${id}: ${name}`);
    }
    return `<b>Monsters (0..42):</b>\n${monsters.join(', ')}\n\n<b>Classes (128..146):</b>\n${classes.join(', ')}${custom.length ? `\n\n<b>Custom (256+):</b>\n${custom.join(', ')}` : ''}`;
  }
);

registerCommand(
  'lethality',
  'Inspect or set offline Combat Lethality preset: lethality [easy|classic|sharp|lethal|brutal]',
  'lethality [easy|classic|sharp|lethal|brutal]',
  (args = []) => {
    const raw = args[0] ? String(args[0]).toLowerCase() : null;
    if (!raw || raw === 'status') {
      const mode = combatLethalityMode();
      const s = COMBAT_LETHALITY_PRESETS[mode];
      const ht = heroThreat(playerEntity?.level ?? 1);
      return `Combat Lethality: ${mode} (damage x${s.damage.toFixed(2)}, health x${s.health.toFixed(2)}) | HeroThreat @ Lv.${playerEntity?.level ?? 1}: dmg x${ht.damage.toFixed(2)}, hp x${ht.health.toFixed(2)}`;
    }
    if (!COMBAT_LETHALITY_ORDER.includes(raw)) {
      return `Usage: lethality [${COMBAT_LETHALITY_ORDER.join('|')}]`;
    }
    setPref(COMBAT_LETHALITY_PREF, raw);
    const s = COMBAT_LETHALITY_PRESETS[raw];
    return `Combat Lethality set to ${raw} (damage x${s.damage.toFixed(2)}, health x${s.health.toFixed(2)}). Applies to newly spawned foes.`;
  }
);

registerCommand(
  'risk',
  'Inspect or set offline Regional Risk Zones: risk [status|off|standard|harsh|<regionIndex>]',
  'risk [status|off|standard|harsh|<regionIndex>]',
  (args = []) => {
    const raw = args[0] ? String(args[0]).toLowerCase() : 'status';
    if (raw === 'off' || raw === 'standard' || raw === 'harsh') {
      setPref(REGION_RISK_PREF, raw);
      const curReg = playerEntity?.currentRegionIndex ?? 17;
      const p = regionRiskProfile(curReg);
      return `Regional Risk Zones set to ${raw}. Current region ${p.regionName} (${curReg}): Tier ${p.roman} (${p.id}, dmg x${p.damageMult.toFixed(2)}, hp x${p.hpMult.toFixed(2)}, elite +${Math.round(p.eliteBonus * 100)}%).`;
    }
    const asNum = Number.parseInt(raw, 10);
    if (raw !== 'status' && !Number.isFinite(asNum)) {
      return `Usage: risk [status|${REGION_RISK_MODES.join('|')}|<regionIndex>]`;
    }
    const reg = Number.isFinite(asNum) ? asNum : (playerEntity?.currentRegionIndex ?? 17);
    const mode = regionRiskMode();
    const p = regionRiskProfile(reg, { mode });
    return `Regional Risk (${mode}): ${p.regionName} [${p.regionIndex}] -> Tier ${p.roman} (${p.id}) | dmg x${p.damageMult.toFixed(2)}, hp x${p.hpMult.toFixed(2)}, elite +${Math.round(p.eliteBonus * 100)}%, minLv ${p.minLevelFloor} (Examples: 17 Daggerfall, 10 Bantha, 26 Orsinium, 0 Alik'r, 65 Morrowind)`;
  }
);

registerCommand(
  'difficulty',
  'Inspect or apply modular difficulty preset: difficulty [status|classic|balanced|veteran|hardcore]',
  'difficulty [status|classic|balanced|veteran|hardcore]',
  (args = []) => {
    const raw = args[0] ? String(args[0]).toLowerCase() : 'status';
    const readRow = (id) => {
      const f = FEATURES.find((x) => x.id === id);
      const c = resolveControl(f);
      return c?.read ? c.read() : getPref(c?.key);
    };
    if (raw !== 'status') {
      const preset = DIFFICULTY_PRESETS.find((p) => p.id === raw);
      if (!preset) {
        return `Usage: difficulty [status|${DIFFICULTY_PRESETS.map((p) => p.id).join('|')}]`;
      }
      for (const id of DIFFICULTY_PRESET_ROWS) {
        const f = FEATURES.find((x) => x.id === id);
        const c = resolveControl(f);
        if (c?.key) setPref(c.key, preset.values[id]);
      }
      return `Difficulty preset set to ${preset.label} (${preset.id}).`;
    }
    const active = difficultyPresetNow(readRow);
    const vals = DIFFICULTY_PRESET_ROWS.map((id) => `${id}=${readRow(id)}`).join(', ');
    return `Difficulty Preset: ${active ? `${active.label} (${active.id})` : 'Custom'} | ${vals}`;
  }
);

const REFLEX_NAMES = Object.freeze(['Very High', 'High', 'Average', 'Low', 'Very Low']);
const REFLEX_ALIASES = Object.freeze({
  veryhigh: 0, 'very-high': 0, vh: 0,
  high: 1, h: 1,
  average: 2, avg: 2, normal: 2,
  low: 3, l: 3,
  verylow: 4, 'very-low': 4, vl: 4,
});

registerCommand(
  'reflexes',
  'Inspect or set player Reflexes live: reflexes [0..4|veryhigh|high|average|low|verylow]',
  'reflexes [0..4|veryhigh|high|average|low|verylow]',
  (args = []) => {
    const target = getDebugSceneContext()?.playerEntity ?? playerEntity;
    if (!target) return 'Player entity is unavailable.';
    const raw = args[0] ? String(args[0]).toLowerCase() : null;
    if (!raw || raw === 'status') {
      const cur = Number.isFinite(target.reflexes) ? Math.max(0, Math.min(4, target.reflexes | 0)) : 2;
      return `Reflexes: ${REFLEX_NAMES[cur]} (${cur}) | windup x${reflexesWindupMult(cur).toFixed(2)}, cooldown x${reflexesCooldownMult(cur).toFixed(2)}`;
    }
    let next = null;
    if (/^[0-4]$/.test(raw)) next = Number(raw);
    else if (Object.hasOwn(REFLEX_ALIASES, raw)) next = REFLEX_ALIASES[raw];
    if (next == null) return 'Usage: reflexes [0..4|veryhigh|high|average|low|verylow]';
    target.reflexes = next;
    return `Reflexes set to ${REFLEX_NAMES[next]} (${next}) | windup x${reflexesWindupMult(next).toFixed(2)}, cooldown x${reflexesCooldownMult(next).toFixed(2)}`;
  }
);

registerCommand(
  'stagger',
  'Inspect or test player stagger: stagger [status|me|clear]',
  'stagger [status|me|clear]',
  (args = []) => {
    const sub = args[0] ? String(args[0]).toLowerCase() : 'status';
    const ctx = getDebugSceneContext();
    const target = ctx?.playerEntity ?? playerEntity;
    if (sub === 'me') {
      const ok = ctx?.staggerPlayer
        ? ctx.staggerPlayer(true)
        : applyPlayerStagger({ entity: target, bypassGuard: true });
      const st = playerStaggerState();
      return ok
        ? `Player staggered (lock=${st.lockRemaining.toFixed(2)}s, vuln=${st.remaining.toFixed(2)}s, guard=${st.guardRemaining.toFixed(2)}s).`
        : 'Player stagger refused (player is dead).';
    }
    if (sub === 'clear') {
      if (ctx?.clearPlayerStagger) ctx.clearPlayerStagger();
      else clearPlayerStagger(target);
      return 'Player stagger cleared.';
    }
    if (sub === 'status') {
      const st = playerStaggerState();
      return `Player Stagger: staggered=${st.staggered}, locked=${st.locked}, rem=${st.remaining.toFixed(2)}s, guard=${st.guardRemaining.toFixed(2)}s`;
    }
    return 'Usage: stagger [status|me|clear]';
  }
);

registerCommand(
  'encounter',
  'Trigger an immediate Living Tamriel encounter: encounter [random|wild|camp|merchant|adv|bandit|plea|nemesis|checkpoint|skirmish [EVT_ID]|war|naval]',
  'encounter [random|wild|camp|merchant|adv|bandit|plea|nemesis|checkpoint|skirmish [EVT_ID]|war|naval]',
  (args = []) => {
    const ctx = getDebugSceneContext();
    if (!ctx?.triggerWildernessEncounter) {
      return 'Wilderness encounter trigger is unavailable in current scene (must be in exterior world).';
    }
    const kind = args[0] ? String(args[0]).toLowerCase() : 'random';
    const forcedEventId = args[1] ? String(args[1]).trim() : null;
    return ctx.triggerWildernessEncounter(kind, forcedEventId);
  }
);

// ── DFU CLASSIC COMMANDS ───────────────────────────────────────────────

registerCommand(
  'tcl',
  'Toggle Collision (noclip and flight)',
  'tcl',
  () => {
    const next = !staffNoclip();
    setStaffPowers({ noclip: next, fly: next });
    return `Collision: ${next ? 'OFF (Noclip ON)' : 'ON'}`;
  }
);
registerCommand('noclip', 'Toggle Collision (noclip and flight)', 'noclip', () => getConsoleCommand('tcl').callback());

function advanceGameTimeMinutes(minutes) {
  const scene = getDebugSceneContext();
  const advance = scene?.advanceMinutes ?? scene?.advanceTime;
  if (typeof advance === 'function') {
    advance(minutes);
  } else {
    setSyntheticTimeIncrease(true);
    advanceOwnMinutes(minutes);
  }
  const m = worldMinutes();
  const d = dateFromClassicMinutes(m);
  return { m, d };
}

function handleTimeCommand(args = []) {
  if (!args || !args.length) {
    return 'Usage: time <hour> [minute]  OR  time add <amount>[m|h|d]  OR  time set <hour> [minute]';
  }

  const first = String(args[0]).toLowerCase();

  // 1. Advance time: "time add ..."
  if (first === 'add') {
    const rawVal1 = args[1] != null ? String(args[1]).toLowerCase() : '';
    const rawVal2 = args[2] != null ? String(args[2]).toLowerCase() : '';

    let amount = NaN;
    let unit = 'auto';

    // Patterns:
    // "time add hour 23" / "time add days 3" / "time add min 4320"
    if (['hour', 'hours', 'h'].includes(rawVal1)) {
      amount = parseFloat(rawVal2);
      unit = 'hours';
    } else if (['day', 'days', 'd'].includes(rawVal1)) {
      amount = parseFloat(rawVal2);
      unit = 'days';
    } else if (['minute', 'minutes', 'min', 'm'].includes(rawVal1)) {
      amount = parseFloat(rawVal2);
      unit = 'minutes';
    } else {
      // "time add 23" / "time add 4320" / "time add 23h" / "time add 3d" / "time add 4320m"
      const match = rawVal1.match(/^([0-9.]+)([a-z]*)$/);
      if (match) {
        amount = parseFloat(match[1]);
        const suffix = match[2];
        if (suffix === 'd' || suffix === 'day' || suffix === 'days') unit = 'days';
        else if (suffix === 'm' || suffix === 'min' || suffix === 'minutes') unit = 'minutes';
        else if (suffix === 'h' || suffix === 'hr' || suffix === 'hrs' || suffix === 'hour' || suffix === 'hours') unit = 'hours';
      } else {
        amount = parseFloat(rawVal1);
      }

      if (['hour', 'hours', 'h'].includes(rawVal2)) unit = 'hours';
      else if (['day', 'days', 'd'].includes(rawVal2)) unit = 'days';
      else if (['minute', 'minutes', 'min', 'm'].includes(rawVal2)) unit = 'minutes';
    }

    if (Number.isNaN(amount) || amount <= 0) {
      return 'Usage: time add <amount>[m|h|d] (e.g. time add 4320m, time add 3d, time add 24h)';
    }

    let minutesToAdd = 0;
    let label = '';
    if (unit === 'days') {
      minutesToAdd = Math.round(amount * 1440);
      label = `${amount} day(s) (${minutesToAdd} mins)`;
    } else if (unit === 'minutes') {
      minutesToAdd = Math.round(amount);
      label = `${minutesToAdd} minute(s) (${(minutesToAdd / 60).toFixed(1)} hrs)`;
    } else if (unit === 'hours') {
      minutesToAdd = Math.round(amount * 60);
      label = `${amount} hour(s) (${minutesToAdd} mins)`;
    } else {
      // Auto-detect: if >= 100, user passed minutes (e.g. 4320 or 4250); if < 100, hours (e.g. 23)
      if (amount >= 100) {
        minutesToAdd = Math.round(amount);
        label = `${minutesToAdd} minute(s) (${(minutesToAdd / 60).toFixed(1)} hrs / ${(minutesToAdd / 1440).toFixed(2)} days)`;
      } else {
        minutesToAdd = Math.round(amount * 60);
        label = `${amount} hour(s) (${minutesToAdd} mins)`;
      }
    }

    const { d } = advanceGameTimeMinutes(minutesToAdd);
    return `Advanced time by ${label}. New Date: ${dateTimeString(d)}`;
  }

  // 2. Set time: "time set <hour> [minute]" or "time <hour> [minute]"
  let hourArg = args[0];
  let minuteArg = args[1];
  if (first === 'set') {
    hourArg = args[1];
    minuteArg = args[2];
  }

  const hour = parseInt(hourArg, 10);
  const minute = minuteArg ? parseInt(minuteArg, 10) : 0;
  if (Number.isNaN(hour) || hour < 0 || hour > 23 || Number.isNaN(minute) || minute < 0 || minute > 59) {
    return 'Invalid time. Hour must be 0..23, minute 0..59 (or use: time add <amount>[m|h|d]).';
  }
  const current = worldMinutes();
  const currentMod = Math.floor(current) % 1440;
  const startOfDay = current - currentMod;
  let target = startOfDay + hour * 60 + minute;
  if (target <= current) {
    target += 1440;
  }
  setWorldMinutes(target);
  const day = Math.floor(target / 1440);
  return `Time set to ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')} (Day ${day}).`;
}
registerCommand('set_time', 'Set in-game time of day: set_time <hour> [minute]', 'set_time <hour> [minute]', handleTimeCommand);
registerCommand('time', 'Set or advance in-game time: time <hour> [minute] OR time add <amount>[m|h|d]', 'time <hour> [minute] | time add <amount>', handleTimeCommand);

function handleDateCommand() {
  const m = worldMinutes();
  const d = dateFromClassicMinutes(m);
  return `Current Date: ${dateTimeString(d)} (Day ${dayOfMonth(d)} of ${monthName(d)}, Year 3E${d.year}, Season: ${seasonName(d)}).`;
}
registerCommand('date', 'Display current Tamriel calendar date and time', 'date', handleDateCommand);
registerCommand('calendar', 'Display current Tamriel calendar date and time', 'calendar', handleDateCommand);
registerCommand('get_time', 'Display current Tamriel calendar date and time', 'get_time', handleDateCommand);

function handleSetHolidayCommand(args = []) {
  const raw = String(args[0] || '').trim().toLowerCase();
  const regIdx = playerEntity?.currentRegionIndex ?? 0;
  if (!raw) {
    const id = getHolidayId(worldMinutes(), regIdx);
    return `Current Holiday ID: ${id}${id === HOLIDAYS.Merchants_Festival ? ' (Merchants Festival)' : ''}. Usage: set_holiday <merchants|none>`;
  }
  const cur = worldMinutes();
  const year = Math.floor(Math.max(0, cur) / MINUTES_PER_YEAR);
  let targetDay;
  let label;
  if (raw === 'merchants' || raw === 'merchants_festival' || raw === 'festival') {
    targetDay = holidayDayOfYear(HOLIDAYS.Merchants_Festival);
    label = 'Merchants Festival';
  } else if (raw === 'none' || raw === 'off' || raw === 'clear') {
    targetDay = holidayDayOfYear(HOLIDAYS.Merchants_Festival) + 1;
    label = 'None';
  } else {
    return 'Usage: set_holiday <merchants|none>';
  }
  const nextMinutes = year * MINUTES_PER_YEAR + (targetDay - 1) * 1440 + 720;
  setWorldMinutes(nextMinutes);
  const d = dateFromClassicMinutes(nextMinutes);
  const activeId = getHolidayId(nextMinutes, regIdx);
  return `Holiday set to ${label} (ID=${activeId}, dayOfYear=${targetDay}). New Date: ${dateTimeString(d)}.`;
}
registerCommand('set_holiday', 'Jump calendar to a regional/global holiday for testing: set_holiday <merchants|none>', 'set_holiday <merchants|none>', handleSetHolidayCommand);
registerCommand('holiday', 'Alias for set_holiday <merchants|none>', 'holiday <merchants|none>', handleSetHolidayCommand);

function handleAdvanceTimeCommand(args = []) {
  if (!args || !args.length) return 'Usage: advance_time <hours>';
  const hours = parseFloat(args[0]);
  if (!Number.isFinite(hours) || hours <= 0) return 'Invalid hours. Must be a positive number.';
  const minutes = Math.round(hours * 60);
  const { d } = advanceGameTimeMinutes(minutes);
  return `Advanced time by ${hours} hr(s) (${minutes} mins). New Date: ${dateTimeString(d)}`;
}
registerCommand('advance_time', 'Advance in-game time by hours: advance_time <hours>', 'advance_time <hours>', handleAdvanceTimeCommand);
registerCommand('advancetime', 'Advance in-game time by hours: advancetime <hours>', 'advancetime <hours>', handleAdvanceTimeCommand);
registerCommand('pass_time', 'Advance in-game time by hours: pass_time <hours>', 'pass_time <hours>', handleAdvanceTimeCommand);
registerCommand('passtime', 'Advance in-game time by hours: passtime <hours>', 'passtime <hours>', handleAdvanceTimeCommand);

function handleAdvanceDaysCommand(args = []) {
  if (!args || !args.length) return 'Usage: advance_days <days>';
  const days = parseFloat(args[0]);
  if (!Number.isFinite(days) || days <= 0) return 'Invalid days. Must be a positive number.';
  const minutes = Math.round(days * 1440);
  const { d } = advanceGameTimeMinutes(minutes);
  return `Advanced time by ${days} day(s) (${minutes} mins). New Date: ${dateTimeString(d)}`;
}
registerCommand('advance_days', 'Advance in-game time by days: advance_days <days>', 'advance_days <days>', handleAdvanceDaysCommand);
registerCommand('advancedays', 'Advance in-game time by days: advancedays <days>', 'advancedays <days>', handleAdvanceDaysCommand);
registerCommand('pass_days', 'Advance in-game time by days: pass_days <days>', 'pass_days <days>', handleAdvanceDaysCommand);

const WEATHER_NAMES = ['Sunny', 'Cloudy', 'Overcast', 'Fog', 'Rain', 'Thunderstorm', 'Snow'];
const WEATHER_MAP = {
  '0': 0, 'sunny': 0, 'clear': 0,
  '1': 1, 'cloudy': 1, 'clouds': 1,
  '2': 2, 'overcast': 2,
  '3': 3, 'fog': 3, 'foggy': 3,
  '4': 4, 'rain': 4, 'rainy': 4,
  '5': 5, 'thunder': 5, 'thunderstorm': 5, 'storm': 5,
  '6': 6, 'snow': 6, 'snowy': 6,
};
function handleWeatherCommand(args = []) {
  if (!args || !args.length) return 'Usage: set_weather <sunny|cloudy|overcast|fog|rain|thunder|snow|0..6>';
  const input = String(args[0]).toLowerCase();
  const target = WEATHER_MAP[input];
  if (target == null) {
    return `Unknown weather "${args[0]}". Valid types: sunny(0), cloudy(1), overcast(2), fog(3), rain(4), thunder(5), snow(6).`;
  }
  setDivineWeatherOverride(target, 180);
  return `Weather set to ${WEATHER_NAMES[target]}.`;
}
registerCommand('set_weather', 'Set current weather: set_weather <type|0..6>', 'set_weather <type|0..6>', handleWeatherCommand);
registerCommand('weather', 'Set current weather: weather <type|0..6>', 'weather <type|0..6>', handleWeatherCommand);

function handleHealCommand() {
  if (!playerEntity) return 'No player entity found.';
  playerEntity.health = playerEntity.maxHealth ?? playerEntity.health ?? 50;
  const str = playerEntity.stats?.strength ?? 50;
  const end = playerEntity.stats?.endurance ?? 50;
  playerEntity.fatigue = (str + end) * 64;
  if (playerEntity.maxMagicka != null) {
    playerEntity.magicka = playerEntity.maxMagicka;
  } else if (playerEntity.stats?.intelligence != null) {
    playerEntity.magicka = playerEntity.stats.intelligence;
  }
  surfacePlayer?.();
  return `Player fully healed. (Health: ${playerEntity.health}, Fatigue: ${playerEntity.fatigue}, Magicka: ${playerEntity.magicka ?? 'N/A'})`;
}
registerCommand('heal', 'Restore player health, fatigue, and magicka to maximum', 'heal', handleHealCommand);
registerCommand('player_heal', 'Restore player health, fatigue, and magicka to maximum', 'player_heal', handleHealCommand);

function handleSetHpCommand(args = []) {
  if (!playerEntity) return 'No player entity found.';
  if (!args || !args.length) return 'Usage: sethp <value | N%> (e.g. sethp 20, sethp 18%)';
  const raw = String(args[0]).trim();
  const maxHp = Math.max(1, Number(playerEntity.maxHealth) || Number(playerEntity.health) || 50);
  let targetHp = NaN;
  if (raw.endsWith('%')) {
    const pct = parseFloat(raw.slice(0, -1));
    if (Number.isFinite(pct)) targetHp = Math.round((maxHp * pct) / 100);
  } else {
    const val = parseFloat(raw);
    if (Number.isFinite(val)) targetHp = Math.round(val);
  }
  if (!Number.isFinite(targetHp)) return 'Usage: sethp <value | N%> (e.g. sethp 20, sethp 18%)';
  playerEntity.health = Math.max(1, Math.min(maxHp, targetHp));
  surfacePlayer?.();
  const godNote = staffPowers().god ? " (Note: God Mode is ON - run 'tgm' to take damage)" : '';
  return `Player HP set to ${playerEntity.health}/${maxHp}.${godNote}`;
}
registerCommand('sethp', 'Set player health for testing: sethp <value | N%>', 'sethp <value | N%>', handleSetHpCommand);
registerCommand('player_hp', 'Alias for sethp <value | N%>', 'player_hp <value | N%>', handleSetHpCommand);

function handleSetMpCommand(args = []) {
  if (!playerEntity) return 'No player entity found.';
  if (!args || !args.length) return 'Usage: setmp <value | N%> (e.g. setmp 20, setmp 15%)';
  const raw = String(args[0]).trim();
  const maxMp = Math.max(1, Number(playerEntity.maxMagicka) || Number(playerEntity.magicka) || 50);
  let targetMp = NaN;
  if (raw.endsWith('%')) {
    const pct = parseFloat(raw.slice(0, -1));
    if (Number.isFinite(pct)) targetMp = Math.round((maxMp * pct) / 100);
  } else {
    const val = parseFloat(raw);
    if (Number.isFinite(val)) targetMp = Math.round(val);
  }
  if (!Number.isFinite(targetMp)) return 'Usage: setmp <value | N%> (e.g. setmp 20, setmp 15%)';
  playerEntity.magicka = Math.max(0, Math.min(maxMp, targetMp));
  surfacePlayer?.();
  return `Player MP set to ${playerEntity.magicka}/${maxMp}.`;
}
registerCommand('setmp', 'Set player magicka for testing: setmp <value | N%>', 'setmp <value | N%>', handleSetMpCommand);
registerCommand('player_mp', 'Alias for setmp <value | N%>', 'player_mp <value | N%>', handleSetMpCommand);

function handleSetFatigueCommand(args = []) {
  if (!playerEntity) return 'No player entity found.';
  if (!args || !args.length) return 'Usage: set_fatigue <amount|percent%>. Examples: set_fatigue 0, set_fatigue 50, set_fatigue 10%';
  const arg = String(args[0]).trim();
  const str = playerEntity.stats?.strength ?? 50;
  const end = playerEntity.stats?.endurance ?? 50;
  const maxF = (str + end) * 64;

  let targetValue;
  if (arg.endsWith('%')) {
    const pct = parseFloat(arg.slice(0, -1));
    if (!Number.isFinite(pct) || pct < 0) return 'Invalid percent value.';
    targetValue = Math.round((Math.min(100, pct) / 100) * maxF);
  } else {
    const val = parseFloat(arg);
    if (!Number.isFinite(val) || val < 0) return 'Invalid fatigue value. Must be a non-negative number.';
    if (val === 0) {
      targetValue = 0;
    } else if (val <= (str + end)) {
      // Interpreted as display points (0..(str+end)), scale by 64
      targetValue = Math.round(val * 64);
    } else {
      // Interpreted as raw fatigue points
      targetValue = Math.round(val);
    }
  }

  playerEntity.fatigue = Math.max(0, Math.min(maxF, targetValue));
  surfacePlayer?.();
  const displayVal = Math.round(playerEntity.fatigue / 64);
  const maxDisplay = Math.round(maxF / 64);
  const pctDisplay = Math.round((playerEntity.fatigue / maxF) * 100);
  return `Player fatigue set to ${playerEntity.fatigue} raw (${displayVal}/${maxDisplay} pts, ${pctDisplay}%).`;
}
registerCommand('set_fatigue', 'Set player fatigue: set_fatigue <amount|percent%>', 'set_fatigue <amount|percent%>', handleSetFatigueCommand);
registerCommand('setfatigue', 'Set player fatigue: setfatigue <amount|percent%>', 'setfatigue <amount|percent%>', handleSetFatigueCommand);
registerCommand('fatigue', 'Set player fatigue: fatigue <amount|percent%>', 'fatigue <amount|percent%>', handleSetFatigueCommand);

export const MATERIAL_ALIASES = new Map([
  ['iron', 0],
  ['steel', 1],
  ['silver', 2],
  ['elven', 3],
  ['elf', 3],
  ['dwarven', 4],
  ['dwarf', 4],
  ['mithril', 5],
  ['adamantium', 6],
  ['adamantite', 6],
  ['ebony', 7],
  ['orcish', 8],
  ['orc', 8],
  ['daedric', 9],
  ['daedra', 9],
  ['leather', 'leather'],
  ['chain', 'chain'],
]);

export function findItemTemplate(query) {
  if (!query) return null;
  const num = parseInt(query, 10);
  if (!Number.isNaN(num) && String(num) === String(query).trim()) {
    const t = templateByIndex(num);
    if (t) return { template: t, index: num };
  }
  const clean = String(query).toLowerCase().replace(/[\s_-]/g, '');
  if (clean === 'skinningknife' || clean === 'flayingknife') {
    const t = templateByIndex(603);
    if (t) return { template: t, index: 603 };
  }
  if (clean === 'grimoire' || clean === 'grimoireoftheworm' || clean === 'necrogrimoire' || clean === 'tomeofunlife' || clean === 'necrobook' || clean === 'bookofunlife') {
    const t = templateByIndex(NECRO_GRIMOIRE_TEMPLATE);
    if (t) return { template: t, index: NECRO_GRIMOIRE_TEMPLATE };
  }
  if (clean === 'spelltome' || clean === 'tome' || clean === 'spellbooktome') {
    const t = templateByIndex(SPELL_TOME_TEMPLATE);
    if (t) return { template: t, index: SPELL_TOME_TEMPLATE };
  }
  if (clean === 'dragon' || clean === 'dwarvendragon' || clean === 'dwemerdragon') {
    const t = templateByIndex(DRAGON_MOUNT_TEMPLATE);
    if (t) return { template: t, index: DRAGON_MOUNT_TEMPLATE };
  }
  for (let i = 0; i < 288; i++) {
    const t = templateByIndex(i);
    if (!t?.name) continue;
    const cleanName = t.name.toLowerCase().replace(/[\s_-]/g, '');
    if (cleanName === clean || cleanName.includes(clean)) {
      return { template: t, index: i };
    }
  }
  for (const row of customTemplateRows?.() ?? []) {
    if (!row?.name) continue;
    const cleanName = row.name.toLowerCase().replace(/[\s_-]/g, '');
    if (cleanName === clean || cleanName.includes(clean)) {
      return { template: row, index: row.index };
    }
  }

  // Material prefix/suffix detection for compound names like "daedric_claymore", "elven dagger", etc.
  for (const [alias, matVal] of MATERIAL_ALIASES.entries()) {
    const cleanAlias = alias.replace(/[\s_-]/g, '');
    if (clean.startsWith(cleanAlias) && clean.length > cleanAlias.length) {
      const remainder = clean.slice(cleanAlias.length);
      for (let i = 0; i < 288; i++) {
        const t = templateByIndex(i);
        if (!t?.name) continue;
        const cleanName = t.name.toLowerCase().replace(/[\s_-]/g, '');
        if (cleanName === remainder || cleanName.includes(remainder)) {
          return { template: t, index: i, detectedMaterial: matVal };
        }
      }
    }
    if (clean.endsWith(cleanAlias) && clean.length > cleanAlias.length) {
      const remainder = clean.slice(0, -cleanAlias.length);
      for (let i = 0; i < 288; i++) {
        const t = templateByIndex(i);
        if (!t?.name) continue;
        const cleanName = t.name.toLowerCase().replace(/[\s_-]/g, '');
        if (cleanName === remainder || cleanName.includes(remainder)) {
          return { template: t, index: i, detectedMaterial: matVal };
        }
      }
    }
  }
  return null;
}

const TEMPLATE_TO_GROUP = new Map();
for (const [groupName, indices] of Object.entries(GROUP_TEMPLATE_INDICES || {})) {
  if (groupName === 'Deeds') continue; // Legacy 0..2 deed enum collides with Gems (0: Ruby, 1: Emerald, 2: Sapphire)
  for (const idx of indices) {
    TEMPLATE_TO_GROUP.set(idx, groupName);
  }
}

function handleAddItemCommand(args = []) {
  if (!args || !args.length) return 'Usage: additem <templateIndex|name> [count] [material]';

  const firstClean = String(args[0]).toLowerCase().replace(/[\s_-]/g, '');
  if (firstClean === 'elixirunlife' || firstClean === 'elixirofunlife') {
    const count = Math.max(1, parseInt(args[1] || '1', 10) || 1);
    if (!playerEntity.items) playerEntity.items = [];
    for (let k = 0; k < count; k++) {
      const elixir = makePotion(ELIXIR_OF_UNLIFE_KEY);
      elixir.shortName = 'Potion of Elixir of Unlife';
      elixir.longName = 'Potion of Elixir of Unlife';
      playerEntity.items.push(elixir);
    }
    surfacePlayer?.();
    return `Added ${count}x Potion of Elixir of Unlife (Recipe Key: ${ELIXIR_OF_UNLIFE_KEY}) to inventory.`;
  }
  if (firstClean === 'starflight' || firstClean === 'infinitearrow' || firstClean === 'magicarrow' || firstClean === 'endlessarrow') {
    return handleGiveInfiniteArrowCommand();
  }
  if (firstClean === 'lichingredients' || firstClean === 'elixirreagents') {
    const lines = [];
    for (const tpl of ELIXIR_OF_UNLIFE_RECIPE.ingredients) {
      lines.push(handleAddItemCommand([String(tpl), '1']));
    }
    return lines.join('\n');
  }

  let rawTokens = [...args];
  let material = null;
  let count = 1;

  // 1. Check if first token is a material alias (e.g. ['elven', 'dagger', '2'] or ['daedric', 'claymore'])
  const firstLower = rawTokens[0].toLowerCase();
  if (MATERIAL_ALIASES.has(firstLower) && rawTokens.length > 1) {
    material = MATERIAL_ALIASES.get(firstLower);
    rawTokens.shift();
  }

  // 2. Check if last token is a material alias or a 1-digit index 0..9 (e.g. ['claymore', '1', 'daedric'] or ['122', '1', '9'])
  if (material === null && rawTokens.length > 1) {
    const lastLower = rawTokens[rawTokens.length - 1].toLowerCase();
    if (MATERIAL_ALIASES.has(lastLower)) {
      material = MATERIAL_ALIASES.get(lastLower);
      rawTokens.pop();
    } else if (rawTokens.length >= 3 && /^[0-9]$/.test(lastLower)) {
      material = parseInt(lastLower, 10);
      rawTokens.pop();
    }
  }

  // 3. Check if last token is count (e.g. ['longsword', '2'])
  if (rawTokens.length > 1 && /^\d+$/.test(rawTokens[rawTokens.length - 1])) {
    count = Math.max(1, parseInt(rawTokens[rawTokens.length - 1], 10) || 1);
    rawTokens.pop();
  }

  // 4. Query is the remaining tokens
  const query = rawTokens.join(' ');
  let match = findItemTemplate(query);
  if (!match) {
    if (!isModsInitialized()) discoverMods();
    if (!isModDataSynced()) syncModData();
    match = findItemTemplate(query);
  }
  if (!match) return `Item template "${query || args[0]}" not found.`;
  if (match.index === INFINITE_ARROW_TEMPLATE) return handleGiveInfiniteArrowCommand();

  if (material === null && match.detectedMaterial !== undefined) {
    material = match.detectedMaterial;
  }

  const t = match.template;
  const group = TEMPLATE_TO_GROUP.get(match.index) ?? getModCustomItemMeta(match.index)?.group ?? customItemGroupOf(match.index);
  let item;
  let matIndex = typeof material === 'number' ? material : null;
  if (typeof material === 'string' && MATERIAL_ALIASES.has(material.toLowerCase())) {
    matIndex = MATERIAL_ALIASES.get(material.toLowerCase());
  }

  let matName = '';
  if (match.index === HAND_WRAPS_TEMPLATE) {
    item = createHandWraps();
    item.stackCount = count;
  } else if (group === 'Weapons') {
    const weaponMat = (typeof matIndex === 'number' && matIndex >= 0 && matIndex <= 9) ? matIndex : 0;
    item = weaponOfMaterial(match.index, weaponMat);
    item.stackCount = count;
    matName = MATERIAL_NAMES[weaponMat] ?? '';
  } else if (group === 'Armor') {
    let armorMat = ARMOR_MATERIAL.Iron;
    if (material === 'leather') {
      armorMat = ARMOR_MATERIAL.Leather;
      matName = 'Leather';
    } else if (material === 'chain') {
      armorMat = ARMOR_MATERIAL.Chain;
      matName = 'Chain';
    } else if (typeof matIndex === 'number' && matIndex >= 0 && matIndex <= 9) {
      armorMat = ARMOR_MATERIAL.Iron + matIndex;
      matName = MATERIAL_NAMES[matIndex] ?? '';
    } else {
      matName = 'Iron';
    }
    item = armorOfMaterial(match.index, armorMat);
    item.stackCount = count;
  } else if (match.index === DRAGON_MOUNT_TEMPLATE) {
    const hex = Array.from({ length: 16 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
    const isBlue = rawTokens.some((tok) => /blue|aether/i.test(tok));
    item = setItemFields(newDragonMount({ id: `dg${hex}`, look: isBlue ? 1 : 0 }));
  } else if (match.index >= TEMPLATE.CampingEquipment && match.index <= TEMPLATE.Campfire) {
    item = createSurvivalItem(match.index, { stackCount: count });
  } else if (match.index === LOCKPICK_TEMPLATE) {
    item = lockpicks(count);
  } else {
    item = setItemFields({
      group: group ?? 'MiscItems',
      templateIndex: match.index,
      currentCondition: t.hitPoints ?? 100,
      maxCondition: t.hitPoints ?? 100,
      stackCount: count,
    });
  }

  const actor = getDebugSceneContext()?.playerEntity ?? playerEntity;
  if (!actor.items) actor.items = [];
  addItem(actor.items, item);
  computeEntityMods(actor);
  surfacePlayer?.();

  const itemDisplay = (matName && material !== null) ? `${matName} ${t.name}` : t.name;
  return `Added ${count}x ${itemDisplay} (Template: ${match.index}${matName ? `, Material: ${matName}` : ''}) to inventory.`;
}
registerCommand('additem', 'Add item to player inventory: additem <templateIndex|name> [count] [material]', 'additem <templateIndex|name> [count] [material]', handleAddItemCommand);
registerCommand('item', 'Add item to player inventory: item <templateIndex|name> [count] [material]', 'item <templateIndex|name> [count] [material]', handleAddItemCommand);

const VALID_ATTRS = ['strength', 'intelligence', 'willpower', 'agility', 'endurance', 'personality', 'speed', 'luck'];

const handleSetAttr = (args = []) => {
  if (!args || args.length < 2) return 'Usage: set_attr <attribute> <value>';
  const rawName = String(args[0]).toLowerCase();
  const attr = VALID_ATTRS.find((a) => a.startsWith(rawName));
  if (!attr) return `Unknown attribute "${args[0]}". Valid attributes: ${VALID_ATTRS.join(', ')}`;
  const val = parseInt(args[1], 10);
  if (Number.isNaN(val)) return 'Usage: set_attr <attribute> <value>';
  if (!playerEntity.stats) playerEntity.stats = {};
  playerEntity.stats[attr] = val;
  computeEntityMods(playerEntity);
  surfacePlayer?.();
  return `Attribute ${attr} set to ${val}.`;
};

registerCommand(
  'set_attr',
  'Set player attribute: set_attr <name> <value>',
  'set_attr <strength|intelligence|willpower|agility|endurance|personality|speed|luck> <value>',
  handleSetAttr
);

registerCommand(
  'set_stat',
  'Alias for set_attr: set_stat <name> <value>',
  'set_stat <strength|intelligence|willpower|agility|endurance|personality|speed|luck> <value>',
  handleSetAttr
);

const handleModAttr = (args = []) => {
  if (!args || args.length < 2) return 'Usage: mod_attr <attribute> <delta>';
  const rawName = String(args[0]).toLowerCase();
  const attr = VALID_ATTRS.find((a) => a.startsWith(rawName));
  if (!attr) return `Unknown attribute "${args[0]}". Valid attributes: ${VALID_ATTRS.join(', ')}`;
  const delta = parseInt(args[1], 10);
  if (Number.isNaN(delta)) return 'Usage: mod_attr <attribute> <delta>';
  if (!playerEntity.stats) playerEntity.stats = {};
  const cur = playerEntity.stats[attr] ?? 50;
  const next = cur + delta;
  playerEntity.stats[attr] = next;
  computeEntityMods(playerEntity);
  surfacePlayer?.();
  return `Attribute ${attr} modified by ${delta > 0 ? '+' : ''}${delta} to ${next}.`;
};

registerCommand(
  'mod_attr',
  'Modify player attribute by delta: mod_attr <name> <delta>',
  'mod_attr <attribute> <delta>',
  handleModAttr
);

registerCommand(
  'mod_stat',
  'Alias for mod_attr: mod_stat <name> <delta>',
  'mod_stat <attribute> <delta>',
  handleModAttr
);

function mintStatRing(attr, bonus) {
  const ring = mintCondition(setItemFields({
    group: 'Jewellery',
    templateIndex: 135, // Ring
    material: 0,
    flags: 0,
    variant: 0,
    message: 0,
    stackCount: 1,
  }));
  const capName = attr[0].toUpperCase() + attr.slice(1);
  ring.rarity = 'rare';
  ring.isIdentified = true;
  ring.affixes = [{ id: 'stat', param: attr, value: bonus }];
  ring.name = `Ring of ${capName} (+${bonus})`;
  return ring;
}

function mintLegendaryStatPiece(baseItem, legendaryId) {
  const rec = legendaryById(legendaryId);
  if (!rec) return null;
  const item = applyRarity(baseItem, 'legendary', Math.random, [rec]);
  item.isIdentified = true;
  return item;
}

function handleGiveStatGearCommand(args = []) {
  if (!playerEntity) return 'No player entity found.';
  playerEntity.items ??= [];
  const rarityNote = lootRarityOn() ? '' : '\nNote: Loot Rarity setting is OFF — turn it ON for item stat affixes to apply.';
  const first = args[0] != null ? String(args[0]).toLowerCase() : 'kit';

  if (first === 'kit' || first === 'all') {
    const jewellery = (templateIndex) => mintCondition(setItemFields({
      group: 'Jewellery',
      templateIndex,
      material: 0,
      flags: 0,
      variant: 0,
      message: 0,
      stackCount: 1,
    }));
    const aetheric = (id) => {
      const rec = AETHERIC_RECORDS.find((r) => r.id === id);
      if (!rec) return null;
      const it = mintAetheric(rec, { party: 1 });
      it.isIdentified = true;
      return it;
    };
    const pieces = [
      mintLegendaryStatPiece(armorOfMaterial(102, ARMOR_MATERIAL.Daedric), 'titanheart'),       // Cuirass: +15 STR
      mintLegendaryStatPiece(weaponOfMaterial(121, 9), 'wyrmbane'),                            // Daedric Longsword: +12 STR
      aetheric('ruhn-right-pauldron'),                                                         // Right Pauldron: +15 STR
      aetheric('ruhn-left-pauldron'),                                                          // Left Pauldron: +15 AGI
      mintLegendaryStatPiece(armorOfMaterial(104, ARMOR_MATERIAL.Daedric), 'the-warden'),      // Greaves: +12 END
      aetheric('ruhn-cinder-boots'),                                                           // Boots: +15 SPD
      aetheric('ruhn-horned-crown'),                                                           // Helm: +15 WIL
      mintLegendaryStatPiece(jewellery(135), 'foxglove'),                                      // Ring 1: +15 LCK, +10 SPD
      mintLegendaryStatPiece(jewellery(135), 'archmages-loop'),                                // Ring 2: +15 INT, +12 WIL
      mintLegendaryStatPiece(jewellery(133), 'kings-mark'),                                    // Amulet: +15 PER
    ].filter(Boolean);

    for (const it of pieces) addItem(playerEntity.items, it);
    surfacePlayer?.();
    return [
      `Added ${pieces.length}-piece Stat Overcap QA Kit (all identified, no slot overlap):`,
      'Total equipped bonuses: +42 STR, +15 INT, +27 WIL, +15 AGI, +12 END, +15 PER, +25 SPD, +15 LCK.',
      ...pieces.map((p) => `  - ${p.name}`),
    ].join('\n') + rarityNote;
  }

  const attr = VALID_ATTRS.find((a) => a.startsWith(first));
  if (!attr) {
    return `Unknown attribute "${args[0]}". Usage: give_stat_gear [kit | <${VALID_ATTRS.join('|')}> [1..${AFFIX_RANGES.stat.legendary[1]}]]`;
  }
  const maxBonus = AFFIX_RANGES.stat.legendary[1];
  const parsed = args[1] != null ? parseInt(args[1], 10) : maxBonus;
  if (args[1] != null && Number.isNaN(parsed)) {
    return `Usage: give_stat_gear <attribute> [1..${maxBonus}]`;
  }
  const bonus = Math.max(1, Math.min(maxBonus, parsed));
  const ring = mintStatRing(attr, bonus);
  addItem(playerEntity.items, ring);
  surfacePlayer?.();
  return `Added ${ring.name} (+${bonus} ${attr}) to inventory.${rarityNote}`;
}

registerCommand(
  'give_stat_gear',
  'Add identified stat-bonus gear for overcap testing: give_stat_gear [kit | <attribute> [1..15]]',
  'give_stat_gear [kit | <strength|intelligence|willpower|agility|endurance|personality|speed|luck> [1..15]]',
  handleGiveStatGearCommand
);
registerCommand('stat_gear', 'Alias for give_stat_gear', 'stat_gear [kit | <attribute> [1..15]]', handleGiveStatGearCommand);
registerCommand('overcap_gear', 'Alias for give_stat_gear', 'overcap_gear [kit | <attribute> [1..15]]', handleGiveStatGearCommand);

function resolveSkillId(name) {
  if (!name) return null;
  const rawLower = String(name).trim().toLowerCase();
  const clean = rawLower.replace(/[\s_-]/g, '');
  const entry = Object.entries(SKILLS).find(([k]) => {
    const kClean = k.toLowerCase().replace(/[\s_-]/g, '');
    return kClean === clean || kClean.startsWith(clean);
  });
  if (entry) return { name: entry[0], id: entry[1], isCustom: false, inactive: false };

  const matchCustom = (list) => {
    for (const def of list) {
      const idLower = def.id.toLowerCase();
      if (idLower === rawLower) return def;
    }
    for (const def of list) {
      const slug = def.id.includes(':') ? def.id.slice(def.id.indexOf(':') + 1) : def.id;
      const slugClean = slug.toLowerCase().replace(/[\s_-]/g, '');
      const canonicalClean = def.name.toLowerCase().replace(/[\s_-]/g, '');
      const localClean = skillName(def.id).toLowerCase().replace(/[\s_-]/g, '');
      if (slugClean === clean || canonicalClean === clean || localClean === clean) return def;
    }
    if (clean.length >= 2) {
      for (const def of list) {
        const slug = def.id.includes(':') ? def.id.slice(def.id.indexOf(':') + 1) : def.id;
        const slugClean = slug.toLowerCase().replace(/[\s_-]/g, '');
        const canonicalClean = def.name.toLowerCase().replace(/[\s_-]/g, '');
        const localClean = skillName(def.id).toLowerCase().replace(/[\s_-]/g, '');
        if (slugClean.startsWith(clean) || canonicalClean.startsWith(clean) || localClean.startsWith(clean)) return def;
      }
    }
    return null;
  };

  const activeMatch = matchCustom(getAllCustomSkills({ activeOnly: true }));
  if (activeMatch) return { name: skillName(activeMatch.id), id: activeMatch.id, isCustom: true, inactive: false };

  const anyMatch = matchCustom(getAllCustomSkills({ activeOnly: false }));
  if (anyMatch) return { name: skillName(anyMatch.id), id: anyMatch.id, isCustom: true, inactive: true };

  return null;
}

function parseSkillCommandArgs(args) {
  if (!args || args.length < 2) return null;
  const num = parseInt(args[args.length - 1], 10);
  if (Number.isNaN(num)) return null;
  const query = args.slice(0, -1).join(' ').trim();
  if (!query) return null;
  return { query, num };
}

registerCommand(
  'set_skill',
  'Set player skill value: set_skill <name> <value>',
  'set_skill <skillName> <value>',
  (args = []) => {
    const parsed = parseSkillCommandArgs(args);
    if (!parsed) return 'Usage: set_skill <skillName> <value>';
    const resolved = resolveSkillId(parsed.query);
    if (!resolved) return `Unknown skill "${parsed.query}". Example: LongBlade, Destruction, Stealth, Medical.`;
    if (resolved.inactive) {
      return `Skill "${resolved.name}" (${resolved.id}) is currently disabled. Enable it in Options -> DFF -> Custom Skills first.`;
    }
    const next = Math.max(0, Math.min(200, parsed.num));
    if (resolved.isCustom) {
      const entry = ensureCustomSkillEntry(playerEntity, resolved.id);
      if (!entry) return `Unknown skill "${parsed.query}". Example: LongBlade, Destruction, Stealth, Medical.`;
      entry.value = next;
    } else {
      if (typeof playerEntity.skills === 'number' || !Array.isArray(playerEntity.skills)) {
        playerEntity.skills = new Array(35).fill(typeof playerEntity.skills === 'number' ? playerEntity.skills : 30);
      }
      playerEntity.skills[resolved.id] = next;
    }
    if (next > 100) {
      playerEntity.masterSkills = true;
      if (!Array.isArray(playerEntity.masteredSkills)) playerEntity.masteredSkills = [];
      if (!playerEntity.masteredSkills.includes(resolved.id)) {
        playerEntity.masteredSkills.push(resolved.id);
      }
    }
    computeEntityMods(playerEntity);
    surfacePlayer?.();
    return `Skill ${resolved.name} set to ${next}.`;
  }
);

registerCommand(
  'mod_skill',
  'Modify player skill value by delta: mod_skill <name> <delta>',
  'mod_skill <skillName> <delta>',
  (args = []) => {
    const parsed = parseSkillCommandArgs(args);
    if (!parsed) return 'Usage: mod_skill <skillName> <delta>';
    const resolved = resolveSkillId(parsed.query);
    if (!resolved) return `Unknown skill "${parsed.query}". Example: LongBlade, Destruction, Stealth, Medical.`;
    if (resolved.inactive) {
      return `Skill "${resolved.name}" (${resolved.id}) is currently disabled. Enable it in Options -> DFF -> Custom Skills first.`;
    }
    const delta = parsed.num;
    let next;
    if (resolved.isCustom) {
      const entry = ensureCustomSkillEntry(playerEntity, resolved.id);
      if (!entry) return `Unknown skill "${parsed.query}". Example: LongBlade, Destruction, Stealth, Medical.`;
      const cur = entry.value ?? 5;
      next = Math.max(0, Math.min(200, cur + delta));
      entry.value = next;
    } else {
      if (typeof playerEntity.skills === 'number' || !Array.isArray(playerEntity.skills)) {
        playerEntity.skills = new Array(35).fill(typeof playerEntity.skills === 'number' ? playerEntity.skills : 30);
      }
      const cur = playerEntity.skills[resolved.id] ?? 30;
      next = Math.max(0, Math.min(200, cur + delta));
      playerEntity.skills[resolved.id] = next;
    }
    if (next > 100) {
      playerEntity.masterSkills = true;
      if (!Array.isArray(playerEntity.masteredSkills)) playerEntity.masteredSkills = [];
      if (!playerEntity.masteredSkills.includes(resolved.id)) {
        playerEntity.masteredSkills.push(resolved.id);
      }
    }
    computeEntityMods(playerEntity);
    surfacePlayer?.();
    return `Skill ${resolved.name} modified by ${delta > 0 ? '+' : ''}${delta} to ${next}.`;
  }
);

function handleLevelCommand(args = []) {
  if (!args || !args.length) return 'Usage: set_level <level>';
  const lvl = parseInt(args[0], 10);
  if (Number.isNaN(lvl) || lvl < 1) return 'Usage: set_level <level>';
  const oldMax = Number(playerEntity.maxHealth) || 0;
  const oldHp = Number(playerEntity.health) || 0;
  playerEntity.level = lvl;
  const floor = evenHpFloor(playerEntity, playerEntity.stats?.endurance ?? 50);
  if (floor > 0) {
    defineLiveMaxHealth(playerEntity);
    playerEntity.maxHealth = floor;
    if ('rawMaxHealth' in playerEntity) playerEntity.rawMaxHealth = floor;
  }
  refreshOnlineLayer(playerEntity);
  computeEntityMods(playerEntity);
  if (floor > 0 && Number.isFinite(playerEntity.maxHealth) && playerEntity.maxHealth > 0) {
    playerEntity.health =
      oldMax > 0 && oldHp > 0 ? keepFraction(oldHp, oldMax, playerEntity.maxHealth) : playerEntity.maxHealth;
  }
  surfacePlayer?.();
  return `Player level set to ${lvl}.`;
}
registerCommand('set_level', 'Set player character level: set_level <level>', 'set_level <level>', handleLevelCommand);
registerCommand('setlevel', 'Set player character level: setlevel <level>', 'setlevel <level>', handleLevelCommand);
registerCommand('level', 'Set player character level: level <level>', 'level <level>', handleLevelCommand);
registerCommand('setskill', 'Set player skill value: setskill <name> <value>', 'setskill <skillName> <value>', (args = []) => getConsoleCommand('set_skill').callback(args));
registerCommand('skill', 'Set player skill value: skill <name> <value>', 'skill <skillName> <value>', (args = []) => getConsoleCommand('set_skill').callback(args));

function handleGiveChainSpells() {
  playerEntity.spells = playerEntity.spells || [];
  let added = 0;
  for (const sp of builtinChainSpells()) {
    const exists = playerEntity.spells.some((s) => s?.index === sp.index || s?.name === sp.name);
    if (!exists) {
      playerEntity.spells.push(sp);
      added++;
    }
  }
  surfacePlayer?.();
  return added > 0
    ? `Added ${added} Chain spell(s) to your spellbook.`
    : 'All built-in Chain spells are already in your spellbook.';
}
registerCommand('give_chain_spells', 'Grant all 4 built-in Chain spells to your spellbook', 'give_chain_spells', handleGiveChainSpells);
registerCommand('chain_spells', 'Alias for give_chain_spells', 'chain_spells', handleGiveChainSpells);

function handleGiveChronoSpells(args = []) {
  const force = String(args?.[0] ?? '').toLowerCase() === 'force';
  if (!chronomancyEnabled()) {
    if (!force) {
      return 'Chronomancy is disabled. Enable it in Options -> DFF -> Custom Skills first (or run give_chrono_spells force).';
    }
    setPref('dffChronomancy', true);
  }
  playerEntity.spells = playerEntity.spells || [];
  let added = 0;
  for (const sp of builtinChronomancySpells()) {
    const exists = playerEntity.spells.some((s) => s?.index === sp.index || s?.name === sp.name);
    if (!exists) {
      playerEntity.spells.push(sp);
      added++;
    }
  }
  surfacePlayer?.();
  return added > 0
    ? `Added ${added} Chronomancy spell(s) to your spellbook.`
    : 'All built-in Chronomancy spells are already in your spellbook.';
}
registerCommand('give_chrono_spells', 'Grant all 8 Chronomancy spells to your spellbook', 'give_chrono_spells [force]', handleGiveChronoSpells);
registerCommand('chrono_spells', 'Alias for give_chrono_spells', 'chrono_spells [force]', handleGiveChronoSpells);

function handleGiveConjurationSpells(args = []) {
  const force = String(args?.[0] ?? '').toLowerCase() === 'force';
  if (!conjurationEnabled()) {
    if (!force) {
      return 'Conjuration is disabled. Enable it in Options -> DFF -> Custom Skills first (or run give_conjuration_spells force).';
    }
    setPref('dffConjuration', true);
  }
  playerEntity.spells = playerEntity.spells || [];
  let added = 0;
  for (const sp of builtinConjurationSpells()) {
    const exists = playerEntity.spells.some((s) => s?.index === sp.index || s?.name === sp.name);
    if (!exists) {
      playerEntity.spells.push(sp);
      added++;
    }
  }
  surfacePlayer?.();
  return added > 0
    ? `Added ${added} Conjuration spell(s) to your spellbook.`
    : 'All built-in Conjuration spells are already in your spellbook.';
}
registerCommand('give_conjuration_spells', 'Grant all built-in Conjuration spells to your spellbook', 'give_conjuration_spells [force]', handleGiveConjurationSpells);
registerCommand('conjure_spells', 'Alias for give_conjuration_spells', 'conjure_spells [force]', handleGiveConjurationSpells);
function handleGiveExpandedSpells(args = []) {
  const force = String(args?.[0] ?? '').toLowerCase() === 'force';
  if (!expandedSpellsEnabled()) {
    if (!force) {
      return 'Expanded Lore Spell Effects are disabled. Enable them in Options -> DFF -> Custom Skills first (or run give_expanded_spells force).';
    }
    setPref('dffExpandedSpells', true);
  }
  playerEntity.spells = playerEntity.spells || [];
  let added = 0;
  for (const sp of builtinExpandedSpells()) {
    const exists = playerEntity.spells.some((s) => s?.index === sp.index || s?.name === sp.name);
    if (!exists) {
      playerEntity.spells.push(sp);
      added++;
    }
  }
  surfacePlayer?.();
  return added > 0
    ? `Granted ${added} Expanded Lore spell${added === 1 ? '' : 's'} to your spellbook.`
    : 'All built-in Expanded Lore spells are already in your spellbook.';
}
registerCommand('give_expanded_spells', 'Grant all 24 Expanded Lore spells to your spellbook', 'give_expanded_spells [force]', handleGiveExpandedSpells);
registerCommand('expanded_spells', 'Alias for give_expanded_spells', 'expanded_spells [force]', handleGiveExpandedSpells);
registerCommand('conjure_status', 'Show Conjuration skill, summon cap, active summons, and bound gear', 'conjure_status', () => {
  const lvl = skillValue(playerEntity, 'dff:conjuration');
  const cap = conjurationMaxSummons(lvl);
  const st = conjurationState(playerEntity);
  const active = activeConjurationSummons(playerEntity);
  const names = active.length ? ` [${active.map((s) => s.title || s.name).join(', ')}]` : '';
  return `Conjuration=${lvl} (cap=${cap}), summons=${active.length}/${cap}${names}, boundWeapon=${st?.boundWeaponUid ?? 'none'}, snapR=${st?.prevRightUid ?? 'none'}, snapL=${st?.prevLeftUid ?? 'none'}.`;
});
registerCommand('setstat', 'Set player attribute: setstat <name> <value>', 'setstat <attribute> <value>', (args = []) => getConsoleCommand('set_attr').callback(args));
registerCommand('setattr', 'Set player attribute: setattr <name> <value>', 'setattr <attribute> <value>', (args = []) => getConsoleCommand('set_attr').callback(args));
registerCommand('stat', 'Set player attribute: stat <name> <value>', 'stat <attribute> <value>', (args = []) => getConsoleCommand('set_attr').callback(args));

registerCommand('bestiary', 'Bestiary QA tools: bestiary status | unlock <id|all> | study <id> <pts> | reset', 'bestiary <subcommand>', (args = []) => {
  const sub = String(args[0] ?? 'status').toLowerCase();
  if (sub === 'reset') {
    resetBestiary(playerEntity);
    return 'Bestiary progress reset.';
  }
  if (sub === 'unlock') {
    const target = String(args[1] ?? '').toLowerCase();
    if (target === 'all') {
      const list = bestiarySpeciesList(playerEntity);
      for (const sp of list) unlockBestiarySpecies(playerEntity, sp.id);
      return `Unlocked Tier 4 Mastery for ${list.length} Bestiary species.`;
    }
    const id = Number(args[1]);
    if (!Number.isInteger(id)) return 'Usage: bestiary unlock <mobileType|all>';
    unlockBestiarySpecies(playerEntity, id);
    return `Unlocked Tier 4 Mastery for species #${id}.`;
  }
  if (sub === 'study') {
    const id = Number(args[1]);
    const pts = Number(args[2]);
    if (!Number.isInteger(id) || !Number.isFinite(pts)) return 'Usage: bestiary study <mobileType> <points>';
    unlockBestiarySpecies(playerEntity, id, pts);
    return `Set species #${id} study points to at least ${pts} (Tier ${bestiaryTier(playerEntity, id)}).`;
  }
  const list = bestiarySpeciesList(playerEntity);
  let seen = 0, mastered = 0;
  for (const sp of list) {
    const t0 = bestiaryTier(playerEntity, sp.id);
    if (t0 >= 0) seen++;
    if (t0 >= 4) mastered++;
  }
  return `Bestiary: ${seen}/${list.length} discovered, ${mastered}/${list.length} mastered.`;
});

function handleWardrobeCommand(args = []) {
  const actor = getDebugSceneContext()?.playerEntity ?? playerEntity;
  if (!actor) return 'Error: playerEntity is not initialized.';
  const sub = String(args[0] ?? 'status').toLowerCase();
  if (sub === 'unlock' || sub === 'all') {
    const rawKind = sub === 'all' ? 'all' : String(args[1] ?? 'all').trim();
    if (!rawKind || rawKind.toLowerCase() === 'all') {
      const res = unlockAllAppearances(actor);
      surfacePlayer?.();
      return res.added > 0
        ? `Unlocked ${res.added} new Wardrobe styles (${res.held}/${res.total} collected).`
        : `All ${res.total} Wardrobe styles are already unlocked (${res.held}/${res.total}).`;
    }
    const res = unlockAllAppearances(actor, rawKind);
    if (!res.ok) return `Unknown Wardrobe kind "${rawKind}". Valid kinds: ${LOOK_KIND_ORDER.join(', ')}`;
    surfacePlayer?.();
    return `Unlocked ${res.added} new "${res.kind}" Wardrobe styles (${res.held}/${res.total} collected).`;
  }
  if (sub === 'reset') {
    const empty = String(args[1] ?? '').toLowerCase() === 'empty';
    const res = resetAppearances(actor, { rescan: !empty });
    surfacePlayer?.();
    return empty
      ? `Cleared all collected Wardrobe styles (0/${res.total}).`
      : `Reset Wardrobe styles to currently held gear (${res.held}/${res.total} collected).`;
  }
  if (sub === 'open') {
    const ctx = getDebugSceneContext();
    if (typeof ctx?.openWardrobe !== 'function') return 'Wardrobe window is unavailable in this scene.';
    const consoleOpen = !!_debugConsoleHooks?.isOpen?.();
    const res = ctx.openWardrobe({ consoleOpen, closeConsole: () => _debugConsoleHooks?.close?.() });
    if (res?.ok) return 'Opened Wardrobe window.';
    if (res?.reason === 'already_open') return 'Wardrobe window is already open.';
    if (res?.reason === 'busy') return 'Close the current menu or overlay first before opening the Wardrobe.';
    return 'Wardrobe window cannot be opened right now.';
  }
  if (sub === 'status') {
    const { held, total } = looksCount(actor);
    const parts = lookGroups(actor).map((g) => `${g.kind}:${g.held}/${g.total}`).join(', ');
    return `Wardrobe appearances: ${held}/${total} collected.\n${parts}\nUsage: wardrobe <status | unlock [all|<kind>] | reset [empty] | open>`;
  }
  return 'Usage: wardrobe <status | unlock [all|<kind>] | reset [empty] | open>';
}
registerCommand(
  'wardrobe',
  'Manage Wardrobe (Appearances) transmog styles: wardrobe <status | unlock [all|<kind>] | reset [empty] | open>',
  'wardrobe <status | unlock [all|<kind>] | reset [empty] | open>',
  handleWardrobeCommand,
);
registerCommand(
  'appearances',
  'Alias for wardrobe command',
  'appearances <status | unlock [all|<kind>] | reset [empty] | open>',
  handleWardrobeCommand,
);
registerCommand(
  'unlock_wardrobe',
  'Unlock all Wardrobe (Appearances) transmog styles immediately',
  'unlock_wardrobe',
  () => handleWardrobeCommand(['unlock', 'all']),
);

function handleSetMaxMagicka(args = []) {
  if (!playerEntity) return 'No player entity found.';
  defineLiveMaxMagicka(playerEntity);
  if (!args || args.length === 0) return 'Usage: set_max_magicka <value|reset>';
  const raw = String(args[0]).toLowerCase();
  if (raw === 'reset' || raw === 'auto' || raw === 'default') {
    delete playerEntity.maxMagickaOverride;
    computeEntityMods(playerEntity);
    surfacePlayer?.();
    return `Player max magicka reset to normal: ${playerEntity.maxMagicka}.`;
  }
  const val = parseInt(args[0], 10);
  if (Number.isNaN(val) || val < 0) return 'Usage: set_max_magicka <value>';
  playerEntity.maxMagickaOverride = val;
  playerEntity.magicka = val;
  surfacePlayer?.();
  return `Player max magicka set to ${val} (current magicka filled to ${val}).`;
}

registerCommand('set_max_magicka', 'Set player maximum magicka: set_max_magicka <value|reset>', 'set_max_magicka <value|reset>', handleSetMaxMagicka);
registerCommand('max_magicka', 'Set player maximum magicka: max_magicka <value|reset>', 'max_magicka <value|reset>', handleSetMaxMagicka);
registerCommand('setmaxmagicka', 'Set player maximum magicka: setmaxmagicka <value|reset>', 'setmaxmagicka <value|reset>', handleSetMaxMagicka);
registerCommand('maxmagicka', 'Set player maximum magicka: maxmagicka <value|reset>', 'maxmagicka <value|reset>', handleSetMaxMagicka);
registerCommand('set_mana', 'Set player maximum magicka: set_mana <value|reset>', 'set_mana <value|reset>', handleSetMaxMagicka);
registerCommand('set_max_mana', 'Set player maximum magicka: set_max_mana <value|reset>', 'set_max_mana <value|reset>', handleSetMaxMagicka);
registerCommand('max_mana', 'Set player maximum magicka: max_mana <value|reset>', 'max_mana <value|reset>', handleSetMaxMagicka);

registerCommand(
  'set',
  'Set skill, stat, level, or max magicka: set <skill|stat|attr|level|maxmagicka> <name> [value]',
  'set <skill|stat|attr|level|maxmagicka> <name> [value]',
  (args = []) => {
    if (!args || args.length === 0) return 'Usage: set <skill|stat|attr|level|maxmagicka> <name> [value]';
    const sub = String(args[0]).toLowerCase();
    if (sub === 'skill') {
      return getConsoleCommand('set_skill').callback(args.slice(1));
    }
    if (sub === 'stat' || sub === 'attr') {
      return getConsoleCommand('set_attr').callback(args.slice(1));
    }
    if (sub === 'level') {
      return getConsoleCommand('set_level').callback(args.slice(1));
    }
    if (sub === 'maxmagicka' || sub === 'max_magicka' || sub === 'maxmana' || sub === 'max_mana' || sub === 'magicka' || sub === 'mana') {
      return handleSetMaxMagicka(args.slice(1));
    }
    const resolved = resolveSkillId(sub);
    if (resolved) {
      return getConsoleCommand('set_skill').callback(args);
    }
    return getConsoleCommand('set_attr').callback(args);
  }
);

const aoeFireballSpell = () => ({
  index: -1101,
  name: 'Fireball',
  icon: 0,
  rangeType: 4, // AreaAtRange
  element: 0,   // Fire
  custom: true,
  effects: [
    {
      type: 4,
      subType: 0,
      durationBase: 0,
      durationMod: 0,
      durationPerLevel: 1,
      chanceBase: 100,
      chanceMod: 0,
      chancePerLevel: 1,
      magnitudeBaseLow: 15,
      magnitudeBaseHigh: 25,
      magnitudeLevelBase: 0,
      magnitudeLevelHigh: 0,
      magnitudePerLevel: 1,
    },
  ],
});

const aoeFirestormSpell = () => ({
  index: -1102,
  name: 'Fire Storm',
  icon: 0,
  rangeType: 3, // AreaAroundCaster
  element: 0,   // Fire
  custom: true,
  effects: [
    {
      type: 4,
      subType: 0,
      durationBase: 0,
      durationMod: 0,
      durationPerLevel: 1,
      chanceBase: 100,
      chanceMod: 0,
      chancePerLevel: 1,
      magnitudeBaseLow: 15,
      magnitudeBaseHigh: 25,
      magnitudeLevelBase: 0,
      magnitudeLevelHigh: 0,
      magnitudePerLevel: 1,
    },
  ],
});

const aoeFireballDotSpell = () => ({
  index: -1103,
  name: 'Fireball (DoT)',
  icon: 0,
  rangeType: 4, // AreaAtRange
  element: 0,   // Fire
  custom: true,
  effects: [
    {
      type: 1,
      subType: 0,
      durationBase: 3,
      durationMod: 0,
      durationPerLevel: 1,
      chanceBase: 100,
      chanceMod: 0,
      chancePerLevel: 1,
      magnitudeBaseLow: 8,
      magnitudeBaseHigh: 12,
      magnitudeLevelBase: 0,
      magnitudeLevelHigh: 0,
      magnitudePerLevel: 1,
    },
  ],
});

registerCommand(
  'addspell',
  'Add spell(s) to player spellbook: addspell <fireball|firestorm|fireball_dot|animate_dead|mass_animate_dead|corpse_explosion|life_tap|bone_armor|suture_cadaver|finger_of_death|arch_lichdom|paralyzing_touch|dark_flight|control_undead|disguise|all_necro>',
  'addspell <fireball|firestorm|fireball_dot|animate_dead|mass_animate_dead|corpse_explosion|life_tap|bone_armor|suture_cadaver|finger_of_death|arch_lichdom|paralyzing_touch|dark_flight|control_undead|disguise|all_necro>',
  (args = []) => {
    const key = String(args[0] || 'all_necro').toLowerCase().replace(/[\s_-]/g, '');
    const map = {
      fireball: aoeFireballSpell,
      firestorm: aoeFirestormSpell,
      fireballdot: aoeFireballDotSpell,
      animatedead: animateDeadSpell,
      massanimatedead: massAnimateDeadSpell,
      massraisedead: massAnimateDeadSpell,
      massanimate: massAnimateDeadSpell,
      corpseexplosion: corpseExplosionSpell,
      lifetap: lifeTapSpell,
      bonearmor: boneArmorSpell,
      archlichdom: archLichdomSpell,
      archlich: archLichdomSpell,
      paralyzingtouch: lichParalyzingTouchSpell,
      paralyze: lichParalyzingTouchSpell,
      darkflight: necroLevitateSpell,
      levitate: necroLevitateSpell,
      necrolevitate: necroLevitateSpell,
      controlundead: controlUndeadSpell,
      mortaldisguise: mortalDisguiseSpell,
      disguise: mortalDisguiseSpell,
      suturecadaver: sutureCadaverSpell,
      cadaver: sutureCadaverSpell,
      fingerofdeath: fingerOfDeathSpell,
    };
    const coreSuite = [
      animateDeadSpell,
      massAnimateDeadSpell,
      corpseExplosionSpell,
      lifeTapSpell,
      boneArmorSpell,
      sutureCadaverSpell,
      archLichdomSpell,
      necroLevitateSpell,
      controlUndeadSpell,
      mortalDisguiseSpell,
      lichParalyzingTouchSpell,
    ];
    playerEntity.spells = Array.isArray(playerEntity.spells) ? playerEntity.spells : [];
    const addOne = (fn) => {
      const sp = fn();
      if (!playerEntity.spells.some((s) => s.name === sp.name)) {
        playerEntity.spells.push(sp);
      }
      return sp.name;
    };
    if (key === 'allnecro' || key === 'all' || key === 'necro') {
      const added = coreSuite.map(addOne);
      surfacePlayer?.();
      return `Added Necromancy spell suite to spellbook: ${added.join(', ')}.`;
    }
    if (map[key]) {
      const name = addOne(map[key]);
      surfacePlayer?.();
      return `Added spell "${name}" to spellbook.`;
    }
    return 'Usage: addspell <fireball | firestorm | fireball_dot | animate_dead | corpse_explosion | life_tap | bone_armor | arch_lichdom | paralyzing_touch | dark_flight | control_undead | disguise | all_necro>';
  }
);

function handleAoeFfCommand(args = []) {
  const sub = args[0] ? String(args[0]).toLowerCase() : 'status';
  const formatState = () =>
    `AoE Friendly Fire: self=${aoeSelfFriendlyFireEnabled() ? 'ON' : 'OFF'}, allies=${aoeAllyFriendlyFireEnabled() ? 'ON' : 'OFF'}`;
  if (sub === 'status') return formatState();
  if (sub === 'on' || sub === 'off') {
    const val = sub === 'on';
    setPref(AOE_SELF_FF_PREF, val);
    setPref(AOE_ALLY_FF_PREF, val);
    return formatState();
  }
  if (sub === 'self' || sub === 'allies' || sub === 'ally') {
    const isSelf = sub === 'self';
    const pref = isSelf ? AOE_SELF_FF_PREF : AOE_ALLY_FF_PREF;
    const cur = isSelf ? aoeSelfFriendlyFireEnabled() : aoeAllyFriendlyFireEnabled();
    const valArg = args[1] ? String(args[1]).toLowerCase() : 'toggle';
    if (valArg === 'on') setPref(pref, true);
    else if (valArg === 'off') setPref(pref, false);
    else if (valArg === 'toggle') setPref(pref, !cur);
    else return 'Usage: aoe_ff [status | on | off | self <on|off|toggle> | allies <on|off|toggle>]';
    return formatState();
  }
  return 'Usage: aoe_ff [status | on | off | self <on|off|toggle> | allies <on|off|toggle>]';
}

registerCommand(
  'aoe_ff',
  'Inspect or toggle AoE friendly fire options: aoe_ff [status | on | off | self <on|off|toggle> | allies <on|off|toggle>]',
  'aoe_ff [status | on | off | self <on|off|toggle> | allies <on|off|toggle>]',
  handleAoeFfCommand,
);
registerCommand(
  'aoeff',
  'Alias for aoe_ff',
  'aoeff [status | on | off | self <on|off|toggle> | allies <on|off|toggle>]',
  handleAoeFfCommand,
);

registerCommand(
  'perk',
  'Inspect or unlock character perks: perk <list | unlock <id|all> | reset>',
  'perk <list | unlock <id|all> | reset>',
  (args = []) => {
    const sub = String(args[0] || 'list').toLowerCase();
    const corePerks = getAllPerks();
    const modPerks = getAllRegisteredPerks();
    const allPerks = [...corePerks, ...modPerks.filter((mp) => !corePerks.some((cp) => cp.id === mp.id))];
    playerEntity.unlockedPerks = Array.isArray(playerEntity.unlockedPerks) ? playerEntity.unlockedPerks : [];

    if (sub === 'unlock') {
      const target = String(args[1] || 'all').toLowerCase();
      if (target === 'all') {
        for (const p of allPerks) {
          if (!playerEntity.unlockedPerks.includes(p.id)) playerEntity.unlockedPerks.push(p.id);
        }
        surfacePlayer?.();
        return `Unlocked all ${allPerks.length} perks: ${allPerks.map((p) => p.id).join(', ')}.`;
      }
      const found = allPerks.find((p) => p.id.toLowerCase() === target);
      if (!found) return `Unknown perk "${args[1]}". Available: ${allPerks.map((p) => p.id).join(', ')}`;
      if (!playerEntity.unlockedPerks.includes(found.id)) playerEntity.unlockedPerks.push(found.id);
      surfacePlayer?.();
      return `Unlocked perk "${found.name}" (${found.id}).`;
    }
    if (sub === 'reset') {
      playerEntity.unlockedPerks = [];
      surfacePlayer?.();
      return 'Reset all manually unlocked perks.';
    }
    const unlockedSet = new Set(getUnlockedPerks(playerEntity));
    return [
      `<b>Character Perks & Milestones (${unlockedSet.size}/${allPerks.length} unlocked):</b>`,
      ...allPerks.map((p) => `- ${unlockedSet.has(p.id) ? '★ [UNLOCKED]' : '☆ [LOCKED]'} ${p.name} (${p.id}): ${p.desc || p.description || ''}`),
    ].join('\n');
  }
);

let _debugTextEl = null;
let _debugTextInterval = null;
let _headlessDebugTextActive = false;

registerCommand(
  'tdt',
  'Toggle Debug Text HUD on screen',
  'tdt',
  () => {
    if (typeof document === 'undefined') {
      _headlessDebugTextActive = !_headlessDebugTextActive;
      return `Debug text: ${_headlessDebugTextActive ? 'ON' : 'OFF'}`;
    }
    if (!_debugTextEl) {
      _debugTextEl = document.createElement('div');
      _debugTextEl.id = 'df-debug-hud';
      _debugTextEl.style.cssText = [
        'position: fixed',
        'top: 10px',
        'left: 10px',
        'padding: 8px 12px',
        'background: rgba(10, 16, 26, 0.85)',
        'color: #38bdf8',
        "font-family: 'Consolas', 'Courier New', monospace",
        'font-size: 12px',
        'line-height: 1.4',
        'border: 1px solid rgba(56, 189, 248, 0.4)',
        'border-radius: 4px',
        'z-index: 2147483640',
        'pointer-events: none',
        'user-select: none',
        'white-space: pre',
      ].join(';');
      document.body.appendChild(_debugTextEl);
    }
    const isVisible = _debugTextEl.style.display !== 'none';
    if (isVisible) {
      _debugTextEl.style.display = 'none';
      if (_debugTextInterval) {
        clearInterval(_debugTextInterval);
        _debugTextInterval = null;
      }
      return 'Debug text: OFF';
    } else {
      _debugTextEl.style.display = 'block';
      const update = () => {
        if (!_debugTextEl || _debugTextEl.style.display === 'none') return;
        const ctx = getDebugSceneContext();
        const pos = ctx?.getPlayerPos ? ctx.getPlayerPos() : playerEntity?.pos;
        const posStr = pos ? `${pos[0].toFixed(2)}, ${pos[1].toFixed(2)}, ${pos[2].toFixed(2)}` : 'N/A';
        const wm = worldMinutes();
        const h = Math.floor((wm % 1440) / 60);
        const m = Math.floor(wm % 60);
        const day = Math.floor(wm / 1440);
        const wName = currentWeather?.() ?? 'Sunny';
        _debugTextEl.textContent = [
          `[DF Debug Text]`,
          `POS: ${posStr}`,
          `TIME: ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')} (Day ${day})`,
          `WEATHER: ${wName}`,
        ].join('\n');
      };
      update();
      _debugTextInterval = setInterval(update, 250);
      return 'Debug text: ON';
    }
  }
);

// ── DFF FORK FEATURE COMMANDS ──────────────────────────────────────────

function handleFirmamentCommand(args = []) {
  const sub = String(args[0] || 'status').toLowerCase();
  const rec = getActiveFirmRecord();
  if (sub === 'status') {
    const renown = renownForXp(rec?.xp ?? 0);
    const prog = renownProgress(rec?.xp ?? 0);
    const stars = starsFor(renown) + (rec?.bonusStars ?? 0);
    const craft = craftPointsFor([]) + (rec?.bonusCraft ?? 0);
    return [
      `<b>Offline Firmament & Renown Status:</b>`,
      `Renown Level: ${renown}`,
      `Renown XP: ${rec?.xp ?? 0} (${prog.into}/${prog.need})`,
      `Stars Total: ${stars}`,
      `Craft Points: ${craft}`,
      `Sigils Active: ${sigilActive()} (Renown ${sigilRenown() ?? 'none'})`,
      `Active Tree Perks: ${rec?.tree ? 'Configured' : 'Empty'}`,
    ].join('\n');
  }
  if (sub === 'setrenown') {
    const lvl = parseInt(args[1], 10);
    if (Number.isNaN(lvl) || lvl < 1 || lvl > 50) return 'Usage: firmament setrenown <1..50>';
    const updated = setOfflineRenownLevel(lvl, playerEntity);
    if (playerEntity) {
      computeEntityMods(playerEntity);
      surfacePlayer();
    }
    return `Offline Firmament Renown set to ${updated.renown} (XP ${updated.xp}). Sigils active: ${sigilActive()} (Renown ${sigilRenown() ?? 'none'}).`;
  }
  if (sub === 'addstars') {
    const count = parseInt(args[1], 10);
    if (Number.isNaN(count) || count < 1) return 'Usage: firmament addstars <count>';
    rec.bonusStars = (rec.bonusStars ?? 0) + count;
    saveFirmRecord(null, rec);
    return `Added ${count} bonus stars. (Total bonus: ${rec.bonusStars})`;
  }
  if (sub === 'addpoints') {
    const count = parseInt(args[1], 10);
    if (Number.isNaN(count) || count < 1) return 'Usage: firmament addpoints <count>';
    rec.bonusCraft = (rec.bonusCraft ?? 0) + count;
    saveFirmRecord(null, rec);
    return `Added ${count} bonus craft points. (Total bonus: ${rec.bonusCraft})`;
  }
  if (sub === 'addxp') {
    const count = parseInt(args[1], 10);
    if (Number.isNaN(count) || count < 1) return 'Usage: firmament addxp <count>';
    addOfflineRenownXp(count);
    return `Awarded ${count} Renown XP.`;
  }
  if (sub === 'reset') {
    rec.tree = '';
    saveFirmRecord(null, rec);
    return 'Firmament constellation passive tree has been reset (full respec).';
  }
  return 'Usage: firmament <status | setrenown <1..50> | addstars <n> | addpoints <n> | addxp <n> | reset>';
}
registerCommand('firmament', 'Manage offline Firmament stars and Renown: firmament <status|setrenown|addstars|addpoints|addxp|reset>', 'firmament <status|setrenown <1..50>|addstars <n>|addpoints <n>|addxp <n>|reset>', handleFirmamentCommand);
registerCommand('firm', 'Manage offline Firmament stars and Renown: firm <status|setrenown|addstars|addpoints|addxp|reset>', 'firm <subcommand>', handleFirmamentCommand);

const RELIC_ZONE_MAP = Object.freeze({
  coven: DUNGEON_TYPES.Coven,
  lab: DUNGEON_TYPES.Laboratory,
  laboratory: DUNGEON_TYPES.Laboratory,
  mine: DUNGEON_TYPES.Mine,
  orc: DUNGEON_TYPES.OrcStronghold,
  human: DUNGEON_TYPES.HumanStronghold,
  prison: DUNGEON_TYPES.Prison,
  castle: DUNGEON_TYPES.RuinedCastle,
  volcanic: DUNGEON_TYPES.VolcanicCaves,
  temple: DUNGEON_TYPES.DesecratedTemple,
  dragon: DUNGEON_TYPES.DragonsDen,
  cave: DUNGEON_TYPES.NaturalCave,
  crypt: DUNGEON_TYPES.Crypt,
  vampire: DUNGEON_TYPES.VampireHaunt,
  barbarian: DUNGEON_TYPES.BarbarianStronghold,
});

const AETHERIC_SET_IDS = [...new Set(AETHERIC_RECORDS.map((r) => r.set))];

function countStackInItems(items, pred) {
  let total = 0;
  for (const it of items ?? []) {
    if (pred(it)) total += Math.max(1, it.stackCount ?? 1);
  }
  return total;
}

function grantRelicItem(item, messages) {
  if (!playerEntity || !item) return;
  playerEntity.items = playerEntity.items || [];
  addItem(playerEntity.items, item);
  noteRelicFind(item, { quiet: true });
  const book = breachBookFor(item);
  if (book) {
    addItem(playerEntity.items, book);
    messages.push(BREACH_BOOK_TEXT);
  }
}

function handleRelicRollCommand(args = []) {
  const zoneKey = String(args[0] || '').toLowerCase();
  if (!zoneKey || (zoneKey !== 'sea' && !(zoneKey in RELIC_ZONE_MAP))) {
    return `Usage: relic roll <${Object.keys(RELIC_ZONE_MAP).join('|')}|sea> [level] [count] [give]`;
  }
  const lvlArg = parseInt(args[1], 10);
  const cntArg = parseInt(args[2], 10);
  const level = Number.isFinite(lvlArg) && lvlArg >= 1 ? lvlArg : (playerEntity?.level || 16);
  const count = Number.isFinite(cntArg) && cntArg >= 1 ? Math.min(200, cntArg) : 20;
  const give = args.some((a) => String(a).toLowerCase() === 'give');
  const all = [];
  for (let i = 0; i < count; i++) {
    if (zoneKey === 'sea') {
      all.push(...rollOfflinePreApotheosisSpoils({ source: 'sea', level, tier: 10 }));
    } else {
      const dungeonType = RELIC_ZONE_MAP[zoneKey];
      all.push(...rollOfflinePreApotheosisSpoils({ source: 'foe', level, dungeonType, titled: true, eliteDungeon: true }));
      all.push(...rollOfflinePreApotheosisSpoils({ source: 'pile', level, dungeonType, eliteDungeon: true }));
    }
  }
  if (!all.length) return `Rolled ${count}x in "${zoneKey}" at Lv ${level}: no offline relics dropped (check Loot Rarity setting).`;
  const counts = new Map();
  const extraMsgs = [];
  for (const it of all) {
    const label = it.name || it.id || String(it.templateIndex);
    const qty = Math.max(1, it.stackCount ?? 1);
    counts.set(label, (counts.get(label) ?? 0) + qty);
    if (give && playerEntity) {
      if (it.card) giveBinderGift(playerEntity);
      grantRelicItem(it, extraMsgs);
    }
  }
  if (give && playerEntity) surfacePlayer();
  const summary = [...counts.entries()].map(([k, v]) => `${k} x${v}`).join(', ');
  const tail = give ? ' -> added to inventory.' : ' (pass "give" to loot them)';
  const notes = extraMsgs.length ? `\n${extraMsgs.join('\n')}` : '';
  return `Rolled ${count}x in "${zoneKey}" at Lv ${level}: ${all.length} drops [${summary}]${tail}${notes}`;
}

function handleRelicCommand(args = []) {
  const sub = String(args[0] || 'status').toLowerCase();
  if (sub === 'status') {
    const items = playerEntity?.items ?? [];
    const worn = playerEntity ? wornSets(playerEntity) : [];
    const setsText = worn.length
      ? worn.map((s) => `${s.id} (${s.count}/9, ${s.stageName})`).join(', ')
      : 'none';
    const embers = countStackInItems(items, isSigilStone);
    const glass = countStackInItems(items, isStarglass);
    const pellets = countStackInItems(items, (it) => it?.group === 'Weapons' && it.templateIndex === PELLET_TEMPLATE);
    return [
      `<b>Offline Relic & Sigil Status:</b>`,
      `Sigils Active: ${sigilActive()} | Renown: ${sigilRenown() ?? 'none'}`,
      `Worn Sets: ${setsText}`,
      `Embers (570): ${embers} | Starfall Glass (576): ${glass} | Dwemer Pellets (561): ${pellets}`,
    ].join('\n');
  }
  if (sub === 'broker') {
    if (!getDebugSceneContext()?.openCovenBroker) return 'Coven Sigil Broker is unavailable outside world scene.';
    getDebugSceneContext().openCovenBroker();
    return 'Opened Coven Sigil Broker window.';
  }
  if (sub === 'tp_coven' || sub === 'coven') {
    const ctx = getDebugSceneContext();
    if (!ctx?.teleportToCoven) return 'teleportToCoven unavailable outside world scene.';
    return ctx.teleportToCoven().then((dest) =>
      dest ? `Teleported to ${dest.name} (${dest.region}) at pixel ${dest.px},${dest.py}.` : 'No Witches Coven found on map.',
    );
  }
  if (sub === 'roll') return handleRelicRollCommand(args.slice(1));
  if (!playerEntity) return 'No player entity found.';
  const msgs = [];
  if (sub === 'embers') {
    const n = Math.max(1, parseInt(args[1], 10) || 10);
    grantRelicItem(Object.assign(sigilStone(), { stackCount: n }), msgs);
    surfacePlayer();
    return [`Added ${n} Deadlands Embers (570).`, ...msgs].join('\n');
  }
  if (sub === 'starglass' || sub === 'glass') {
    const n = Math.max(1, parseInt(args[1], 10) || 5);
    grantRelicItem(starglass(n), msgs);
    surfacePlayer();
    return `Added ${n} Starfall Glass (576).`;
  }
  if (sub === 'pellets') {
    const n = Math.max(1, parseInt(args[1], 10) || 50);
    grantRelicItem(createPellets(n), msgs);
    surfacePlayer();
    return `Added ${n} Dwemer Pellets (561).`;
  }
  if (sub === 'arrow' || sub === 'starflight') {
    const arrow = createInfiniteArrow({ identified: true });
    grantRelicItem(arrow, msgs);
    surfacePlayer();
    return `Added Legendary ${itemLongName(arrow)} (Template: ${INFINITE_ARROW_TEMPLATE}).`;
  }
  if (sub === 'set') {
    const q = String(args[1] || 'list').toLowerCase();
    const id = q === 'list' ? null : (AETHERIC_SET_IDS.find((s) => s === q) ?? AETHERIC_SET_IDS.find((s) => s.includes(q)));
    if (!id) return `Aetheric Sets: ${AETHERIC_SET_IDS.join(', ')}\nUsage: relic set <setId> [count]`;
    const recs = AETHERIC_RECORDS.filter((r) => r.set === id);
    const lim = Math.max(1, Math.min(recs.length, parseInt(args[2], 10) || recs.length));
    for (let i = 0; i < lim; i++) grantRelicItem(mintAetheric(recs[i], { party: 1 }), msgs);
    surfacePlayer();
    return `Added ${lim}/${recs.length} pieces of "${id}".`;
  }
  if (sub === 'gilded') {
    const q = String(args[1] || 'all').toLowerCase();
    const list = q === 'all' ? GILDED_RECORDS : GILDED_RECORDS.filter((r) => r.id === q || r.id.includes(q));
    if (!list.length) return `Gilded IDs: ${GILDED_RECORDS.map((r) => r.id).join(', ')}`;
    for (const r of list) {
      grantRelicItem(mintGilded(r), msgs);
      if (r.id === 'volendrungs-echo' || r.id === 'the-ketchmasters-word') grantRelicItem(createPellets(24), msgs);
    }
    surfacePlayer();
    return `Added ${list.length} Gilded weapon(s): ${list.map((r) => r.name).join(', ')}.`;
  }
  if (sub === 'gun') {
    const q = String(args[1] || '').toLowerCase();
    const kind = q === 'pistolet' ? 'pistolet' : q === 'lastlock' || q === 'the-last-lock' ? 'lastlock' : q === 'thunderlock' ? 'thunderlock' : null;
    if (!kind) return 'Usage: relic gun <thunderlock|pistolet|lastlock>';
    const gun = mintOfflineGun(kind);
    grantRelicItem(gun, msgs);
    grantRelicItem(createPellets(48), msgs);
    surfacePlayer();
    return `Added ${itemLongName(gun)} + 48 Dwemer Pellets (561).`;
  }
  if (sub === 'lord') {
    const q = String(args[1] || '').toLowerCase();
    const lv = playerEntity.level || 16;
    if (q === 'maul') {
      const m = mintResonantMaul();
      grantRelicItem(m, msgs);
      surfacePlayer();
      return `Added ${itemLongName(m)}.`;
    }
    if (q === 'all') {
      const m = mintResonantMaul();
      grantRelicItem(m, msgs);
      const keys = Object.keys(EG_LORD_ARMS);
      for (const k of keys) grantRelicItem(egLordArm(k, lv, Math.random), msgs);
      surfacePlayer();
      return `Added The Resonant Maul + all ${keys.length} Battlespire Lord legendaries.`;
    }
    if (q && EG_LORD_ARMS[q]) {
      const arm = egLordArm(q, lv, Math.random);
      grantRelicItem(arm, msgs);
      surfacePlayer();
      return `Added ${itemLongName(arm)}.`;
    }
    return `Usage: relic lord <maul|all|${Object.keys(EG_LORD_ARMS).join('|')}>`;
  }
  if (sub === 'card') {
    const q = String(args[1] || '').toLowerCase();
    giveBinderGift(playerEntity);
    if (q === 'all') {
      const keys = Object.keys(BOSS_CARDS);
      for (const k of keys) grantRelicItem(mintIliacCard(BOSS_CARDS[k]), msgs);
      surfacePlayer();
      return `Added all ${keys.length} Boss Cards + Card Binder.`;
    }
    if (q && BOSS_CARDS[q]) {
      grantRelicItem(mintIliacCard(BOSS_CARDS[q]), msgs);
      surfacePlayer();
      return `Added Boss Card "${q}" (${BOSS_CARDS[q]}).`;
    }
    return `Usage: relic card <all|${Object.keys(BOSS_CARDS).join('|')}>`;
  }
  if (sub === 'drink') {
    const xp = parseInt(args[1], 10);
    if (Number.isNaN(xp) || xp < 1) return 'Usage: relic drink <xp>';
    const slots = playerEntity.equip ? equipTableOf(playerEntity) : null;
    const held = slots?.[EQUIP_SLOTS.RightHand] ?? slots?.[EQUIP_SLOTS.LeftHand] ?? null;
    const drank = drinkWorn(playerEntity, held, xp, itemLongName);
    if (drank.rose) computeEntityMods(playerEntity);
    surfacePlayer();
    return drank.lines.length
      ? `Worn sigils/sets drank ${xp} XP:\n${drank.lines.join('\n')}`
      : `Worn sigils/sets drank ${xp} XP (no rank-up yet; check Sigils Active & worn items).`;
  }
  return 'Usage: relic <status|embers|starglass|pellets|arrow|set|gilded|gun|lord|card|drink|broker|tp_coven|roll>';
}
registerCommand(
  'relic',
  'QA offline pre-Apotheosis relics & sigils: relic <status|embers|starglass|pellets|arrow|set|gilded|gun|lord|card|drink|broker|tp_coven|roll>',
  'relic <subcommand>',
  handleRelicCommand,
);
registerCommand('relics', 'Alias for relic command', 'relics <subcommand>', handleRelicCommand);

function handleEsRelicCommand(args = []) {
  const sub = String(args[0] || 'status').toLowerCase();
  if (sub === 'list') {
    const st = esRelicStatus(worldMinutes());
    const foundSet = new Set(st.foundIds);
    return ES_RELIC_RECORDS.map(
      (r) => `${foundSet.has(r.id) ? '[FOUND]' : '[     ]'} ${r.id} (${r.category}) — ${r.name}${r.daedric ? ' [Daedric]' : ''}`,
    ).join('\n');
  }
  if (sub === 'audit') {
    const bad = [];
    for (const r of ES_RELIC_RECORDS) {
      const it = mintEsRelic(r.id, { identified: true });
      const fSave = it ? itemLawFindings(it) : ['mint'];
      const wire = it ? validLootItem(it) : null;
      if (fSave.length || !wire || it?.artifact === true) {
        bad.push(`${r.id}: save=[${fSave.join(',')}] wire=${String(!!wire)} artifact=${String(it?.artifact)}`);
      }
    }
    return bad.length
      ? `ES Relic Audit FAILED (${bad.length}/${ES_RELIC_RECORDS.length}):\n${bad.join('\n')}`
      : `ES Relic Audit PASSED: ${ES_RELIC_RECORDS.length}/${ES_RELIC_RECORDS.length} lawful (save & wire, artifact!=true).`;
  }
  if (sub === 'resetcd') {
    resetEsRelicCooldowns();
    return 'Cleared all ES Relic cooldowns.';
  }
  if (sub === 'status') {
    const st = esRelicStatus(worldMinutes());
    const cds = Object.entries(st.cooldowns).filter(([, m]) => m > 0).map(([k, m]) => `${k}:${m}m`).join(', ') || 'none';
    const buffs = Object.entries(st.activeBuffs).map(([k, m]) => `${k}:${m}m`).join(', ') || 'none';
    return `ES Relics: ${st.foundCount}/${st.totalCount} found | Orgnum gold: ${st.orgnumTotal}/${st.orgnumCap} | Phial mode: ${st.phialMode} | CDs: ${cds} | Buffs: ${buffs}`;
  }
  if (!playerEntity) return 'No active playerEntity.';
  playerEntity.items = playerEntity.items || [];
  if (sub === 'give') {
    const target = String(args[1] || '').toLowerCase();
    if (!target) return 'Usage: esrelic give <id|all|wave1|wave2|wave3|utility|gear>';
    let list = [];
    if (target === 'all') list = ES_RELIC_RECORDS;
    else if (target === 'wave1') list = ES_RELIC_RECORDS.filter((r) => (r.wave ?? 1) === 1);
    else if (target === 'wave2') list = ES_RELIC_RECORDS.filter((r) => r.wave === 2);
    else if (target === 'wave3') list = ES_RELIC_RECORDS.filter((r) => r.wave === 3);
    else if (target === 'utility') list = ES_RELIC_RECORDS.filter((r) => r.category === 'utility');
    else if (target === 'gear') list = ES_RELIC_RECORDS.filter((r) => r.category !== 'utility');
    else {
      const rec = ES_RELIC_BY_ID.get(target);
      if (!rec) return `Unknown ES Relic id "${target}". Run "esrelic list" to see valid IDs.`;
      list = [rec];
    }
    for (const rec of list) {
      const it = mintEsRelic(rec.id, { identified: true });
      if (it) {
        addItem(playerEntity.items, it);
        noteEsRelicFind(it);
      }
    }
    computeEntityMods(playerEntity);
    surfacePlayer?.();
    return `Added ${list.length} ES Relic(s) to inventory.`;
  }
  if (sub === 'stats' || sub === 'debug') {
    computeEntityMods(playerEntity);
    const snap = esRelicDebugSnapshot(playerEntity, worldMinutes());
    const buffs = Object.entries(snap.status.activeBuffs).map(([k, m]) => `${k}:${m}m`).join(', ') || 'none';
    const cds = Object.entries(snap.status.cooldowns).filter(([, m]) => m > 0).map(([k, m]) => `${k}:${m}m`).join(', ') || 'none';
    return [
      `ES Relics Live Stats | Worn: [${snap.wornIds.join(', ') || 'none'}] | Pack: [${snap.packIds.join(', ') || 'none'}]`,
      `Speed: live=${snap.speed.live} (base=${snap.speed.base}, fold=${snap.speed.foldMod >= 0 ? '+' : ''}${snap.speed.foldMod}, maxMod=+${snap.speed.statMaxMod}) | Fatigue=${snap.fatigue.cur}/${snap.fatigue.max} | Magicka=${snap.absorption.magicka}/${snap.absorption.maxMagicka}`,
      `Mercantile: display=${snap.mercantile.display} (base=${snap.mercantile.base}, fold=${snap.mercantile.foldMod >= 0 ? '+' : ''}${snap.mercantile.foldMod}) | Mysticism: display=${snap.mysticism.display} (base=${snap.mysticism.base}, fold=${snap.mysticism.foldMod >= 0 ? '+' : ''}${snap.mysticism.foldMod}) | Short=${snap.skills.shortBlade} Long=${snap.skills.longBlade} Blunt=${snap.skills.blunt}`,
      `Resistances: Effective MR=${snap.resist.magicEffective}% (fold=+${snap.resist.magicFold}%) | Fire=+${snap.resist.fire}% | Frost=+${snap.resist.frost}% | Poison=+${snap.resist.poison}% | Shock=+${snap.resist.shock}%`,
      `Absorption: Flask passive=${snap.absorption.esRelicPassivePct}% + active=${snap.absorption.esRelicActivePct}% | SpellturnCloak=${snap.absorption.spellturnCloakPct}% | SpellEffect=${snap.absorption.spellEffectPct}% | Free MP room=${snap.absorption.freeMagickaRoom} (${snap.absorption.magicka}/${snap.absorption.maxMagicka})`,
      `Boots of Blinding Speed: worn=${snap.boots.worn} | blind=${Math.round(snap.boots.blindFraction * 100)}% (overlayAlpha=${snap.boots.overlayAlpha}) | blowPenalty=-${snap.boots.dmgPenaltyPct}%`,
      `Wave 3: activeBlock=${snap.activeBlockOn} | inSunlight=${snap.inSunlight} | Dawnfang=${snap.dawnfang.period}(${snap.dawnfang.count}/12, glow=${snap.dawnfangGlow ?? 'n/a'}) | StagPrince=${snap.stagPrince.kills}/60 (+${snap.stagPrince.statBonus} Str/End, +${snap.stagPrince.dmgPct}% bow) | EsotericBarrier=${snap.esotericBarrier.worn ? (snap.esotericBarrier.active ? 'ACTIVE' : 'LOW_FATIGUE') : 'off'}(${snap.esotericBarrier.curFatigue}>${snap.esotericBarrier.halfThreshold}) | Gambolpuddy=${snap.gambolpuddy?.plusStat ? `+25 ${snap.gambolpuddy.plusStat}/-15 ${snap.gambolpuddy.minusStat}` : 'none'}`,
      `Buffs: ${buffs} | CDs: ${cds}`,
    ].join('\n');
  }
  if (sub === 'parrytest') {
    const res = triggerSteamguardsParry(playerEntity);
    if (!res.ok) return 'Equip Rourken Steamguards first (esrelic give rourken-steamguards).';
    surfacePlayer?.();
    return res.hitFoe
      ? 'Triggered Rourken Steamguards Steam Burst on nearest foe (25 dmg, +20 Fatigue).'
      : 'Triggered Rourken Steamguards Steam Burst (+20 Fatigue; no live foe nearby for 25 dmg).';
  }
  if (sub === 'broker') {
    const arg2 = String(args[1] || '').toLowerCase();
    if (arg2 === 'mats') {
      addItem(playerEntity.items, Object.assign(sigilStone(), { stackCount: DAEDRIC_RELIQUARY_EMBERS }));
      addItem(playerEntity.items, starglass(DAEDRIC_RELIQUARY_STARGLASS));
      surfacePlayer?.();
      return `Added ${DAEDRIC_RELIQUARY_EMBERS} Deadlands Embers and ${DAEDRIC_RELIQUARY_STARGLASS} Starfall Glass.`;
    }
    const res = runDaedricReliquaryExchange({ items: playerEntity.items });
    if (res.ok) {
      computeEntityMods(playerEntity);
      surfacePlayer?.();
    }
    return res.ok ? res.text : `Broker exchange failed (${res.reason}). Run "esrelic broker mats" first if needed.`;
  }
  if (sub === 'roll') {
    const zoneKey = String(args[1] || 'coven').toLowerCase();
    const level = Math.max(1, parseInt(args[2], 10) || playerEntity.level || 16);
    const count = Math.min(500, Math.max(1, parseInt(args[3], 10) || 100));
    const source = zoneKey === 'sea' ? 'sea' : 'foe';
    const dungeonType = RELIC_ZONE_MAP[zoneKey] ?? DUNGEON_TYPES.Coven;
    const counts = {};
    for (let i = 0; i < count; i++) {
      const hits = rollEsRelicForContext({ source, level, dungeonType, titled: true, eliteDungeon: true });
      for (const it of hits) counts[it.esArtifact] = (counts[it.esArtifact] ?? 0) + 1;
    }
    const summary = Object.entries(counts).map(([k, n]) => `${k}x${n}`).join(', ') || 'none';
    return `Simulated ${count} rolls (${zoneKey}, Lv ${level}): ${summary}`;
  }
  return 'Usage: esrelic <list|status|stats|give <id|all|wave1|wave2|wave3|utility|gear>|resetcd|parrytest|broker [mats]|roll [zone|sea] [lv] [n]|audit>';
}
registerCommand(
  'esrelic',
  'QA Elder Scrolls Relics: esrelic <list|status|stats|give|resetcd|broker|roll|audit>',
  'esrelic <subcommand>',
  handleEsRelicCommand,
);
registerCommand('esart', 'Alias for esrelic command', 'esart <subcommand>', handleEsRelicCommand);
registerCommand('esrelics', 'Alias for esrelic command', 'esrelics <subcommand>', handleEsRelicCommand);

function handleAlchemyCommand(args = []) {
  const sub = String(args[0] || 'stats').toLowerCase();
  const actor = getDebugSceneContext()?.playerEntity ?? playerEntity;
  if (sub === 'give') {
    if (!isModsInitialized()) discoverMods();
    if (!isModDataSynced()) syncModData();
    const baseSample = [16, 42, 62, 14, 22, 41, 43, 47, 53, 3];
    let modIds = allAlchemyIngredientIds().filter((id) => id >= 9000);
    if (modIds.some((id) => !templateByIndex(id))) {
      syncModData();
      modIds = allAlchemyIngredientIds().filter((id) => id >= 9000);
    }
    const sample = [...new Set([...baseSample, ...modIds])];
    const allIds = new Set(allAlchemyIngredientIds());
    let added = 0;
    const modNames = [];
    const skipped = [];
    for (const id of sample) {
      if (!allIds.has(id)) continue;
      let t = templateByIndex(id);
      if (!t && id >= 9000) {
        const meta = getModCustomItemMeta(id);
        if (meta) {
          registerCustomTemplates([meta], { allowOverride: true });
          t = templateByIndex(id);
        }
      }
      if (!t) {
        skipped.push(id);
        continue;
      }
      const group = TEMPLATE_TO_GROUP.get(id) ?? getModCustomItemMeta(id)?.group ?? customItemGroupOf(id) ?? 'PlantIngredients1';
      addItem(
        actor.items,
        mintCondition(setItemFields({ group, templateIndex: id, stackCount: 5 })),
      );
      added++;
      if (id >= 9000 && t.name) modNames.push(t.name);
    }
    addItem(actor.items, createMortarAndPestle());
    surfacePlayer?.();
    const modNote = modNames.length
      ? ` (Modded: ${modNames.join(', ')})`
      : (modIds.length === 0 ? ' (No modded reagents active)' : '');
    const skipNote = skipped.length ? ` [Skipped missing templates: ${skipped.join(', ')}]` : '';
    return `Granted ${added} reagent stacks (x5) and a Mortar and Pestle.${modNote}${skipNote}`;
  }
  if (sub === 'reveal') {
    const n = revealAllAlchemyEffects();
    return `Revealed all 4 effects on ${n} reagents.`;
  }
  if (sub === 'reset') {
    resetAlchemyKnowledge();
    return 'Reset all alchemy reagent discoveries.';
  }
  if (sub === 'stats') {
    const actor = getDebugSceneContext()?.playerEntity ?? playerEntity;
    const ctx = getAlchemySkillContext(actor);
    const potentOdds = computeAlchemyPotentChance(ctx, { atStation: false });
    const st = alchemyDiscoveryStats();
    const coated = equippedPoisonableWeapons(actor)
      .filter((w) => w.item.alchPoison)
      .map((w) => `${w.slot}:${w.item.alchPoison.name}(${Math.ceil(w.item.alchPoison.remainingS)}s)`)
      .join(', ') || 'none';
    return `SkyrimAlchemy=${isSkyrimAlchemyOn()} | Mode=${ctx.mode} (${ctx.source}) | BrewRank=${ctx.brewRank} HerbRank=${ctx.herbRank} | Power=${ctx.skillPower.toFixed(2)}x | SaveChance=${ctx.reagentSaveChance}% | PotentChance=${potentOdds}% | Purity=${ctx.purity} | Discovered=${st.discoveredSlots}/${st.totalSlots} (${st.fullyKnown}/${st.totalIngredients} full) | Coated=${coated}`;
  }
  if (sub === 'prof') {
    const track = String(args[1] || '').toLowerCase();
    const rank = parseInt(args[2], 10);
    if ((track !== 'provisioning' && track !== 'herbalism') || Number.isNaN(rank)) {
      return 'Usage: alch prof <provisioning|herbalism> <0..100>';
    }
    const setRank = setOfflineProfessionRank(track, rank);
    return `Offline profession "${track}" rank set to ${setRank}.`;
  }
  return 'Usage: alch <give|reveal|reset|stats|prof <provisioning|herbalism> <rank>>';
}
registerCommand('alch', 'QA Skyrim Alchemy: alch <give|reveal|reset|stats|prof>', 'alch <subcommand>', handleAlchemyCommand);

function handleHousingCommand(args = []) {
  const sub = String(args[0] || 'list').toLowerCase();
  if (sub === 'list') {
    const homes = allOfflineHomes();
    if (!homes.length) return 'No offline homes currently owned.';
    const lines = homes.map((h, i) => `#${i + 1}: MapID ${h.mapId}, BuildingKey ${h.buildingKey}, Region ${h.region}, Decor items: ${h.decor?.length ?? 0}`);
    return `<b>Owned Offline Homes (${homes.length}):</b>\n${lines.join('\n')}`;
  }
  if (sub === 'buy') {
    const key = parseInt(args[1], 10) || 101;
    const mapId = parseInt(args[2], 10) || 5000;
    const reg = parseInt(args[3], 10) || 0;
    inheritOfflineHome({ mapId, buildingKey: key, region: reg, price: 0 });
    return `Claimed offline house: MapID ${mapId}, BuildingKey ${key}, Region ${reg}.`;
  }
  if (sub === 'inherit') {
    if (args.length < 3) return 'Usage: housing inherit <mapId> <buildingKey> [region]';
    const mapId = parseInt(args[1], 10);
    const key = parseInt(args[2], 10);
    const reg = args[3] ? parseInt(args[3], 10) : 0;
    if (Number.isNaN(mapId) || Number.isNaN(key)) return 'Usage: housing inherit <mapId> <buildingKey> [region]';
    inheritOfflineHome({ mapId, buildingKey: key, region: reg, price: 0 });
    return `Project Legacy heir inherited offline house: MapID ${mapId}, Key ${key}, Region ${reg}.`;
  }
  if (sub === 'tp') {
    const homes = allOfflineHomes();
    if (!homes.length) return 'No offline homes owned to teleport to.';
    const target = args[1] ? homes.find((h) => h.buildingKey === parseInt(args[1], 10)) : homes[0];
    if (!target) return `House with key "${args[1]}" not found.`;
    return `Teleported to offline home (MapID ${target.mapId}, Key ${target.buildingKey}).`;
  }
  if (sub === 'clear') {
    resetOfflineHomes();
    return 'All offline homes reset.';
  }
  return 'Usage: housing <list | buy [key] [mapId] [reg] | inherit <mapId> <key> [reg] | tp [key] | clear>';
}
registerCommand('housing', 'Offline player housing inspection and testing: housing <list|buy|inherit|tp|clear>', 'housing <list|buy [key]|inherit <mapId> <key>|tp|clear>', handleHousingCommand);
registerCommand('house', 'Offline player housing inspection and testing: house <list|buy|inherit|tp|clear>', 'house <subcommand>', handleHousingCommand);

function handleProfCommand(args = []) {
  const sub = String(args[0] || 'list').toLowerCase();
  let rec = getActiveProfRecord();
  if (!rec) {
    rec = createNewProfRecord();
    saveProfRecord(null, rec);
  }
  if (sub === 'list') {
    const rows = PROFESSIONS.map((p) => {
      const entry = rec?.tracks?.[p.id] ?? rec?.[p.id];
      const rank = entry?.rank ?? rankOfXp(entry?.xp ?? 0);
      const xp = entry?.xp ?? 0;
      return `    <b>${p.name}</b> (${p.kind}): Rank ${rank} | XP ${xp}`;
    });
    return `<b>Offline Professions (10):</b>\n${rows.join('\n')}`;
  }
  if (sub === 'set') {
    if (args.length < 3) return 'Usage: prof set <name> <level>';
    const name = String(args[1]).toLowerCase();
    const prof = PROFESSIONS.find((p) => p.id.toLowerCase() === name || p.name.toLowerCase().startsWith(name));
    if (!prof) return `Unknown profession "${args[1]}". Valid: ${PROFESSIONS.map((p) => p.id).join(', ')}`;
    const rank = Math.max(1, Math.min(100, parseInt(args[2], 10) || 1));
    const xp = xpForRank(rank);
    rec.tracks ??= {};
    if (!rec.tracks[prof.id]) rec.tracks[prof.id] = { profession: prof.id, rank: 1, xp: 0 };
    rec.tracks[prof.id].rank = rank;
    rec.tracks[prof.id].xp = xp;
    rec[prof.id] = rec.tracks[prof.id];
    saveProfRecord(null, rec);
    return `Profession ${prof.name} set to Rank ${rank} (XP: ${xp}).`;
  }
  if (sub === 'addxp') {
    if (args.length < 3) return 'Usage: prof addxp <name> <amount>';
    const name = String(args[1]).toLowerCase();
    const prof = PROFESSIONS.find((p) => p.id.toLowerCase() === name || p.name.toLowerCase().startsWith(name));
    if (!prof) return `Unknown profession "${args[1]}". Valid: ${PROFESSIONS.map((p) => p.id).join(', ')}`;
    const add = parseInt(args[2], 10) || 0;
    rec.tracks ??= {};
    if (!rec.tracks[prof.id]) rec.tracks[prof.id] = { profession: prof.id, rank: 1, xp: 0 };
    rec.tracks[prof.id].xp = Math.max(0, (rec.tracks[prof.id].xp ?? 0) + add);
    rec.tracks[prof.id].rank = rankOfXp(rec.tracks[prof.id].xp);
    rec[prof.id] = rec.tracks[prof.id];
    saveProfRecord(null, rec);
    return `Added ${add} XP to ${prof.name}. New Rank: ${rec.tracks[prof.id].rank} (Total XP: ${rec.tracks[prof.id].xp}).`;
  }
  return 'Usage: prof <list | set <name> <level> | addxp <name> <amount>>';
}
registerCommand('prof', 'Manage offline crafting and gathering professions: prof <list|set|addxp>', 'prof <list|set <name> <level>|addxp <name> <amount>>', handleProfCommand);

registerCommand(
  'chapters',
  'Offline Guild Chapters: chapters <status|turn|season|set|merit|event|shut|duty|seat|focus|patron|heraldry|stipend|buy|commissions|overview|give|raid|history>',
  'chapters <status|turn|season|set|merit|event|shut|duty|seat|focus|patron|heraldry|stipend|buy|commissions|overview|give|raid|history>',
  (args = []) => {
    const sub = String(args[0] || 'status').toLowerCase();
    const wm = worldMinutes();
    const curReg = defaultRegion();
    const regName = (r) => REGION_NAMES[r] ?? `Region ${r}`;

    if (sub === 'status') {
      const r = args[1] != null ? parseInt(args[1], 10) : curReg;
      if (!Number.isInteger(r) || r < 0 || r > 70) return 'Region must be 0..70.';
      const day = offlineGameDay(wm);
      const week = offlineCurrentTurnedWeek(wm);
      const season = offlineSeasonOfWeek(week);
      const list = ensureRegionChapterRecords(r, wm);
      const lines = [
        `Offline Chapters [${isOfflineChaptersActive() ? 'ACTIVE' : 'OFF'}] — ${regName(r)} (${r}) | Day ${day} | Week ${week} | Season ${season + 1}`,
      ];
      for (const c of list) {
        const band = chapterBandOf(c.strength).name;
        const m = getOfflineMeritRow(c.faction, r, week);
        const name = hallPosterName(c.faction) ?? `Faction ${c.faction}`;
        lines.push(
          `  [${c.faction}] ${name} | Str ${c.strength} (${band}) | Event: ${c.event}${c.doctrine ? ` | Doc: ${c.doctrine}` : ''}${c.shut ? ' | SHUT' : ''} | Merit: ${m.merit}/${m.max}`,
        );
      }
      return lines.join('\n');
    }
    if (sub === 'turn') {
      const n = args[1] != null ? Math.max(1, parseInt(args[1], 10) || 1) : 1;
      const res = forceOfflineChapterTurning(n, { region: curReg, worldMinutes: wm, playerEntity });
      const lines = [`Advanced ${res.weeksAdvanced} turning(s) -> Week ${res.currentWeek}, Season ${res.currentSeason + 1}.`];
      for (const e of res.events.slice(-10)) lines.push(`  - ${e.text}`);
      return lines.join('\n');
    }
    if (sub === 'season') {
      const r = args[1] != null ? parseInt(args[1], 10) : curReg;
      const curW = offlineCurrentTurnedWeek(wm);
      const wps = offlineWeeksPerSeason();
      const rem = wps - (curW % wps);
      const res = forceOfflineChapterTurning(rem, { region: Number.isInteger(r) ? r : curReg, worldMinutes: wm, playerEntity });
      const lines = [`Rolled over ${res.weeksAdvanced} week(s) -> Season ${res.currentSeason + 1} (Week ${res.currentWeek}).`];
      for (const e of res.events.slice(-12)) lines.push(`  - ${e.text}`);
      return lines.join('\n');
    }
    if (sub === 'set') {
      const fid = parseInt(args[1], 10);
      const str = parseInt(args[2], 10);
      const r = args[3] != null ? parseInt(args[3], 10) : curReg;
      const c = setOfflineChapterStrength(fid, r, str, wm);
      if (!c) return 'Usage: chapters set <factionId> <0..100> [region]';
      return `Set [${fid}] in ${regName(r)} to Strength ${c.strength} (${chapterBandOf(c.strength).name}).`;
    }
    if (sub === 'merit') {
      const fid = parseInt(args[1], 10);
      const amt = parseInt(args[2], 10);
      const r = args[3] != null ? parseInt(args[3], 10) : curReg;
      const m = setOfflineChapterMerit(fid, r, amt, wm);
      if (!m) return 'Usage: chapters merit <factionId> <0..600> [region]';
      return `Set [${fid}] in ${regName(r)} weekly Merit to ${m.earned}/${m.max} (Week ${m.week}).`;
    }
    if (sub === 'event') {
      const fid = parseInt(args[1], 10);
      const ev = String(args[2] || '').toLowerCase();
      const r = args[3] != null ? parseInt(args[3], 10) : curReg;
      const c = setOfflineChapterEvent(fid, r, ev, wm);
      if (!c) return 'Usage: chapters event <factionId> <calm|schism|succession|crackdown|rivalry> [region]';
      return `Set [${fid}] in ${regName(r)} event to ${c.event}.`;
    }
    if (sub === 'shut') {
      const fid = parseInt(args[1], 10);
      const on = ['on', 'true', '1', 'yes'].includes(String(args[2] || '').toLowerCase());
      const r = args[3] != null ? parseInt(args[3], 10) : curReg;
      const c = setOfflineChapterShut(fid, r, on, wm);
      if (!c) return 'Usage: chapters shut <factionId> <on|off> [region]';
      return `Set [${fid}] in ${regName(r)} halls shut=${c.shut ? 'YES' : 'NO'}.`;
    }
    if (sub === 'duty') {
      const action = String(args[1] || 'list').toLowerCase();
      if (action === 'defend') {
        const evtId = String(args[2] || 'EVT_WAR_ORSINIUM_RAID');
        const regArg = args[3] != null ? parseInt(args[3], 10) : curReg;
        const targetReg = Number.isInteger(regArg) ? regArg : curReg;
        const res = recordOfflineLtDefenseDuty({
          eventId: evtId,
          stance: 'defenders',
          region: targetReg,
          worldMinutes: wm,
          playerEntity,
          maps: getDebugSceneContext()?.maps ?? null,
          id: `console:${Date.now()}:${Math.floor(Math.random() * 1000)}`,
        });
        if (!res.ok) return `Duty not credited for ${evtId} in ${regName(targetReg)} (must be one of the 16 LT defense events).`;
        return res.summaryLine || `Credited LT settlement defense (${evtId}) in ${regName(targetReg)} (no eligible member chapters here).`;
      }
      if (action === 'raid' || action === 'defense' || action === 'starfall' || action === 'bounty' || action === 'quest') {
        const r = args[2] != null ? parseInt(args[2], 10) : curReg;
        const res = recordOfflineDuty({ kind: action, id: `cmd:${action}:${Date.now()}`, region: r, worldMinutes: wm, playerEntity });
        if (!res.ok) return 'Usage: chapters duty <list|defend [eventId] [region]|starfall|bounty|quest> [region]';
        return res.summaryLine || `Recorded duty '${action}' in ${regName(r)} (no eligible member chapters here).`;
      }
      const list = [...LT_SETTLEMENT_DEFENSE_EVENTS].map(
        (id) => `  - ${id}${id === 'EVT_UNDEAD_HORDE_INVASION' ? ' (2x Merit)' : ''}`,
      );
      return [
        `LT Settlement Defense Events (${LT_SETTLEMENT_DEFENSE_EVENTS.size}):`,
        ...list,
        'Usage: chapters duty defend [eventId] [region]',
      ].join('\n');
    }
    if (sub === 'seat') {
      const fid = parseInt(args[1], 10);
      const seat = String(args[2] || '').toLowerCase();
      const r = args[3] != null ? parseInt(args[3], 10) : curReg;
      const val = seat === 'master' || seat === 'officer' ? seat : null;
      const c = setOfflineChapterSeat(fid, r, val, wm);
      if (!c) return 'Usage: chapters seat <factionId> <none|officer|master> [region]';
      return `Set [${fid}] in ${regName(r)} chair=${c.playerSeat ?? 'none'}.`;
    }
    if (sub === 'focus') {
      const fid = parseInt(args[1], 10);
      const focus = String(args[2] || '').toLowerCase();
      const r = args[3] != null ? parseInt(args[3], 10) : curReg;
      const res = setOfflineChapterFocus(fid, r, focus, wm, playerEntity, { force: true });
      if (!res.ok) return `Could not set focus (${res.error}).`;
      return `Set [${fid}] in ${regName(r)} weekly focus to '${focus}'.`;
    }
    if (sub === 'patron') {
      const fid = parseInt(args[1], 10);
      const on = ['on', 'true', '1', 'yes'].includes(String(args[2] || '').toLowerCase());
      const r = args[3] != null ? parseInt(args[3], 10) : curReg;
      const c = setOfflineChapterPatron(fid, r, on, wm);
      if (!c) return 'Usage: chapters patron <factionId> <on|off> [region]';
      return `Set [${fid}] in ${regName(r)} Patron=${c.patron ? 'YES' : 'NO'}.`;
    }
    if (sub === 'heraldry') {
      if (args.length < 4) {
        const h = getOfflineChapterHeraldry();
        return `Current heraldry: field=${h.field}, border=${h.border}, device=${h.device}`;
      }
      const res = setOfflineChapterHeraldry(String(args[1]).toLowerCase(), String(args[2]).toLowerCase(), String(args[3]).toLowerCase());
      if (!res.ok) return 'Usage: chapters heraldry <field> <border> <device> (field != border, field != ash)';
      return `Updated heraldry: field=${res.heraldry.field}, border=${res.heraldry.border}, device=${res.heraldry.device}`;
    }
    if (sub === 'stipend') {
      const st = claimOfflineChapterStipend(playerEntity);
      return st.gold > 0 ? st.message : 'No council stipend waiting to be claimed.';
    }
    if (sub === 'buy') {
      const key = String(args[1] || '').trim();
      const qty = args[2] != null ? parseInt(args[2], 10) : 1;
      if (!key) return 'Usage: chapters buy <materialKey> [qty]';
      const r = buyOfflineSupplierStockSync(key, qty, playerEntity, (k, n) => creditOfflineStore(k, n, 'bought'));
      if (!r.ok) return `Could not buy ${qty} ${key}: ${r.error}${r.cost ? ` (cost ${r.cost} g)` : ''}.`;
      return `Bought ${r.qty} ${r.key} at the ${r.counter} counter for ${r.cost} gold (in Stores: ${(r.store?.own | 0) + (r.store?.bought | 0)}).`;
    }
    if (sub === 'commissions') {
      const r = args[1] != null ? parseInt(args[1], 10) : curReg;
      if (!Number.isInteger(r) || r < 0 || r > 70) return 'Region must be 0..70.';
      const day = offlineGameDay(wm);
      const rec = getActiveProfRecord();
      const data = offlineRegionCommissions(r, day, { tracks: rec?.tracks ?? {}, playerEntity, worldMinutes: wm });
      const lines = [`NPC Commissions — ${regName(r)} (${r}) | Day ${day} | Filled ${data.today.filled}/${data.today.max}`];
      for (const c of data.commissions) {
        lines.push(
          `  [${c.slot}] ${c.patronName}: ${c.recipeName} (${c.recipeId}) — ${c.gold} g, +${c.xp} XP, +${c.renown} Renown${c.guildName ? `, +${c.merit} Merit (${c.guildName})` : ''} | held ${c.heldCount}${c.filled ? ' | FILLED' : ''}`,
        );
      }
      return lines.join('\n');
    }
    if (sub === 'overview') {
      const ov = getOfflineMyChaptersOverview(wm, playerEntity, REGION_NAMES);
      const lines = [
        `My Chapters — Season ${ov.season + 1}, Week ${ov.week} | Day ${ov.gameDay} | Total ${ov.totalChapters} | Member ${ov.memberCount} | Chairs ${ov.seatedCount} | Patron ${ov.patronCount} | Pending Stipend: ${ov.pendingStipendGold} g`,
        `  Heraldry: ${ov.heraldrySummary}`,
      ];
      for (const row of ov.rows.slice(0, 12)) {
        const tag = row.isHighMaster ? 'High Master' : row.playerSeat === 'master' ? 'Master' : row.playerSeat === 'officer' ? 'Councillor' : row.patron ? 'Patron' : row.isMember ? 'Member' : 'Tracked';
        lines.push(`  [${tag}] ${row.guildName} (${row.regionName}) | Str ${row.strength} (${row.band}) | Event: ${row.event} | Merit ${row.merit}/${row.meritMax}`);
      }
      return lines.join('\n');
    }
    if (sub === 'give') {
      const kind = String(args[1] || '').toLowerCase();
      const targetArg = String(args[2] ?? '0').toLowerCase();
      const day = offlineGameDay(wm);
      const rec = getActiveProfRecord();
      const pickSlots = (arr) => {
        if (targetArg === 'all') return arr;
        const idx = parseInt(targetArg, 10);
        if (!Number.isInteger(idx) || idx < 0 || idx >= arr.length) return [];
        return [arr[idx]];
      };
      const mkProv = (seed) => {
        let h = (0x811c9dc5 ^ (seed | 0)) >>> 0;
        let out = '';
        for (let i = 0; i < 4; i++) {
          h = Math.imul(h ^ (i + 17), 0x01000193) >>> 0;
          out += h.toString(16).padStart(8, '0').slice(-4);
        }
        return out;
      };
      if (kind === 'writ') {
        const tbl = offlineRegionWritTable(curReg, day, { playerEntity, tracks: rec?.tracks ?? {}, worldMinutes: wm });
        const open = (tbl.writs ?? []).filter((w) => w.state === 'open');
        const chosen = pickSlots(open);
        if (!chosen.length) return 'Usage: chapters give writ <0..N|all> (no matching open writs).';
        const lines = [];
        for (const w of chosen) {
          creditOfflineStore(w.material, w.qty, 'own');
          lines.push(`Added ${w.qty} ${w.material} to Stores for ${w.kind} writ.`);
        }
        return lines.join('\n');
      }
      if (kind === 'craft') {
        const tbl = offlineRegionWritTable(curReg, day, { playerEntity, tracks: rec?.tracks ?? {}, worldMinutes: wm });
        const open = (tbl.crafts?.writs ?? []).filter((w) => w.state === 'open');
        const chosen = pickSlots(open);
        if (!chosen.length) return 'Usage: chapters give craft <0..N|all> (no matching open crafting writs).';
        const lines = [];
        chosen.forEach((cw, idx) => {
          if (cw.kind === 'potion') {
            const pKey = writPotionKey(cw.product);
            for (let i = 0; i < cw.qty; i++) addItem(playerEntity.items, createPotion(pKey));
            lines.push(`Added ${cw.qty}x ${cw.product} potion(s) to inventory.`);
          } else {
            const p = craftProductOf(cw.product);
            const dishRec =
              cw.kind === 'dish' && p?.id
                ? RECIPES.find((r) => r.kind === 'dish' && (r.id === p.id || r.id.startsWith(`${p.id}:`)))
                : null;
            const rid = dishRec?.id ?? cw.product;
            let added = 0;
            for (let i = 0; i < cw.qty; i++) {
              const it = mintPiece({ recipe: rid, quality: 1, seed: day + i }, mkProv(day * 100 + idx * 10 + i));
              if (it) {
                addItem(playerEntity.items, it);
                added++;
              }
            }
            lines.push(added > 0 ? `Added ${added}x ${p?.name ?? rid} (${rid}) to inventory.` : `Could not mint ${rid}.`);
          }
        });
        return lines.join('\n');
      }
      if (kind === 'comm') {
        const data = offlineRegionCommissions(curReg, day, { tracks: rec?.tracks ?? {}, playerEntity, worldMinutes: wm });
        const chosen = pickSlots(data.commissions ?? []);
        if (!chosen.length) return 'Usage: chapters give comm <0..2|all>';
        const lines = [];
        chosen.forEach((cm, idx) => {
          const it = mintPiece({ recipe: cm.recipeId, quality: 1, seed: day + idx }, mkProv(day * 300 + idx));
          if (it) {
            addItem(playerEntity.items, it);
            lines.push(`Added ${cm.recipeName} (${cm.recipeId}) to inventory for ${cm.patronName}.`);
          } else {
            lines.push(`Could not mint ${cm.recipeId}.`);
          }
        });
        return lines.join('\n');
      }
      return 'Usage: chapters give <writ|craft|comm> [slot|all]';
    }
    if (sub === 'history') {
      const n = args[1] != null ? parseInt(args[1], 10) || 15 : 15;
      const hist = getOfflineChapterHistory(n);
      if (!hist.length) return 'No chapter chronicle events recorded yet.';
      return hist.map((e) => `[S${e.season + 1} W${e.week}] ${e.text}`).join('\n');
    }
    return 'Usage: chapters <status|turn|season|set|event|shut|seat|focus|patron|merit|commissions|overview|heraldry|buy|give|duty|history>';
  },
);

registerCommand(
  'starfall',
  'Offline Starfall testing: starfall <status|spawn [heart] [fallen|omen]|clear>',
  'starfall <status | spawn [heart] [fallen|omen] | clear>',
  (args = []) => {
    const ctx = getDebugSceneContext();
    const sub = String(args[0] || 'status').toLowerCase();
    if (sub === 'spawn') {
      if (!ctx?.spawnStarfall) return 'Offline Starfall host is unavailable in this scene.';
      const flags = args.slice(1).map((a) => String(a).toLowerCase());
      const heart = flags.includes('heart');
      const startFallen = flags.includes('fallen') || !flags.includes('omen');
      const rec = ctx.spawnStarfall({ heart, startFallen });
      if (!rec) return 'Could not find a suitable wilderness pixel near you (or scan still warming).';
      return `Spawned ${rec.heart ? 'Heart-Star' : 'Fallen Star'} #${rec.n} (${rec.stage}) near ${rec.near} at (${rec.px}, ${rec.py}).`;
    }
    if (sub === 'clear') {
      if (!ctx?.clearStarfall) return 'Offline Starfall host is unavailable in this scene.';
      ctx.clearStarfall();
      return 'Cleared active offline star.';
    }
    if (sub === 'status') {
      const st = ctx?.starfallStatus?.();
      if (!st) return 'Offline Starfall host is unavailable in this scene.';
      const a = st.active;
      const lines = [
        `<b>Offline Starfall Status:</b>`,
        `Player Lv: ${playerEntity?.level ?? 1} | Stars Held: ${st.starsHeld} | Since Heart-Star: ${st.sinceHeart} | Starwarden: ${st.starwardenEarned ? 'YES' : 'NO'} | Pending QLTF01: ${st.pendingAutoLine ? 'YES' : 'NO'}`,
      ];
      if (!a) lines.push('Active Star: none');
      else {
        lines.push(`Active Star #${a.n} (${a.heart ? 'Heart-Star' : 'Star'}): stage=${a.stage}, near=${a.near} (${a.px},${a.py}), elapsed=${Math.round((a.activeElapsedMs || 0) / 1000)}s`);
        if (a.led) lines.push(`Ledger: phase=${a.led.p}, wave=${a.led.w}, kills=${a.led.kn}/${a.led.wz}, light=${a.led.lt}/100`);
      }
      return lines.join('\n');
    }
    return 'Usage: starfall <status | spawn [heart] [fallen|omen] | clear>';
  },
);
registerCommand('profession', 'Manage offline professions: profession <list|set|addxp>', 'profession <subcommand>', handleProfCommand);

registerCommand(
  'addmats',
  'Add crafting resources to offline Materials Bag: addmats [ore|ingot|herb|leather|wood|all] [count]',
  'addmats [ore|ingot|herb|leather|wood|all] [count]',
  (args = []) => {
    const cat = String(args[0] || 'all').toLowerCase();
    const count = args[1] ? Math.max(1, parseInt(args[1], 10) || 1) : 5;
    const ORES = ['metal:iron', 'metal:copper', 'metal:silver', 'metal:gold', 'ore:moonstone'];
    const INGOTS = ['ingot:iron', 'ingot:steel', 'ingot:silver', 'ingot:moonstone'];
    const HERBS = ['p1:19', 'p1:20', 'p1:17', 'p1:10'];
    const LEATHER = ['hide:rat', 'hide:bat', 'hide:bear', 'leather:cured', 'leather:hardened'];
    const WOOD = ['log:pine', 'log:oak', 'plank:pine', 'plank:oak'];

    let keys = [];
    if (cat === 'ore' || cat === 'ores') keys = ORES;
    else if (cat === 'ingot' || cat === 'ingots') keys = INGOTS;
    else if (cat === 'herb' || cat === 'herbs') keys = HERBS;
    else if (cat === 'leather' || cat === 'hides') keys = LEATHER;
    else if (cat === 'wood' || cat === 'logs' || cat === 'planks') keys = WOOD;
    else if (cat === 'all') keys = [...ORES, ...INGOTS, ...HERBS, ...LEATHER, ...WOOD];
    else keys = [cat];

    if (!Array.isArray(playerEntity.items)) playerEntity.items = [];
    if (!hasBag(playerEntity.items)) {
      const bagItem = mintCondition(
        setItemFields({
          group: 'UselessItems2',
          templateIndex: BAG_TEMPLATE,
          material: 0,
          flags: 0,
          variant: 0,
          message: 0,
          stackCount: 1,
        })
      );
      playerEntity.items.push(bagItem);
    }

    let bagAdded = 0;
    let packAdded = 0;
    for (const k of keys) {
      const res = giveCarried(playerEntity, k, count);
      bagAdded += (res?.bag ?? 0);
      packAdded += (res?.pack ?? 0) + (res?.over ?? 0);
    }
    return `Added ${bagAdded} items to Materials Bag${packAdded ? ` (${packAdded} to pack)` : ''} for: ${keys.join(', ')}.`;
  }
);

registerCommand(
  'bank',
  'Unified Bank and regional accounts inspection: bank <status|deposit|withdraw|clearloans|setloan>',
  'bank <status|deposit <n>|withdraw <n>|clearloans|setloan <n>>',
  (args = []) => {
    const sub = String(args[0] || 'status').toLowerCase();
    const isUnified = isUnifiedBankActive();
    if (!playerEntity.bankAccounts) {
      playerEntity.bankAccounts = [{ regionIndex: 0, accountGold: 0, loanTotal: 0, loanDueDate: 0, hasDefaulted: false }];
    }
    const acc = playerEntity.bankAccounts[0];
    const bankPlayer = {
      gold: () => playerEntity.goldPieces ?? 0,
      deductGold: (n) => { playerEntity.goldPieces = Math.max(0, (playerEntity.goldPieces ?? 0) - n); },
      addGold: (n) => { playerEntity.goldPieces = (playerEntity.goldPieces ?? 0) + n; },
      carriedWeightKg: () => 0,
      maxEncumbranceKg: () => 999999,
    };
    if (sub === 'status') {
      return [
        `<b>Bank Status:</b>`,
        `Mode: ${isUnified ? 'Unified Imperial Bank (All Regions)' : 'Classic Regional Banks'}`,
        `Wallet Gold: ${playerEntity.goldPieces ?? 0}`,
        `Bank Account Balance: ${acc.accountGold ?? 0} gold`,
        `Active Loan: ${acc.loanTotal ?? 0} gold`,
        `Defaulted: ${acc.hasDefaulted ? 'YES' : 'NO'}`,
      ].join('\n');
    }
    if (sub === 'deposit') {
      const amount = parseInt(args[1], 10);
      if (Number.isNaN(amount) || amount <= 0) return 'Usage: bank deposit <amount>';
      depositGold(playerEntity.bankAccounts, 0, amount, bankPlayer, { online: isUnified });
      surfacePlayer?.();
      return `Deposited ${amount} gold. Bank balance: ${acc.accountGold}, Wallet: ${playerEntity.goldPieces}.`;
    }
    if (sub === 'withdraw') {
      const amount = parseInt(args[1], 10);
      if (Number.isNaN(amount) || amount <= 0) return 'Usage: bank withdraw <amount>';
      withdrawGold(playerEntity.bankAccounts, 0, amount, bankPlayer, { online: isUnified });
      surfacePlayer?.();
      return `Withdrew ${amount} gold. Bank balance: ${acc.accountGold}, Wallet: ${playerEntity.goldPieces}.`;
    }
    if (sub === 'clearloans') {
      for (const a of (playerEntity.bankAccounts || [])) {
        if (a) {
          a.loanTotal = 0;
          a.loanDueDate = 0;
          a.hasDefaulted = false;
        }
      }
      return 'All bank loans and default records cleared.';
    }
    if (sub === 'setloan') {
      const amount = parseInt(args[1], 10);
      if (Number.isNaN(amount) || amount <= 0) return 'Usage: bank setloan <amount>';
      acc.loanTotal = amount;
      acc.hasDefaulted = false;
      return `Loan of ${amount} gold recorded on account.`;
    }
    return 'Usage: bank <status | deposit <n> | withdraw <n> | clearloans | setloan <n>>';
  }
);

registerCommand(
  'dumplog',
  'Dump diagnostic session telemetry log to disk: dumplog [reason]',
  'dumplog [reason]',
  (args = []) => {
    const reason = args.join(' ') || 'console-dumplog';
    const payload = dumpSessionLog(reason);
    return `Session diagnostic log dumped (Reason: "${reason}", Errors: ${payload.runtimeIssues?.errorCount ?? 0}, Warnings: ${payload.runtimeIssues?.warningCount ?? 0}).`;
  }
);

registerCommand(
  'dumpcombat',
  'Dump current/last combat encounter telemetry log to disk: dumpcombat [reason]',
  'dumpcombat [reason]',
  (args = []) => {
    const reason = args.join(' ') || 'console-dumpcombat';
    const payload = dumpCombatLog(reason);
    if (!payload) {
      return 'No active combat encounter to dump. Start combat to generate a log.';
    }
    return `Combat encounter log dumped (Encounter: ${payload.encounterId}, Events: ${payload.events?.length ?? 0}, Outcome: ${payload.summary?.outcome ?? 'ongoing'}).`;
  }
);

registerCommand(
  'dumpspawns',
  'Dump recent spawner and encounter generation logs to disk: dumpspawns [reason]',
  'dumpspawns [reason]',
  (args = []) => {
    const reason = args.join(' ') || 'console-dumpspawns';
    const payload = dumpEncounterLog(reason);
    return `Spawner & encounter log dumped (Reason: "${reason}", Spawns Recorded: ${payload.recentSpawnsCount ?? 0}).`;
  }
);

registerCommand(
  'dumpall',
  'Dump all diagnostics (session, combat, encounters, living, timeline) to disk: dumpall [reason]',
  'dumpall [reason]',
  (args = []) => {
    const reason = args.join(' ') || 'console-dumpall';
    const res = dumpAllDiagnostics(reason);
    return `All diagnostics dumped to disk (Reason: "${reason}", Anomalies: ${res.summary?.totalAnomalies ?? 0}).`;
  }
);

registerCommand(
  'city247',
  'Toggle 24/7 city infrastructure (shops, gates, banks, guilds open 24/7): city247 [on|off|toggle]',
  'city247 [on|off|toggle]',
  (args = []) => {
    const raw = args[0] ? String(args[0]).toLowerCase() : 'toggle';
    let next;
    if (raw === 'on' || raw === 'true' || raw === '1') next = true;
    else if (raw === 'off' || raw === 'false' || raw === '0') next = false;
    else next = !getPref('city247');
    setPref('city247', next);
    return `24/7 City Infrastructure: ${next ? 'ON (all shops, guilds, gates open 24/7)' : 'OFF (classic opening hours apply)'}`;
  }
);

const defaultRegion = () => _sceneContext?.getRegionIndex?.() ?? (playerEntity.currentRegionIndex ?? 17);

function handleBountyCommand(args = []) {
  const sub = String(args[0] || 'get').toLowerCase();
  const curReg = defaultRegion();
  const reg = args[2] ? parseInt(args[2], 10) : (args[1] && sub === 'get' ? parseInt(args[1], 10) : curReg);
  const regName = REGION_NAMES[reg] ?? `Region ${reg}`;
  playerEntity.regionalBounties = playerEntity.regionalBounties || {};
  const currentBounty = playerEntity.regionalBounties[reg] ?? 0;

  if (sub === 'get') {
    const isWanted = (playerEntity.crimeCommitted > 0) || currentBounty > 0;
    return `Wanted Bounty in ${regName} (Region ${reg}): ${currentBounty} gold [${isWanted ? 'WANTED / GUARDS PURSUE' : 'NO ACTIVE BOUNTY'}]`;
  }
  if (sub === 'set') {
    const val = parseInt(args[1], 10);
    if (Number.isNaN(val) || val < 0) return 'Usage: bounty set <goldAmount> [region]';
    playerEntity.regionalBounties[reg] = val;
    if (val > 0) {
      setCrimeCommitted(playerEntity, CRIMES.Assault);
      if (legalRepOf(playerEntity, reg) > -25) {
        changeLegalRep(playerEntity, reg, -30);
      }
      _sceneContext?.triggerCrimeResponse?.();
    } else {
      setCrimeCommitted(playerEntity, 0);
    }
    return `Wanted Bounty of ${val} gold placed on player in ${regName} (Region ${reg}). ${val > 0 ? 'Guards are on alert and pursuing!' : 'Bounty cleared.'}`;
  }
  if (sub === 'clear') {
    playerEntity.regionalBounties[reg] = 0;
    setCrimeCommitted(playerEntity, 0);
    if (legalRepOf(playerEntity, reg) < 0) {
      changeLegalRep(playerEntity, reg, -legalRepOf(playerEntity, reg) + 10);
    }
    return `Bounty cleared in ${regName} (Region ${reg}). Guards stand down.`;
  }
  return 'Usage: bounty <get [region] | set <goldAmount> [region] | clear [region]>';
}

function handleLegalRepCommand(args = []) {
  const sub = String(args[0] || 'get').toLowerCase();
  const curReg = defaultRegion();
  const reg = args[2] ? parseInt(args[2], 10) : (args[1] && sub === 'get' ? parseInt(args[1], 10) : curReg);
  const regName = REGION_NAMES[reg] ?? `Region ${reg}`;
  const curRep = legalRepOf(playerEntity, reg);

  if (sub === 'get') {
    const status = curRep < -20 ? 'CRIMINAL' : curRep < 0 ? 'SUSPECT' : curRep > 20 ? 'REVERED' : 'RESPECTABLE';
    return `Legal Reputation in ${regName} (Region ${reg}): ${curRep} [${status}]`;
  }
  if (sub === 'set') {
    const val = parseInt(args[1], 10);
    if (Number.isNaN(val)) return 'Usage: legalrep set <repValue> [region]';
    const clamped = Math.max(-100, Math.min(100, val));
    const delta = clamped - curRep;
    changeLegalRep(playerEntity, reg, delta);
    return `Legal Reputation in ${regName} (Region ${reg}) set to ${clamped}.`;
  }
  if (sub === 'clear') {
    if (curRep < 0) {
      changeLegalRep(playerEntity, reg, -curRep);
    }
    return `Legal Reputation cleared in ${regName} (Region ${reg}). Current reputation: ${legalRepOf(playerEntity, reg)}.`;
  }
  return 'Usage: legalrep <get [region] | set <repValue> [region] | clear [region]>';
}
registerCommand('bounty', 'Check or place criminal bounty / wanted status on player: bounty <get|set|clear>', 'bounty <get [reg]|set <gold> [reg]|clear [reg]>', handleBountyCommand);
registerCommand('legalrep', 'Check or set regional legal standing (-100..100): legalrep <get|set|clear>', 'legalrep <get [reg]|set <val> [reg]|clear [reg]>', handleLegalRepCommand);

let _mockFamily = null;
registerCommand(
  'dynasty',
  'Project Legacy Dynasty family model testing: dynasty <status|addchild|retire|addrenown|setmodel>',
  'dynasty <status|addchild [gender] [race]|retire|addrenown <n>|setmodel <dynasty|enduring|bloodline>>',
  (args = []) => {
    const sub = String(args[0] || 'status').toLowerCase();
    const ctx = getDebugSceneContext();
    const realFam = ctx?.getActiveFamily?.();
    const fam = realFam || _mockFamily || (_mockFamily = foundFamily(playerEntity, { id: 'dyn-test-1', seat: { region: 'Daggerfall', loc: 'Daggerfall', mapId: 5000 }, model: 'dynasty' }));
    if (sub === 'setmodel') {
      const targetModel = String(args[1] || 'dynasty').toLowerCase();
      if (!['dynasty', 'enduring', 'bloodline'].includes(targetModel)) {
        return 'Usage: dynasty setmodel <dynasty|enduring|bloodline>';
      }
      fam.model = targetModel;
      if (playerEntity) playerEntity.legacyChoice = targetModel;
      return `Family model updated to: ${targetModel.toUpperCase()}`;
    }
    if (sub === 'status') {
      const cur = currentOf(fam);
      const living = fam.people?.filter((p) => !p.died)?.length ?? 1;
      const succ = successors(fam);
      return [
        `<b>Project Legacy Family Status:</b>`,
        `Family Head: ${cur ? fullNameOf(cur.given, cur.surname) : (playerEntity.name ?? 'Hero')}`,
        `Family Model: ${(fam.model ?? 'dynasty').toUpperCase()}`,
        `Living Members: ${living}`,
        `Available Heirs: ${succ.length}`,
        `Dynasty Renown: ${fam.renown ?? 0}`,
      ].join('\n');
    }
    if (sub === 'addchild') {
      const cur = currentOf(fam);
      const childRes = addChild(fam, cur?.id ?? 1);
      const childName = childRes.person ? fullNameOf(childRes.person.given, childRes.person.surname) : 'Child';
      return `Added child to dynasty: ${childName} (ID: ${childRes.person?.id}).`;
    }
    if (sub === 'retire') {
      const cur = currentOf(fam);
      recordDeath(fam, cur?.id ?? 1, { cause: 'peaceful retirement' });
      const succ = successors(fam);
      if (succ.length > 0) {
        fam.currentId = succ[0].id;
        const heirName = succ[0] ? fullNameOf(succ[0].given, succ[0].surname) : 'Heir';
        return `Current head retired. Succession passed to heir: ${heirName}.`;
      }
      return 'Current head retired. No direct heirs available; line continues as dynasty.';
    }
    if (sub === 'addrenown') {
      const amount = parseInt(args[1], 10);
      if (Number.isNaN(amount)) return 'Usage: dynasty addrenown <amount>';
      fam.renown = (fam.renown ?? 0) + amount;
      return `Added ${amount} renown to dynasty. Total: ${fam.renown}.`;
    }
    return 'Usage: dynasty <status | addchild | retire | addrenown <n> | setmodel <dynasty|enduring|bloodline>>';
  }
);

registerCommand(
  'crisis',
  'Trigger or inspect Living Tamriel & vanilla regional conditions: crisis <start|stop|status|tp|tick>',
  'crisis <start <war|plague|famine|civil_strife|FlagName> [region] | stop [type|FlagName] [region] | status [region] | tp [type] | tick>',
  async (args = []) => {
    if (Array.isArray(playerEntity?.regionConditions)) {
      bindLivingRegionConditions(playerEntity.regionConditions, playerEntity.factionRep ?? null);
    }
    const sub = String(args[0] || 'status').toLowerCase();
    const defReg = defaultRegion();
    const reg = args[2] ? parseInt(args[2], 10) : (args[1] && !Number.isNaN(parseInt(args[1], 10)) ? parseInt(args[1], 10) : defReg);
    if (sub === 'tp' || sub === 'goto' || sub === 'jump') {
      const filterArgs = args.length > 1 ? args.slice(1) : null;
      const ctx = getDebugSceneContext();
      if (!ctx?.tele2crisis) return 'Crisis teleport is only available in world mode.';
      return await ctx.tele2crisis(filterArgs);
    }
    if (sub === 'tick' || sub === 'sim') {
      if (!playerEntity?.factionRep || !playerEntity?.regionConditions) {
        return 'Player factionRep or regionConditions not initialized.';
      }
      regionPowerUpdate(playerEntity.factionRep, {
        rumorMill: playerEntity.rumorMill ?? null,
        updateConditions: true,
        regionConditions: playerEntity.regionConditions,
      });
      bindLivingRegionConditions(playerEntity.regionConditions, playerEntity.factionRep);
      const st = getRegionState(defReg);
      const activeFlags = getActiveRegionFlags(defReg, playerEntity.regionConditions);
      const flagSummary = activeFlags.length
        ? activeFlags.map((f) => `${f.flagName}(${f.value})`).join(', ')
        : 'None';
      return `Executed 38-day vanilla regionPowerUpdate + conditions step across all 71 regions. Current Region ${defReg} (${st.regionName}): ${st.crisis} [${st.phase}] | Flags: ${flagSummary}`;
    }
    if (sub === 'status') {
      if (playerEntity?.regionConditions) {
        bindLivingRegionConditions(playerEntity.regionConditions, playerEntity.factionRep ?? null);
      }
      const st = getRegionState(reg);
      const active = getActiveCrises(reg);
      const activeFlags = getActiveRegionFlags(reg, playerEntity?.regionConditions);
      const tensionStr = `Tension: ${Math.round(st.tension ?? 0)}/100`;

      if (active.length === 0 && activeFlags.length === 0) {
        return `Region ${reg} (${st.regionName}): At Peace. | ${tensionStr}`;
      }
      const lines = [`<b>Region ${reg} (${st.regionName}) Active Crises & Vanilla Conditions [${tensionStr}]:</b>`];
      for (const c of active) {
        lines.push(`- Macro Crisis: ${c.type} (Phase: ${c.phase}, Counter/Days: ${c.phaseDaysRemaining})`);
      }
      for (const f of activeFlags) {
        lines.push(`- Vanilla Flag [${f.flagId}] ${f.flagName} (Endurance counter: ${f.value})`);
      }
      return lines.join('\n');
    }
    if (sub === 'start') {
      const rawType = String(args[1] || 'war');
      const type = rawType.toLowerCase();
      const regionIndex = args[2] ? parseInt(args[2], 10) : defReg;
      const matchFlagEntry = Object.entries(REGION_FLAGS).find(([k, id]) => id <= 25 && k.toLowerCase() === type);
      if (matchFlagEntry && playerEntity?.regionConditions?.[regionIndex]) {
        const [flagName, flagId] = matchFlagEntry;
        const cond = playerEntity.regionConditions[regionIndex];
        turnOnConditionFlag(playerEntity.regionConditions, regionIndex, flagId);
        if (cond.values && (!cond.values[flagId] || cond.values[flagId] <= 0)) {
          cond.values[flagId] = 3;
        }
        if (flagId === REGION_FLAGS.WarOngoing || flagId === REGION_FLAGS.WarBeginning) {
          resetMundaneWarProgress(playerEntity, regionIndex);
        }
        const st = getRegionState(regionIndex);
        return `Activated vanilla flag ${flagName} (counter: ${cond.values?.[flagId] ?? 3}) in Region ${regionIndex} (${st.regionName}) -> Macro: ${st.crisis} (${st.phase}).`;
      }
      const validTypes = {
        'war': CRISIS_TYPE.WAR,
        'plague': CRISIS_TYPE.PLAGUE,
        'famine': CRISIS_TYPE.FAMINE,
        'strife': CRISIS_TYPE.CIVIL_STRIFE,
        'civil_strife': CRISIS_TYPE.CIVIL_STRIFE,
      };
      const crisisType = validTypes[type];
      if (!crisisType) {
        return `Unknown crisis or flag "${args[1]}". Valid macro types: war, plague, famine, civil_strife, or any REGION_FLAGS name (e.g. WitchBurnings, BadHarvest, MadWizardNearby, TGMInJail).`;
      }
      setRegionCrisis(regionIndex, crisisType, CRISIS_PHASE.START);
      if (crisisType === CRISIS_TYPE.WAR) {
        resetMundaneWarProgress(playerEntity, regionIndex);
      }
      const st = getRegionState(regionIndex);
      return `Started ${crisisType} crisis in Region ${regionIndex} (${st.regionName}) (Phase: ${CRISIS_PHASE.START}).`;
    }
    if (sub === 'stop') {
      const raw = args[1]?.toLowerCase();
      const regionIndex = args[2] ? parseInt(args[2], 10) : defReg;
      const matchFlagEntry = raw
        ? Object.entries(REGION_FLAGS).find(([k, id]) => id <= 25 && k.toLowerCase() === raw)
        : null;
      if (matchFlagEntry && playerEntity?.regionConditions?.[regionIndex]) {
        const [flagName, flagId] = matchFlagEntry;
        turnOffConditionFlag(playerEntity.regionConditions, regionIndex, flagId);
        const st = getRegionState(regionIndex);
        return `Cleared vanilla flag ${flagName} in Region ${regionIndex} (${st.regionName}).`;
      }
      const validTypes = {
        'war': CRISIS_TYPE.WAR,
        'plague': CRISIS_TYPE.PLAGUE,
        'famine': CRISIS_TYPE.FAMINE,
        'strife': CRISIS_TYPE.CIVIL_STRIFE,
        'civil_strife': CRISIS_TYPE.CIVIL_STRIFE,
      };
      if (validTypes[raw]) {
        setRegionCrisis(regionIndex, validTypes[raw], CRISIS_PHASE.NONE);
        const st = getRegionState(regionIndex);
        return `Stopped ${validTypes[raw]} crisis in Region ${regionIndex} (${st.regionName}).`;
      }
      const stopReg = args[1] && !Number.isNaN(parseInt(args[1], 10)) ? parseInt(args[1], 10) : defReg;
      setRegionCrisis(stopReg, CRISIS_TYPE.PEACE, CRISIS_PHASE.NONE);
      const st = getRegionState(stopReg);
      return `Stopped all crises in Region ${stopReg} (${st.regionName}). Peace restored.`;
    }
    return 'Usage: crisis <start <war|plague|famine|civil_strife|FlagName> [region] | stop [type|FlagName] [region] | status [region] | tp [type] [region|province|beyond] | tick>';
  }
);

registerCommand(
  'telecrisis',
  'Teleport to a random settlement with an active regional crisis: telecrisis [type] [region|province|beyond]',
  'telecrisis [type] [region|province|beyond]',
  async (args = []) => {
    const ctx = getDebugSceneContext();
    if (!ctx?.tele2crisis) return 'Crisis teleport is only available in world mode.';
    return await ctx.tele2crisis(args.length ? args : null);
  }
);

registerCommand(
  'living',
  'Living Tamriel simulation controls: living adv <tick <days> | kill_in_dungeon [region] | setlevel <name|id> <level> | settrait <name|id> <trait> | quote [name|id] [days] | companion [status|dismiss] | list [region] | stats [region]>',
  'living adv <tick <days> | kill_in_dungeon [region] | setlevel <name|id> <level> | settrait <name|id> <trait> | quote [name|id] [days] | companion [status|dismiss] | list [region] | stats [region]>',
  (args = []) => {
    const scope = String(args[0] || '').toLowerCase();
    if (scope === 'adv' || scope === 'adventurer') {
      const sub = String(args[1] || '').toLowerCase();
      if (sub === 'tick') {
        const days = Math.max(1, Math.min(365, parseInt(args[2], 10) || 1));
        for (let d = 0; d < days; d++) {
          tickAdventurerSimulation({ playerEntity, rng: Math.random });
        }
        return `[Living Tamriel] Simulated ${days} day(s) of adventurer ecosystem activity.`;
      }
      if (sub === 'kill_in_dungeon') {
        const regIdx = args[2] != null ? parseInt(args[2], 10) : (playerEntity?.currentRegionIndex ?? null);
        const res = killAdventurerInDungeon(Number.isFinite(regIdx) ? regIdx : null);
        if (!res) return 'No active delving adventurer found to kill.';
        return `[Living Tamriel] Adventurer ${res.adventurer.name} (${res.adventurer.className}, Lv.${res.adventurer.level}) fell in ${res.dungeonName} (${res.dungeonId})! Fallen remains recorded in boss chest.`;
      }
      if (sub === 'setlevel') {
        const idOrName = args[2];
        const newLvl = parseInt(args[3], 10);
        if (!idOrName || !Number.isFinite(newLvl)) return 'Usage: living adv setlevel <name|id> <level (1..45)>';
        const adv = setAdventurerLevel(idOrName, newLvl);
        if (!adv) return `Adventurer "${idOrName}" not found.`;
        return `[Living Tamriel] Updated ${adv.name} to Level ${adv.level} (Gear Tier ${adv.gearTier}).`;
      }
      if (sub === 'settrait') {
        const idOrName = args[2];
        const newTrait = args[3];
        if (!idOrName || !newTrait) return `Usage: living adv settrait <name|id> <${ADVENTURER_TRAITS.join('|')}>`;
        const adv = setAdventurerTrait(idOrName, newTrait);
        if (!adv) return `Adventurer "${idOrName}" not found or invalid trait.`;
        return `[Living Tamriel] Updated ${adv.name} trait to ${adv.trait}.`;
      }
      if (sub === 'quote') {
        const query = args[2];
        const daysArg = parseInt(args[3], 10);
        const days = Number.isFinite(daysArg) ? Math.max(1, Math.min(14, daysArg)) : 1;
        const reg = getAdventurerSimRegistry();
        const pool = reg?.pool || [];
        const regIdx = playerEntity?.currentRegionIndex ?? 0;
        let adv = null;
        if (query == null) {
          adv = getActiveAdventurerCompanion(worldMinutes()) || pool.find((a) => a.currentRegion === regIdx && a.status !== ADVENTURER_STATUS.DEAD) || pool[0];
        } else if (Number.isFinite(Number(query))) {
          const num = Number(query);
          adv = pool.find((a) => a.id === num) || pool[num];
        } else {
          adv = pool.find((a) => (a.name || '').toLowerCase().includes(String(query).toLowerCase()));
        }
        if (!adv) return 'No matching adventurer found for quote.';
        const q = calculateAdventurerHireQuote(adv, playerEntity, {
          days,
          regionIndex: regIdx,
          nowMinutes: worldMinutes(),
        });
        const repBit = q.repBuyMult !== 1 ? `, RepRate=x${q.repBuyMult.toFixed(2)}` : '';
        const disgBit = q.disguised ? ', Disguised=YES' : '';
        return `[Living Tamriel] Hire Quote: ${adv.name} (Lv.${q.advLevel} ${adv.className}, Trait: ${adv.trait}, Q${q.quality}) -> Base ${q.baseDaily}g/d, Quoted ${q.dailyCost}g/d, ${q.days}d Total ${q.totalCost}g (${q.discountPct}% off, Merc=${q.mercantile}, Pers=${q.personality}, EffPers=${q.effectivePersonality}, Taint=${q.tradeTaint}${disgBit}${repBit}, Festival=${q.isMerchantsFestival}, War=x${q.warFactor.toFixed(2)}).`;
      }
      if (sub === 'companion') {
        const subAct = String(args[2] || 'status').toLowerCase();
        const nowMin = worldMinutes();
        const comp = getActiveAdventurerCompanion(nowMin);
        if (subAct === 'dismiss') {
          if (!comp) return 'No active adventurer companion to dismiss.';
          dismissAdventurerCompanion();
          return `[Living Tamriel] Dismissed companion ${comp.displayName || comp.name} (no refund).`;
        }
        if (!comp) return 'No active adventurer companion.';
        const remMin = getCompanionRemainingMinutes(comp, nowMin);
        const remHours = Math.max(0, Math.ceil(remMin / 60));
        const q = calculateAdventurerHireQuote(comp, playerEntity, {
          days: 1,
          regionIndex: playerEntity?.currentRegionIndex ?? 0,
          nowMinutes: nowMin,
        });
        return `[Living Tamriel] Active Companion: ${comp.displayName || comp.name} (${comp.className}, Lv.${comp.level}, T${comp.gearTier}, Trait: ${comp.trait}) | ${remHours}h remaining | Rate: ${q.dailyCost}g/day`;
      }
      if (sub === 'list') {
        ensureAdventurerPool();
        const reg = getAdventurerSimRegistry();
        const pool = reg?.pool || [];
        const parsedReg = args[2] != null ? parseInt(args[2], 10) : NaN;
        const regIdx = Number.isInteger(parsedReg) ? parsedReg : (playerEntity?.currentRegionIndex ?? 0);
        const filtered = pool
          .filter((a) => a.currentRegion === regIdx && a.status !== ADVENTURER_STATUS.DEAD)
          .sort((a, b) => (b.level || 1) - (a.level || 1));
        const eliteCount = filtered.filter((a) => (a.level || 1) >= 25).length;
        const lines = [`Adventurers in Region ${regIdx} (${REGION_NAMES[regIdx] || 'Unknown'}): ${filtered.length} (Lv25+ elites: ${eliteCount})`];
        for (const a of filtered) {
          lines.push(` - [ID ${a.id}] ${a.name} (${a.className}, Lv.${a.level}, T${a.gearTier}) [${a.trait}] Status: ${a.status}${a.targetLocationName ? ` -> ${a.targetLocationName}` : ''}`);
        }
        return lines.join('\n');
      }
      if (sub === 'stats') {
        const parsedReg = args[2] != null ? parseInt(args[2], 10) : NaN;
        const regIdx = Number.isInteger(parsedReg) ? parsedReg : (playerEntity?.currentRegionIndex ?? 0);
        const st = getAdventurerEcosystemStats(regIdx);
        return [
          `[Living Tamriel Ecosystem Stats — Day ${st.simDay}]`,
          `Pool: ${st.totalAlive} alive (${st.poolPerRegion}/region) | Max Lvl: ${st.maxLevel} | Retired Legends: ${st.retiredCount}`,
          `Global Elites (Lv25+): ${st.globalElites25} (${st.avgElitesPerRegion}/region across ${st.regionsWithElites}/71 regions) | Lv35+: ${st.globalLegends35} | Lv45: ${st.globalCap45}`,
          `Cooldowns: ${st.cooldownCount} (${st.cooldownPct}%) | Fallen Remains: ${st.remainsCount}`,
          `Region ${regIdx}: ${st.regionAlive} alive | Lv25+ elites: ${st.regionElites25} | Lv35+: ${st.regionLegends35} | Max Lvl: ${st.regionMaxLevel} | Cooldowns: ${st.regionCooldowns} | Remains: ${st.regionRemains}`,
        ].join('\n');
      }
      return 'Usage: living adv <tick <days> | kill_in_dungeon [region] | setlevel <name|id> <level> | settrait <name|id> <trait> | quote [name|id] [days] | companion [status|dismiss] | list [region] | stats [region]>';
    }
    return 'Usage: living adv <tick <days> | kill_in_dungeon [region] | setlevel <name|id> <level> | settrait <name|id> <trait> | quote [name|id] [days] | companion [status|dismiss] | list [region] | stats [region]>';
  }
);

registerCommand(
  'rcf',
  'Reputation Consequences Framework: rcf <status|tier <0..3>|set_sgroup <group> <n>|set_faction <id|alias> <n>|give_stolen [item]|test_rumor|test_contraband>',
  'rcf <status | tier [0..3|off|light|mid|high] | set_sgroup [0..10|name] [n] | set_faction [id|db|thieves|knights|mages|temple|arkay|julianos|kynareth|mara|stendarr|dibella|zenithar|akatosh] [n] | give_stolen [item] | test_rumor | test_contraband>',
  (args = []) => {
    const sub = String(args[0] || 'status').toLowerCase();
    if (sub === 'status') {
      const tier = Number(LivingTamrielConfig.reputationConsequences);
      const tierName = tier === 0 ? 'OFF (0)' : tier === 1 ? 'LIGHT (1)' : tier === 2 ? 'MID (2)' : 'HIGH (3)';
      const pMod = getReputationPriceModifier(playerEntity);
      const reg = playerEntity?.currentRegionIndex ?? 0;
      const courtBias = getCourtReputationBias(playerEntity, reg);
      const nemesisPool = evaluateFactionNemesisPool(playerEntity);
      const nemesisSummary = nemesisPool.length
        ? nemesisPool.map((n) => `${n.factionName} [${n.archetype}] (rep ${n.rep})`).join('; ')
        : 'None';
      const lines = [
        `<b>[Reputation Consequences Framework]</b>`,
        `- Current Tier: ${tierName}`,
        `- Trade Modifiers: Buy x${pMod.buyMult.toFixed(3)}, Sell x${pMod.sellMult.toFixed(3)}, Fence +${(pMod.fenceBonus * 100).toFixed(1)}%`,
        `- Court Bias (Region ${reg}): ${courtBias > 0 ? '+' : ''}${courtBias}%`,
        `- Active Faction Nemeses (${nemesisPool.length}): ${nemesisSummary}`,
        `- Social Groups:`,
        `  * Commoners (0): ${getSocialRep(playerEntity, SOCIAL_GROUPS.Commoners)}`,
        `  * Merchants (1): ${getSocialRep(playerEntity, SOCIAL_GROUPS.Merchants)}`,
        `  * Scholars (2): ${getSocialRep(playerEntity, SOCIAL_GROUPS.Scholars)}`,
        `  * Nobility (3): ${getSocialRep(playerEntity, SOCIAL_GROUPS.Nobility)}`,
        `  * Underworld (4): ${getSocialRep(playerEntity, SOCIAL_GROUPS.Underworld)}`,
        `  * Supernatural (6): ${getSocialRep(playerEntity, SOCIAL_GROUPS.SupernaturalBeings)}`,
        `- Major Factions:`,
        `  * Dark Brotherhood (108): ${getFactionStanding(playerEntity, 108)}`,
        `  * Thieves Guild (42): ${getFactionStanding(playerEntity, 42)}`,
        `  * Knightly Order (844): ${getFactionStanding(playerEntity, 844)}`,
        `  * Mages Guild (40): ${getFactionStanding(playerEntity, 40)}`,
        `  * Fighters Guild (107): ${getFactionStanding(playerEntity, 107)}`,
        `  * Generic Temple (450): ${getFactionStanding(playerEntity, 450)}`,
      ];
      return lines.join('\n');
    }
    if (sub === 'tier') {
      const val = String(args[1] || '').toLowerCase();
      let targetTier = PRESENCE.HIGH;
      if (val === '0' || val === 'off') targetTier = PRESENCE.OFF;
      else if (val === '1' || val === 'light') targetTier = PRESENCE.LIGHT;
      else if (val === '2' || val === 'mid') targetTier = PRESENCE.MID;
      else if (val === '3' || val === 'high') targetTier = PRESENCE.HIGH;
      LivingTamrielConfig.reputationConsequences = targetTier;
      return `[RCF] Reputation consequences presence tier set to ${targetTier}.`;
    }
    if (sub === 'set_sgroup') {
      const rawGroup = String(args[1] || '0').toLowerCase();
      const val = parseInt(args[2], 10);
      if (!Number.isFinite(val)) return 'Usage: rcf set_sgroup <0..10 | name> <value>';
      let idx = parseInt(rawGroup, 10);
      if (!Number.isFinite(idx)) {
        if (rawGroup.startsWith('com')) idx = SOCIAL_GROUPS.Commoners;
        else if (rawGroup.startsWith('mer')) idx = SOCIAL_GROUPS.Merchants;
        else if (rawGroup.startsWith('sch')) idx = SOCIAL_GROUPS.Scholars;
        else if (rawGroup.startsWith('nob')) idx = SOCIAL_GROUPS.Nobility;
        else if (rawGroup.startsWith('und')) idx = SOCIAL_GROUPS.Underworld;
        else if (rawGroup.startsWith('sup')) idx = SOCIAL_GROUPS.SupernaturalBeings;
        else return 'Unknown social group name.';
      }
      if (!Array.isArray(playerEntity.sGroupReputations)) {
        playerEntity.sGroupReputations = new Array(11).fill(0);
      }
      playerEntity.sGroupReputations[idx] = Math.max(-100, Math.min(100, val));
      clearRegionalCheckpointPass();
      return `[RCF] Social group ${idx} reputation set to ${playerEntity.sGroupReputations[idx]}.`;
    }
    if (sub === 'set_faction') {
      const FACTION_ALIASES = {
        db: 108,
        thieves: 42,
        tg: 42,
        knights: 844,
        ko: 844,
        mages: 40,
        mg: 40,
        fighters: 107,
        fg: 107,
        temple: 450,
        arkay: 21,
        julianos: 22,
        kynareth: 24,
        mara: 26,
        stendarr: 29,
        dibella: 98,
        zenithar: 36,
        akatosh: 33,
      };
      const rawFaction = String(args[1] || '').toLowerCase();
      const fid = Number.isFinite(parseInt(rawFaction, 10)) ? parseInt(rawFaction, 10) : FACTION_ALIASES[rawFaction];
      const val = parseInt(args[2], 10);
      if (!Number.isFinite(fid) || !Number.isFinite(val)) {
        return 'Usage: rcf set_faction <faction_id | db|thieves|tg|knights|ko|mages|mg|temple|arkay|julianos|kynareth|mara|stendarr|dibella|zenithar|akatosh> <value>';
      }
      if (playerEntity?.factionRep) {
        const cur = getFactionStanding(playerEntity, fid);
        const clamped = Math.max(-100, Math.min(100, val));
        changeReputation(playerEntity.factionRep, fid, clamped - cur, false);
        clearRegionalCheckpointPass();
        return `[RCF] Set reputation with faction ${fid} to ${getFactionStanding(playerEntity, fid)} (target ${clamped}).`;
      }
      return 'Player factionRep store is not initialized.';
    }
    if (sub === 'give_stolen') {
      const query = args.slice(1).join(' ').trim() || 'dagger';
      const match = findItemTemplate(query);
      if (!match) return `[RCF] Item template "${query}" not found.`;
      const t = match.template;
      const group = TEMPLATE_TO_GROUP.get(match.index) ?? getModCustomItemMeta(match.index)?.group ?? customItemGroupOf(match.index);
      let item;
      if (match.index === HAND_WRAPS_TEMPLATE) {
        item = createHandWraps();
      } else if (group === 'Weapons') {
        item = weaponOfMaterial(match.index, 0);
      } else if (group === 'Armor') {
        item = armorOfMaterial(match.index, ARMOR_MATERIAL.Iron);
      } else {
        item = mintCondition(setItemFields({
          group: group ?? 'MiscItems',
          templateIndex: match.index,
          currentCondition: t.hitPoints ?? 100,
          maxCondition: t.hitPoints ?? 100,
        }));
      }
      markStolen([item]);
      if (!playerEntity.items) playerEntity.items = [];
      addItem(playerEntity.items, item);
      surfacePlayer?.();
      const insp = inspectPlayerContraband(playerEntity);
      return `[RCF] Added stolen ${t.name} (Template ${match.index}) to pack. Total stolen items: ${insp.stolenCount}.`;
    }
    if (sub === 'test_rumor') {
      const reg = playerEntity?.currentRegionIndex ?? 0;
      const pool = getReputationRumors(playerEntity, reg);
      if (!pool.length) {
        return '[RCF Rumor]: No extreme reputation threshold reached for an emergent rumor.';
      }
      return `[RCF Rumor Pool (${pool.length})]:\n` + pool.map((r, i) => `  ${i + 1}. "${r}"`).join('\n');
    }
    if (sub === 'test_contraband') {
      const insp = inspectPlayerContraband(playerEntity);
      return `[RCF Contraband]: Stolen items in pack: ${insp.stolenCount}, Confiscation penalty: ${insp.fineGold} gold.`;
    }
    return 'Usage: rcf <status | tier [0..3|off|light|mid|high] | set_sgroup [0..10|name] [n] | set_faction [id|alias] [n] | give_stolen [item] | test_rumor | test_contraband>';
  }
);

registerCommand(
  'necro',
  'Necromancy testing suite: necro <status|lich|ancient_lich|taint|spawn|minions|ambush>',
  'necro <status | lich [on|off] | ancient_lich [on|off] | taint [add <n>|set <n>] | spawn corpse | minions [list|clear|raise <type>] | ambush>',
  (args = []) => {
    const sub = String(args[0] || 'status').toLowerCase();
    if (sub === 'status') {
      const lich = isLich(playerEntity);
      const ancientLich = isAncientLich(playerEntity);
      const disguised = isPlayerDisguised(playerEntity);
      const taint = getPlayerTaint(playerEntity);
      const tradeTaint = getEffectiveTradeTaint(playerEntity);
      const tier = getTaintTier(playerEntity);
      const used = usedUndeadPoints();
      const max = calculateUndeadCapacity(playerEntity);
      const minions = allSpawnedMinions();
      const controlledCount = minions.filter((m) => m.controlled).length;
      const raisedCount = minions.filter((m) => !m.controlled).length;
      const lichStatus = ancientLich ? 'ACTIVE (Ancient Lich)' : lich ? 'ACTIVE (Immortal Undead)' : 'Inactive (Mortal)';
      return [
        `<b>Necromancy Occult Status:</b>`,
        `- Lichdom: ${lichStatus}`,
        `- Mortal Disguise: ${disguised ? 'ACTIVE (Lich hidden, Trade Taint = 0)' : 'Inactive'}`,
        `- Soul Taint: ${taint}/100 (${tier.toUpperCase()}) | Effective Trade Taint: ${tradeTaint}/100`,
        `- Undead Command Capacity: ${used}/${max} points`,
        `- Active Minions: ${minions.length} (Summoned: ${raisedCount}, Controlled via spell: ${controlledCount})`,
      ].join('\n');
    }
    if (sub === 'disguise') {
      const mode = String(args[1] || 'toggle').toLowerCase();
      playerEntity.activeEffects = Array.isArray(playerEntity.activeEffects) ? playerEntity.activeEffects : [];
      const existing = playerEntity.activeEffects.find((a) => a && !a.ended && a.kind === 'disguise');
      if (mode === 'off' || (mode === 'toggle' && existing)) {
        for (const a of playerEntity.activeEffects) {
          if (a && a.kind === 'disguise') a.ended = true;
        }
        playerEntity.activeEffects = playerEntity.activeEffects.filter((a) => a && !a.ended);
        playerEntity.isDisguised = false;
        lichdomMagicRound(playerEntity);
        surfacePlayer?.();
        return 'Mortal Disguise removed. Your true undead aura and Necro Taint are exposed.';
      }
      const rounds = Number.isFinite(Number(args[1])) ? Math.max(1, Number(args[1])) : 30;
      if (existing) {
        existing.roundsRemaining = rounds;
      } else {
        playerEntity.activeEffects.push({
          kind: 'disguise',
          key: '54,255',
          bundleName: 'Mortal Disguise',
          bundleSpellIndex: -54,
          bundleIcon: 13,
          bundleSelfCast: true,
          roundsRemaining: rounds,
          ended: false,
        });
      }
      lichdomMagicRound(playerEntity);
      surfacePlayer?.();
      return `Mortal Disguise active for ${rounds} rounds! Guards ignore Lichdom (unless minions walk openly) and Trade Taint is 0.`;
    }
    if (sub === 'lose_control' || sub === 'release_control' || sub === 'release_controlled') {
      const released = releaseAllControlledUndead();
      const remainingSummons = allSpawnedMinions().filter((m) => !m.controlled);
      if (released.length === 0) {
        return `No undead under Control Undead effect to release. (Corpse-raised summons untouched: ${remainingSummons.length}).`;
      }
      return `Lost control over ${released.length} enslaved undead (${released.map((m) => m.name).join(', ')})! They are now hostile. Corpse-raised summons untouched: ${remainingSummons.length}.`;
    }
    if (sub === 'control') {
      const type = String(args[1] || 'skeleton').toLowerCase();
      const rounds = Number.isFinite(Number(args[2])) ? Math.max(1, Number(args[2])) : 15;

      // 1. Try controlling targeted live undead in front of player
      const targetFoe = _sceneContext?.findTargetUndeadFoe?.();
      if (targetFoe) {
        const res = castControlUndead(playerEntity, targetFoe, {
          magnitude: 100,
          duration: rounds,
          chance: 100,
        });
        if (res.success && res.minion) {
          _sceneContext?.adoptControlledUndead?.(res.minion, targetFoe);
          return `Enslaved targeted ${res.minion.name} (${res.minion.type}, ID: ${res.minion.id}) via Control Undead for ${rounds} rounds!`;
        }
        return `Control Undead on target failed: ${res.reason || 'unknown'}`;
      }

      // 2. If no target in front of player, spawn the correct 3D undead mob and take control
      const playerPos = _sceneContext?.getPlayerPos?.();
      const pos = playerPos ? [playerPos[0], playerPos[1], playerPos[2]] : [0, 0, 0];
      if (_sceneContext?.spawnUndeadMinion) {
        Promise.resolve(_sceneContext.spawnUndeadMinion(type, pos, `Controlled ${type}`)).then((spawnedFoe) => {
          if (spawnedFoe) {
            const res = castControlUndead(playerEntity, spawnedFoe, {
              magnitude: 100,
              duration: rounds,
              chance: 100,
            });
            if (res.success && res.minion) {
              _sceneContext?.adoptControlledUndead?.(res.minion, spawnedFoe);
            }
          }
        }).catch((e) => console.error('[necro control]', e));
        return `Spawned and enslaved Controlled ${type} via Control Undead for ${rounds} rounds (0 pool points used; current pool: ${usedUndeadPoints()}/${calculateUndeadCapacity(playerEntity)}).`;
      }

      // 3. Fallback without 3D scene spawner (e.g. headless unit tests)
      const res = castControlUndead(
        playerEntity,
        { type, isUndead: true, position: pos, feet: pos, name: `Controlled ${type}` },
        { magnitude: 100, duration: rounds, chance: 100 },
      );
      if (res.success && res.minion) {
        return `Enslaved ${res.minion.name} (${res.minion.type}, ID: ${res.minion.id}) via Control Undead for ${rounds} rounds (0 pool points used; current pool: ${usedUndeadPoints()}/${calculateUndeadCapacity(playerEntity)}).`;
      }
      return `Control Undead failed: ${res.reason || 'unknown'}`;
    }
    if (sub === 'lich') {
      const val = String(args[1] || 'toggle').toLowerCase();
      const currentlyLich = isLich(playerEntity);
      const currentlyAncientLich = isAncientLich(playerEntity);
      if (val === 'off' || (val === 'toggle' && (currentlyLich || currentlyAncientLich))) {
        cureLichdom(playerEntity);
        cureAncientLichdom(playerEntity);
        computeEntityMods(playerEntity);
        surfacePlayer?.();
        return 'Lichdom stripped. You have returned to mortal flesh.';
      }
      if (currentlyAncientLich) {
        cureAncientLichdom(playerEntity);
      }
      const applied = applyLichdom(playerEntity, { nowMinutes: worldMinutes() });
      if (!applied && !isLich(playerEntity)) {
        return 'Cannot apply Lichdom: player has an existing racial override (e.g. Vampire/Werewolf) or Necromancy is disabled.';
      }
      computeEntityMods(playerEntity);
      surfacePlayer?.();
      return 'Lichdom transformation complete! You are now an immortal creature of darkness.';
    }
    if (sub === 'ancient_lich' || sub === 'ancientlich' || sub === 'archlich' || sub === 'arch_lich') {
      const val = String(args[1] || 'toggle').toLowerCase();
      const currentlyAncientLich = isAncientLich(playerEntity);
      const currentlyLich = isLich(playerEntity);
      if (val === 'off' || (val === 'toggle' && currentlyAncientLich)) {
        cureAncientLichdom(playerEntity);
        computeEntityMods(playerEntity);
        surfacePlayer?.();
        return 'Ancient Lichdom stripped. You have returned to mortal flesh.';
      }
      if (currentlyLich) {
        cureLichdom(playerEntity);
      }
      const applied = applyAncientLichdom(playerEntity, { nowMinutes: worldMinutes() });
      if (!applied && !isAncientLich(playerEntity)) {
        return 'Cannot apply Ancient Lichdom: player has an existing racial override (e.g. Vampire/Werewolf) or Necromancy is disabled.';
      }
      computeEntityMods(playerEntity);
      surfacePlayer?.();
      return 'Ancient Lichdom transformation complete! You are now an ancient immortal terror.';
    }
    if (sub === 'taint') {
      const action = String(args[1] || 'get').toLowerCase();
      if (action === 'add') {
        const amt = parseInt(args[2] || '10', 10);
        const newTaint = addNecroTaint(amt, playerEntity);
        return `Added ${amt} taint. Current Soul Taint: ${newTaint}/100 (${getTaintTier(playerEntity)}).`;
      }
      if (action === 'set') {
        const amt = parseInt(args[2] || '0', 10);
        const newTaint = setNecroTaint(amt, playerEntity);
        const lichNote = (isLich(playerEntity) || isAncientLich(playerEntity))
          ? ' (Note: Lichdom active; lore permanently locks passive soul taint at 100/100 ABOMINATION unless mortal)'
          : '';
        return `Set Soul Taint to ${newTaint}/100 (${getTaintTier(playerEntity)})${lichNote}.`;
      }
      return `Current Soul Taint: ${getPlayerTaint(playerEntity)}/100 (${getTaintTier(playerEntity)}).`;
    }
    const validMinionTypes = ['skeleton', 'zombie', 'ghost', 'mummy', 'cadaver', 'flesh_colossus', 'lich', 'ancient_lich', 'ancientlich'];
    if (sub === 'spawn' || validMinionTypes.includes(sub) || sub === 'corpse') {
      let target = (sub === 'spawn' ? String(args[1] || 'skeleton') : sub).toLowerCase();
      if (target === 'ancientlich') target = 'ancient_lich';
      if (target === 'flesh_colossus') target = 'cadaver';
      if (['skeleton', 'zombie', 'ghost', 'mummy', 'cadaver', 'lich', 'ancient_lich'].includes(target)) {
        const playerPos = _sceneContext?.getPlayerPos?.();
        const pos = playerPos ? [playerPos[0], playerPos[1], playerPos[2]] : [0, 0, 0];
        const m = spawnMinion({
          type: target,
          position: pos,
          masterEntity: playerEntity,
        });
        return `Raised ${m.profile.name} (Type: ${m.type}, ID: ${m.id}) in front of player.`;
      }
      if (target === 'corpse') {
        const playerPos = _sceneContext?.getPlayerPos?.();
        const pos = playerPos ? [playerPos[0], playerPos[1], playerPos[2]] : [0, 0, 0];
        const argA = sub === 'spawn' ? args[2] : args[1];
        const argB = sub === 'spawn' ? args[3] : args[2];
        const isFirstNumeric = argA != null && /^\d+$/.test(String(argA));
        const spec = (isFirstNumeric ? 'humanoid' : String(argA || 'humanoid')).toLowerCase();
        const countRaw = isFirstNumeric ? parseInt(String(argA), 10) : (argB != null ? parseInt(String(argB), 10) : 1);
        const count = Math.max(1, Math.min(20, Number.isFinite(countRaw) ? countRaw : 1));
        let entityType = 'humanoid';
        let entityName = 'Slain Adventurer';
        let mobType = MOBILE_TYPES.Warrior; // 144

        if (spec === 'lich') {
          entityType = 'undead';
          entityName = 'Lich';
          mobType = 32;
        } else if (spec === 'ancient_lich') {
          entityType = 'undead';
          entityName = 'Ancient Lich';
          mobType = 33;
        } else if (spec === 'skeleton') {
          entityType = 'undead';
          entityName = 'Skeletal Warrior';
          mobType = 15;
        } else if (spec === 'zombie') {
          entityType = 'undead';
          entityName = 'Zombie';
          mobType = 17;
        } else if (spec === 'ghost') {
          entityType = 'undead';
          entityName = 'Ghost';
          mobType = 18;
        } else if (spec === 'mummy') {
          entityType = 'undead';
          entityName = 'Mummy';
          mobType = 19;
        } else if (spec === 'wraith') {
          entityType = 'undead';
          entityName = 'Wraith';
          mobType = 23;
        } else if (spec === 'vampire') {
          entityType = 'undead';
          entityName = 'Vampire';
          mobType = 28;
        } else if (spec === 'daedra' || spec === 'daedra_lord') {
          entityType = 'daedra';
          entityName = 'Daedra Lord';
          mobType = 31;
        } else if (spec === 'imp') {
          entityType = 'daedra';
          entityName = 'Imp';
          mobType = 1;
        } else if (spec === 'spider') {
          entityType = 'beast';
          entityName = 'Giant Spider';
          mobType = 6;
        } else if (spec === 'werewolf') {
          entityType = 'humanoid';
          entityName = 'Werewolf';
          mobType = 9;
        } else if (spec === 'wereboar') {
          entityType = 'humanoid';
          entityName = 'Wereboar';
          mobType = 14;
        } else if (spec === 'harpy') {
          entityType = 'humanoid';
          entityName = 'Harpy';
          mobType = 13;
        } else if (spec === 'spriggan') {
          entityType = 'monstrous';
          entityName = 'Spriggan';
          mobType = 2;
        } else if (spec === 'gargoyle') {
          entityType = 'monstrous';
          entityName = 'Gargoyle';
          mobType = 22;
        } else if (spec === 'atronach' || spec === 'fire_atronach') {
          entityType = 'construct';
          entityName = 'Fire Atronach';
          mobType = 35;
        } else if (spec === 'orc') {
          entityType = 'humanoid';
          entityName = 'Orc';
          mobType = 7;
        } else if (spec === 'bear') {
          entityType = 'beast';
          entityName = 'Grizzly Bear';
          mobType = 4;
        } else if (spec === 'tiger') {
          entityType = 'beast';
          entityName = 'Sabertooth Tiger';
          mobType = 5;
        } else if (spec === 'rat') {
          entityType = 'beast';
          entityName = 'Giant Rat';
          mobType = 0;
        }

        if (_sceneContext?.spawnCorpse) {
          for (let i = 0; i < count; i++) {
            _sceneContext.spawnCorpse(pos, mobType, i);
          }
          return `Spawned ${count}x physical ${entityName} corpse(s) (MobileType: ${mobType}) in front of player. Ready for harvesting or reanimation.`;
        }

        const ids = [];
        for (let i = 0; i < count; i++) {
          const offsetPos = [pos[0] + (i % 3) * 0.6, pos[1], pos[2] + Math.floor(i / 3) * 0.6];
          const rec = registerCorpse({
            entityType,
            mobileType: mobType,
            entityName,
            position: offsetPos,
            sceneKey: 'current_scene',
            worldTimeMinutes: worldMinutes(),
          });
          if (rec) ids.push(rec.id);
        }
        return `Spawned ${count}x physical ${entityName} corpse(s) (IDs: ${ids.join(', ')}, MobileType: ${mobType}) in front of player. Ready for harvesting or reanimation.`;
      }
      return 'Usage: necro spawn <skeleton | zombie | ghost | mummy | cadaver | lich | ancient_lich | corpse [mob] [count]>';
    }
    if (sub === 'menu') {
      _sceneContext?.openUndeadCommandMenu?.();
      return 'Opened Undead Command Menu.';
    }
    if (sub === 'cmd') {
      const order = String(args[1] || 'follow').toLowerCase();
      const ok = _sceneContext?.applyUndeadCommand?.(order);
      return ok ? `Issued undead command: ${order}` : `Failed to issue command "${order}".`;
    }
    if (sub === 'minions') {
      const action = String(args[1] || 'list').toLowerCase();
      if (['follow', 'guard', 'attack', 'feign_death', 'recall'].includes(action)) {
        const ok = _sceneContext?.applyUndeadCommand?.(action);
        return ok ? `Updated undead stance: ${action}` : `Failed to issue stance "${action}".`;
      }
      if (action === 'clear' || action === 'dismiss') {
        _sceneContext?.applyUndeadCommand?.('dismiss');
        clearUndeadPool();
        for (const m of allSpawnedMinions()) {
          m.dead = true;
        }
        return 'All undead minions dismissed and destroyed.';
      }
      if (action === 'raise') {
        const type = String(args[2] || 'skeleton').toLowerCase();
        const playerPos = _sceneContext?.getPlayerPos?.();
        const pos = playerPos ? [playerPos[0], playerPos[1], playerPos[2]] : [0, 0, 0];
        const m = spawnMinion({
          type,
          position: pos,
          masterEntity: playerEntity,
        });
        return `Raised ${m.profile.name} (Type: ${m.type}, ID: ${m.id}) in front of player.`;
      }
      const list = allSpawnedMinions();
      if (list.length === 0) return 'No active undead minions.';
      return [
        `<b>Active Undead Minions (${list.length}):</b>`,
        ...list.map((m) => `- ${m.name} (${m.type}) [${m.controlled ? `CONTROLLED: ${m.roundsRemaining ?? '?'}r` : 'SUMMONED'}]: HP ${m.health}/${m.maxHealth}, Stance: ${m.stance === 'feign_death' ? 'Feigning Death' : m.stance}`),
      ].join('\n');
    }
    if (sub === 'ambush') {
      const party = generatePurifierParty(getTaintTier(playerEntity) || 'tainted');
      _sceneContext?.spawnPurifiers?.(party);
      return `Triggered Witch-Hunter ambush! Purifier squad formed in 3D world: ${party.map((p) => p.name).join(', ')}.`;
    }
    if (sub === 'harvest') {
      const ok = _sceneContext?.applyUndeadCommand?.('harvest');
      return ok ? 'Harvested reagents from nearby corpse.' : 'Failed to harvest (ensure a corpse is nearby and you carry a Skinning Knife or Dagger).';
    }
    if (sub === 'detonate') {
      const ok = _sceneContext?.applyUndeadCommand?.('detonate');
      return ok ? 'Detonated nearest undead minion!' : 'No active undead minion to detonate.';
    }
    if (sub === 'elixir') {
      return handleAddItemCommand(['elixir_unlife', '1']);
    }
    if (sub === 'test') {
      const preset = String(args[1] || 'kit').toLowerCase();
      if (preset === 'lich') {
        if (playerEntity) {
          playerEntity.NecroGrimoireRead = true;
          playerEntity.necroGrimoireRead = true;
        }
        handleLevelCommand(['20']);
        getConsoleCommand('set_skill').callback(['Mysticism', '100']);
        getConsoleCommand('set_attr').callback(['intelligence', '100']);
        getConsoleCommand('set_attr').callback(['willpower', '100']);
        handleAddItemCommand(['lich_ingredients']);
        handleAddItemCommand(['elixir_unlife', '1']);
        getConsoleCommand('addspell').callback(['all_necro']);
        return '<b>[Necro Test: Lich]</b> Set Level 20, Mysticism 100, INT/WIL 100, Grimoire Read, added 4 Elixir reagents (38, 39, 45, 53) + 1 brewed Potion of Elixir of Unlife + all Necro spells!';
      }
      if (preset === 'archlich' || preset === 'arch_lich') {
        if (playerEntity) {
          playerEntity.NecroGrimoireRead = true;
          playerEntity.necroGrimoireRead = true;
        }
        getConsoleCommand('necro').callback(['lich', 'on']);
        handleLevelCommand(['30']);
        if (!playerEntity.skills || !Array.isArray(playerEntity.skills)) {
          playerEntity.skills = new Array(35).fill(30);
        }
        playerEntity.skills[SKILLS.Mysticism] = 200;
        getConsoleCommand('set_attr').callback(['intelligence', '115']);
        getConsoleCommand('set_attr').callback(['willpower', '115']);
        handleSetMaxMagicka(['500']);
        handleHealCommand();
        getConsoleCommand('addspell').callback(['arch_lichdom']);
        return '<b>[Necro Test: Arch-Lich Ritual]</b> Player set as Lich, Level 30, Mysticism 200, INT/WIL 115, Max Magicka 500, Arch-Lichdom spell added to spellbook!';
      }
      if (preset === 'harvest') {
        handleAddItemCommand(['603', '1']);
        handleAddItemCommand(['113', '1']);
        getConsoleCommand('necro').callback(['spawn', 'corpse']);
        return '<b>[Necro Test: Harvest]</b> Added Skinning Knife (603) + Dagger (113) and spawned a fresh corpse in front of you.';
      }
      if (preset === 'synergy') {
        getConsoleCommand('addspell').callback(['all_necro']);
        getConsoleCommand('necro').callback(['minions', 'raise', 'skeleton']);
        getConsoleCommand('necro').callback(['spawn', 'corpse']);
        return '<b>[Necro Test: Synergy]</b> Added all Necro spells, raised a Skeleton minion (for Bone Armor 3x HP / Numpad 4 Detonate), and spawned a corpse (for 5x HP Corpse Explosion).';
      }
      if (preset === 'cadaver') {
        if (playerEntity) {
          playerEntity.NecroGrimoireRead = true;
          playerEntity.necroGrimoireRead = true;
        }
        handleLevelCommand(['20']);
        getConsoleCommand('set_skill').callback(['Mysticism', '100']);
        getConsoleCommand('set_attr').callback(['intelligence', '100']);
        getConsoleCommand('set_attr').callback(['willpower', '100']);
        handleHealCommand();
        getConsoleCommand('addspell').callback(['suture_cadaver']);
        getConsoleCommand('necro').callback(['spawn', 'corpse', '5']);
        return '<b>[Necro Test: Suture Cadaver]</b> Level 20, Mysticism 100, INT/WIL 100 (11 control slots), Suture Cadaver spell added, and 5 corpses spawned in front of you!';
      }
      // default 'kit'
      if (playerEntity) {
        playerEntity.NecroGrimoireRead = true;
        playerEntity.necroGrimoireRead = true;
      }
      handleLevelCommand(['20']);
      getConsoleCommand('set_skill').callback(['Mysticism', '100']);
      getConsoleCommand('set_skill').callback(['Destruction', '100']);
      getConsoleCommand('set_attr').callback(['intelligence', '100']);
      getConsoleCommand('set_attr').callback(['willpower', '100']);
      handleHealCommand();
      handleAddItemCommand(['603', '1']);
      handleAddItemCommand(['lich_ingredients']);
      handleAddItemCommand(['elixir_unlife', '1']);
      getConsoleCommand('addspell').callback(['all_necro']);
      return '<b>[Necro Full Test Kit]</b> Level 20, Mysticism/Destruction 100, INT/WIL 100, Grimoire Read, Skinning Knife (603), Elixir of Unlife + 4 reagents, and all 4 Necromancy spells granted!';
    }
    return 'Usage: necro <status | lich [on|off] | ancient_lich [on|off] | archlich [on|off] | taint [add <n>|set <n>] | spawn <type|corpse> | minions [list|clear|raise <type>] | harvest | detonate | elixir | test [kit|lich|harvest|synergy] | ambush>';
  }
);

registerCommand('necro_ancient_lich', 'Toggle Ancient Lich transformation: necro_ancient_lich [on|off]', 'necro_ancient_lich [on|off]', (args = []) => getConsoleCommand('necro').callback(['ancient_lich', ...args]));
registerCommand('ancient_lich', 'Toggle Ancient Lich transformation: ancient_lich [on|off]', 'ancient_lich [on|off]', (args = []) => getConsoleCommand('necro').callback(['ancient_lich', ...args]));
registerCommand('ancientlich', 'Toggle Ancient Lich transformation: ancientlich [on|off]', 'ancientlich [on|off]', (args = []) => getConsoleCommand('necro').callback(['ancient_lich', ...args]));
registerCommand('archlich', 'Toggle Ancient Lich (Archlich) transformation: archlich [on|off]', 'archlich [on|off]', (args = []) => getConsoleCommand('necro').callback(['ancient_lich', ...args]));
registerCommand('arch_lich', 'Toggle Ancient Lich (Archlich) transformation: arch_lich [on|off]', 'arch_lich [on|off]', (args = []) => getConsoleCommand('necro').callback(['ancient_lich', ...args]));
registerCommand('necro_archlich', 'Toggle Ancient Lich (Archlich) transformation: necro_archlich [on|off]', 'necro_archlich [on|off]', (args = []) => getConsoleCommand('necro').callback(['ancient_lich', ...args]));
registerCommand('necro_arch_lich', 'Toggle Ancient Lich (Archlich) transformation: necro_arch_lich [on|off]', 'necro_arch_lich [on|off]', (args = []) => getConsoleCommand('necro').callback(['ancient_lich', ...args]));
registerCommand('necro_lich', 'Toggle Lich transformation: necro_lich [on|off]', 'necro_lich [on|off]', (args = []) => getConsoleCommand('necro').callback(['lich', ...args]));
registerCommand('lich', 'Toggle Lich transformation: lich [on|off]', 'lich [on|off]', (args = []) => getConsoleCommand('necro').callback(['lich', ...args]));

registerCommand('necro_spawn', 'Spawn minion or corpse: necro_spawn <skeleton|zombie|ghost|mummy|lich|ancient_lich|corpse>', 'necro_spawn <type>', (args = []) => getConsoleCommand('necro').callback(['spawn', ...args]));
registerCommand('necro_corpse', 'Spawn a corpse in front of player: necro_corpse [mob]', 'necro_corpse [mob]', (args = []) => getConsoleCommand('necro').callback(['spawn', 'corpse', ...args]));
registerCommand('necro_menu', 'Open Undead Command Menu', 'necro_menu', () => getConsoleCommand('necro').callback(['menu']));
registerCommand('necro_lose_control', 'Lose control over all undead enslaved via Control Undead spell (leaves raised summons intact)', 'necro_lose_control', () => getConsoleCommand('necro').callback(['lose_control']));
registerCommand('lose_control', 'Lose control over all undead enslaved via Control Undead spell (leaves raised summons intact)', 'lose_control', () => getConsoleCommand('necro').callback(['lose_control']));
registerCommand('release_control', 'Lose control over all undead enslaved via Control Undead spell (leaves raised summons intact)', 'release_control', () => getConsoleCommand('necro').callback(['lose_control']));
registerCommand('necro_disguise', 'Toggle Mortal Disguise spell effect on player: necro_disguise [on|off|rounds]', 'necro_disguise [on|off|rounds]', (args = []) => getConsoleCommand('necro').callback(['disguise', ...args]));
registerCommand('necro_spells', 'Add all necromancy spells to spellbook', 'necro_spells', () => getConsoleCommand('addspell').callback(['all_necro']));
registerCommand('necrospells', 'Add all necromancy spells to spellbook', 'necrospells', () => getConsoleCommand('addspell').callback(['all_necro']));

registerCommand('give_dagger', 'Add a Dagger (113) and Skinning Knife (603) to inventory', 'give_dagger', () => {
  handleAddItemCommand(['113', '1']);
  handleAddItemCommand(['603', '1']);
  return 'Added Dagger (113) and Skinning Knife (603) to inventory.';
});
registerCommand('givedagger', 'Add a Dagger (113) and Skinning Knife (603) to inventory', 'givedagger', () => getConsoleCommand('give_dagger').callback([]));

registerCommand('give_knife', 'Add a Skinning Knife (603) to inventory', 'give_knife', () => {
  handleAddItemCommand(['603', '1']);
  return 'Added Skinning Knife (603) to inventory.';
});
registerCommand('giveknife', 'Add a Skinning Knife (603) to inventory', 'giveknife', () => getConsoleCommand('give_knife').callback([]));

registerCommand('give_grimoire', 'Add Grimoire of the Worm (585) to inventory', 'give_grimoire', () => {
  handleAddItemCommand([String(NECRO_GRIMOIRE_TEMPLATE), '1']);
  return 'Added Grimoire of the Worm (585) to inventory.';
});
registerCommand('givegrimoire', 'Add Grimoire of the Worm (585) to inventory', 'givegrimoire', () => getConsoleCommand('give_grimoire').callback([]));

registerCommand('give_elixir', 'Add 1x Elixir of Unlife potion to inventory', 'give_elixir', () => handleAddItemCommand(['elixir_unlife', '1']));
registerCommand('giveelixir', 'Add 1x Elixir of Unlife potion to inventory', 'giveelixir', () => handleAddItemCommand(['elixir_unlife', '1']));

function handleGiveInfiniteArrowCommand() {
  if (!playerEntity) return 'No player entity found.';
  playerEntity.items ??= [];
  const arrow = createInfiniteArrow({ identified: true });
  addItem(playerEntity.items, arrow);
  noteRelicFind(arrow);
  surfacePlayer?.();
  return `Added Legendary ${itemLongName(arrow)} (Template: ${INFINITE_ARROW_TEMPLATE}) to inventory.`;
}

for (const cmdName of ['give_infinite_arrow', 'give_magic_arrow', 'give_starflight', 'infinite_arrow', 'endless_arrow']) {
  registerCommand(
    cmdName,
    'Add Legendary Starflight infinite bow arrow (564) to inventory',
    cmdName,
    handleGiveInfiniteArrowCommand,
  );
}

registerCommand('give_elixir_reagents', 'Add all reagents required to craft the Elixir of Unlife', 'give_elixir_reagents', () => handleAddItemCommand(['lich_ingredients']));
registerCommand('give_reagents', 'Add all reagents required to craft the Elixir of Unlife', 'give_reagents', () => handleAddItemCommand(['lich_ingredients']));
registerCommand('givereagents', 'Add all reagents required to craft the Elixir of Unlife', 'givereagents', () => handleAddItemCommand(['lich_ingredients']));

function handleGiveDragonCommand(args = []) {
  if (!playerEntity.items) playerEntity.items = [];
  const variant = String(args[0] || '').toLowerCase();
  const look = (variant === 'blue' || variant === 'aether' || variant === 'aetherbright') ? 1 : 0;
  const hex = Array.from({ length: 16 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
  const dragon = setItemFields(newDragonMount({ id: `dg${hex}`, look }));
  addItem(playerEntity.items, dragon);
  surfacePlayer?.();
  const kindName = look === 1 ? 'Aetherbright (Blue) Dwemer Dragon' : 'Brass Dwarven Dragon';
  return `Added ${kindName} mount (Template: ${DRAGON_MOUNT_TEMPLATE}, ID: ${dragon.dragonId}) to inventory. Press 'T' outdoors on foot to ride.`;
}

registerCommand('give_dragon', 'Add a Dwarven Dragon mount to inventory: give_dragon [brass|blue|aether]', 'give_dragon [brass|blue|aether]', handleGiveDragonCommand);
registerCommand('givedragon', 'Add a Dwarven Dragon mount to inventory: givedragon [brass|blue|aether]', 'givedragon [brass|blue|aether]', handleGiveDragonCommand);
registerCommand('dragon_mount', 'Add a Dwarven Dragon mount to inventory: dragon_mount [brass|blue|aether]', 'dragon_mount [brass|blue|aether]', handleGiveDragonCommand);

function handleDragonRideCommand(args = []) {
  const sub = String(args[0] || '').toLowerCase();
  if (sub === 'off') {
    if (ridingDragon()) {
      setStaffPowers({ fly: !!landDragon() });
      return 'Dismounted dragon.';
    }
    return 'Not currently riding dragon.';
  }
  const isBlue = sub === 'blue' || sub === 'aether' || sub === 'aetherbright';
  const look = isBlue ? 1 : 0;
  if (ridingDragon()) {
    setDragonRideLook(look);
    return `Changed dragon look to ${isBlue ? 'Aetherbright' : 'Brass'}.`;
  }
  mountDragon(staffPowers().fly, look);
  setStaffPowers({ fly: true });
  return `Mounted ${isBlue ? 'Aetherbright' : 'Brass'} Dwarven Dragon with cannons armed! Click to fire cannons, type 'dragon off' to dismount.`;
}

registerCommand('dragon', 'Ride the Dwarven Dragon with active shoulder cannons: dragon [on|off|blue|brass]', 'dragon [on|off|blue|brass]', handleDragonRideCommand);
registerCommand('dragon_ride', 'Ride the Dwarven Dragon with active shoulder cannons: dragon_ride [on|off|blue|brass]', 'dragon_ride [on|off|blue|brass]', handleDragonRideCommand);

registerCommand('open_perks', 'Inspect Character Perks in the Growth tab', 'open_perks', () => {
  return 'Character Perks & Feats are integrated into the Growth tab of the Pause Menu (Esc -> Growth). Use "perk list" or "perk unlock <id|all>" from console.';
});
registerCommand('perks', 'Inspect or manage Character Perks', 'perks', (args = []) => {
  const sub = String(args[0] || 'list').toLowerCase();
  return getConsoleCommand('perk').callback([sub, ...args.slice(1)]);
});

const REVENANT_MOBILE_TYPES = {
  orc: MOBILE_TYPES.Orc,
  orcwarlord: MOBILE_TYPES.OrcWarlord,
  orc_warlord: MOBILE_TYPES.OrcWarlord,
  orcsergeant: MOBILE_TYPES.OrcSergeant,
  orc_sergeant: MOBILE_TYPES.OrcSergeant,
  knight: MOBILE_TYPES.Knight,
  warrior: MOBILE_TYPES.Warrior,
  mage: MOBILE_TYPES.Mage,
  spellsword: MOBILE_TYPES.Spellsword,
  battlemage: MOBILE_TYPES.Battlemage,
  sorcerer: MOBILE_TYPES.Sorcerer,
  healer: MOBILE_TYPES.Healer,
  nightblade: MOBILE_TYPES.Nightblade,
  bard: MOBILE_TYPES.Bard,
  burglar: MOBILE_TYPES.Burglar,
  rogue: MOBILE_TYPES.Rogue,
  acrobat: MOBILE_TYPES.Acrobat,
  thief: MOBILE_TYPES.Thief,
  assassin: MOBILE_TYPES.Assassin,
  archer: MOBILE_TYPES.Archer,
  ranger: MOBILE_TYPES.Ranger,
  monk: MOBILE_TYPES.Monk,
  barbarian: MOBILE_TYPES.Barbarian,
  skeleton: MOBILE_TYPES.SkeletalWarrior,
  skeletal: MOBILE_TYPES.SkeletalWarrior,
  ghost: MOBILE_TYPES.Ghost,
  wraith: MOBILE_TYPES.Wraith,
  zombie: MOBILE_TYPES.Zombie,
  mummy: MOBILE_TYPES.Mummy,
  vampire: MOBILE_TYPES.Vampire,
  lich: MOBILE_TYPES.Lich,
  ancientlich: MOBILE_TYPES.AncientLich,
  ancient_lich: MOBILE_TYPES.AncientLich,
  daedroth: MOBILE_TYPES.Daedroth,
};

const RANDOM_REVENANT_TYPES = [
  MOBILE_TYPES.Orc,
  MOBILE_TYPES.OrcWarlord,
  MOBILE_TYPES.Knight,
  MOBILE_TYPES.Warrior,
  MOBILE_TYPES.Mage,
  MOBILE_TYPES.Spellsword,
  MOBILE_TYPES.Battlemage,
  MOBILE_TYPES.Rogue,
  MOBILE_TYPES.Assassin,
  MOBILE_TYPES.SkeletalWarrior,
];

let _revModules = null;
async function getRevenantModules() {
  if (!_revModules) {
    const [rev, comp, basics] = await Promise.all([
      import('./revenant/revenant.js'),
      import('./revenant/revenantCompanions.js'),
      import('../characters/enemy/enemyBasics.js'),
    ]);
    _revModules = { rev, comp, basics };
  }
  return _revModules;
}

async function handleAddRevenantCommand(args = []) {
  const { rev, comp, basics } = await getRevenantModules();
  comp.setRetinuePlayer(playerEntity);
  if (!comp.retinueHasRoom()) {
    return `Retinue is full (maximum ${comp.REVENANT_RETINUE_MAX} sworn revenants). Release one before adding another.`;
  }

  let mobileType = MOBILE_TYPES.Orc;
  let rank = 1;

  if (args.length > 0) {
    const a0 = String(args[0]).toLowerCase();
    if (/^[1-5]$/.test(a0)) {
      rank = parseInt(a0, 10);
    } else if (a0 === 'random') {
      mobileType = RANDOM_REVENANT_TYPES[Math.floor(Math.random() * RANDOM_REVENANT_TYPES.length)];
      if (args[1]) rank = Math.max(1, Math.min(5, parseInt(args[1], 10) || 1));
    } else if (REVENANT_MOBILE_TYPES[a0] != null) {
      mobileType = REVENANT_MOBILE_TYPES[a0];
      if (args[1]) rank = Math.max(1, Math.min(5, parseInt(args[1], 10) || 1));
    } else if (Number.isInteger(parseInt(a0, 10))) {
      mobileType = parseInt(a0, 10);
      if (args[1]) rank = Math.max(1, Math.min(5, parseInt(args[1], 10) || 1));
    }
  }

  const state = comp.swornPlace();
  const r = rev.mintSwornRevenant(playerEntity, { mobileType, rank, state });
  const typeName = basics.enemyDisplayName(r.mobileType) || 'Revenant';
  const stateDesc = r.companion?.state === 'with'
    ? 'Standing at your side (Active party)'
    : 'Waiting in Retinue (use Companions menu to call)';
  return `Sworn Revenant created: "${r.name}" (Rank ${r.rank} ${typeName}, ID: ${r.id}). ${stateDesc}. Retinue: ${comp.retinue().length}/${comp.REVENANT_RETINUE_MAX}.`;
}

async function handleListRevenantsCommand() {
  const { rev, comp, basics } = await getRevenantModules();
  comp.setRetinuePlayer(playerEntity);
  const list = comp.retinue();
  if (!list.length) {
    return 'No sworn revenant companions in your retinue. Use "add_revenant" to create one.';
  }
  const now = rev.nowMinutes();
  const lines = [`<b>Sworn Revenants Retinue (${list.length}/${comp.REVENANT_RETINUE_MAX}):</b>`];
  for (const r of list) {
    const typeName = basics.enemyDisplayName(r.mobileType) || 'Revenant';
    const c = r.companion;
    const loyalty = c?.loyalty ?? 50;
    let statusText = c?.state ?? 'unknown';
    if (c?.state === 'with') {
      statusText = 'At your side';
    } else if (c?.state === 'away') {
      statusText = 'Waiting (away)';
    } else if (c?.state === 'resting') {
      const left = Math.max(0, comp.restUntil(r, now) - now);
      statusText = `Recovering (${left} mins left)`;
    } else if (c?.state === 'errand') {
      const e = c?.errand;
      const left = Math.max(0, (e?.until ?? 0) - now);
      statusText = `Abroad (${e?.place ?? 'Tamriel'}, venture: ${e?.venture ?? 'plunder'}, ${left} mins left)`;
    }
    lines.push(`  <b>${r.name}</b> (Rank ${r.rank} ${typeName}) | Loyalty: ${loyalty}% | Status: ${statusText} | ID: ${r.id}`);
  }
  return lines.join('\n');
}

async function handleFinishErrandCommand(args = []) {
  const { rev, comp } = await getRevenantModules();
  comp.setRetinuePlayer(playerEntity);
  const list = comp.retinue();
  const abroad = list.filter((r) => r.companion?.state === 'errand' && r.companion?.errand);
  if (!abroad.length) {
    return 'No sworn revenants are currently abroad on an errand.';
  }
  const targetId = args[0] ? String(args[0]).toLowerCase() : null;
  const targets = targetId
    ? abroad.filter((r) => r.id.toLowerCase() === targetId || r.name.toLowerCase().includes(targetId))
    : abroad;

  if (!targets.length) {
    return `No abroad revenant found matching "${args[0]}". Use "list_revenants" to view active errands.`;
  }

  const now = rev.nowMinutes();
  const finished = [];
  for (const r of targets) {
    const place = r.companion?.errand?.place || 'abroad';
    r.companion.errand.until = now;
    const haul = comp.returnFromErrand(r.id, now);
    finished.push(`"${r.name}" returned from ${place} (Gold: ${haul?.gold ?? 0}, Items: ${haul?.pieces?.length ?? 0}, Units: ${haul?.units?.length ?? 0})`);
  }
  return `Finished errands:\n- ${finished.join('\n- ')}`;
}

registerCommand('add_revenant', 'Add a sworn revenant companion: add_revenant [type] [rank]', 'add_revenant [type] [rank]', handleAddRevenantCommand);
registerCommand('addrevenant', 'Add a sworn revenant companion: addrevenant [type] [rank]', 'addrevenant [type] [rank]', handleAddRevenantCommand);
registerCommand('cheat_companion', 'Add a sworn revenant companion: cheat_companion [type] [rank]', 'cheat_companion [type] [rank]', handleAddRevenantCommand);
registerCommand('revenant_add', 'Add a sworn revenant companion: revenant_add [type] [rank]', 'revenant_add [type] [rank]', handleAddRevenantCommand);

registerCommand('list_revenants', 'List all sworn revenant companions in retinue', 'list_revenants', handleListRevenantsCommand);
registerCommand('revenants', 'List all sworn revenant companions in retinue', 'revenants', handleListRevenantsCommand);
registerCommand('retinue', 'List all sworn revenant companions in retinue', 'retinue', handleListRevenantsCommand);

registerCommand('finish_errand', 'Complete active revenant errand(s) immediately: finish_errand [id|name]', 'finish_errand [id|name]', handleFinishErrandCommand);
registerCommand('finisherrand', 'Complete active revenant errand(s) immediately: finisherrand [id|name]', 'finisherrand [id|name]', handleFinishErrandCommand);
registerCommand('complete_errands', 'Complete active revenant errand(s) immediately: complete_errands', 'complete_errands', handleFinishErrandCommand);

async function handleSpawnRevenantCommand(args = []) {
  const ctx = getDebugSceneContext();
  if (!ctx?.spawnRevenant) {
    return 'Hostile revenant spawning with fates requires world or dungeon mode.';
  }
  const { rev, basics } = await getRevenantModules();
  let mobileType = MOBILE_TYPES.Knight ?? 138;
  let rank = 1;
  let hp = null;
  let force = false;
  const positional = [];
  for (const raw of args ?? []) {
    const s = String(raw ?? '').trim();
    if (!s) continue;
    if (s.toLowerCase() === 'force') {
      force = true;
      continue;
    }
    positional.push(s);
  }
  if (positional[0] != null) {
    const a0 = positional[0].toLowerCase().replace(/[\s_-]/g, '');
    if (REVENANT_MOBILE_TYPES[a0] != null) {
      mobileType = REVENANT_MOBILE_TYPES[a0];
    } else {
      const resolved = resolveMobileType(positional[0]);
      if (resolved) mobileType = resolved.id;
    }
  }
  if (positional[1] != null) {
    const rParsed = parseInt(positional[1], 10);
    if (Number.isFinite(rParsed)) rank = Math.max(1, Math.min(5, rParsed));
  }
  if (positional[2] != null) {
    const hParsed = parseInt(positional[2], 10);
    if (Number.isFinite(hParsed) && hParsed > 0) hp = hParsed;
  }

  const minted = rev.mintHostileRevenant(playerEntity, { mobileType, rank, force });
  if (!minted.ok) {
    return `Cannot mint hostile revenant: ${minted.count}/${minted.max} hunting revenants already active. Pass 'force' to override or defeat one first.`;
  }
  const foe = await ctx.spawnRevenant(minted.revenant, { hp });
  if (!foe) {
    minted.revenant.defeated = true;
    return 'Failed to spawn hostile revenant in current scene.';
  }
  const typeName = basics.enemyDisplayName(minted.revenant.mobileType) || 'Revenant';
  const notes = [];
  if (!rev.revenantOn()) {
    notes.push(
      rev.revenantMode?.() === 'off'
        ? '(WARNING: Revenants are OFF in settings - revenant will die instead of kneeling!)'
        : '(WARNING: Loot Rarity is OFF - revenant will die instead of kneeling!)',
    );
  }
  if (rank >= 3) notes.push('(Note: Rank 3+ may trigger Last Stand or Tear Away before kneeling; use rank 1 for immediate kneel.)');
  notes.push('(Persisted in active save revenant roster.)');
  return `Spawned hostile revenant "${minted.revenant.name}" (Rank ${minted.revenant.rank} ${typeName}, HP: ${foe.entity?.health ?? '?'}/${foe.entity?.maxHealth ?? '?'}). ${notes.join(' ')}`;
}

registerCommand('spawn_revenant', 'Spawn a hostile hunting revenant: spawn_revenant [type=knight] [rank=1] [hp] [force]', 'spawn_revenant [type] [rank] [hp] [force]', handleSpawnRevenantCommand);
registerCommand('spawnrev', 'Alias for spawn_revenant', 'spawnrev [type] [rank] [hp] [force]', handleSpawnRevenantCommand);

async function handleSpawnSparCommand(args = []) {
  const ctx = getDebugSceneContext();
  if (!ctx?.spawnSparDuelist) return 'Sparring duelist spawning is unavailable in current scene.';
  const wager = args?.[0] != null ? Math.max(0, parseInt(String(args[0]), 10) || 0) : 50;
  const level = args?.[1] != null ? Math.max(1, parseInt(String(args[1]), 10) || 1) : null;
  const hp = args?.[2] != null ? Math.max(1, parseInt(String(args[2]), 10) || 1) : null;

  let adv = null;
  let mobileType = null;
  try {
    const [{ getAdventurerSimRegistry }, { CLASS_TO_MOBILE_TYPE }] = await Promise.all([
      import('./living/adventurerSim.js'),
      import('./living/livingWorldSpawner.js'),
    ]);
    const reg = getAdventurerSimRegistry?.();
    const regionIdx = ctx.getRegionIndex?.() ?? playerEntity?.currentRegionIndex ?? null;
    const pool = Array.isArray(reg?.adventurers) ? reg.adventurers : [];
    const alive = pool.filter((a) => a && a.status === 'ALIVE');
    adv = (regionIdx != null ? alive.find((a) => a.regionIndex === regionIdx) : null) ?? alive[0] ?? null;
    if (adv && CLASS_TO_MOBILE_TYPE[adv.className] != null) {
      mobileType = CLASS_TO_MOBILE_TYPE[adv.className];
    }
  } catch { /* fallback to default Knight duelist */ }

  const foe = await ctx.spawnSparDuelist({ wager, level, hp, adv, mobileType });
  if (!foe) return 'Failed to spawn sparring duelist.';
  const name = foe.entity?.name || 'Sparring Duelist';
  return `Spawned sparring duelist "${name}" (HP: ${foe.entity?.health ?? '?'}/${foe.entity?.maxHealth ?? '?'}, Wager: ${wager}g).`;
}

registerCommand('spawn_spar', 'Spawn an active wager-sparring duelist: spawn_spar [wager=50] [level] [hp]', 'spawn_spar [wager] [level] [hp]', handleSpawnSparCommand);
registerCommand('spar_spawn', 'Alias for spawn_spar', 'spar_spawn [wager] [level] [hp]', handleSpawnSparCommand);

async function handleSparDebugCommand(args = []) {
  const ctx = getDebugSceneContext();
  const foe = ctx?.getNearestFoe?.();
  if (!foe) return 'No live foe found nearby.';
  const sub = String(args?.[0] ?? '').trim().toLowerCase();
  let appliedNote = '';

  if (sub === 'dot' && foe.entity) {
    const { applySpell } = await import('./effects.js');
    const dotSpell = {
      element: 0,
      rangeType: 2,
      effects: [{
        type: 1,
        subType: 0,
        durationBase: 8,
        durationMod: 0,
        durationPerLevel: 1,
        magnitudeBaseMin: 2,
        magnitudeBaseMax: 2,
        magnitudePlusMin: 0,
        magnitudePlusMax: 0,
        magnitudePerLevel: 1,
      }],
    };
    applySpell(dotSpell, 1, foe.entity, {}, Math.random, { entity: playerEntity ?? null });
    appliedNote = ' [Applied canonical continuousDamage DoT]';
  } else if (sub === 'poison' && foe.entity) {
    const { inflictPoison } = await import('./poisons.js');
    const entry = inflictPoison(foe.entity, 128, true, { rolls: Math.random, currentMinute: 0 });
    appliedNote = entry ? ' [Applied canonical poison]' : ' [Poison resisted/ignored]';
  }

  const [{ foeActor }, { isSparProtected, isSparKneeling, isSparPeaceful }] = await Promise.all([
    import('../characters/foeBodies.js'),
    import('./living/sparSurrender.js'),
  ]);
  const actor = foe.ai ? foeActor(foe, foe.seq ?? 1) : { kneel: false, drawn: false };
  const effects = (foe.entity?.activeEffects ?? []).map((e) => e.kind).join(',') || 'none';
  const grace = Number(foe._sparGraceLeft || 0).toFixed(2);
  return [
    `${foe.entity?.name || 'Foe'} HP=${foe.entity?.health ?? '?'}/${foe.entity?.maxHealth ?? '?'}${appliedNote}`,
    `hostile=${!!foe.ai?.isHostile} sparring=${!!foe._isSparring} surrendered=${!!foe._surrenderedSpar} protected=${isSparProtected(foe)} graceLeft=${grace}s kneeling=${isSparKneeling(foe)} peaceful=${isSparPeaceful(foe)} yielded=${!!foe.yielded}`,
    `foeActor: kneel=${!!actor.kneel} drawn=${!!actor.drawn} | effects=[${effects}]`,
  ].join('\n');
}

registerCommand('spar_debug', 'Inspect nearest foe spar/kneel state or apply test DoT/poison: spar_debug [dot|poison]', 'spar_debug [dot|poison]', handleSparDebugCommand);
registerCommand('foe_state', 'Alias for spar_debug', 'foe_state [dot|poison]', handleSparDebugCommand);

const APO_SET_DEFAULTS = {
  kills: 5000,
  quests: 50,
  nemesis: 10,
  nemeses: 10,
  books: 25,
  discover: 75,
  maxhp: 500,
  hp: 500,
  renown: 25,
  stars: 90,
  home: 1,
  ship: 1,
  skill200: 200,
  spec: 1,
};

function currentDiscoveredCountForDebug() {
  let total = 0;
  try {
    const disc = snapshotDiscovery();
    total += Object.keys(disc?.locations ?? {}).length;
    let bldgCount = 0;
    for (const town of Object.values(disc?.buildings ?? {})) {
      bldgCount += Object.keys(town ?? {}).length;
    }
    total += Math.floor(bldgCount / 5);
  } catch { /* ignore */ }
  try {
    const auto = snapshotAutomap();
    if (Array.isArray(auto)) total += auto.length;
    else if (auto && typeof auto === 'object') total += Object.keys(auto).length;
  } catch { /* ignore */ }
  return total;
}

function applyApotheosisDebugSet(entity, metricRaw, valRaw) {
  const metric = String(metricRaw ?? '').toLowerCase();
  if (!(metric in APO_SET_DEFAULTS)) {
    return { ok: false, error: 'Usage: apo set <kills|quests|nemesis|books|discover|maxhp|renown|stars|home|ship|skill200|spec> [value]' };
  }
  const parsed = valRaw != null ? parseInt(valRaw, 10) : NaN;
  const val = Number.isFinite(parsed) ? Math.max(0, parsed) : APO_SET_DEFAULTS[metric];
  if (metric === 'kills') {
    entity.totalKills = val;
  } else if (metric === 'quests') {
    entity.questsCompleted = val;
  } else if (metric === 'nemesis' || metric === 'nemeses') {
    entity.nemesesDefeated = val;
  } else if (metric === 'books') {
    const prev = Array.isArray(entity.booksRead) ? [...entity.booksRead] : [];
    const next = prev.slice(0, val);
    let idx = 1001;
    while (next.length < val) {
      if (idx === 10000) idx += 1;
      if (!next.includes(idx)) next.push(idx);
      idx += 1;
    }
    entity.booksRead = next;
  } else if (metric === 'discover') {
    let cur = currentDiscoveredCountForDebug();
    let seed = 910000;
    while (cur < val && seed < 920000) {
      if (discoverLocation(seed++, { regionName: 'Iliac Bay', locationName: `Charted Site ${seed}` })) {
        cur += 1;
      }
    }
  } else if (metric === 'maxhp' || metric === 'hp') {
    defineLiveMaxHealth(entity);
    entity.maxHealth = val;
    if ('rawMaxHealth' in entity) entity.rawMaxHealth = val;
    refreshOnlineLayer(entity);
    entity.health = Math.max(Number(entity.health ?? 0), Number(entity.maxHealth ?? val));
    if ('currentHealth' in entity) entity.currentHealth = entity.health;
  } else if (metric === 'renown') {
    const lvl = Math.max(1, Math.min(50, Math.trunc(val)));
    setOfflineRenownLevel(lvl, entity);
    computeEntityMods(entity);
  } else if (metric === 'stars') {
    if (val <= 0) setFirmamentTree(null);
    else {
      setFirmamentTree({
        start: 'apo_debug_start',
        keys: Array.from({ length: val }, (_, i) => `apo_debug_star_${i + 1}`),
      });
    }
    computeEntityMods(entity);
  } else if (metric === 'home') {
    if (val <= 0) {
      resetOfflineHomes();
      entity.houses = [];
    } else if (allOfflineHomes().length === 0) {
      inheritOfflineHome({ mapId: 910101, buildingKey: 1, region: 17 });
    }
  } else if (metric === 'ship') {
    entity.ownedShip = val > 0 ? SHIP_TYPES.Small : SHIP_TYPES.None;
  } else if (metric === 'skill200') {
    if (!entity.skills || typeof entity.skills !== 'object') entity.skills = {};
    entity.skills[SKILLS.LongBlade] = val;
  } else if (metric === 'spec') {
    entity.arcanePath = val > 0 ? 'battlemage' : null;
    if (val <= 0) entity.martialPath = null;
  }
  const fate = evaluateFateWeight(entity);
  return { ok: true, metric, val, fate };
}

function runApotheosisSpellswordSetup() {
  if (!playerEntity) return 'Error: playerEntity is not initialized.';
  const sceneCtx = getDebugSceneContext();
  const res = seedTestAscensionSpellsword(playerEntity, { spellsByIndex: sceneCtx?.spellsByIndex ?? null });
  surfacePlayer?.();
  return [
    `Spellsword L${res.level} seeded (career: ${playerEntity.career?.name ?? 'Spellsword'}, 3x INT magicka, no mod perks).`,
    `Vitals: HP ${res.maxHealth} | MP ${res.maxMagicka} | Fatigue ${playerEntity.maxFatigue} | Weight ${res.weightKg.toFixed(1)}/${res.maxWeightKg.toFixed(1)}kg`,
    `Mastery: LongBlade 200 | Destruction 150 | Alteration 140 | Restoration/Axe/Mysticism 100 | Paths: battlemage + warblade`,
    `Kit: 8pc Panoply of the Aether + Shalidor's Brand (Ruhn's Gatecleaver in pack) + 6 Legendary jewelry + 5 Welkynd + 2 Varla`,
    `Firmament: Renown 50 -> ${res.stars} unspent Stars (empty tree) + ${res.craftPoints} Craft Points (open Growth -> Firmament to assign).`,
    `Fate Weight: ${res.fateCount}/${res.fateTotal}. Next: apo quest start -> apo quest siege -> apo quest wave13 -> apo quest tower -> apo quest zerostone -> apo quest shadow`,
  ].join('\n');
}

async function handleApotheosisCommand(args = []) {
  if (!playerEntity) return 'Error: playerEntity is not initialized.';
  const sceneCtx = getDebugSceneContext();
  const sub = String(args[0] ?? 'status').toLowerCase();
  if (sub === 'status') {
    const state = ensureApotheosisState(playerEntity);
    const fate = evaluateFateWeight(playerEntity);
    const art = scanInventoryArtifactsForApotheosis(playerEntity);
    const faithMax = getFaithMax(playerEntity);
    const witnessVal = state.debugWitnessCount ?? sceneCtx?.getNearbyWitnessCount?.() ?? 0;
    const lines = [
      `[Apotheosis] stage=${state.stage} questStep=${state.questStep} siegeWave=${state.towerSiegeWave ?? state.siegeWave ?? 0}/13 towerSiegeCleared=${state.towerSiegeCleared} storm=${isApotheosisStormActive(playerEntity)} ascended=${state.ascended} source=${state.source ?? 'none'} portfolio=${state.portfolio ?? 'none'}`,
      `Faith: ${state.faith ?? 0}/${faithMax} (cultBonus=${state.cultFaithBonus || 0}, apostasy=${state.apostasyCount || 0}/5, lastDecayDay=${state.lastFaithDecayDay ?? 'none'}, witnesses=${witnessVal}${state.debugWitnessCount != null ? ' [debug]' : ''})`,
      `Fate Weight: ${fate.count}/${fate.total} (required ${fate.required}, natural ${fate.naturalCount})`,
      `Artifacts: ${art.distinctUnequippedCount}/${REQUIRED_ARTIFACTS_COUNT} distinct unequipped in pack (equipped=${art.equippedCount})`,
    ];
    for (const tr of fate.triggers) {
      const mark = tr.fulfilled ? (tr.debugGranted ? '[~]' : '[x]') : '[ ]';
      lines.push(`  ${mark} ${tr.id}: ${tr.name} (${tr.progressText})`);
    }
    return lines.join('\n');
  }
  if (sub === 'faith') {
    const st = ensureApotheosisState(playerEntity);
    const faithMax = getFaithMax(playerEntity);
    const arg = args[1];
    if (arg == null || String(arg).toLowerCase() === 'get') {
      return `Faith: ${st.faith ?? 0}/${faithMax} (cultBonus=${st.cultFaithBonus || 0})`;
    }
    if (String(arg).toLowerCase() === 'max') {
      st.faith = faithMax;
      return `Set Faith to maximum: ${st.faith}/${faithMax}.`;
    }
    const val = parseInt(arg, 10);
    if (!Number.isFinite(val)) return 'Usage: apo faith [amount | max]';
    st.faith = Math.max(0, Math.min(faithMax, val));
    return `Set Faith to ${st.faith}/${faithMax}.`;
  }
  if (sub === 'decay') {
    const st = ensureApotheosisState(playerEntity);
    if (!st.ascended && st.stage !== APOTHEOSIS_STAGES.ASCENDED) {
      return 'Mythic Decay applies once Ascended to Godhood.';
    }
    const days = Math.max(1, Math.min(365, parseInt(args[1] ?? '1', 10) || 1));
    let nowMin = 0;
    try {
      nowMin = worldMinutes() || 0;
    } catch {
      nowMin = 0;
    }
    const res = tickApotheosisMythicDecay(playerEntity, nowMin, { daysOverride: days });
    return `[Apotheosis] Mythic Decay (${days} day(s)): decayedDays=${res.decayedDays}, faithLost=${res.faithLost}, orderBonus=${res.orderBonus}, faith=${res.faithBefore}->${res.faithAfter}/${getFaithMax(playerEntity)}.`;
  }
  if (sub === 'witness') {
    const st = ensureApotheosisState(playerEntity);
    const raw = args[1];
    if (raw == null) {
      return `Witness override: ${st.debugWitnessCount ?? 'none (live scene count)'}.`;
    }
    const clean = String(raw).toLowerCase();
    if (clean === 'clear' || clean === 'auto' || clean === 'live' || clean === 'off' || clean === 'none') {
      st.debugWitnessCount = null;
      return 'Cleared debug witness override (using live scene witness count).';
    }
    const MAX_DEBUG_WITNESS_COUNT = 999;
    const n = parseInt(raw, 10);
    if (!Number.isFinite(n) || n < 0) return 'Usage: apo witness [count | clear]';
    st.debugWitnessCount = Math.min(MAX_DEBUG_WITNESS_COUNT, n);
    return `Set debug witness override to ${st.debugWitnessCount}.`;
  }
  if (sub === 'aurbis') {
    const line = args.slice(1).join(' ').trim();
    if (!line) return 'Usage: apo aurbis <command...>';
    const res = await executeAurbisCommand(line, playerEntity);
    if (!res.ok) return `[Scroll of Aurbis] ${res.error}`;
    const witnessNote = res.witnessDelta
      ? `, witness ${res.witnessDelta > 0 ? '+' : ''}${res.witnessDelta}`
      : '';
    const infNote = res.witnessInfluenceDelta
      ? `, influence ${res.witnessInfluenceDelta > 0 ? '+' : ''}${res.witnessInfluenceDelta}%`
      : '';
    const apoNote = res.apostasyCount > 0 ? `, apostasy=${res.apostasyCount}/5` : '';
    const head = `[Scroll of Aurbis] (-${res.faithSpent} Faith${witnessNote}${infNote}${apoNote}; Faith=${res.newFaith}/${res.faithMax})`;
    return res.output ? `${head}\n${res.output}` : head;
  }
  if (sub === 'artifacts' || sub === 'arts') {
    const count = args[1] != null ? Math.max(1, Math.min(23, parseInt(args[1], 10) || 15)) : 15;
    const res = grantArtifactPack(playerEntity, count);
    return `Added ${res.added} distinct canonical artifact(s) to inventory. Unequipped distinct artifacts: ${res.totalDistinctUnequipped}/${REQUIRED_ARTIFACTS_COUNT}.`;
  }
  if (sub === 'fate') {
    const mode = String(args[1] ?? 'ready').toLowerCase();
    const target = mode === 'full' ? TOTAL_FATE_TRIGGERS : REQUIRED_FATE_WEIGHT;
    const fate = setDebugFateWeight(playerEntity, target);
    return `Debug Fate Weight override applied (${target}). Active Fate Weight: ${fate.count}/${fate.total} (natural=${fate.naturalCount}, ready=${fate.ready}).`;
  }
  if (sub === 'mantella') {
    const opt = String(args[1] ?? '').toLowerCase();
    const st = ensureApotheosisState(playerEntity);
    if (st.stage !== APOTHEOSIS_STAGES.MORTAL || st.ascended || st.questlineStarted) {
      resetApotheosisForDebug(playerEntity);
    }
    const fate = evaluateFateWeight(playerEntity);
    if (!fate.ready) setDebugFateWeight(playerEntity, REQUIRED_FATE_WEIGHT);
    if (opt === 'usurp') {
      const res = startApotheosisFromMantella(playerEntity);
      if (!res.ok) return res.error ?? 'Unable to usurp Mantella.';
      return res.notice;
    }
    const opened = sceneCtx?.apotheosisMantellaFork?.();
    if (opened) return 'Opened Mantellan Crux Apotheosis fork dialog.';
    const res = startApotheosisFromMantella(playerEntity);
    return res.ok ? res.notice : (res.error ?? 'Mantella fork unavailable here.');
  }
  if (sub === 'tp') {
    const dest = String(args[1] ?? 'direnni').toLowerCase();
    if (dest === 'direnni' || dest === 'tower') {
      if (!sceneCtx?.tele2loc) return 'Scene teleport unavailable.';
      return await sceneCtx.tele2loc('Direnni Tower');
    }
    if (dest === 'mantella' || dest === 'crux') {
      if (sceneCtx?.apotheosisEnterMantellaCrux) {
        return await sceneCtx.apotheosisEnterMantellaCrux(args[2]);
      }
      if (!sceneCtx?.tele2loc) return 'Scene teleport unavailable.';
      return await sceneCtx.tele2loc('Mantellan Crux');
    }
    if (dest === 'zerostone' || dest === 'zero') {
      if (!sceneCtx?.apotheosisTeleportZeroStone) return 'Zero Stone teleport unavailable.';
      return await sceneCtx.apotheosisTeleportZeroStone();
    }
    if (dest === 'orrery' || dest === 'shadow') {
      const st = ensureApotheosisState(playerEntity);
      if (st.stage === APOTHEOSIS_STAGES.MORTAL) {
        if (!evaluateFateWeight(playerEntity).ready) setDebugFateWeight(playerEntity, REQUIRED_FATE_WEIGHT);
        startApotheosisQuestline(playerEntity, { source: APOTHEOSIS_SOURCES.MANTELLA });
      }
      advanceApotheosisQuestStep(playerEntity, APOTHEOSIS_QUEST_STEPS.SHADOW_DUEL, { towerSiegeCleared: true, siegeWave: 13 });
      if (!sceneCtx?.apotheosisEnterOrrery) return 'Cut Clockwork Orrery transition unavailable.';
      const ok = await sceneCtx.apotheosisEnterOrrery();
      return ok ? 'Entered the Cut Clockwork Orrery (Shadow of the Agent arena).' : 'Failed to enter Cut Clockwork Orrery.';
    }
    if (dest === 'daedra' || dest === 'hatch' || dest === 'player' || dest === 'temple' || dest === 'undercroft' || dest === 'altar' || dest === 'shrine') {
      if (!sceneCtx?.teleportCultTarget) return 'Cult local teleport unavailable (load a settlement first).';
      const res = await sceneCtx.teleportCultTarget(dest);
      return res?.message ?? (res?.ok ? `Teleported near ${dest}.` : `Target "${dest}" not found in this settlement.`);
    }
    return 'Usage: apo tp <direnni | zerostone | mantella | orrery | daedra | player | temple | altar | shrine>';
  }
  if (sub === 'quest') {
    const step = String(args[1] ?? 'start').toLowerCase();
    const st = ensureApotheosisState(playerEntity);
    if (step === 'start') {
      if (!evaluateFateWeight(playerEntity).ready) setDebugFateWeight(playerEntity, REQUIRED_FATE_WEIGHT);
      const res = startApotheosisQuestline(playerEntity, { source: st.source ?? APOTHEOSIS_SOURCES.MANTELLA });
      return res.ok ? res.notice : (res.error ?? 'Failed to start questline.');
    }
    if (step === 'siege' || step === 'wave13') {
      if (st.stage === APOTHEOSIS_STAGES.MORTAL) {
        if (!evaluateFateWeight(playerEntity).ready) setDebugFateWeight(playerEntity, REQUIRED_FATE_WEIGHT);
        startApotheosisQuestline(playerEntity, { source: APOTHEOSIS_SOURCES.MANTELLA });
      }
      const targetWave = step === 'wave13' ? 13 : 1;
      st.towerSiegeCleared = false;
      const started = sceneCtx?.apotheosisStartSiege?.(targetWave);
      return started ? `Started Direnni siege at wave ${targetWave}/13.` : 'Failed to start siege (exterior scene unavailable).';
    }
    if (step === 'tower') {
      if (st.stage === APOTHEOSIS_STAGES.MORTAL) {
        if (!evaluateFateWeight(playerEntity).ready) setDebugFateWeight(playerEntity, REQUIRED_FATE_WEIGHT);
        startApotheosisQuestline(playerEntity, { source: APOTHEOSIS_SOURCES.MANTELLA });
      }
      advanceApotheosisQuestStep(playerEntity, APOTHEOSIS_QUEST_STEPS.TOWER_INTERIOR, { towerSiegeCleared: true, siegeWave: 13 });
      return 'Siege marked cleared. Direnni Tower interior hard-mode armed (seek the Zero Stone inside Direnni Tower).';
    }
    if (step === 'zerostone' || step === 'zero') {
      if (sceneCtx?.apotheosisTeleportZeroStone) {
        return await sceneCtx.apotheosisTeleportZeroStone();
      }
      if (st.stage === APOTHEOSIS_STAGES.MORTAL) {
        if (!evaluateFateWeight(playerEntity).ready) setDebugFateWeight(playerEntity, REQUIRED_FATE_WEIGHT);
        startApotheosisQuestline(playerEntity, { source: st.source ?? APOTHEOSIS_SOURCES.MANTELLA });
      }
      advanceApotheosisQuestStep(playerEntity, APOTHEOSIS_QUEST_STEPS.TOWER_INTERIOR, { towerSiegeCleared: true, siegeWave: 13 });
      return 'Direnni Tower interior hard-mode armed (Zero Stone teleport unavailable).';
    }
    if (step === 'shadow') {
      if (st.stage === APOTHEOSIS_STAGES.MORTAL) {
        if (!evaluateFateWeight(playerEntity).ready) setDebugFateWeight(playerEntity, REQUIRED_FATE_WEIGHT);
        startApotheosisQuestline(playerEntity, { source: APOTHEOSIS_SOURCES.MANTELLA });
      }
      advanceApotheosisQuestStep(playerEntity, APOTHEOSIS_QUEST_STEPS.SHADOW_DUEL, { towerSiegeCleared: true, siegeWave: 13 });
      const ok = await sceneCtx?.apotheosisEnterOrrery?.();
      return ok ? 'Entered Cut Clockwork Orrery for Shadow of the Agent duel.' : 'Step set to shadow_duel.';
    }
    if (step === 'complete') {
      if (st.stage === APOTHEOSIS_STAGES.MORTAL) {
        if (!evaluateFateWeight(playerEntity).ready) setDebugFateWeight(playerEntity, REQUIRED_FATE_WEIGHT);
        startApotheosisQuestline(playerEntity, { source: APOTHEOSIS_SOURCES.MANTELLA });
      }
      completeApotheosisQuestline(playerEntity);
      return 'Apotheosis trial completed. Open Pause -> Apotheosis to claim your Divine Portfolio.';
    }
    return 'Usage: apo quest <start | siege | wave13 | tower | zerostone | shadow | complete>';
  }
  if (sub === 'rebirth') {
    const st = ensureApotheosisState(playerEntity);
    if (!st.ascended && st.stage !== APOTHEOSIS_STAGES.ASCENDED) {
      return 'Divine rebirth requires Ascended Godhood first (claim a Portfolio or run apo quest complete).';
    }
    forcePlayerDeath(playerEntity);
    return 'Triggered Ascended God death -> +1 day golden-white rebirth on the spot (live foes despawned, full heal).';
  }
  if (sub === 'set') {
    const res = applyApotheosisDebugSet(playerEntity, args[1], args[2]);
    if (!res.ok) return res.error;
    return `Set ${res.metric}=${res.val}. Fate Weight: ${res.fate.count}/${res.fate.total} (natural=${res.fate.naturalCount}, ready=${res.fate.ready}).`;
  }
  if (sub === 'champion' || sub === 'champions') {
    const arg = String(args[1] ?? '').toLowerCase();
    if (arg === 'clear' || arg === 'dismiss') {
      clearApotheosisChampions();
      return 'Dismissed all active Divine Champions.';
    }
    if (arg === 'hurt') {
      const pct = Math.max(1, Math.min(99, parseInt(args[2] ?? '40', 10) || 40));
      const bodies = sceneCtx?.getChampionBodies?.() ?? [];
      let n = 0;
      for (const b of bodies) {
        if (!b || b.dead || !b.entity || !(b.entity.maxHealth > 0)) continue;
        b.entity.health = Math.max(1, Math.round((b.entity.maxHealth * pct) / 100));
        n++;
      }
      for (const c of getActiveApotheosisChampions()) {
        if (c.maxHealth > 0) c.health = Math.max(1, Math.round((c.maxHealth * pct) / 100));
      }
      return n > 0
        ? `Set ${n} live Divine Champion(s) to ${pct}% HP.`
        : 'No live Divine Champion bodies in scene (summon one with apo champion).';
    }
    if (arg === 'status' || arg === 'list') {
      const now = Math.floor(worldMinutes());
      const active = getActiveApotheosisChampions();
      if (!active.length) return 'No active Divine Champions.';
      return active.map((c) => {
        const rem = Math.max(0, Math.round((c.expiresAtMinutes ?? now) - now));
        const auraLabel = getChampionAuraInfo(c.portfolio).label();
        return `${c.title} (Rank ${c.romanRank}: HP x${c.healthMult}, DMG x${c.damageScale}, ${rem}m left) [Aura: ${auraLabel}]`;
      }).join(' | ');
    }
    if (sub === 'champions' || arg === 'party' || arg === '4') {
      return handleSummonChampionCommand(4);
    }
    return handleSummonChampionCommand(1);
  }
  if (sub === 'pantheon') {
    const nowMin = Math.floor(worldMinutes());
    const act = String(args[1] ?? 'status').toLowerCase();
    const p = ensurePantheonState(playerEntity, { nowMinutes: nowMin });
    if (!p) return 'Ascend and choose a Portfolio first.';
    if (act === 'tick') {
      const days = Math.max(1, Math.min(30, parseInt(args[2] ?? '1', 10) || 1));
      const res = tickPantheonDay(playerEntity, nowMin, { daysOverride: days });
      return `Pantheon simulated ${res.daysProcessed} day(s), ${res.aiMoves} deity move(s) across ${PANTHEON_DEITIES.length} AI deities.`;
    }
    if (act === 'log') {
      const filterArg = String(args[2] ?? 'all').toLowerCase();
      const rows = queryPantheonChronicle(playerEntity, { filter: filterArg, search: args.slice(3).join(' ') }).slice(0, 12);
      return rows.length ? rows.map((r) => `[Day ${r.day}] ${r.text}`).join('\n') : 'Chronicle is empty.';
    }
    if (act === 'rep') {
      const d = getPantheonDeity(args[2]);
      const delta = parseInt(args[3] ?? '0', 10);
      if (!d || Number.isNaN(delta)) return 'Usage: apo pantheon rep <godId> <delta>';
      const res = changeDeityRelation(playerEntity, d.id, delta, { nowMinutes: nowMin });
      return `${d.name}: relation ${res.relation} (${res.status})${res.brokeGrace ? ' [GRACE BROKEN]' : ''}.`;
    }
    if (act === 'offer') {
      const res = sendDivineOffering(playerEntity, args[2], { nowMinutes: nowMin, force: true });
      return res.ok ? `Sent debug offering to ${res.deityId} (free): relation=${res.relation}, faith=${res.faith}` : res.error;
    }
    if (act === 'pact') {
      const res = proposeDivinePact(playerEntity, args[2], { nowMinutes: nowMin, force: true });
      return res.ok ? `Signed debug pact with ${res.deityId} (free): relation=${res.relation}, faith=${res.faith}` : res.error;
    }
    if (act === 'ally') {
      const res = forgeDivineAlliance(playerEntity, args[2], { nowMinutes: nowMin, force: true });
      return res.ok ? `Forged debug alliance with ${res.deityId} (free): relation=${res.relation}, faith=${res.faith}` : res.error;
    }
    if (act === 'war') {
      const res = declareHolyWar(playerEntity, args[2], { nowMinutes: nowMin, force: true });
      return res.ok ? `Debug Holy War declared on ${res.deityId} (free): relation=${res.relation}, faith=${res.faith}` : res.error;
    }
    if (act === 'truce') {
      const res = offerDivineTruce(playerEntity, args[2], { nowMinutes: nowMin, force: true });
      return res.ok ? `Debug 30-day Truce with ${res.deityId} (free): relation=${res.relation}, faith=${res.faith}` : res.error;
    }
    if (act === 'discord') {
      const res = sowDivineDiscord(playerEntity, args[2], args[3], { nowMinutes: nowMin, force: true });
      return res.ok ? `Sowed debug discord between ${res.pair[0]} & ${res.pair[1]} (free, mutual=${res.interRelation}, faith=${res.faith})` : res.error;
    }
    const single = act !== 'status' ? getPantheonDeity(act) : null;
    if (single) {
      const e = p.deities[single.id];
      const gr = getDeityGraceInfo(playerEntity, single.id, nowMin);
      const truceCost = computeDivineTruceCost(playerEntity, single.id);
      return `${single.name} (${single.kind}): rel=${e.relation}, status=${e.status}${gr.active ? ` [Grace ${gr.remainingDays}d]` : ''}, truceCost=${truceCost} Faith`;
    }
    const gSum = getGlobalInfluenceSummary(playerEntity);
    const lines = PANTHEON_DEITIES.map((d) => {
      const e = p.deities[d.id];
      const gr = getDeityGraceInfo(playerEntity, d.id, nowMin);
      return `${d.id}: rel=${e.relation} (${e.status}${gr.active ? `, grace ${gr.remainingDays}d` : ''}) avg=${gSum.avgShares[d.id] ?? 0}%`;
    });
    return `Player global cult avg=${gSum.avgShares.player ?? 0}% (dom=${gSum.dominatedCounts.player ?? 0}/71 regions)\n${lines.join('\n')}`;
  }
  if (sub === 'influence') {
    const act = String(args[1] ?? '').toLowerCase();
    if (act === 'demo' || act === 'seed') {
      const sample = [
        [17, 'player', 68],
        [1, 'player', 56],
        [16, 'akatosh', 58],
        [20, 'azura', 62],
        [23, 'mehrunes_dagon', 65],
        [26, 'molag_bal', 60],
        [62, 'player', 54],
        [63, 'stendarr', 60],
        [64, 'kynareth', 58],
        [65, 'mehrunes_dagon', 66],
        [66, 'azura', 55],
        [67, 'nocturnal', 59],
        [68, 'boethiah', 57],
        [69, 'molag_bal', 61],
        [70, 'akatosh', 64],
      ];
      for (const [regIdx, holder, share] of sample) {
        setRegionInfluenceShare(playerEntity, regIdx, holder, share);
      }
      return `Seeded Phase 4.3 map demo influence across ${sample.length} Iliac Bay & Tamriel regions (press M then G).`;
    }
    if (act === 'set') {
      const regIdx = parseInt(args[2] ?? '17', 10);
      const holder = String(args[3] ?? 'player').toLowerCase();
      const share = parseFloat(args[4] ?? '0');
      const res = setRegionInfluenceShare(playerEntity, regIdx, holder, share);
      return res ? `${res.regionName} (#${res.regionIndex}): leader=${res.leaderId} (${res.leaderShare}%), player=${res.playerShare}%` : 'Failed to update influence.';
    }
    const regIdx = args[1] != null ? parseInt(args[1], 10) : (sceneCtx?.getRegionIndex?.() ?? 17);
    const info = getRegionInfluence(playerEntity, regIdx);
    const breakdown = info.sorted.map(([k, v]) => `${k}:${v}%`).join(', ');
    return `${info.regionName} (#${info.regionIndex}${info.isProvince ? ' Province' : ''}): ${breakdown}`;
  }
  if (sub === 'geopolitics') {
    const nowMin = Math.floor(worldMinutes());
    const mode = String(args[1] ?? '').toLowerCase();
    const rA = parseInt(args[2] ?? '', 10);
    const rB = parseInt(args[3] ?? '', 10);
    if (mode === 'war') {
      const res = igniteRegionWar(playerEntity, rA, rB, { nowMinutes: nowMin, force: true });
      return res.ok ? `Debug Divine War ignited between regions ${rA} and ${rB} (free).` : res.error;
    }
    if (mode === 'peace') {
      const res = enforceRegionPeace(playerEntity, rA, rB, { nowMinutes: nowMin, force: true });
      return res.ok ? `Debug Divine Peace enforced between regions ${rA} and ${rB} (free).` : res.error;
    }
    return 'Usage: apo geopolitics <war|peace> <regionA> <regionB>';
  }
  if (sub === 'cult') {
    const nowMin = Math.floor(worldMinutes());
    const act = String(args[1] ?? 'status').toLowerCase();
    const cityInfo = sceneCtx?.getCultCity?.() ?? null;
    const reg = Number.isInteger(cityInfo?.regionIndex) ? cityInfo.regionIndex : (Number.isInteger(playerEntity?.currentRegionIndex) ? playerEntity.currentRegionIndex : 17);
    const cityMapId = cityInfo?.mapId || (reg + 1000);
    const cityName = cityInfo?.locationName || `Region #${reg}`;
    ensureCultState(playerEntity);
    ensureCityCultSites(playerEntity, { mapId: cityMapId, regionIndex: reg, locationName: cityName, temples: [] });

    const resolveTargetSite = (rawArg) => {
      const a = String(rawArg ?? '').trim();
      if (a && getCultSite(playerEntity, a)) return getCultSite(playerEntity, a);
      const cityList = getCityCultSites(playerEntity, cityMapId);
      const allList = getAllCultSites(playerEntity);
      const low = a.toLowerCase();
      if (!low || low === 'daedra' || low === 'hatch' || low === 'sanctuary') {
        return cityList.find((s) => s.kind === 'sanctuary') ?? allList.find((s) => s.kind === 'sanctuary') ?? null;
      }
      if (low === 'temple') {
        let tpl = cityList.find((s) => s.kind === 'temple') ?? allList.find((s) => s.kind === 'temple') ?? null;
        if (!tpl) {
          ensureCityCultSites(playerEntity, {
            mapId: cityMapId,
            regionIndex: reg,
            locationName: cityName,
            temples: [{ buildingKey: 1, factionId: 33, name: `${cityName} Temple` }],
          });
          tpl = getCityCultSites(playerEntity, cityMapId).find((s) => s.kind === 'temple') ?? null;
        }
        return tpl;
      }
      return cityList.find((s) => s.siteKey.toLowerCase().includes(low)) ?? allList.find((s) => s.siteKey.toLowerCase().includes(low)) ?? null;
    };

    if (act === 'found') {
      const targetMapId = args[2] != null && /^\d+$/.test(args[2]) ? parseInt(args[2], 10) : cityMapId;
      const res = foundPlayerUndergroundSanctuary(playerEntity, {
        mapId: targetMapId,
        regionIndex: reg,
        locationName: cityName,
        nowMinutes: nowMin,
        force: true,
      });
      return res.ok ? `Founded Cult Undercroft (${res.site.siteKey}) in ${res.site.locationName} (reg=${res.site.regionIndex}).` : res.reason;
    }
    if (act === 'key') {
      const site = resolveTargetSite(args[2]);
      const mode = String(args[3] ?? 'pickpocket').toLowerCase() === 'loot' ? 'loot' : 'pickpocket';
      if (!site) return 'Target sanctuary site not found.';
      const res = obtainSanctuaryKeyFromGatekeeper(playerEntity, site.siteKey, mode, { skillOverride: 100, rng: () => 0 });
      return res.ok ? `${site.siteKey}: ${res.message} (alarm=${!!site.alarmTriggered})` : res.reason;
    }
    if (act === 'unlock') {
      const site = resolveTargetSite(args[2]);
      const method = String(args[3] ?? 'lockpick').toLowerCase();
      if (!site) return 'Target sanctuary site not found.';
      const res = attemptUnlockSanctuaryHatch(playerEntity, site.siteKey, method, { force: true, nowMinutes: nowMin });
      return `${site.siteKey}: unlocked=${res.unlocked}, alarm=${!!site.alarmTriggered}, method=${method}${res.ok ? '' : ` (${res.reason})`}`;
    }
    if (act === 'clear') {
      const site = resolveTargetSite(args[2]);
      if (!site) return 'Target site not found.';
      clearSiteGuardians(playerEntity, site.siteKey);
      return `${site.siteKey}: Guardians marked cleared (guardiansCleared=true).`;
    }
    if (act === 'consecrate') {
      const site = resolveTargetSite(args[2]);
      const mode = String(args[3] ?? 'force').toLowerCase();
      if (!site) return 'Target site not found.';
      const res = mode === 'peaceful'
        ? dedicateSitePeacefully(playerEntity, site.siteKey, { nowMinutes: nowMin, force: true })
        : consecrateSiteByForce(playerEntity, site.siteKey, { nowMinutes: nowMin, force: true });
      return res.ok ? `${site.siteKey}: consecrated (${res.mode}) -> owner=${res.site.ownerId}, tier=${res.site.tier}.` : res.reason;
    }
    if (act === 'upgrade') {
      const site = resolveTargetSite(args[2]);
      if (!site) return 'Target site not found.';
      const res = upgradeCultSite(playerEntity, site.siteKey, { nowMinutes: nowMin, force: true });
      return res.ok ? `${site.siteKey}: upgraded to Tier ${res.tier}.` : res.reason;
    }
    if (act === 'branch') {
      const site = resolveTargetSite(args[2]);
      const branchId = String(args[3] ?? 'missionary').toLowerCase();
      if (!site) return 'Target site not found.';
      const res = selectCultSiteBranch(playerEntity, site.siteKey, branchId, { force: true });
      return res.ok ? `${site.siteKey}: branch set to ${res.branch}.` : res.reason;
    }
    if (act === 'edict') {
      const rawReg = args[2];
      const targetReg = rawReg != null && /^\d+$/.test(String(rawReg)) ? parseInt(rawReg, 10) : reg;
      const edictId = String(args[3] ?? 'prosperity').toLowerCase();
      const res = proclaimRegionalEdict(playerEntity, targetReg, edictId, { nowMinutes: nowMin, force: true });
      if (!res.ok) return res.reason;
      if (res.cleared) return `Cleared Regional Edict in region #${targetReg}.`;
      let petSuffix = '';
      if (res.petitionCompleted?.completed) {
        sceneCtx?.hudSay?.(`Cult Petition Completed: +${res.petitionCompleted.faithGained} Faith, +${res.petitionCompleted.goldGained}g, +${res.petitionCompleted.influenceGained}% Influence!`);
        petSuffix = ` (Pilgrim Petition completed: +${res.petitionCompleted.faithGained} Faith, +${res.petitionCompleted.goldGained}g, +${res.petitionCompleted.influenceGained}% Influence!)`;
      }
      return `Proclaimed ${res.edict.edictId} edict in region #${targetReg} (${res.edict.daysRemaining}d remaining).${petSuffix}`;
    }
    if (act === 'tp') {
      const target = String(args[2] ?? 'daedra').toLowerCase();
      if (!['daedra', 'hatch', 'player', 'temple', 'undercroft', 'altar', 'shrine'].includes(target)) {
        return 'Usage: apo cult tp <daedra|hatch|player|temple|altar|shrine>';
      }
      if (!sceneCtx?.teleportCultTarget) return 'Cult local teleport unavailable (load a settlement first).';
      const res = await sceneCtx.teleportCultTarget(target);
      return res?.message ?? (res?.ok ? `Teleported near ${target}.` : `Target "${target}" not found in this settlement.`);
    }
    if (act === 'list') {
      const fReg = args[2] != null && /^\d+$/.test(args[2]) ? parseInt(args[2], 10) : null;
      const sites = getAllCultSites(playerEntity, { regionIndex: fReg });
      if (!sites.length) return 'No Cult sites registered.';
      return sites.map((s) => `${s.siteKey} [${s.kind}] owner=${s.ownerId} tier=${s.tier} branch=${s.branch ?? '-'} open=${!!s.unlocked} alarm=${!!s.alarmTriggered} clear=${!!s.guardiansCleared} reg=${s.regionIndex}`).join('\n');
    }
    const owned = getAllCultSites(playerEntity, { ownedOnly: true });
    const ed = getActiveRegionalEdict(playerEntity, reg);
    return `Cult Sanctums owned=${owned.length}, Passive Faith=+${getCultPassiveFaithPerDay(playerEntity)}/day, City=#${cityMapId} (${cityName}, reg=${reg}), Active Edict=${ed ? `${ed.edictId} (${ed.daysRemaining}d)` : 'none'}\nUsage: apo cult <status|list|tp|found|unlock|key|clear|consecrate|upgrade|branch|edict>`;
  }
  if (sub === 'siege') {
    const nowMin = Math.floor(worldMinutes());
    const act = String(args[1] ?? 'status').toLowerCase();
    if (act === 'start') {
      const siteKeyArg = args[2] && args[2] !== '-' ? String(args[2]) : null;
      const godId = args[3] ? String(args[3]).toLowerCase() : null;
      const cityInfo = sceneCtx?.getCultCity?.() ?? null;
      const cityMid = cityInfo?.mapId ? (Number(cityInfo.mapId) >>> 0) : 0;
      const owned = getAllCultSites(playerEntity, { ownedOnly: true });
      const hasOwnedHere = cityMid > 0
        ? owned.some((s) => (Number(s.mapId) >>> 0) === cityMid)
        : owned.length > 0;
      if (!siteKeyArg && !hasOwnedHere) {
        const reg = Number.isInteger(cityInfo?.regionIndex) ? cityInfo.regionIndex : (Number.isInteger(playerEntity?.currentRegionIndex) ? playerEntity.currentRegionIndex : 17);
        const cityMapId = cityMid || (reg + 1000);
        const cityName = cityInfo?.locationName || `Region #${reg}`;
        foundPlayerUndergroundSanctuary(playerEntity, {
          mapId: cityMapId,
          regionIndex: reg,
          locationName: cityName,
          nowMinutes: nowMin,
          force: true,
        });
      }
      const res = startCultSiteSiege(playerEntity, siteKeyArg, godId, {
        nowMinutes: nowMin,
        force: true,
        preferredMapId: cityMid || null,
      });
      if (res.ok && sceneCtx?.defendCultSiege && (!siteKeyArg || (cityMid > 0 && (Number(res.site.mapId) >>> 0) === cityMid))) {
        await sceneCtx.defendCultSiege(res.site.siteKey, { force: true });
      }
      return res.ok ? `Siege started: ${res.site.siteKey} (${res.site.name}) besieged by ${res.siege.attackerGodId} for ${res.siege.durationDays}d (${res.siege.attackerCount} vs ${res.siege.defenderCount}).` : res.reason;
    }
    if (act === 'defend') {
      const siteKey = args[2] ? String(args[2]) : null;
      if (!sceneCtx?.defendCultSiege) return 'Siege defense runtime unavailable here.';
      const res = await sceneCtx.defendCultSiege(siteKey, { force: true });
      return res?.ok ? res.message : (res?.reason ?? 'Failed to deploy to siege defense.');
    }
    if (act === 'win' || act === 'lose' || act === 'fail') {
      const active = getActiveCultSieges(playerEntity);
      const siteKey = args[2] ? String(args[2]) : (active[0]?.siteKey ?? null);
      if (!siteKey) return 'No active siege found.';
      const outcome = act === 'win' ? 'victory' : 'failed';
      const res = resolveCultSiegeOutcome(playerEntity, siteKey, outcome, { nowMinutes: nowMin });
      if (res.ok && outcome === 'failed') {
        sceneCtx?.dismissCultSiegeBattle?.(siteKey);
      }
      return res.ok ? res.message : res.reason;
    }
    const sieges = getActiveCultSieges(playerEntity);
    if (!sieges.length) return 'No active Sanctuary or Temple sieges.\nUsage: apo siege <status|start [siteKey] [godId]|defend [siteKey]|win [siteKey]|lose [siteKey]>';
    return sieges.map((s) => {
      const hrs = Math.max(1, Math.ceil((Number(s.siege?.expiresAtMinutes ?? nowMin) - nowMin) / 60));
      const rem = s.siege.remainingAttackers ?? s.siege.attackerCount;
      return `${s.siteKey} (${s.name}): attacker=${s.siege.attackerGodId}, ${hrs}h left, ${rem}/${s.siege.attackerCount} attackers vs ${s.siege.defenderCount} garrison`;
    }).join('\n');
  }
  if (sub === 'war') {
    const nowMin = Math.floor(worldMinutes());
    const curReg = sceneCtx?.getRegionIndex?.() ?? playerEntity?.currentRegionIndex ?? 17;
    const act = String(args[1] ?? 'status').toLowerCase();
    if (act === 'start' || act === 'here') {
      const godA = args[2] ? String(args[2]).toLowerCase() : 'akatosh';
      const godB = args[3] ? String(args[3]).toLowerCase() : 'mehrunes_dagon';
      const regions = act === 'here' ? [curReg] : null;
      const res = startInterDeityWar(playerEntity, godA, godB, { nowMinutes: nowMin, regions });
      return res.ok ? res.message : res.reason;
    }
    if (act === 'skirmish') {
      if (!sceneCtx?.spawnWarSkirmish) return 'War skirmish runtime unavailable here.';
      const toks = [args[2], args[3]].filter(Boolean).map((x) => String(x).toLowerCase());
      const preferKind = toks.find((x) => x === 'mundane' || x === 'divine') ?? null;
      if (toks.includes('ask') || toks.includes('reset')) {
        const curWar = getActiveWarForRegion(playerEntity, curReg, { preferKind });
        if (curWar) setWarPlayerStance(playerEntity, curWar, null);
      }
      const res = sceneCtx.spawnWarSkirmish({ force: true, preferKind });
      const stStr = res?.warDesc?.playerStance ?? 'undeclared';
      return res?.ok
        ? `Spawned Wilderness War Skirmish (${res.warDesc?.warKind ?? 'war'}: ${res.warDesc?.sideAName ?? 'A'} vs ${res.warDesc?.sideBName ?? 'B'}, stance=${stStr}).`
        : (res?.reason ?? 'Could not spawn war skirmish.');
    }
    if (act === 'support') {
      const wars = getActiveGodWars(playerEntity);
      const godId = args[2] ? String(args[2]).toLowerCase() : wars[0]?.godA;
      const warId = args[3] ?? wars[0]?.id;
      const res = supportGodWarSide(playerEntity, warId, godId, { nowMinutes: nowMin, force: true });
      return res.ok ? res.message : res.reason;
    }
    if (act === 'truce' || act === 'clear') {
      const wars = [...getActiveGodWars(playerEntity)];
      if (!wars.length) return 'No active Inter-Deity Religious Wars.';
      if (act === 'clear' || String(args[2] ?? '').toLowerCase() === 'all') {
        for (const w of wars) enforceGodWarTruce(playerEntity, w.id, { nowMinutes: nowMin, force: true });
        return `Cleared ${wars.length} active Inter-Deity Religious War(s).`;
      }
      const warId = args[2] ?? wars[0]?.id;
      const res = enforceGodWarTruce(playerEntity, warId, { nowMinutes: nowMin, force: true });
      return res.ok ? res.message : res.reason;
    }
    if (act === 'stance') {
      const localWar = getActiveWarForRegion(playerEntity, curReg);
      if (!localWar) return `No active Divine or Mundane war in region #${curReg}.`;
      const targetStance = String(args[2] ?? 'reset').trim();
      const map = { sidea: 'sideA', sideb: 'sideB', peace: 'peace', watch: 'watch', reset: null };
      const key = targetStance.toLowerCase();
      if (!(key in map)) return 'Usage: apo war stance <sideA|sideB|peace|watch|reset>';
      setWarPlayerStance(playerEntity, localWar, map[key]);
      return `Region #${curReg} (${localWar.warKind}) war stance -> ${map[key] ?? 'undeclared (reset)'}.`;
    }
    if (act === 'pacify') {
      const localWar = getActiveWarForRegion(playerEntity, curReg);
      if (!localWar) return `No active Divine or Mundane war in region #${curReg}.`;
      const degMap = {
        triumph: 'TRIUMPH',
        success: 'SUCCESS',
        partial: 'PARTIAL',
        fail: 'FAILURE',
        failure: 'FAILURE',
        critfail: 'CRITICAL_FAILURE',
      };
      const rawDeg = args[2] ? String(args[2]).toLowerCase() : null;
      const forcedDegree = rawDeg && degMap[rawDeg] ? degMap[rawDeg] : null;
      const res = resolveWarSkirmishPacify(playerEntity, localWar, { nowMinutes: nowMin, force: true, forcedDegree });
      return res.ok
        ? `Pacify result: degree=${res.degree}, pacified=${res.pacified}, count=${res.pacifiedCount}/3, warEndedEarly=${!!res.warEndedEarly}, stance=${res.skirmishStance}`
        : res.reason;
    }
    if (act === 'cooldown') {
      const cult = ensureCultState(playerEntity);
      if (String(args[2] ?? '').toLowerCase() === 'clear') {
        cult.lastWarSkirmishMinutes = -999999;
        return 'Cleared wilderness war skirmish cooldown (ready to spawn immediately).';
      }
      const cfg = getApotheosisSiegeConfig();
      const lastMin = Number(cult?.lastWarSkirmishMinutes ?? -999999);
      const waitMin = Math.max(0, Math.ceil((lastMin + cfg.skirmishCooldownMinutes) - nowMin));
      return `War Skirmish Cooldown (${cfg.tier}): ${waitMin}m remaining (limit=${cfg.skirmishCooldownMinutes}m, interruptChance=${Math.round(cfg.fastTravelInterruptChance * 100)}%).`;
    }
    const wars = getActiveGodWars(playerEntity);
    const localWar = getActiveWarForRegion(playerEntity, curReg);
    const lines = wars.length
      ? wars.map((w) => `${w.id}: ${w.godA} vs ${w.godB} (${w.daysRemaining}d left, regions=[${w.regions.join(',')}], stance=${w.playerStance ?? 'none'})`)
      : ['No active Inter-Deity Religious Wars.'];
    lines.push(localWar
      ? `Current Region #${curReg}: ${localWar.warKind} war (${localWar.sideAName} vs ${localWar.sideBName}), stance=${localWar.playerStance ?? 'none'}, pacified=${localWar.pacifiedCount}/3`
      : `Current Region #${curReg}: at peace.`);
    lines.push('Usage: apo war <status|start [gA] [gB]|here [gA] [gB]|skirmish [divine|mundane]|support <godId>|truce [all|<warId>]|clear|stance <sideA|sideB|peace|watch|reset>|pacify [triumph|success|partial|fail|critfail]|cooldown [clear]>');
    return lines.join('\n');
  }
  if (sub === 'portfolio') {
    const pId = String(args[1] ?? '').toLowerCase();
    if (!['war', 'magic', 'shadows', 'order'].includes(pId)) {
      const st = ensureApotheosisState(playerEntity);
      return `Current Portfolio: ${st.portfolio ?? 'none'}. Usage: apo portfolio <war|magic|shadows|order>`;
    }
    const res = selectApotheosisPortfolio(playerEntity, pId, { free: true, nowMinutes: Math.floor(worldMinutes()) });
    if (!res.ok) return res.error ?? 'Failed to switch Portfolio.';
    surfacePlayer?.();
    return `Switched Portfolio to ${pId.toUpperCase()} (free QA switch). Champion Aura: ${getChampionAuraInfo(pId).label()}`;
  }
  if (sub === 'preach') {
    const nowMin = Math.floor(worldMinutes());
    const curReg = sceneCtx?.getRegionIndex?.() ?? playerEntity?.currentRegionIndex ?? 17;
    const arg1 = String(args[1] ?? '').toLowerCase();
    if (arg1 === 'status') {
      const st = getPreachStatus(playerEntity, { nowMinutes: nowMin });
      const inf = getRegionInfluence(playerEntity, curReg);
      return `Preach: ${st.usedToday}/${st.dailyCap} used today (${st.remainingToday} left), portfolio=${st.portfolio ?? 'none'}, apostasy=${st.apostasyCount}/5, region #${curReg} (${inf.regionName}) Your Cult=${inf.playerShare}%`;
    }
    if (arg1 === 'reset') {
      resetPreachDailyForDebug(playerEntity);
      return 'Reset daily Townsfolk Preaching quota (0/5 used today).';
    }
    const toneMap = { polite: 0, normal: 1, blunt: 2 };
    const toneIdx = arg1 in toneMap ? toneMap[arg1] : 1;
    const forcedOutcome = String((arg1 in toneMap ? args[2] : args[1]) ?? '').toLowerCase();
    const rngFn = forcedOutcome === 'crit'
      ? () => 0.01
      : forcedOutcome === 'success'
        ? () => 0.45
        : forcedOutcome === 'fail'
          ? () => 0.99
          : Math.random;
    const npcTag = `debug_npc_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const res = attemptTownsfolkPreach(playerEntity, {
      npcId: npcTag,
      npcName: 'Townsfolk',
      regionIndex: curReg,
      tone: toneIdx,
      personality: playerEntity.stats?.personality ?? 50,
      etiquette: playerEntity.skills?.[SKILLS.Etiquette] ?? 25,
      streetwise: playerEntity.skills?.[SKILLS.Streetwise] ?? 25,
      nowMinutes: nowMin,
      rng: rngFn,
    });
    if (!res.ok) return res.reply;
    return `[Preach ${res.outcome.toUpperCase()} | chance=${res.chancePct}% | left=${res.remainingToday}/5 | Cult=${res.regionShareAfter}%]\n${res.reply}`;
  }
  if (sub === 'apostasy') {
    const act = String(args[1] ?? 'get').toLowerCase();
    const st = ensureApotheosisState(playerEntity);
    if (act === 'clear' || act === 'reset') {
      clearApotheosisApostasy(playerEntity, Infinity);
      return 'Cleared all Apostasy stacks (0/5).';
    }
    if (act === 'set') {
      const n = Math.max(0, Math.min(5, parseInt(args[2] ?? '0', 10) || 0));
      st.apostasyCount = n;
      return `Set Apostasy stacks to ${st.apostasyCount}/5 (-${st.apostasyCount * 10}% Faith gain).`;
    }
    const info = getApotheosisApostasyInfo(playerEntity);
    return info
      ? `Apostasy: ${info.stacks}/${info.maxStacks} (-${info.faithPenaltyPct}% Faith gain, -${info.preachPenaltyPct}% Preach chance). Commune at your Altar to cleanse 1/day.`
      : 'Apostasy: 0/5 (no penalty).';
  }
  if (sub === 'hunt') {
    const nowMin = Math.floor(worldMinutes());
    const act = String(args[1] ?? 'status').toLowerCase();
    if (act === 'cooldown' && String(args[2] ?? '').toLowerCase() === 'clear') {
      clearChampionHuntCooldown(playerEntity);
      return 'Cleared Hostile Champion Hunt cooldown.';
    }
    if (act === 'spawn') {
      const godId = args[2] ? String(args[2]).toLowerCase() : null;
      if (!sceneCtx?.spawnChampionHunt) {
        return 'Champion Hunt spawner unavailable in this scene.';
      }
      Promise.resolve(sceneCtx.spawnChampionHunt({ godId, nowMinutes: nowMin })).then((res) => {
        if (res?.message) sceneCtx.hudSay?.(res.message);
      });
      return `Dispatching Hostile Champion Hunt${godId ? ` (${godId})` : ''}...`;
    }
    const st = getChampionHuntStatus(playerEntity, nowMin);
    const remHrs = Math.ceil(st.cooldownRemainingMinutes / 60);
    const godsList = st.eligibleDeities.length > 0
      ? st.eligibleDeities.map((d) => `${d.id}(${d.status}:${d.relation})`).join(', ')
      : 'none';
    return [
      `Champion Hunt: ascended=${st.ascended}, hostility=${st.hostilityMode}, cooldown=${st.cooldownRemainingMinutes > 0 ? `${remHrs}h left` : 'ready'} (base ${Math.round(st.cooldownMinutes / 1440 * 10) / 10}d)`,
      `Living Tamriel encounterScale=${st.encounterScale} -> ${st.acolyteRange[0]}-${st.acolyteRange[1]} Acolytes`,
      `Eligible War/Hostile Deities (${st.eligibleDeities.length}): ${godsList}`,
      `Judged Tally: ${st.judged.executed} Executed, ${st.judged.spared} Spared, ${st.judged.converted} Converted`,
      'Usage: apo hunt [status | spawn [godId] | cooldown clear]',
    ].join('\n');
  }
  if (sub === 'judge') {
    if (!sceneCtx?.judgeNearestChampion) {
      return 'Champion Judgment unavailable in this scene.';
    }
    const res = sceneCtx.judgeNearestChampion();
    return res?.message ?? 'Judgment invoked.';
  }
  if (sub === 'crisis') {
    const nowMin = Math.floor(worldMinutes());
    const act = String(args[1] ?? 'status').toLowerCase();
    if (act === 'clear') {
      const eg = ensureEndgameState(playerEntity);
      if (eg) {
        eg.coalitionActive = false;
        eg.coalitionDeities = [];
        eg.belowThresholdDays = 0;
        eg.totalWarActive = false;
        eg.totalWarBelowDays = 0;
        eg.preTotalWarAllies = [];
        eg.gauntletUnlocked = false;
        eg.coalitionBroken = false;
        eg.supremeGod = false;
        eg.supremeAtMinutes = null;
        eg.trialWins = 0;
        eg.avatarsDefeated = [];
        eg.activeTrial = null;
        eg.hideRadiance = false;
        eg.godWeaponForged = false;
        eg.godWeaponName = null;
      }
      return 'Reset Endgame Crisis, Total War, Gauntlet & Supreme God state.';
    }
    if (act === 'seed') {
      const rawN = parseInt(args[2] ?? '36', 10);
      const n = Math.max(0, Math.min(71, Number.isFinite(rawN) ? rawN : 36));
      ensurePantheonState(playerEntity, { nowMinutes: nowMin });
      for (let r = 0; r < 71; r++) {
        if (r < n) {
          setRegionInfluenceShare(playerEntity, r, 'player', 75);
        } else {
          setRegionInfluenceShare(playerEntity, r, 'akatosh', 65);
        }
      }
      const st = evaluateEndgameCrisisState(playerEntity, nowMin);
      return `Seeded player domination to ${st.dominatedCount}/71 regions (coalition=${st.coalitionActive}, totalWar=${st.totalWarActive}, gauntletUnlocked=${st.gauntletUnlocked}, supreme=${st.supremeGod}).`;
    }
    if (act === 'win') {
      const eg = ensureEndgameState(playerEntity);
      if (!eg) return 'No active character.';
      eg.gauntletUnlocked = true;
      eg.activeTrial = null;
      eg.trialWins = Math.min(3, (eg.trialWins || 0) + 1);
      if (eg.trialWins >= 3 && !eg.supremeGod) {
        eg.supremeGod = true;
        eg.supremeAtMinutes = nowMin;
        eg.coalitionActive = false;
        eg.totalWarActive = false;
        eg.coalitionBroken = true;
        eg.coalitionDeities = [];
        eg.preTotalWarAllies = [];
        releaseAllPantheonWars(playerEntity, nowMin);
        triggerApotheosisCelebration();
      }
      const st = evaluateEndgameCrisisState(playerEntity, nowMin);
      return `Trial win recorded (${st.trialWins}/3). Pax Amaranth (supremeGod)=${st.supremeGod}.`;
    }
    if (act === 'supreme') {
      ensurePantheonState(playerEntity, { nowMinutes: nowMin });
      for (let r = 0; r < 71; r++) setRegionInfluenceShare(playerEntity, r, 'player', 75);
      const eg = ensureEndgameState(playerEntity);
      if (eg) {
        const wasSupreme = Boolean(eg.supremeGod);
        eg.gauntletUnlocked = true;
        eg.trialWins = 3;
        eg.supremeGod = true;
        eg.supremeAtMinutes = nowMin;
        eg.coalitionActive = false;
        eg.totalWarActive = false;
        eg.coalitionBroken = true;
        eg.coalitionDeities = [];
        eg.preTotalWarAllies = [];
        eg.activeTrial = null;
        releaseAllPantheonWars(playerEntity, nowMin);
        if (!wasSupreme) triggerApotheosisCelebration();
      }
      const st = evaluateEndgameCrisisState(playerEntity, nowMin);
      return `Pax Amaranth granted! dominated=${st.dominatedCount}/71, trialWins=${st.trialWins}/3, supremeGod=${st.supremeGod}.`;
    }
    if (act === 'forge') {
      const q = String(args[2] ?? 'longsword').toLowerCase();
      const found = SOVEREIGN_WEAPON_TYPES.find((w) => w.key === q || String(w.templateIndex) === q || w.label.toLowerCase().includes(q));
      const tpl = found ? found.templateIndex : SOVEREIGN_WEAPON_TYPES[7].templateIndex;
      const res = forgeSovereignGodWeapon(playerEntity, tpl, { nowMinutes: nowMin });
      return res.ok ? res.message : res.reason;
    }
    if (act === 'trial') {
      if (!sceneCtx?.startAvatarTrial) {
        return 'Avatar Trial spawner unavailable in this scene.';
      }
      const arg2 = String(args[2] ?? 'coalition').toLowerCase();
      const numTrial = ['1', '2', '3'].includes(arg2) ? parseInt(arg2, 10) : null;
      const isScope = ['coalition', 'aedra', 'daedra'].includes(arg2);
      const opts = numTrial != null
        ? { scope: 'coalition', trialNumber: numTrial, nowMinutes: nowMin }
        : (isScope ? { scope: arg2, nowMinutes: nowMin } : { scope: 'coalition', godId: arg2, nowMinutes: nowMin });
      Promise.resolve(sceneCtx.startAvatarTrial(opts)).then((res) => {
        if (res?.message) sceneCtx.hudSay?.(res.message);
      });
      return `Summoning God Avatar Trial (${arg2})...`;
    }
    if (act === 'slay' || act === 'slayall') {
      if (!sceneCtx?.slayAvatars) {
        return 'Avatar Trial spawner unavailable in this scene.';
      }
      const all = act === 'slayall';
      const res = sceneCtx.slayAvatars(all);
      if (!res?.count) return 'No active God Avatars found in exterior scene.';
      const st = evaluateEndgameCrisisState(playerEntity, nowMin);
      return `Slain ${res.count} Avatar(s): ${res.names.join(', ')}. trialWins=${st.trialWins}/3, supremeGod=${st.supremeGod}.`;
    }
    if (act === 'abort') {
      const rem = sceneCtx?.abortAvatarTrial?.()?.removed ?? 0;
      const cleared = abortAvatarTrialSession(playerEntity);
      return `Aborted active Avatar Trial (despawned=${rem}, sessionCleared=${cleared}).`;
    }
    if (act === 'day') {
      const nDays = Math.max(1, Math.min(30, parseInt(args[2] ?? '1', 10) || 1));
      let simMin = nowMin;
      for (let d = 0; d < nDays; d++) {
        simMin += 1440;
        tickPantheonDay(playerEntity, simMin);
      }
      const st = evaluateEndgameCrisisState(playerEntity, simMin);
      return `Simulated ${nDays} Pantheon day(s): dominated=${st.dominatedCount}/71, coalition=${st.coalitionActive} (belowDays=${st.belowThresholdDays}), totalWar=${st.totalWarActive} (twBelowDays=${st.totalWarBelowDays}).`;
    }
    const st = evaluateEndgameCrisisState(playerEntity, nowMin);
    return [
      `Endgame Crisis: tier=${st.crisisTier}, dominated=${st.dominatedCount}/${st.totalRegions}`,
      `Coalition=${st.coalitionActive} (Aedra=${st.aedraCount}, Daedra=${st.daedraCount}), TotalWar=${st.totalWarActive}, GauntletUnlocked=${st.gauntletUnlocked}, trialWins=${st.trialWins}/3`,
      `Pax Amaranth (Supreme God): ${st.supremeGod}, hideRadiance=${st.hideRadiance}, godWeaponForged=${st.godWeaponForged}`,
      'Usage: apo crisis [status | seed <35|36|55|56|71> | day [N] | trial [1|2|3|coalition|aedra|daedra|<godId>] | slay | slayall | abort | win | supreme | forge [weapon] | clear]',
    ].join('\n');
  }
  if (sub === 'spellsword' || sub === 'ready') {
    return runApotheosisSpellswordSetup();
  }
  if (sub === 'reset') {
    resetApotheosisForDebug(playerEntity);
    return 'Apotheosis state reset to mortal aspirant (Fate Weight override cleared).';
  }
  return 'Usage: apotheosis [status | spellsword | ready | artifacts [n] | fate <ready|full> | faith [n|max] | decay [days] | witness [n|clear] | aurbis <cmd...> | portfolio <war|magic|shadows|order> | champion [party|status|hurt [pct]|clear] | hunt [status|spawn [godId]|cooldown clear] | judge | preach [status|reset|polite|normal|blunt [crit|success|fail]] | apostasy [get|set <n>|clear] | pantheon [status|tick|log|offer|pact|ally|war|truce|discord|rep] | influence [reg|set] | geopolitics <war|peace> <rA> <rB> | cult <status|list|tp|found|unlock|key|clear|consecrate|upgrade|branch|edict> | siege <status|start|defend|win|lose> | war <status|start|here|skirmish|support|truce> | set <metric> [v] | mantella [usurp] | tp <...> | quest <...> | rebirth | reset]';
}

registerAurbisRuntime({
  executeCommand: (cmd, args) => executeConsoleCommand(cmd, args),
  findItemTemplate,
  getSceneContext: () => getDebugSceneContext(),
  getWorldMinutes: () => worldMinutes(),
});

registerCommand(
  'portal',
  'Open the Portal Stone map (Divine Portal without spending a stone): portal',
  'portal',
  () => {
    const sceneCtx = getDebugSceneContext();
    if (!sceneCtx?.apotheosisOpenPortal) return 'Portal map unavailable in this scene.';
    const ok = sceneCtx.apotheosisOpenPortal();
    return ok ? 'Opened Portal Stone travel map.' : 'Unable to open Portal Stone here.';
  },
);

registerCommand(
  'apotheosis',
  'Inspect or test Apotheosis: apotheosis [status | spellsword | ready | artifacts [n] | fate <ready|full> | faith [n|max] | decay [days] | witness [n|clear] | aurbis <cmd> | set <metric> [v] | mantella | tp | quest | rebirth | reset]',
  'apotheosis [status | spellsword | ready | artifacts [n] | fate <ready|full> | faith [n|max] | decay [days] | witness [n|clear] | aurbis <cmd...> | set <kills|quests|nemesis|books|discover|maxhp|renown|stars|home|ship|skill200|spec> [v] | mantella [usurp] | tp <direnni|zerostone|mantella [holder]|orrery> | quest <start|siege|wave13|tower|zerostone|shadow|complete> | rebirth | reset]',
  handleApotheosisCommand,
);
registerCommand(
  'apo',
  'Alias for apotheosis: apo [status | spellsword | ready | artifacts [n] | fate <ready|full> | faith [n|max] | decay [days] | witness [n|clear] | aurbis <cmd> | set <metric> [v] | mantella | tp | quest | rebirth | reset]',
  'apo [status | spellsword | ready | artifacts [n] | fate <ready|full> | faith [n|max] | decay [days] | witness [n|clear] | aurbis <cmd...> | set <kills|quests|nemesis|books|discover|maxhp|renown|stars|home|ship|skill200|spec> [v] | mantella [usurp] | tp <direnni|zerostone|mantella [holder]|orrery> | quest <start|siege|wave13|tower|zerostone|shadow|complete> | rebirth | reset]',
  handleApotheosisCommand,
);
registerCommand(
  'spellsword',
  'Seed a battle-ready Level 35 Ascension Spellsword with Panoply of the Aether, 98 unspent Firmament Stars, and Fate Weight ready: spellsword',
  'spellsword',
  runApotheosisSpellswordSetup,
);
registerCommand(
  'apo_ready',
  'Alias for spellsword: seed the Level 35 Ascension Spellsword build for Direnni Siege / Tower / Shadow duel: apo_ready',
  'apo_ready',
  runApotheosisSpellswordSetup,
);

/** ConsoleInputHistory (ConsoleInputHistory.cs), whole - the up/down
 *  walk with its go-to-entry bookkeeping, at ConsoleController's own
 *  capacity (`inputHistoryCapacity = 20`, :17). */
export class ConsoleInputHistory {
  constructor(maxCapacity = 20) {
    this.inputHistory = [];
    this.maxCapacity = maxCapacity;
    this.currentInput = 0;
    this.isNavigating = false;
  }

  /** Navigate (:31-51): the first up goes to the go-to entry, a second
   *  up walks ABOVE it, a down walks below - and the down arm runs
   *  even on the first navigation, which is C#'s own shape (the `if`
   *  is `else if (up)` but the down decrement is unconditional). */
  navigate(up) {
    const down = !up;
    if (!this.isNavigating) this.isNavigating = (up && this.inputHistory.length > 0) || (down && this.currentInput > 0);
    else if (up) this.currentInput++;
    if (down) this.currentInput--;
    this.currentInput = clamp(this.currentInput, 0, this.inputHistory.length - 1);
    return this.isNavigating ? this.inputHistory[this.currentInput] : '';
  }

  /** AddNewInputEntry (:53-82). */
  addNewInputEntry(input) {
    this.isNavigating = false;
    if (this.inputHistory.length > 0 && equalsIgnoreCase(input, this.inputHistory[0])) return;
    if (this.inputHistory.length === this.maxCapacity) this.inputHistory.splice(this.maxCapacity - 1, 1);
    this.inputHistory.unshift(input);
    if (this.currentInput === this.maxCapacity - 1) this.currentInput = 0;
    else this.currentInput = clamp(this.currentInput + 1, 0, this.inputHistory.length - 1);
    if (!equalsIgnoreCase(input, this.inputHistory[this.currentInput])) this.currentInput = 0;
  }

  clear() {
    this.inputHistory.length = 0;
    this.currentInput = 0;
    this.isNavigating = false;
  }
}

// Mathf.Clamp over an EMPTY history clamps to (0, -1), whose C# answer
// is the MAX - so an empty history walks to -1 and `isNavigating` is
// what keeps it from being read.
const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);
const equalsIgnoreCase = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();

/** The session's history - one console, one history, as
 *  ConsoleController's single instance field is. */
export const consoleInputHistory = new ConsoleInputHistory();

/** ConsoleController.ExecuteCommand (:71-81): the whole submit law -
 *  split on a space, the first token is the command and the rest are
 *  the arguments, the input is echoed with "> ", the answer is logged,
 *  and the line joins the history. Returns the answer so the port's
 *  door can hand it to a caller that is not a text window. */
export function executeConsoleLine(input) {
  const trimmed = String(input).trim();
  if (trimmed.includes(';')) {
    const segments = trimmed
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);
    if (segments.length > 1) {
      consoleLog(`> ${input}`);
      consoleInputHistory.addNewInputEntry(input);
      const results = [];
      for (const seg of segments) {
        const parts = seg.split(/\s+/);
        const rawCommand = parts[0];
        const command = !hasConsoleCommand(rawCommand) && rawCommand.startsWith('/')
          ? rawCommand.slice(1)
          : rawCommand;
        const args = parts.slice(1);
        const ans = executeConsoleCommand(command, args);
        results.push(ans);
      }
      const combined = results.join('\n');
      consoleLog(combined);
      return combined;
    }
  }
  const parts = trimmed.split(' ');
  const rawCommand = parts[0];
  const command = !hasConsoleCommand(rawCommand) && rawCommand.startsWith('/')
    ? rawCommand.slice(1)
    : rawCommand;
  const args = parts.slice(1);
  consoleLog(`> ${input}`);
  const answer = executeConsoleCommand(command, args);
  if (answer && typeof answer.then === 'function') {
    consoleInputHistory.addNewInputEntry(input);
    return answer.then((res) => {
      consoleLog(res);
      return res;
    }).catch((err) => {
      const msg = `Error: ${err?.message ?? err}`;
      consoleLog(msg);
      return msg;
    });
  }
  consoleLog(answer);
  consoleInputHistory.addNewInputEntry(input);
  return answer;
}

registerCommand(
  'survival',
  'Inspect or test Climates & Calories tiers, needs, and buffs',
  'survival <status | tier <id> | wildsleep <on|off> | need <hunger|thirst|sleep|wet|drunk> <val> | drink <cat> | hearty>',
  (args) => {
    const sub = String(args?.[0] ?? 'status').toLowerCase();
    const now = Math.floor(worldMinutes());
    const s = survivalOf(playerEntity, now);
    if (sub === 'status') {
      const db = activeDrinkBuff(s, now);
      return [
        `Tier: ${survivalTier()} | NoWildSleep: ${noWildRoughRestOn()} | HP: ${playerEntity?.health ?? 0}/${playerEntity?.maxHealth ?? 0} | God: ${!!staffPowers()?.god}`,
        `HungerMin: ${Math.max(0, now - (s.lastAte ?? now))} | Thirst: ${Math.round(s.thirst ?? 0)} | SleepDebt: ${(s.sleepDebt ?? 0).toFixed(2)}h | Wet: ${Math.round(s.wet ?? 0)} | Drunk: ${s.drunk ?? 0}`,
        `HeartyLeft: ${Math.max(0, (s.mealUntil ?? 0) - now)}m (_heartyBonus=${s._heartyBonus ?? 0}) | DrinkBuff: ${db ? `${db.cat} (${Math.max(0, (db.until ?? now) - now)}m)` : 'none'}`,
        `Boons: ${(s.boons ?? []).join(', ') || 'none'} | Felt: ${s.felt ?? 'n/a'}`,
      ].join('\n');
    }
    if (sub === 'tier') {
      const id = String(args?.[1] ?? '').toLowerCase();
      if (!SURVIVAL_TIER_IDS.includes(id)) return `Valid tiers: ${SURVIVAL_TIER_IDS.join(', ')}`;
      setPref(SURVIVAL_PREF, SURVIVAL_STORED[id]);
      return `Survival tier set to ${id}.`;
    }
    if (sub === 'wildsleep') {
      const v = String(args?.[1] ?? '').toLowerCase();
      if (v !== 'on' && v !== 'off') return 'Usage: survival wildsleep <on|off>';
      setPref(SURVIVAL_NO_WILD_SLEEP_PREF, v === 'on');
      return `No wilderness sleep without camp: ${v}.`;
    }
    if (sub === 'need') {
      const which = String(args?.[1] ?? '').toLowerCase();
      const val = Number(args?.[2]);
      if (!Number.isFinite(val)) return 'Usage: survival need <hunger|thirst|sleep|wet|drunk> <val>';
      if (which === 'hunger') s.lastAte = now - Math.max(0, val);
      else if (which === 'thirst') s.thirst = Math.max(0, val);
      else if (which === 'sleep') s.sleepDebt = Math.max(0, val);
      else if (which === 'wet') s.wet = Math.max(0, val);
      else if (which === 'drunk') s.drunk = Math.max(0, val);
      else return 'Usage: survival need <hunger|thirst|sleep|wet|drunk> <val>';
      return `Set ${which} = ${val}.`;
    }
    if (sub === 'drink') {
      const cat = String(args?.[1] ?? '').toLowerCase();
      if (!DRINK_CATEGORIES[cat]) return `Valid categories: ${Object.keys(DRINK_CATEGORIES).join(', ')}`;
      s.drinkBuff = { cat, until: now + DRINK_BUFF_MINUTES, duration: DRINK_BUFF_MINUTES, tempBonus: DRINK_CATEGORIES[cat].tempBonus };
      return `Applied drink category buff: ${cat} (${DRINK_BUFF_MINUTES}m).`;
    }
    if (sub === 'hearty') {
      heartyMeal(s, now);
      return 'Applied Hearty Meal (6h Well Fed).';
    }
    return 'Usage: survival <status | tier <id> | wildsleep <on|off> | need <hunger|thirst|sleep|wet|drunk> <val> | drink <cat> | hearty>';
  },
);

registerCommand(
  'player_view',
  'Inspect or switch FP/TP 2D/3D player rendering, inventory figure, and 2D look',
  'player_view [status | fp <2d|3d> | tp <2d|3d> | <2d|3d> <2d|3d> | inv <follow|3d|paperdoll> | look <skins|layered|paperdoll> | toggle]',
  async (args = []) => {
    const [{ fpArm }, { playerFp3dOn, playerTp3dOn, inventoryBodyOn }, mwv, { modSetting, setModSetting }, { morrowindDataCount }, { LAYERED_OWN }] =
      await Promise.all([
        import('../combat/fpArm.js'),
        import('../characters/npcBodies.js'),
        import('../player/mwView.js'),
        import('./modSettings.js'),
        import('../scenes/dataSource.js'),
        import('../player/eyeOfTheBeholder/layeredArmor.js'),
      ]);
    const sub = String(args?.[0] ?? 'status').toLowerCase();
    const arg1 = String(args?.[1] ?? '').toLowerCase();
    if ((sub === '2d' || sub === '3d') && (arg1 === '2d' || arg1 === '3d')) {
      setPref('mwPlayerFp', sub);
      setPref('mwPlayerTp', arg1);
      playerTp3dOn();
      fpArm.setFpOff?.(!playerFp3dOn() || (mwv.eotbLane() && mwv.mwViewThirdPerson()));
      return `Player view set: FP=${sub}, TP=${arg1} (fp3dOn=${playerFp3dOn()}, tp3dOn=${playerTp3dOn()}, mwData=${morrowindDataCount()}).`;
    }
    if (sub === 'fp' && (arg1 === '2d' || arg1 === '3d')) {
      setPref('mwPlayerFp', arg1);
      fpArm.setFpOff?.(!playerFp3dOn() || (mwv.eotbLane() && mwv.mwViewThirdPerson()));
      return `First person set to ${arg1} (fp3dOn=${playerFp3dOn()}, mwData=${morrowindDataCount()}).`;
    }
    if (sub === 'tp' && (arg1 === '2d' || arg1 === '3d')) {
      setPref('mwPlayerTp', arg1);
      const on = playerTp3dOn();
      return `Third person set to ${arg1} (tp3dOn=${on}, mwData=${morrowindDataCount()}).`;
    }
    if (sub === 'inv' && (arg1 === 'follow' || arg1 === '3d' || arg1 === 'paperdoll')) {
      setPref('mwInventoryBody', arg1);
      return `Inventory player figure set to ${arg1} (inventoryBodyOn=${inventoryBodyOn()}).`;
    }
    if (sub === 'look' && (arg1 === 'skins' || arg1 === 'layered' || arg1 === 'paperdoll')) {
      setModSetting('eye-of-the-beholder', 'Graphics.Paperdoll', arg1 === 'paperdoll');
      setModSetting('eye-of-the-beholder', 'Graphics.LayeredGear', arg1 === 'layered' ? LAYERED_OWN : 0);
      return `Profile 2D look set to ${arg1}.`;
    }
    if (sub === 'toggle') {
      const moved = mwv.mwViewTogglePerspective();
      return `Perspective toggle: ${moved ? 'ok' : 'refused'} (third=${mwv.mwViewThirdPerson()}).`;
    }
    if (sub !== 'status') {
      return 'Usage: player_view [status | fp <2d|3d> | tp <2d|3d> | <2d|3d> <2d|3d> | inv <follow|3d|paperdoll> | look <skins|layered|paperdoll> | toggle]';
    }
    const look2d = modSetting('eye-of-the-beholder', 'Graphics.Paperdoll')
      ? 'paperdoll'
      : (modSetting('eye-of-the-beholder', 'Graphics.LayeredGear') ?? 0) > 0
      ? 'layered'
      : 'skins';
    return [
      `Prefs: FP=${getPref('mwPlayerFp')} (3dOn=${playerFp3dOn()}) | TP=${getPref('mwPlayerTp')} (3dOn=${playerTp3dOn()}) | Inv=${getPref('mwInventoryBody')} (3dOn=${inventoryBodyOn()}) | Look2D=${look2d} | MWData=${morrowindDataCount()}`,
      `fpArm: ready=${fpArm.ready()} active=${fpArm.active()} thirdActive=${fpArm.thirdActive()} fpOff=${fpArm.fpOff?.()} tpOff=${fpArm.tpOff?.()} standIn=${fpArm.standingIn?.()} wolf=${fpArm.wolfStanding?.()} mode=${fpArm.viewMode?.()}`,
      `View: mwCanTp=${mwv.mwCanThirdPerson()} eotbLane=${mwv.eotbLane()} third=${mwv.mwViewThirdPerson()}`,
    ].join('\n');
  },
);

registerCommand('pview', 'Alias for player_view', 'pview [args...]', (args = []) => getConsoleCommand('player_view').callback(args));

registerCommand(
  'foe_bodies',
  'Inspect or switch 2D/3D Morrowind foe bodies: foe_bodies [status | 2d | 3d | off | near | all | toggle]',
  'foe_bodies [status | 2d | 3d | off | near | all | toggle]',
  async (args = []) => {
    const [{ foeBodiesOn }, { morrowindDataCount }] = await Promise.all([
      import('../characters/npcBodies.js'),
      import('../scenes/dataSource.js'),
    ]);
    const sub = String(args?.[0] ?? 'status').toLowerCase();
    if (sub === '2d' || sub === 'off') setPref('mwFoeBodies', 'off');
    else if (sub === '3d' || sub === 'near') setPref('mwFoeBodies', 'near');
    else if (sub === 'all') setPref('mwFoeBodies', 'all');
    else if (sub === 'toggle') {
      const cur = getPref('mwFoeBodies') ?? 'off';
      setPref('mwFoeBodies', cur === 'off' ? 'near' : 'off');
    } else if (sub !== 'status') {
      return 'Usage: foe_bodies [status | 2d | 3d | off | near | all | toggle]';
    }
    const mode = getPref('mwFoeBodies') ?? 'off';
    return `Foe bodies: mwFoeBodies=${mode} | foeBodiesOn=${foeBodiesOn()} | mwData=${morrowindDataCount()}`;
  },
);
registerCommand('fview', 'Alias for foe_bodies', 'fview [args...]', (args = []) => getConsoleCommand('foe_bodies').callback(args));
registerCommand('mwfoes', 'Alias for foe_bodies', 'mwfoes [args...]', (args = []) => getConsoleCommand('foe_bodies').callback(args));

registerCommand(
  'lycan',
  'Inspect or toggle lycanthropy form (werewolf / wereboar) for rendering tests',
  'lycan [status | werewolf | wereboar | morph | unmorph | cure]',
  async (args = []) => {
    if (!playerEntity) return 'No player entity found.';
    const [{ LYCANTHROPY_TYPES }, lyc, { fpArm }] = await Promise.all([
      import('./infection.js'),
      import('./lycanthropy.js'),
      import('../combat/fpArm.js'),
    ]);
    const sub = String(args?.[0] ?? 'status').toLowerCase();
    const now = Math.floor(worldMinutes());
    const typeName = (t) => (t === LYCANTHROPY_TYPES.Werewolf ? 'Werewolf' : t === LYCANTHROPY_TYPES.Wereboar ? 'Wereboar' : 'None');
    if (sub === 'werewolf' || sub === 'wereboar') {
      const want = sub === 'werewolf' ? LYCANTHROPY_TYPES.Werewolf : LYCANTHROPY_TYPES.Wereboar;
      const cur = lyc.liveLycanthropy(playerEntity);
      if (cur && cur.infectionType !== want) lyc.cureLycanthropy(playerEntity, { nowMinutes: now });
      if (!lyc.liveLycanthropy(playerEntity)) {
        const entry = lyc.createLycanthropyCurse(playerEntity, want, { now });
        if (!entry) return 'Cannot apply lycanthropy: another racial override is active.';
      }
      if (!lyc.isTransformedLycanthrope(playerEntity)) lyc.morphSelf(playerEntity, { force: true, nowMinutes: now });
      return `Lycanthropy: ${sub} (transformed=true).`;
    }
    if (sub === 'morph') {
      if (!lyc.liveLycanthropy(playerEntity)) return 'Not infected. Run: lycan werewolf | lycan wereboar';
      if (!lyc.isTransformedLycanthrope(playerEntity)) lyc.morphSelf(playerEntity, { force: true, nowMinutes: now });
      return `Transformed into ${typeName(lyc.liveLycanthropy(playerEntity).infectionType)}.`;
    }
    if (sub === 'unmorph') {
      if (lyc.isTransformedLycanthrope(playerEntity)) lyc.morphSelf(playerEntity, { force: true, nowMinutes: now });
      return 'Reverted to mortal form.';
    }
    if (sub === 'cure') {
      const ok = lyc.cureLycanthropy(playerEntity, { nowMinutes: now });
      return ok ? 'Lycanthropy cured.' : 'Not infected with lycanthropy.';
    }
    if (sub !== 'status') return 'Usage: lycan [status | werewolf | wereboar | morph | unmorph | cure]';
    const cur = lyc.liveLycanthropy(playerEntity);
    return `Lycanthropy: ${typeName(cur?.infectionType)} | transformed=${lyc.isTransformedLycanthrope(playerEntity)} | fpArm.standIn=${fpArm.standingIn?.()} | wolfStanding=${fpArm.wolfStanding?.()}`;
  },
);

registerCommand('werewolf', 'Become a transformed werewolf (or unmorph/cure/status)', 'werewolf [unmorph|cure|status]', (args = []) =>
  getConsoleCommand('lycan').callback(args?.length ? args : ['werewolf']),
);
registerCommand('wereboar', 'Become a transformed wereboar (or unmorph/cure/status)', 'wereboar [unmorph|cure|status]', (args = []) =>
  getConsoleCommand('lycan').callback(args?.length ? args : ['wereboar']),
);

registerCommand(
  'vampire',
  'Become a vampire (default Lyrezi), check status, feed, or cure: vampire [clan|status|feed|cure]',
  'vampire [vraseth|haarvenu|thrafey|lyrezi|montalion|khulari|garlythi|anthotis|selenu|status|feed|cure]',
  async (args = []) => {
    if (!playerEntity) return 'No player entity found.';
    const [{ VAMPIRE_CLANS }, vamp, { playerInSunlight }] = await Promise.all([
      import('./infection.js'),
      import('./vampirism.js'),
      import('./passiveSpecials.js'),
    ]);
    const now = Math.floor(worldMinutes());
    const clanEntries = Object.entries(VAMPIRE_CLANS).filter(([name]) => name !== 'None');
    const clanNameOf = (id) => clanEntries.find(([, cid]) => cid === id)?.[0] ?? 'None';
    const raw = String(args?.[0] ?? '').trim().toLowerCase();

    if (raw === 'status') {
      const cur = vamp.liveVampirism(playerEntity);
      if (!cur) return 'Vampirism: None (mortal).';
      const sunAverse = vamp.racialSunAverse(playerEntity);
      const inSun = playerInSunlight(now);
      const mod = vamp.vampireStatMod(now, sunAverse);
      const sat = vamp.isVampireSatiated(playerEntity, now);
      return `Vampirism: ${clanNameOf(cur.clan)} | satiated=${sat} | inSunlight=${inSun} | sunAverse=${sunAverse} | statMod=${mod >= 0 ? `+${mod}` : mod}`;
    }

    if (raw === 'feed') {
      if (!vamp.liveVampirism(playerEntity)) return 'Not a vampire.';
      vamp.onVampireHit(playerEntity, now);
      vamp.vampirismMagicRound(playerEntity, { nowMinutes: now, skyMinutes: now });
      computeEntityMods(playerEntity);
      surfacePlayer?.();
      return 'Vampirism: fed (satiated=true).';
    }

    if (raw === 'cure') {
      const ok = vamp.cureVampirism(playerEntity);
      if (!ok) return 'Not a vampire.';
      computeEntityMods(playerEntity);
      surfacePlayer?.();
      return 'Vampirism cured.';
    }

    let clanName = 'Lyrezi';
    let clanId = VAMPIRE_CLANS.Lyrezi;
    if (raw) {
      const match =
        clanEntries.find(([n]) => n.toLowerCase() === raw) ??
        clanEntries.find(([n]) => n.toLowerCase().startsWith(raw));
      if (!match) {
        return `Usage: vampire [${clanEntries.map(([n]) => n.toLowerCase()).join('|')}|status|feed|cure]`;
      }
      [clanName, clanId] = match;
    }

    const cur = vamp.liveVampirism(playerEntity);
    if (cur && cur.clan === clanId) {
      vamp.vampirismMagicRound(playerEntity, { nowMinutes: now, skyMinutes: now });
      computeEntityMods(playerEntity);
      surfacePlayer?.();
      return `Already a vampire (clan ${clanName}).`;
    }
    if (cur) vamp.cureVampirism(playerEntity);

    const entry = vamp.createVampirismCurse(playerEntity, clanId, { now });
    if (!entry) {
      return 'Cannot apply vampirism: another racial override is active. Cure it first (e.g. lycan cure).';
    }
    vamp.vampirismMagicRound(playerEntity, { nowMinutes: now, skyMinutes: now });
    computeEntityMods(playerEntity);
    surfacePlayer?.();
    const spells = (playerEntity.spells ?? []).filter((s) => s.tag === 'vampire').length;
    return `Vampirism applied: clan ${clanName} (${spells} clan spell(s) granted). Note: guild memberships swapped to the vampire book — run guild_max after vampire if testing guilds.`;
  },
);
registerCommand('vampirism', 'Alias for vampire', 'vampirism [clan|status|feed|cure]', (args = []) =>
  getConsoleCommand('vampire').callback(args),
);
registerCommand('vamp', 'Alias for vampire', 'vamp [clan|status|feed|cure]', (args = []) =>
  getConsoleCommand('vampire').callback(args),
);

registerCommand(
  'guild_max',
  'Set max rank (or specific rank 0..9) in all guilds or one guild: guild_max [all|<guild> [rank=9]|status]',
  'guild_max [all|<guild> [rank=9]|status]',
  async (args = []) => {
    if (!playerEntity) return 'No player entity found.';
    const [guildsMod, variantsMod, repMod, { GUILD_GROUPS }] = await Promise.all([
      import('./guild/guilds.js'),
      import('./guild/guildVariants.js'),
      import('./faction/factionRep.js'),
      import('../formats/factionFile.js'),
    ]);
    const {
      GUILDS,
      activeMemberships,
      joinGuild,
      membershipKey,
      membershipOf,
      joinedGuildOfGroup,
      daySinceZero,
      getTitle,
      RANK_REQ_REPUTATION,
    } = guildsMod;
    const { DIVINES, ORDERS, templeOf, orderOf } = variantsMod;
    const { getReputation, setReputation } = repMod;

    const nowDate = dateFromClassicMinutes(worldMinutes());
    const book = activeMemberships(playerEntity);
    const norm = (s) => String(s ?? '').toLowerCase().replace(/[\s_:-]/g, '');

    const coreAliases = new Map([
      ['fightersguild', GUILDS.FightersGuild],
      ['fighters', GUILDS.FightersGuild],
      ['fighter', GUILDS.FightersGuild],
      ['fg', GUILDS.FightersGuild],
      ['magesguild', GUILDS.MagesGuild],
      ['mages', GUILDS.MagesGuild],
      ['mage', GUILDS.MagesGuild],
      ['mg', GUILDS.MagesGuild],
      ['thievesguild', GUILDS.ThievesGuild],
      ['thieves', GUILDS.ThievesGuild],
      ['thief', GUILDS.ThievesGuild],
      ['tg', GUILDS.ThievesGuild],
      ['darkbrotherhood', GUILDS.DarkBrotherhood],
      ['brotherhood', GUILDS.DarkBrotherhood],
      ['dark', GUILDS.DarkBrotherhood],
      ['db', GUILDS.DarkBrotherhood],
    ]);

    const currentTemple = () => {
      const m = joinedGuildOfGroup(book, GUILD_GROUPS.HolyOrder);
      const name = m?.guild?.startsWith('Temple:') ? m.guild.slice('Temple:'.length) : null;
      return (name && templeOf(name)) || templeOf('Julianos');
    };
    const currentOrder = () => {
      const m = joinedGuildOfGroup(book, GUILD_GROUPS.KnightlyOrder);
      const name = m?.guild?.startsWith('Order:') ? m.guild.slice('Order:'.length) : null;
      return (name && orderOf(name)) || orderOf('Dragon');
    };

    const resolveGuild = (query) => {
      const key = norm(query);
      if (coreAliases.has(key)) return coreAliases.get(key);
      if (key === 'temple' || key === 'holyorder') return currentTemple();
      if (key === 'order' || key === 'knightly' || key === 'knightlyorder' || key === 'knights') return currentOrder();
      for (const divine of Object.keys(DIVINES)) {
        const dKey = divine.toLowerCase();
        if (key === dKey || key === `temple${dKey}`) return templeOf(divine);
      }
      for (const order of Object.keys(ORDERS)) {
        const oKey = order.toLowerCase();
        if (key === oKey || key === `order${oKey}`) return orderOf(order);
      }
      return null;
    };

    const applyGuildRank = (guild, rawRank) => {
      const rank = Number.isFinite(rawRank) ? Math.max(0, Math.min(9, Math.trunc(rawRank))) : 9;
      if (!membershipOf(book, guild)) {
        joinGuild(book, guild, nowDate, playerEntity.factionRep ?? null);
      }
      const m = book[membershipKey(guild)];
      m.rank = rank;
      m.lastRankChange = daySinceZero(nowDate);
      m.probation = false;
      if (playerEntity.factionRep) {
        const curRep = getReputation(playerEntity.factionRep, guild.factionId);
        const wantRep = rank === 9 ? 100 : Math.max(curRep, RANK_REQ_REPUTATION[rank] ?? 0);
        setReputation(playerEntity.factionRep, guild.factionId, wantRep);
      }
      return `${guild.name} -> Rank ${rank} (${getTitle(m, playerEntity, guild)})`;
    };

    const a0 = String(args?.[0] ?? 'all').trim();
    const a0Low = a0.toLowerCase();

    if (a0Low === 'status' || a0Low === 'list') {
      const entries = Object.values(book);
      if (!entries.length) return 'No active guild memberships in current book.';
      const lines = entries.map((m) => {
        const g = resolveGuild(m.guild);
        const rep = g && playerEntity.factionRep ? getReputation(playerEntity.factionRep, g.factionId) : 'n/a';
        return `${m.guild}: Rank ${m.rank} (${g ? getTitle(m, playerEntity, g) : 'n/a'}), Rep=${rep}`;
      });
      return lines.join(' | ');
    }

    const parseRank = (tok) => {
      if (tok == null || tok === '') return 9;
      const n = Number.parseInt(String(tok), 10);
      return Number.isNaN(n) ? null : n;
    };

    if (a0Low === 'all' || a0Low === '') {
      const rank = parseRank(args?.[1]);
      if (rank === null) return 'Usage: guild_max [all [0..9] | <guild> [0..9] | status]';
      const targets = [
        GUILDS.FightersGuild,
        GUILDS.MagesGuild,
        GUILDS.ThievesGuild,
        GUILDS.DarkBrotherhood,
        currentTemple(),
        currentOrder(),
      ].filter(Boolean);
      const out = targets.map((g) => applyGuildRank(g, rank));
      computeEntityMods(playerEntity);
      surfacePlayer?.();
      return out.join(' | ');
    }

    if (/^\d+$/.test(a0)) {
      const rank = parseRank(a0);
      const targets = [
        GUILDS.FightersGuild,
        GUILDS.MagesGuild,
        GUILDS.ThievesGuild,
        GUILDS.DarkBrotherhood,
        currentTemple(),
        currentOrder(),
      ].filter(Boolean);
      const out = targets.map((g) => applyGuildRank(g, rank));
      computeEntityMods(playerEntity);
      surfacePlayer?.();
      return out.join(' | ');
    }

    const guild = resolveGuild(a0);
    if (!guild) {
      return `Unknown guild "${a0}". Use: all, fighters, mages, thieves, db, <divine> (e.g. julianos/arkay), <order> (e.g. dragon/rose), or status.`;
    }
    const rank = parseRank(args?.[1]);
    if (rank === null) return 'Usage: guild_max <guild> [0..9]';
    const msg = applyGuildRank(guild, rank);
    computeEntityMods(playerEntity);
    surfacePlayer?.();
    return msg;
  },
);
registerCommand('max_guilds', 'Alias for guild_max', 'max_guilds [all|<guild> [rank=9]|status]', (args = []) =>
  getConsoleCommand('guild_max').callback(args),
);
registerCommand('guild_rank', 'Alias for guild_max: guild_rank <guild|all> [rank=9]', 'guild_rank <guild|all> [rank=9]', (args = []) =>
  getConsoleCommand('guild_max').callback(args),
);
registerCommand('set_guild_rank', 'Alias for guild_max: set_guild_rank <guild|all> [rank=9]', 'set_guild_rank <guild|all> [rank=9]', (args = []) =>
  getConsoleCommand('guild_max').callback(args),
);
registerCommand('guildrank', 'Alias for guild_max: guildrank <guild|all> [rank=9]', 'guildrank <guild|all> [rank=9]', (args = []) =>
  getConsoleCommand('guild_max').callback(args),
);

registerCommand(
  'raceaudit',
  'Audit RacialOverhaul: raceaudit [all [lvl]]',
  'raceaudit [all [lvl]]',
  (args = []) => {
    const mode = String(args?.[0] ?? 'current').toLowerCase();
    if (mode === 'all') {
      const lvl = args[1] != null ? Number(args[1]) : 10;
      const res = runAllRacesMatrixAudit(lvl);
      recordTimelineEvent({
        cat: 'system',
        event: 'RACIAL_AUDIT_ALL',
        sev: res.ok ? 'info' : 'warn',
        data: { level: res.level, passed: res.passed, total: res.total },
      });
      const failed = res.results.filter((r) => !r.ok).map((r) => `${r.race}:${r.anomalies.join(',')}`);
      return `raceaudit all L${res.level}: ${res.passed}/${res.total} ${res.ok ? 'PASS' : `FAIL (${failed.join('; ')})`}`;
    }
    if (!playerEntity) return 'raceaudit FAIL: no-player';
    const diag = auditRacialOverhaulState(playerEntity);
    const toggle = verifyRacialToggleRoundTrip(playerEntity);
    const saveRt = verifyRacialSaveRoundTrip(playerEntity);
    const allAnom = [...new Set([...diag.anomalies, ...toggle.anomalies, ...saveRt.anomalies])];
    recordTimelineEvent({
      cat: 'system',
      event: 'RACIAL_AUDIT',
      sev: allAnom.length ? 'warn' : 'info',
      data: { race: diag.race, level: diag.level, overhaulEnabled: diag.overhaulEnabled, anomalies: allAnom },
    });
    return `raceaudit ${diag.race} L${diag.level} overhaul=${diag.overhaulEnabled}: ${allAnom.length ? `FAIL (${allAnom.join(',')})` : 'PASS'} hp=${diag.vitals.health}/${diag.vitals.maxHealth} mp=${diag.vitals.magicka}/${diag.vitals.maxMagicka} fat=${diag.vitals.fatigue}/${diag.vitals.maxFatigue}`;
  },
);

registerCommand('racecheck', 'Alias: raceaudit', 'racecheck [all [lvl]]', (args = []) =>
  getConsoleCommand('raceaudit').callback(args),
);

let _miniDungeonRt = null;
export function registerMiniDungeonRuntime(rt) {
  _miniDungeonRt = rt || null;
}

registerCommand(
  'md_list',
  'List mini-location blueprints and active instances: md_list',
  'md_list',
  () => {
    const types = listMiniLocationBlueprints().map((bp) => `${bp.id} (${bp.kind}, "${bp.name}")`);
    const host = _miniDungeonRt?.host?.();
    const active = host ? [...host.director.active.values()] : [];
    const activeLines = active.map((s) => {
      const grp = s.encounterGroupId ? `/${s.encounterGroupId}` : '';
      const ldr = s.hasLeader && s.leaderName ? ` ★${s.leaderName}` : '';
      return `${s.id} [${s.typeId}] @ (${s.px},${s.py}) ${s.hostile ? `${s.foesAlive} foes${grp}${ldr}` : 'safe'}${s.cleared ? ' CLEARED' : ''}`;
    });
    return `Types: ${types.join(', ')} | Active (${active.length}): ${activeLines.length ? activeLines.join('; ') : 'none'}`;
  },
);

registerCommand(
  'md_spawn',
  'Force-spawn a mini-location in current pixel: md_spawn <typeId> [safe|hostile] [groupId]',
  'md_spawn <typeId> [safe|hostile] [groupId]',
  (args = []) => {
    const host = _miniDungeonRt?.host?.();
    if (!host) return 'Mini-dungeons runtime unavailable.';
    const typeId = String(args[0] || '').trim();
    if (!typeId) return 'Usage: md_spawn <typeId> [safe|hostile] [groupId]';
    if (!getMiniLocationBlueprint(typeId)) return `Unknown mini-location type: ${typeId}`;
    const modeArg = String(args[1] || '').toLowerCase();
    const forcedHostile = modeArg === 'safe' ? false : modeArg === 'hostile' ? true : null;
    const forcedGroupId = String(args[2] || '').trim() || null;
    const site = host.forceSpawnHere(typeId, forcedHostile, forcedGroupId);
    if (!site) return 'Could not spawn mini-location at current pixel.';
    const rosterNames = (site.roster ?? []).map((r) => (r.isLeader ? `★${r.name}` : r.name)).join(', ');
    const grp = site.encounterGroupId ? ` [${site.encounterGroupId}: ${rosterNames}]` : '';
    return `Spawned ${site.typeId} (${site.id}) @ (${site.px},${site.py}) ${site.hostile ? `${site.foesAlive} foes${grp}` : 'safe'}.`;
  },
);

registerCommand(
  'md_tp',
  'Teleport near an active mini-location: md_tp [typeId]',
  'md_tp [typeId]',
  (args = []) => {
    const host = _miniDungeonRt?.host?.();
    if (!host) return 'Mini-dungeons runtime unavailable.';
    const typeId = String(args[0] || '').trim() || null;
    const res = host.teleportToActive(typeId);
    return res?.message || 'Teleport failed.';
  },
);

registerCommand(
  'md_enter',
  'Enter an underground mini-location: md_enter <typeId>',
  'md_enter <typeId>',
  async (args = []) => {
    const host = _miniDungeonRt?.host?.();
    const enter = _miniDungeonRt?.enter;
    if (!host || !enter) return 'Mini-dungeons runtime unavailable.';
    const typeId = String(args[0] || 'ruined_cellar').trim();
    const bp = getMiniLocationBlueprint(typeId);
    if (!bp) return `Unknown mini-location type: ${typeId}`;
    if (bp.kind !== 'underground') return `${typeId} is an overworld site; use md_tp ${typeId}.`;
    let site = null;
    for (const s of host.director.active.values()) {
      if (s.typeId === typeId) {
        site = s;
        break;
      }
    }
    if (!site) site = host.forceSpawnHere(typeId, null);
    if (!site) return `Failed to spawn ${typeId}.`;
    const ok = await enter(site, { yaw: site.yaw });
    return ok ? `Entered ${typeId} (${site.id}).` : `Failed to enter ${typeId}.`;
  },
);

registerCommand(
  'md_export',
  'Export a mini-location blueprint as JSON: md_export <typeId>',
  'md_export <typeId>',
  (args = []) => {
    const typeId = String(args[0] || '').trim();
    if (!typeId) return 'Usage: md_export <typeId>';
    const bp = getMiniLocationBlueprint(typeId);
    if (!bp) return `Unknown mini-location type: ${typeId}`;
    return JSON.stringify(bp);
  },
);

registerCommand(
  'md_import',
  'Register an external mini-location JSON blueprint: md_import <json>',
  'md_import <json>',
  (args = []) => {
    const raw = args.join(' ').trim();
    if (!raw) return 'Usage: md_import <json>';
    let bp;
    try {
      bp = JSON.parse(raw);
    } catch (err) {
      return `Invalid JSON: ${err?.message ?? err}`;
    }
    const res = registerExternalMiniLocation(bp);
    if (!res?.ok) return `Invalid blueprint: ${(res?.errors ?? []).join('; ')}`;
    return `Registered external mini-location: ${bp.id}`;
  },
);

function handleGfxCommand(args = []) {
  const tok = String(args[0] ?? 'status').toLowerCase();
  const arg = String(args[1] ?? '').toLowerCase();
  const statusLine = () =>
    `GFX | coloredAo=${getPref('coloredAo') ? 'on' : 'off'} | characterShading=${getPref('characterShading') ? 'on' : 'off'} | playerLightShadows=${getPref('playerLightShadows')} | surfaceDetail=${getPref('surfaceDetail') ? 'on' : 'off'} | filmicGrading=${getPref('filmicGrading') ? 'on' : 'off'} | dualKawaseBloom=${getPref('dualKawaseBloom') ? 'on' : 'off'} | sunContact=${getPref('sunContactShadows') ? 'on' : 'off'} | fxaa=${getPref('fxaa') ? 'on' : 'off'} | cas=${getPref('casSharpening') ? 'on' : 'off'} | atmosphericFog=${getPref('atmosphericFog')} | waterCaustics=${getPref('waterCaustics') ? 'on' : 'off'} | foliageBacklight=${getPref('foliageBacklight') ? 'on' : 'off'} | (EL=${getPref('enhancedLighting') ? 'on' : 'off'}, Water=${getPref('enhancedWater') ? 'on' : 'off'}, Env=${String(getPref('enhancedEnvironments'))})`;
  if (!tok || tok === 'status') return statusLine();
  const boolSet = (key, label) => {
    const cur = !!getPref(key);
    const next = arg === 'on' || arg === '1' || arg === 'true' ? true : arg === 'off' || arg === '0' || arg === 'false' ? false : !cur;
    setPref(key, next);
    return `${label}: ${next ? 'ON' : 'OFF'}`;
  };
  if (tok === 'ao' || tok === 'coloredao') return boolSet('coloredAo', 'coloredAo');
  if (tok === 'char' || tok === 'charactershading') return boolSet('characterShading', 'characterShading');
  if (tok === 'surface' || tok === 'bump' || tok === 'detail' || tok === 'surfacedetail') return boolSet('surfaceDetail', 'surfaceDetail');
  if (tok === 'filmic' || tok === 'agx' || tok === 'grade' || tok === 'tonemap' || tok === 'filmicgrading') return boolSet('filmicGrading', 'filmicGrading');
  if (tok === 'bloom' || tok === 'kawase' || tok === 'dualkawase' || tok === 'dualkawasebloom') return boolSet('dualKawaseBloom', 'dualKawaseBloom');
  if (tok === 'suncontact' || tok === 'contact' || tok === 'suncontactshadows') return boolSet('sunContactShadows', 'sunContactShadows');
  if (tok === 'fxaa' || tok === 'aa') return boolSet('fxaa', 'fxaa');
  if (tok === 'cas' || tok === 'sharp' || tok === 'sharpen' || tok === 'cassharpening') return boolSet('casSharpening', 'casSharpening');
  if (tok === 'plshadow' || tok === 'pl' || tok === 'playerlight' || tok === 'torchshadow') {
    const cur = String(getPref('playerLightShadows') ?? 'medium');
    const order = ['off', 'medium', 'high'];
    let next;
    if (arg === 'off' || arg === '0') next = 'off';
    else if (arg === 'medium' || arg === 'med' || arg === '256' || arg === 'on' || arg === '1') next = 'medium';
    else if (arg === 'high' || arg === '512') next = 'high';
    else next = order[(order.indexOf(cur) + 1) % order.length];
    setPref('playerLightShadows', next);
    return `playerLightShadows: ${next}`;
  }
  if (tok === 'caustics' || tok === 'watercaustics') return boolSet('waterCaustics', 'waterCaustics');
  if (tok === 'foliage' || tok === 'backlight' || tok === 'foliagebacklight') return boolSet('foliageBacklight', 'foliageBacklight');
  if (tok === 'fog' || tok === 'atmosphericfog') {
    const cur = String(getPref('atmosphericFog') ?? 'full');
    const order = ['full', 'sun', 'off'];
    const next = order.includes(arg) ? arg : order[(order.indexOf(cur) + 1) % order.length];
    setPref('atmosphericFog', next);
    return `atmosphericFog: ${next}`;
  }
  if (tok === 'all') {
    const on = arg !== 'off' && arg !== '0' && arg !== 'false';
    setPref('coloredAo', on);
    setPref('characterShading', on);
    setPref('playerLightShadows', on ? 'medium' : 'off');
    setPref('surfaceDetail', on);
    setPref('filmicGrading', on);
    setPref('dualKawaseBloom', on);
    setPref('sunContactShadows', on);
    setPref('fxaa', on);
    setPref('casSharpening', on);
    setPref('atmosphericFog', on ? 'full' : 'off');
    setPref('waterCaustics', on);
    setPref('foliageBacklight', on);
    return `GFX all -> ${on ? 'ON' : 'OFF'}\n${statusLine()}`;
  }
  return 'Usage: gfx [status | ao [on|off] | char [on|off] | plshadow [off|medium|high] | surface [on|off] | filmic [on|off] | bloom [on|off] | suncontact [on|off] | fxaa [on|off] | cas [on|off] | fog [full|sun|off] | caustics [on|off] | foliage [on|off] | all <on|off>]';
}

registerCommand(
  'gfx',
  'Toggle Stage 1-4 visual upgrades live: gfx [status|ao|char|plshadow|surface|filmic|bloom|suncontact|fxaa|cas|fog|caustics|foliage|all]',
  'gfx [status | ao [on|off] | char [on|off] | plshadow [off|medium|high] | surface [on|off] | filmic [on|off] | bloom [on|off] | suncontact [on|off] | fxaa [on|off] | cas [on|off] | fog [full|sun|off] | caustics [on|off] | foliage [on|off] | all <on|off>]',
  handleGfxCommand,
);
registerCommand('visuals', 'Alias for gfx', 'visuals [args...]', handleGfxCommand);

function handleCombatFeelCommand(args) {
  const sub = String(args?.[0] ?? 'status').toLowerCase();
  if (sub === 'off' || sub === 'subtle' || sub === 'modern') {
    setPref('combatFeel', sub);
    return `combatFeel -> ${sub}`;
  }
  const st = _combatFeelDebugState();
  if (sub === 'status' || !args?.length) {
    return `combatFeel=${st.feelTier} combatHitstop=${st.hitstopTier} simScale=${st.simScale.toFixed(2)} wwRecoil=${st.weaponWidget.recoilOn} envMissAudio=${st.weaponWidget.envMissAudioOn} online=${st.online}`;
  }
  return 'Usage: combat_feel [off|subtle|modern|status]';
}

function handleCombatHitstopCommand(args) {
  const sub = String(args?.[0] ?? 'status').toLowerCase();
  if (sub === 'off' || sub === 'hitstop' || sub === 'full') {
    setPref('combatHitstop', sub);
    return `combatHitstop -> ${sub}`;
  }
  if (sub === 'status' || !args?.length) {
    return `combatHitstop=${combatHitstopTier()} combatFeel=${combatFeelTier()}`;
  }
  return 'Usage: combat_hitstop [off|hitstop|full|status]';
}

function handleCombatBlockCommand(args) {
  const sub = String(args?.[0] ?? 'status').toLowerCase();
  if (sub === 'on' || sub === 'true' || sub === '1') {
    setPref('activeBlock', true);
    return 'activeBlock -> on';
  }
  if (sub === 'off' || sub === 'false' || sub === '0') {
    setPref('activeBlock', false);
    return 'activeBlock -> off';
  }
  if (sub === 'status' || !args?.length) {
    const p = blockProfileFor();
    return `activeBlock=${activeBlockOn()} modernMouse=${modernMouseCombatOn()} profile=${p?.kind ?? 'none'} parryWindow=${p?.parryWindow ?? 0}s`;
  }
  return 'Usage: combat_block [on|off|status]';
}

function handleCombatMouseCommand(args) {
  const sub = String(args?.[0] ?? 'status').toLowerCase();
  if (sub === 'modern' || sub === 'on' || sub === 'true' || sub === '1') {
    setPref('modernMouseCombat', true);
    return 'modernMouseCombat -> on (LMB=Swing, RMB=Block/Parry, E=Interact)';
  }
  if (sub === 'classic' || sub === 'off' || sub === 'false' || sub === '0') {
    setPref('modernMouseCombat', false);
    return 'modernMouseCombat -> off (Classic DFU mouse)';
  }
  if (sub === 'status' || !args?.length) {
    return `modernMouseCombat=${modernMouseCombatOn()} (${modernMouseCombatOn() ? 'LMB=Swing, RMB=Block' : 'Classic DFU'})`;
  }
  return 'Usage: combat_mouse [modern|classic|status]';
}

function handleCombatBloodLensCommand(args) {
  const sub = String(args?.[0] ?? 'status').toLowerCase();
  if (sub === 'off' || sub === 'subtle' || sub === 'vermintide') {
    setPref('combatBloodLens', sub);
    return `combatBloodLens -> ${sub}`;
  }
  if (sub === 'status' || !args?.length) {
    return `combatBloodLens=${combatBloodLensTier()} combatFeel=${combatFeelTier()}`;
  }
  return 'Usage: combat_blood_lens [off|subtle|vermintide|status]';
}

function handleCombatParryGlintCommand(args) {
  const sub = String(args?.[0] ?? 'status').toLowerCase();
  if (sub === 'off' || sub === 'false' || sub === '0') {
    setPref('combatParryGlint', 'off');
    return 'combatParryGlint -> off';
  }
  if (sub === 'outline' || sub === 'on' || sub === 'true' || sub === '1') {
    setPref('combatParryGlint', 'outline');
    return 'combatParryGlint -> outline';
  }
  if (sub === 'icon') {
    setPref('combatParryGlint', 'icon');
    return 'combatParryGlint -> icon';
  }
  if (sub === 'status' || !args?.length) {
    return `combatParryGlint=${combatParryGlintMode()} activeBlock=${activeBlockOn()}`;
  }
  return 'Usage: combat_parry_glint [off|outline|icon|status]';
}

function handleCombatPresetCommand(args) {
  const sub = String(args?.[0] ?? 'status').toLowerCase();
  const preset = COMBAT_FEEL_PRESETS.find((p) => p.id === sub);
  if (preset) {
    for (const id of COMBAT_FEEL_PRESET_ROWS) {
      const f = FEATURES.find((x) => x.id === id);
      const c = resolveControl(f);
      if (c?.key) setPref(c.key, preset.values[id]);
    }
    return `combat_preset -> ${preset.id} (feel=${combatFeelTier()} hitstop=${combatHitstopTier()} block=${activeBlockOn()} bloodLens=${combatBloodLensTier()} parryGlint=${combatParryGlintMode()})`;
  }
  if (sub === 'status' || !args?.length) {
    const readRow = (id) => {
      const f = FEATURES.find((x) => x.id === id);
      const c = resolveControl(f);
      return c?.key ? getPref(c.key) : undefined;
    };
    const active = combatFeelPresetNow(readRow)?.id ?? 'custom';
    return `preset=${active} feel=${combatFeelTier()} hitstop=${combatHitstopTier()} block=${activeBlockOn()} bloodLens=${combatBloodLensTier()} parryGlint=${combatParryGlintMode()} modernMouse=${modernMouseCombatOn()}`;
  }
  return 'Usage: combat_preset [vermintide|subtle|classic|status]';
}

function handleCombatTestCommand(args) {
  const kind = String(args?.[0] ?? 'hit').toLowerCase();
  const sc = getDebugSceneContext();
  if (kind === 'parry' || kind === 'block' || kind === 'guardbreak' || kind === 'shove' || kind === 'parry_icon') {
    const yaw = sc?.getPlayerYaw?.() ?? 0;
    const pos = sc?.getPlayerPos?.() ?? [0, 1.7, 0];
    const hitPos = [pos[0] + Math.sin(yaw) * 1.4, pos[1] + 0.9, pos[2] + Math.cos(yaw) * 1.4];
    if (kind === 'shove' && sc?.shoveNearby) {
      const sRes = sc.shoveNearby();
      triggerActiveBlockDemo('shove', { audio: sc?.audio ?? null, playerPos: pos, playerYaw: yaw });
      return `combat_test -> shove:${sRes?.hitCount ?? 0}`;
    }
    const out = triggerActiveBlockDemo(kind, {
      audio: sc?.audio ?? null,
      playerEntity,
      shake: sc?.shake ?? null,
      spawnMeleeFx: sc?.combatFx ? (r, at, o) => sc.combatFx(r, at, o) : null,
      hitPos,
      playerPos: pos,
      playerYaw: yaw,
    });
    if (kind === 'guardbreak') surfacePlayer?.();
    return `combat_test -> ${out}`;
  }
  const res = triggerCombatFeelDemo(kind, {
    playerPos: sc?.getPlayerPos?.() ?? [0, 1.7, 0],
    playerYaw: sc?.getPlayerYaw?.() ?? 0,
    door: sc?.combatFx ? { fx: sc.combatFx } : null,
    audio: sc?.audio ?? null,
    bloodAtlas: bloodAtlas(),
  });
  return (
    res ??
    'Usage: combat_test <hit|crit|kill|armor|cleave|slowmo|blood|blood_left|blood_right|gore_kill|lowhp|killstreak|riposte|damage_left|damage_right|damage_back|whoosh|parry|parry_icon|block|guardbreak|shove|reset>'
  );
}

registerCommand(
  'combat_feel',
  'Set or inspect Combat impact feel tier: combat_feel [off|subtle|modern|status]',
  'combat_feel [off|subtle|modern|status]',
  handleCombatFeelCommand,
);
registerCommand(
  'combat_hitstop',
  'Set or inspect Hitstop & micro slow-mo tier: combat_hitstop [off|hitstop|full|status]',
  'combat_hitstop [off|hitstop|full|status]',
  handleCombatHitstopCommand,
);
registerCommand(
  'combat_block',
  'Toggle or inspect Active Block & Parry: combat_block [on|off|status]',
  'combat_block [on|off|status]',
  handleCombatBlockCommand,
);
registerCommand(
  'combat_mouse',
  'Toggle or inspect Modern Mouse Combat (LMB=Swing, RMB=Block): combat_mouse [modern|classic|status]',
  'combat_mouse [modern|classic|status]',
  handleCombatMouseCommand,
);
registerCommand(
  'combat_blood_lens',
  'Set or inspect Camera blood & low-HP pulse tier: combat_blood_lens [off|subtle|vermintide|status]',
  'combat_blood_lens [off|subtle|vermintide|status]',
  handleCombatBloodLensCommand,
);
registerCommand(
  'combat_parry_glint',
  'Set or inspect Enemy attack indicator: combat_parry_glint [off|outline|icon|status]',
  'combat_parry_glint [off|outline|icon|status]',
  handleCombatParryGlintCommand,
);
registerCommand(
  'combat_preset',
  'Apply a full combat feel preset: combat_preset [vermintide|subtle|classic|status]',
  'combat_preset [vermintide|subtle|classic|status]',
  handleCombatPresetCommand,
);
registerCommand(
  'combat_test',
  'Trigger a live Combat Feel demo: combat_test <hit|crit|kill|armor|cleave|slowmo|blood|blood_left|blood_right|gore_kill|lowhp|killstreak|riposte|damage_left|damage_right|damage_back|whoosh|parry|parry_icon|block|guardbreak|shove|reset>',
  'combat_test <hit|crit|kill|armor|cleave|slowmo|blood|blood_left|blood_right|gore_kill|lowhp|killstreak|riposte|damage_left|damage_right|damage_back|whoosh|parry|parry_icon|block|guardbreak|shove|reset>',
  handleCombatTestCommand,
);

function findPotionRecipe(query) {
  const clean = String(query ?? '').toLowerCase().replace(/[\s_-]/g, '');
  if (!clean) return null;
  return (
    POTION_RECIPES.find((r) => r.name.toLowerCase() === clean) ??
    POTION_RECIPES.find((r) => String(r.displayName ?? '').toLowerCase().replace(/[\s_-]/g, '') === clean) ??
    POTION_RECIPES.find(
      (r) =>
        r.name.toLowerCase().includes(clean) ||
        String(r.displayName ?? '').toLowerCase().replace(/[\s_-]/g, '').includes(clean),
    ) ??
    null
  );
}

function handleAddPotionCommand(args = []) {
  const raw = String(args[0] ?? '').trim();
  if (!raw || raw.toLowerCase() === 'list') {
    const names = POTION_RECIPES.map((r) => r.name).join(', ');
    return `Potions (${POTION_RECIPES.length}): ${names}. Usage: addpotion <name> [count]`;
  }
  const recipe = findPotionRecipe(raw);
  if (!recipe) return `Unknown potion "${raw}". Use "addpotion list" to see available names.`;
  const count = Math.max(1, parseInt(args[1] || '1', 10) || 1);
  if (!playerEntity.items) playerEntity.items = [];
  const key = potionRecipeKey(recipe.ingredients);
  for (let i = 0; i < count; i++) {
    const item = setItemFields(makePotion(key));
    item.stackCount = 1;
    addItem(playerEntity.items, item);
  }
  surfacePlayer?.();
  return `Added ${count}x Potion of ${recipe.displayName} to inventory.`;
}
registerCommand(
  'addpotion',
  'Add alchemy potion to inventory: addpotion <name|list> [count]',
  'addpotion <name|list> [count]',
  handleAddPotionCommand,
);
registerCommand(
  'give_potion',
  'Alias for addpotion <name|list> [count]',
  'give_potion <name|list> [count]',
  handleAddPotionCommand,
);

function handleTacticalDrinkCommand(args = []) {
  const sub = String(args[0] ?? 'status').toLowerCase();
  if (sub === 'on' || sub === 'off') {
    const on = sub === 'on';
    setPref('tacticalConsumables', on);
    return `Real-time combat consumables set to ${on ? 'ON' : 'OFF'}.`;
  }
  if (sub === 'kit') {
    if (!playerEntity.items) playerEntity.items = [];
    const givePotion = (name, count) => {
      const r = findPotionRecipe(name);
      if (!r) return;
      const key = potionRecipeKey(r.ingredients);
      for (let i = 0; i < count; i++) {
        const it = setItemFields(makePotion(key));
        it.stackCount = 1;
        addItem(playerEntity.items, it);
      }
    };
    givePotion('healing', 3);
    givePotion('restorePower', 2);
    givePotion('stamina', 2);
    addItem(playerEntity.items, createSurvivalItem(TEMPLATE.Bread, { stackCount: 3 }));
    addItem(playerEntity.items, createSurvivalItem(TEMPLATE.Waterskin));
    const bandTpl = templateByIndex(BANDAGE_TEMPLATE);
    const bandages = setItemFields({
      group: 'UselessItems2',
      templateIndex: BANDAGE_TEMPLATE,
      currentCondition: bandTpl?.hitPoints ?? 100,
      maxCondition: bandTpl?.hitPoints ?? 100,
      stackCount: 3,
    });
    addItem(playerEntity.items, bandages);
    const elixir = setItemFields(makePotion(ELIXIR_OF_UNLIFE_KEY));
    elixir.shortName = 'Potion of Elixir of Unlife';
    elixir.longName = 'Potion of Elixir of Unlife';
    addItem(playerEntity.items, elixir);
    const phial = mintEsRelic('white-phial');
    if (phial) addItem(playerEntity.items, phial);
    surfacePlayer?.();
    return `Added Tactical Drink QA kit: 3x Healing, 2x Restore Power, 2x Stamina, 3x Bread, 1x Waterskin, 3x Bandage (RRI bandaging=${rriModule('bandaging') ? 'ON' : 'OFF'}), 1x Elixir of Unlife, 1x The White Phial.`;
  }
  const st = tacticalConsumeDebugState();
  return `Tactical Consumables: ${st.enabled ? 'ON' : 'OFF'} | inCombat=${st.inCombat} | active=${st.active}${st.active ? ` (${st.kind}/${st.sub} ${st.elapsed}s/${st.duration}s)` : ''} | speedMult=${st.speedMult} | handsDip=${st.handsDip}`;
}
registerCommand(
  'tactical_drink',
  'Control or inspect Real-time combat consumables: tactical_drink [on|off|status|kit]',
  'tactical_drink [on|off|status|kit]',
  handleTacticalDrinkCommand,
);
registerCommand(
  'tactical_consume',
  'Alias for tactical_drink [on|off|status|kit]',
  'tactical_consume [on|off|status|kit]',
  handleTacticalDrinkCommand,
);

function handleTacticalCastCommand(args = []) {
  const sub = String(args[0] ?? 'status').toLowerCase();
  if (sub === 'mode') {
    const m = String(args[1] ?? '').toLowerCase();
    const valid = Object.values(TACTICAL_CAST_MODES);
    if (!valid.includes(m)) return `Usage: tcast mode ${valid.join('|')}`;
    setPref('tacticalSpellcasting', m);
    return `Tactical spellcasting mode set to "${m}".`;
  }
  if (sub === 'set') {
    const key = args[1];
    const val = args[2];
    if (!key || val == null) return 'Usage: tcast set <key> <value> [light|hard]';
    const modeArg = args[3] === 'light' || args[3] === 'hard' ? args[3] : null;
    const res = setTacticalCastTuning(key, val, modeArg);
    return res.ok ? `[${res.mode}] ${res.key} = ${res.value}` : res.error;
  }
  if (sub === 'reset') {
    const modeArg = args[1] === 'light' || args[1] === 'hard' ? args[1] : null;
    resetTacticalCastTuning(modeArg);
    return `Tactical spellcasting tuning reset${modeArg ? ` (${modeArg})` : ' (light & hard)'}.`;
  }
  if (sub === 'dump') {
    const modeArg = args[1] === 'light' || args[1] === 'hard' ? args[1] : null;
    return dumpTacticalCastTuning(modeArg);
  }
  if (sub === 'calc') {
    const q = args.slice(1).join(' ').trim().toLowerCase();
    const book = Array.isArray(playerEntity?.spells) ? playerEntity.spells : [];
    const list = q ? book.filter((s) => String(s?.name ?? '').toLowerCase().includes(q)) : book;
    if (!list.length) return q ? `No spells matching "${q}".` : 'Spellbook is empty.';
    const lines = list.slice(0, 20).map((sp) => {
      const l = computeTacticalCastProfile(sp, playerEntity, 'light');
      const h = computeTacticalCastProfile(sp, playerEntity, 'hard');
      return `${sp.name || '(unnamed)'}: school=${l.school} skill=${l.skill} ${l.governingStat}=${l.attr} baseSp=${l.baseSp} actualSp=${l.actualSp} -> light=${l.durationS.toFixed(2)}s | hard=${h.durationS.toFixed(2)}s`;
    });
    if (list.length > 20) lines.push(`...and ${list.length - 20} more.`);
    return lines.join('\n');
  }
  const sample = (Array.isArray(playerEntity?.spells) && playerEntity.spells[0]) || null;
  const st = tacticalCastDebugState(playerEntity, sample);
  const p = st.profile;
  const pStr = p
    ? ` | sample="${sample?.name ?? 'active'}" school=${p.school} skill=${p.skill} ${p.governingStat}=${p.attr} cost=${p.cost}(${p.costBasis}, base=${p.baseSp}, act=${p.actualSp}) raw=${p.rawS.toFixed(2)}s skillMult=${p.skillMult.toFixed(2)} attrMult=${p.attrMult.toFixed(2)} gearRate=${p.gearRate.toFixed(2)} -> ${p.durationS.toFixed(2)}s`
    : '';
  return `Tactical Spellcasting: mode=${tacticalCastMode()} | active=${st.active}${st.active ? ` (${st.elapsed}s/${st.duration}s)` : ''} | speedMult=${st.speedMult}${pStr}`;
}
registerCommand(
  'tactical_cast',
  'Tune or inspect Tactical spellcasting: tactical_cast [status|mode <dfu|standard|light|hard>|set <k> <v>|calc [q]|dump|reset]',
  'tactical_cast [status|mode|set|calc|dump|reset]',
  handleTacticalCastCommand,
);
registerCommand(
  'tcast',
  'Alias for tactical_cast',
  'tcast [status|mode|set|calc|dump|reset]',
  handleTacticalCastCommand,
);

function findEligibleTomeSpell(query) {
  const pool = getEligibleTomeSpells();
  if (!query) return null;
  const raw = String(query).trim();
  const num = Number.parseInt(raw, 10);
  if (Number.isFinite(num) && String(num) === raw) {
    const byIdx = pool.find((s) => s.index === num);
    if (byIdx) return byIdx;
  }
  const low = raw.toLowerCase();
  return pool.find((s) => String(s.name ?? '').toLowerCase() === low)
    ?? pool.find((s) => String(s.name ?? '').toLowerCase().includes(low))
    ?? null;
}

function handleSpellTomeCommand(args = []) {
  const sub = String(args[0] ?? 'help').toLowerCase();
  const pool = getEligibleTomeSpells();

  if (sub === 'give') {
    const arg1 = args[1];
    const countCandidate = Number.parseInt(arg1, 10);
    const hasCount = Number.isFinite(countCandidate) && String(countCandidate) === String(arg1);
    const count = hasCount ? Math.max(1, Math.min(20, countCandidate)) : 1;
    const spellQuery = (hasCount ? args.slice(2) : args.slice(1)).join(' ').trim();
    const targetSpell = spellQuery ? findEligibleTomeSpell(spellQuery) : null;
    if (spellQuery && !targetSpell) return `No eligible Spell Tome spell matching "${spellQuery}".`;
    if (!playerEntity.items) playerEntity.items = [];
    const recs = [];
    for (let i = 0; i < count; i++) {
      const tome = createSpellTome({ spell: targetSpell });
      addItem(playerEntity.items, tome);
      recs.push(tome.worldTextureRecord);
    }
    surfacePlayer?.();
    return `Added ${count}x Spell Tome${targetSpell ? ` (${targetSpell.name})` : ''} to inventory (icon records: [${recs.join(', ')}]).`;
  }

  if (sub === 'use') {
    const spellQuery = args.slice(1).join(' ').trim();
    const targetSpell = spellQuery ? findEligibleTomeSpell(spellQuery) : null;
    if (spellQuery && !targetSpell) return `No eligible Spell Tome spell matching "${spellQuery}".`;
    if (!playerEntity.items) playerEntity.items = [];
    const tome = createSpellTome({ spell: targetSpell });
    addItem(playerEntity.items, tome);
    const res = useSpellTome(tome, playerEntity.items, { entity: playerEntity, forcedSpell: targetSpell });
    return `[${res.outcome}] ${res.text}${res.roll != null ? ` (roll=${res.roll}/${res.chance}%, baseSp=${res.baseSp}, targetINT=${res.targetInt})` : ''}`;
  }

  if (sub === 'chance') {
    const target = String(args[1] ?? 'table').trim();
    const intArg = Number.parseInt(args[2], 10);
    const intOverride = Number.isFinite(intArg) ? intArg : null;
    if (target.toLowerCase() === 'table') {
      if (!pool.length) return 'Spell Tome pool is empty (SPELLS.STD not loaded yet?).';
      const sorted = [...pool].sort((a, b) => spellTomeLearnChance(playerEntity, a, { intOverride }).baseSp - spellTomeLearnChance(playerEntity, b, { intOverride }).baseSp);
      const picks = [
        sorted[0],
        sorted[Math.floor(sorted.length * 0.25)],
        sorted[Math.floor(sorted.length * 0.5)],
        sorted[Math.floor(sorted.length * 0.75)],
        sorted[Math.floor(sorted.length * 0.9)],
        sorted[sorted.length - 1],
      ].filter(Boolean);
      const lines = picks.map((sp) => {
        const c = spellTomeLearnChance(playerEntity, sp, { intOverride });
        return `${sp.name}: baseSp=${c.baseSp}, targetINT=${c.targetInt}, chance=${c.chance}%`;
      });
      const usedInt = spellTomeLearnChance(playerEntity, picks[0], { intOverride }).intel;
      return `Spell Tome INT Table (INT=${usedInt}): ${lines.join(' | ')}`;
    }
    const sp = findEligibleTomeSpell(args.slice(1, Number.isFinite(intArg) ? -1 : undefined).join(' ').trim()) ?? findEligibleTomeSpell(target);
    if (!sp) return `No eligible Spell Tome spell matching "${target}".`;
    const c = spellTomeLearnChance(playerEntity, sp, { intOverride });
    return `${sp.name} (#${sp.index}): baseSp=${c.baseSp}, targetINT=${c.targetInt}, INT=${c.intel}, chance=${c.chance}%`;
  }

  if (sub === 'pool') {
    const filter = args.slice(1).join(' ').trim().toLowerCase();
    const necroHits = pool.filter((sp) => isNonDisguiseNecroSpell(sp) || sp.index === -54).length;
    const matches = filter ? pool.filter((sp) => String(sp.name ?? '').toLowerCase().includes(filter)) : pool;
    const preview = matches.slice(0, 20).map((sp) => `${sp.name}(${sp.index})`).join(', ');
    return `Spell Tome pool: ${pool.length} eligible spells, necroExcluded=${necroHits === 0 ? 'OK(0)' : `FAIL(${necroHits})`}${filter ? `, matched=${matches.length}` : ''}. Sample: ${preview}`;
  }

  if (sub === 'loot') {
    const kind = String(args[1] ?? 'mage').toLowerCase();
    const trials = Math.max(100, Math.min(10000, Number.parseInt(args[2] || '1000', 10) || 1000));
    const enabled = spellTomesEnabled();
    let hits = 0;
    if (kind === 'pile' || kind === 'pile_magic') {
      const key = kind === 'pile_magic' ? 'U' : 'C';
      const expected = enabled ? (kind === 'pile_magic' ? SPELL_TOME_DROP_CHANCES.pileMagic : SPELL_TOME_DROP_CHANCES.pileStandard) : 0;
      for (let i = 0; i < trials; i++) {
        const items = [];
        if (rollPileSpellTome(items, key)) hits++;
      }
      return `Spell Tome pile loot (${kind}, key=${key}, setting=${enabled ? 'ON' : 'OFF'}, ${trials} trials): ${hits}/${trials} (${((hits / trials) * 100).toFixed(1)}%, expected ${(expected * 100).toFixed(1)}%).`;
    }
    const mapKind = {
      mage: 128,
      sorcerer: 131,
      spellsword: 129,
      monster: 26,
      bandit: 144,
    };
    const mobId = mapKind[kind] ?? 128;
    const basics = ENEMY_BASICS[mobId];
    const tier = classifySpellTomeEnemyTier(basics, mobId);
    const expected = enabled ? (SPELL_TOME_DROP_CHANCES[tier] ?? 0) : 0;
    for (let i = 0; i < trials; i++) {
      const items = [];
      if (rollEnemySpellTome(items, basics, Math.random, mobId)) hits++;
    }
    return `Spell Tome enemy loot (${kind} id=${mobId}, tier=${tier}, setting=${enabled ? 'ON' : 'OFF'}, ${trials} trials): ${hits}/${trials} (${((hits / trials) * 100).toFixed(1)}%, expected ${(expected * 100).toFixed(1)}%).`;
  }

  return 'Usage: spelltome give [count] [spell] | use [spell] | chance [spell|table] [int] | pool [filter] | loot [mage|sorcerer|spellsword|monster|bandit|pile|pile_magic] [trials]';
}

registerCommand('spelltome', 'Test Spell Tomes: give | use | chance | pool | loot', 'spelltome <subcommand>', handleSpellTomeCommand);
registerCommand('tome', 'Alias for spelltome', 'tome <subcommand>', handleSpellTomeCommand);
registerCommand('give_tome', 'Give Spell Tome(s): give_tome [count] [spell]', 'give_tome [count] [spell]', (args = []) => handleSpellTomeCommand(['give', ...args]));
registerCommand('addtome', 'Alias for give_tome', 'addtome [count] [spell]', (args = []) => handleSpellTomeCommand(['give', ...args]));

function handleSkillBooksCommand(args = []) {
  const sub = String(args[0] ?? 'status').toLowerCase();
  if (sub === 'status') {
    const studied = Array.isArray(playerEntity.booksStudied) ? playerEntity.booksStudied.length : 0;
    const pending = Object.keys(playerEntity.pendingBookInsight ?? {}).length;
    return `Skill Books: mode=${skillBooksMode()}, studied=${studied}/${SKILL_BOOK_BY_ID.size}, pendingSkills=${pending}`;
  }
  if (sub === 'reset') {
    playerEntity.booksStudied = [];
    playerEntity.pendingBookInsight = {};
    return 'Skill Books progress reset for current character.';
  }
  if (sub === 'study') {
    const id = Number.parseInt(args[1] ?? '', 10);
    if (!Number.isInteger(id)) return 'Usage: skillbooks study <bookId>';
    const res = performBookStudy(playerEntity, id);
    return res.ok ? res.summary : `Cannot study #${id}: ${res.reasonText || res.reason}`;
  }
  if (sub === 'give') {
    const target = String(args[1] ?? 'tier1').toLowerCase();
    let ids = [];
    if (target === 'tier1' || target === 't1' || target === '1') ids = skillBookIdsByTier(1);
    else if (target === 'tier2' || target === 't2' || target === '2') ids = skillBookIdsByTier(2);
    else if (target === 'tier3' || target === 't3' || target === '3') ids = skillBookIdsByTier(3);
    else if (target === 'all') ids = [...SKILL_BOOK_BY_ID.keys()];
    else {
      const match = [...ALL_SKILLS_AND_CUSTOM_MATCH(target)];
      if (match.length) ids = match;
      else return 'Usage: skillbooks give <tier1|tier2|tier3|all|skillName>';
    }
    let added = 0;
    for (const id of ids) {
      const b = createBook(id);
      if (b) {
        addItem(playerEntity.items, b);
        added++;
      }
    }
    return `Added ${added} skill book(s) to inventory.`;
  }
  return 'Usage: skillbooks <status|give <tier1|tier2|tier3|all|skill>|study <id>|reset>';
}
function ALL_SKILLS_AND_CUSTOM_MATCH(q) {
  const out = [];
  for (const [id, name] of Object.entries(SKILL_NAMES)) {
    if (String(name).toLowerCase().includes(q)) {
      for (const b of skillBooksForSkill(Number(id))) out.push(b.bookId);
    }
  }
  for (const cid of ['dff:conjuration', 'dff:light_armor', 'dff:medium_armor', 'dff:heavy_armor', 'dff:chronomancy']) {
    if (cid.includes(q)) {
      for (const b of skillBooksForSkill(cid)) out.push(b.bookId);
    }
  }
  return out;
}
registerCommand('skillbooks', 'Inspect/give/study Skill Books: status | give | study | reset', 'skillbooks <subcommand>', handleSkillBooksCommand);

registerCommand(
  'parley',
  'Inspect or toggle Parley & Tongues: status | test | roster | dismissall | active <3|1|off> | beasts <on|off>',
  'parley <subcommand>',
  (args = []) => {
    const sub = String(args[0] || 'status').toLowerCase();
    if (sub === 'roster') {
      const list = getParleyCompanions();
      const cap = parleyPersonalityCap(playerEntity);
      if (!list.length) return `Parley Roster: 0 / ${cap} (Personality).`;
      return [
        `Parley Roster: ${list.length} / ${cap} (Personality)`,
        ...list.map((c) => {
          const waitWhy = c.state === 'with' ? parleyWaitingReason(c) : null;
          return `- ${parleyDisplayName(c)} [${c.id}] Lv.${c.level} (${c.state}${waitWhy ? `, waiting:${waitWhy}` : ''}, ${c.stance}, loyalty ${c.loyalty}%)`;
        }),
      ].join('\n');
    }
    if (sub === 'dismissall') {
      const list = [...getParleyCompanions()];
      let returned = 0;
      for (const c of list) returned += dismissParleyCompanion(c.id, playerEntity).returnedCount;
      return `Dismissed ${list.length} Parley companion(s), returned ${returned} item(s).`;
    }
    if (sub === 'active') {
      const m = String(args[1] || '').toLowerCase();
      if (!['3', '1', 'off'].includes(m)) return 'Usage: parley active <3|1|off>';
      setPref('dffParleyActive', m);
      return `Parley active pacify mode set to: ${m}`;
    }
    if (sub === 'beasts') {
      const b = String(args[1] || '').toLowerCase();
      if (b !== 'on' && b !== 'off') return 'Usage: parley beasts <on|off>';
      setPref('dffParleyBeasts', b === 'on');
      return `Parley Spriggan calms beasts: ${b}`;
    }
    if (sub === 'test') {
      const ctx = getDebugSceneContext();
      const nearest = ctx?.getNearestFoe?.() ?? null;
      const rawFoes = ctx?.getFoes?.() ?? ctx?.foes ?? [];
      const p = ctx?.getPlayerPos?.() ?? null;
      const distSq = (f) => {
        const ff = f?.ai?.feet ?? f?.pos;
        if (!p || !ff) return Infinity;
        return (ff[0] - p[0]) ** 2 + (ff[1] - p[1]) ** 2 + (ff[2] - p[2]) ** 2;
      };
      const eligible = rawFoes
        .filter((f) => f && !f.dead && canParleyInteract(f))
        .sort((a, b) => distSq(a) - distSq(b));
      const target =
        (nearest && !nearest.dead && nearest.ai?.isHostile !== false && canParleyInteract(nearest) ? nearest : null) ??
        eligible.find((f) => f.ai?.isHostile !== false) ??
        eligible[0] ??
        (nearest && !nearest.dead && canParleyInteract(nearest) ? nearest : null);
      if (!target) return 'No eligible Parley foe found in current scene.';
      if (target.ai) {
        target.ai.isHostile = false;
        target.ai.target = null;
        target.ai.secondaryTarget = null;
        target.ai.inSight = false;
        target.ai.detected = false;
        target.ai.giveUpTimer = 0;
      }
      const st = ensureParleyState(target, playerEntity);
      return `Pacified ${parleyFoeName(target)} (${parleyArchetype(target.entity)}, rapport=${st.rapport}%).`;
    }
    const ctx = getDebugSceneContext();
    const rawFoes = ctx?.getFoes?.() ?? ctx?.foes ?? [];
    const foes = rawFoes.length ? rawFoes : [ctx?.getNearestFoe?.()].filter(Boolean);
    const lines = [
      `Parley: enabled=${parleyEnabled()}, active=${parleyActiveMode()}, beasts=${parleyBeastsEnabled()}`,
    ];
    const sample = foes.find((f) => f && !f.dead && f.entity);
    if (sample) {
      const st = ensureParleyState(sample, playerEntity);
      lines.push(
        `Sample foe: ${parleyFoeName(sample)} | arch=${parleyArchetype(sample.entity)} | lang=${parleyLanguageSkill(sample.entity)} | hostile=${!!sample.ai?.isHostile} | rapport=${st.rapport}% | passageChance=${parleyActionChance(playerEntity, sample, 35)}%`,
      );
    }
    return lines.join('\n');
  },
);

registerCommand(
  'mwbook',
  'Inspect or spawn Morrowind Library books: status | search <query> | give <id|random|illustrated|skill [name]>',
  'mwbook <status|search|give>',
  async (args = []) => {
    const mw = await import('./mwBooks.js');
    await mw.warmMwBookIndex();
    const sub = String(args[0] || 'status').toLowerCase();
    const list = mw.mwBookList();
    if (sub === 'status') {
      const illus = list.filter((b) => b.hasImg).length;
      const skillCount = mw.mwSkillBookList().length;
      return `Morrowind Library: mode=${mw.mwBooksMode()}, indexed=${list.length}, skillBooks=${skillCount}, illustrated=${illus}`;
    }
    if (sub === 'search') {
      const q = args.slice(1).join(' ').trim().toLowerCase();
      if (!q) return 'Usage: mwbook search <query>';
      const hits = list
        .filter((b) => b.id.includes(q) || b.title.toLowerCase().includes(q))
        .slice(0, 10);
      if (!hits.length) return `No Morrowind books matching "${q}".`;
      return hits.map((b) => `${b.id} — ${b.title}${b.hasImg ? ' [illustrated]' : ''}`).join('\n');
    }
    if (sub === 'give') {
      const target = args.slice(1).join(' ').trim().toLowerCase();
      if (!target) return 'Usage: mwbook give <id|random|illustrated|skill [name]>';
      let id = null;
      let skillInfo = '';
      if (target === 'random') {
        id = mw.pickRandomMwBookId();
      } else if (target === 'illustrated') {
        const illus = list.filter((b) => b.hasImg);
        id = (illus.find((b) => /firmament|barbarian|eggoftime/i.test(b.id)) ?? illus[0] ?? list[0])?.id ?? null;
      } else if (target === 'skill' || target.startsWith('skill ')) {
        const q = target.slice(5).trim();
        const skillsMod = await import('./skills.js');
        const skillList = mw.mwSkillBookList();
        const matches = q
          ? skillList.filter((b) => {
              const meta = mw.resolveMwSkillBookMeta(b.id);
              const sName = meta ? skillsMod.displaySkillName(meta.skillId).toLowerCase() : '';
              return sName.includes(q) || b.title.toLowerCase().includes(q) || b.id.includes(q);
            })
          : skillList;
        const pick = matches.length ? matches[Math.floor(Math.random() * matches.length)] : null;
        id = pick?.id ?? null;
      } else {
        id = mw.mwBookMeta(target)?.id ?? list.find((b) => b.id.includes(target) || b.title.toLowerCase().includes(target))?.id ?? null;
      }
      if (!id) return `Morrowind book "${target}" not found (indexed=${list.length}).`;
      const item = mw.createMwBookItem(id);
      if (!item) return `Failed to create Morrowind book "${id}".`;
      const meta = mw.resolveMwSkillBookMeta(id);
      if (meta) {
        const { displaySkillName } = await import('./skills.js');
        skillInfo = ` [${displaySkillName(meta.skillId)} · T${meta.tier}]`;
      }
      const actor = getDebugSceneContext()?.playerEntity ?? playerEntity;
      if (!actor.items) actor.items = [];
      addItem(actor.items, item);
      surfacePlayer?.();
      return `Added Morrowind book "${item.mwBookTitle}" (${id})${skillInfo} to inventory.`;
    }
    return 'Usage: mwbook <status|search <query>|give <id|random|illustrated|skill [name]>>';
  },
);

registerCommand(
  'mwgear',
  'Inspect or spawn Morrowind Regional Gear Sets: status | list | set <style> | give <style> [slot] | weapon <style> [type]',
  'mwgear <status|list|set|give|weapon>',
  async (args = []) => {
    const [gs, st, eq] = await Promise.all([
      import('./mwGearSets.js'),
      import('../formats/morrowind/mwGearStyles.js'),
      import('../combat/enemyEquipment.js'),
    ]);
    const sub = String(args[0] || 'status').toLowerCase();
    const actor = getDebugSceneContext()?.playerEntity ?? playerEntity;
    if (sub === 'status') {
      const avail = Object.keys(st.MW_ARMOR_STYLES).filter((id) => gs.isMwArmorStyleAvailable(id));
      return `Morrowind Gear Sets: mode=${gs.mwGearSetsMode()}, catalogReady=${gs.hasMwGearCatalog()}, styles=${avail.length}/${Object.keys(st.MW_ARMOR_STYLES).length}`;
    }
    if (sub === 'list') {
      const aLines = Object.values(st.MW_ARMOR_STYLES).map(
        (d) => `  armor: ${d.id} (${st.mwStyleDisplayName(d.id)}, AC ${d.ac}, Lv ${d.minLevel}+, slots=${gs.availableMwArmorSlots(d.id).length})`,
      );
      const wLines = Object.values(st.MW_WEAPON_STYLES).map(
        (d) => `  weapon: ${d.id} (${st.mwStyleDisplayName(d.id)}, Lv ${d.minLevel}+, types=${gs.availableMwWeaponTemplates(d.id).length})`,
      );
      return [...aLines, ...wLines].join('\n');
    }
    if (sub === 'set') {
      const styleId = String(args[1] || '').toLowerCase();
      if (!st.mwArmorStyleDef(styleId)) return `Unknown armor style "${styleId}". Run "mwgear list".`;
      const items = gs.createMwArmorSet(styleId);
      if (!items.length) return `Style "${styleId}" has no available slots in loaded Morrowind data.`;
      if (!actor.items) actor.items = [];
      for (const it of items) addItem(actor.items, it);
      surfacePlayer?.();
      return `Added ${items.length} pieces of ${st.mwStyleDisplayName(styleId)} (${styleId}) to inventory.`;
    }
    if (sub === 'give') {
      const styleId = String(args[1] || '').toLowerCase();
      const slotArg = String(args[2] || 'cuirass').toLowerCase();
      if (!st.mwArmorStyleDef(styleId)) return `Unknown armor style "${styleId}". Run "mwgear list".`;
      const SLOT_MAP = {
        cuirass: eq.ARMOR_ENUM.Cuirass,
        greaves: eq.ARMOR_ENUM.Greaves,
        helm: eq.ARMOR_ENUM.Helm,
        helmet: eq.ARMOR_ENUM.Helm,
        boots: eq.ARMOR_ENUM.Boots,
        gauntlets: eq.ARMOR_ENUM.Gauntlets,
        bracers: eq.ARMOR_ENUM.Gauntlets,
        left_pauldron: eq.ARMOR_ENUM.Left_Pauldron,
        right_pauldron: eq.ARMOR_ENUM.Right_Pauldron,
        shield: eq.ARMOR_ENUM.Round_Shield,
        towershield: eq.ARMOR_ENUM.Tower_Shield,
      };
      const tmpl = SLOT_MAP[slotArg];
      if (!tmpl) return `Unknown slot "${slotArg}". Try cuirass, helm, greaves, boots, gauntlets, shield, towershield.`;
      const item = gs.createMwStyledArmor(styleId, tmpl);
      if (!item) return `Style "${styleId}" does not include slot "${slotArg}".`;
      if (!actor.items) actor.items = [];
      addItem(actor.items, item);
      surfacePlayer?.();
      return `Added ${st.mwStyleDisplayName(styleId)} ${item.name} to inventory.`;
    }
    if (sub === 'weapon') {
      const styleId = String(args[1] || '').toLowerCase();
      const typeArg = args.slice(2).join(' ').trim().toLowerCase();
      const def = st.mwWeaponStyleDef(styleId);
      if (!def) return `Unknown weapon style "${styleId}". Run "mwgear list".`;
      const avail = gs.availableMwWeaponTemplates(styleId);
      if (!avail.length) return `Weapon style "${styleId}" has no available templates.`;
      let tmpl = avail[0];
      if (typeArg) {
        const match = Object.entries(eq.WEAPONS_ENUM).find(([name, idx]) => name.toLowerCase().includes(typeArg) && avail.includes(idx));
        if (!match) return `Weapon style "${styleId}" does not include "${typeArg}".`;
        tmpl = match[1];
      }
      const item = gs.createMwStyledWeapon(styleId, tmpl);
      if (!item) return `Failed to create ${styleId} weapon.`;
      if (!actor.items) actor.items = [];
      addItem(actor.items, item);
      surfacePlayer?.();
      return `Added ${st.mwStyleDisplayName(styleId)} ${item.name} to inventory.`;
    }
    return 'Usage: mwgear <status|list|set <style>|give <style> [slot]|weapon <style> [type]>';
  },
);

registerCommand(
  'mwaudio',
  'Morrowind audio layer diagnostics and testing: status | warm | test <creature|spell|voice> [arg]',
  'mwaudio <status|warm|test <creature|spell|voice> [arg]>',
  async (args = []) => {
    const [mwAudio, mwMap, audioMod] = await Promise.all([
      import('./mwAudio.js'),
      import('../formats/morrowind/mwAudioMap.js'),
      import('./audio.js'),
    ]);
    const sub = String(args[0] ?? 'status').toLowerCase();
    await mwAudio.warmMwAudioIndex(audioMod.audio);
    if (sub === 'status') {
      const s = mwAudio.mwAudioStatus();
      return `Morrowind Audio: creatures=${s.enabled.creatures}, sfx=${s.enabled.sfx}, voices=${s.enabled.voices} | indexed=${s.indexed} (Cr=${s.cr}, Fx=${s.fx}, Vo=${s.vo}, buckets=${s.voBuckets}) | cached=${s.cached}, failed=${s.failed}, inFlight=${s.inFlight}`;
    }
    if (sub === 'warm') {
      let ok = 0;
      for (const k of mwMap.MW_CORE_PREWARM_SFX) {
        if (await mwAudio.warmAudioKey(audioMod.audio, k)) ok++;
      }
      const s = mwAudio.mwAudioStatus();
      return `Morrowind Audio warmed: ${ok}/${mwMap.MW_CORE_PREWARM_SFX.length} core spell SFX decoded (cached=${s.cached}, indexed=${s.indexed}).`;
    }
    if (sub === 'test') {
      const cat = String(args[1] ?? '').toLowerCase();
      if (cat === 'creature') {
        const arg = String(args[2] ?? '0').toLowerCase();
        const kind = String(args[3] ?? 'bark').toLowerCase();
        const aliases = { rat: 0, imp: 1, spriggan: 2, bear: 4, spider: 6, werewolf: 9, harpy: 13, skel: 15, skeleton: 15, giant: 16, zombie: 17, ghost: 18, mummy: 19, gargoyle: 22, wraith: 23, frost: 25, fire: 26, daedroth: 27, dremora: 31, lich: 32, atronach: 35, dreugh: 41 };
        const mobileType = Number.isFinite(Number(arg)) && /^\d+$/.test(arg) ? Number(arg) : (aliases[arg] ?? 0);
        const list = mwMap.MW_CREATURE_AUDIO[mobileType];
        const key = list?.[0]?.[kind === 'move' || kind === 'attack' ? kind : 'bark'];
        if (!key) return `No Morrowind creature sound mapped for "${arg}".`;
        const buf = await mwAudio.warmAudioKey(audioMod.audio, key);
        if (!buf) return `Creature sound "${key}" unavailable or failed to decode.`;
        audioMod.audio.playDecodedBuffer(buf, { volume: 1 });
        return `Played Morrowind creature sound: ${key} (mobileType=${mobileType}, kind=${kind}).`;
      }
      if (cat === 'spell') {
        const el = String(args[2] ?? 'fire').toLowerCase();
        const phase = String(args[3] ?? 'cast').toLowerCase();
        const castIds = { fire: 352, frost: 353, cold: 353, poison: 350, shock: 351, magic: 349 };
        const key = phase === 'hit' || el === 'heal'
          ? mwMap.MW_SPELL_IMPACT_KEY_SFX[`spellfx:${el === 'cold' ? 'frost' : el}`]
          : mwMap.MW_SPELL_CAST_ID_SFX[castIds[el] ?? 352];
        if (!key) return `Unknown spell element "${el}". Use fire|frost|poison|shock|magic|heal.`;
        const buf = await mwAudio.warmAudioKey(audioMod.audio, key);
        if (!buf) return `Spell SFX "${key}" unavailable or failed to decode.`;
        audioMod.audio.playDecodedBuffer(buf, { volume: 1 });
        return `Played Morrowind spell SFX: ${key}`;
      }
      if (cat === 'voice') {
        const raceArg = String(args[2] ?? 'ord').toLowerCase();
        const gender = mwMap.resolveMwVoGender(args[3] ?? 'm');
        const kind = String(args[4] ?? 'hello').toLowerCase();
        const isOrd = raceArg === 'ord' || raceArg === 'ordinator';
        const raceCode = isOrd ? 'ord' : mwMap.resolveMwVoRaceCode(raceArg);
        const bucketKey = isOrd ? (kind === 'attack' ? 'ord:attack' : 'ord:hello') : `${raceCode}:${gender}:${kind}`;
        const status = mwAudio.mwAudioStatus();
        if (status.vo === 0) return 'No Morrowind Sound/Vo/ files indexed.';
        const pos = audioMod.audio.listenerPosition();
        const played = isOrd || kind === 'attack' || kind === 'hit'
          ? mwAudio.tryPlayMwVoice(audioMod.audio, { kind: kind === 'hello' ? 'halt' : kind, race: raceArg, gender, isOrdinator: isOrd, actorId: 'console-test' }, pos, 1)
          : mwAudio.tryPlayMwNpcGreeting(audioMod.audio, { race: raceArg, gender, npcId: `console-${Date.now()}` });
        if (!played) {
          // Warm one sample clip if cold and play directly so console test is immediate
          const { listMorrowindMedia } = await import('../scenes/dataSource.js');
          const { sounds } = await listMorrowindMedia();
          const buckets = mwMap.buildMwVoBuckets(sounds);
          const list = buckets.get(bucketKey);
          if (!list?.length) return `No voice lines found for bucket "${bucketKey}".`;
          const buf = await mwAudio.warmAudioKey(audioMod.audio, list[0]);
          if (!buf) return `Voice "${list[0]}" failed to decode.`;
          audioMod.audio.playDecodedBuffer(buf, { volume: 1, channel: 'mw:npc-greeting', interrupt: true });
          return `Warmed & played Morrowind voice: ${list[0]} (${bucketKey}).`;
        }
        return `Played Morrowind voice from bucket "${bucketKey}".`;
      }
      return 'Usage: mwaudio test <creature|spell|voice> [arg]';
    }
    return 'Usage: mwaudio <status|warm|test <creature|spell|voice> [arg]>';
  },
);

registerCommand(
  'mwmusic',
  'Morrowind soundtrack control and diagnostics: status | next | explore | battle | special [title|death|triumph] | stop',
  'mwmusic <status|next|explore|battle|special [kind]|stop>',
  async (args = []) => {
    const mwMusic = await import('./mwMusic.js');
    await mwMusic.warmMwMusicIndex();
    const sub = String(args[0] ?? 'status').toLowerCase();
    if (sub === 'status') {
      const s = mwMusic.mwMusicStatus();
      return `Morrowind Music: mode=${s.mode}, active=${s.active}, playing=${s.playing}, cat=${s.category ?? 'none'}, track=${s.currentTrack ?? 'none'} | tracks=${s.counts.total} (Explore=${s.counts.explore}, Battle=${s.counts.battle}, Special=${s.counts.special}), failed=${s.failed}`;
    }
    if (sub === 'next') {
      const ok = mwMusic.nextMwTrack();
      const s = mwMusic.mwMusicStatus();
      return ok ? `Switched Morrowind track (${s.category}): ${s.currentTrack}` : 'No Morrowind tracks available to play.';
    }
    if (sub === 'explore' || sub === 'battle') {
      const ok = mwMusic.nextMwTrack(sub);
      const s = mwMusic.mwMusicStatus();
      return ok ? `Playing Morrowind ${sub} track: ${s.currentTrack}` : `No Morrowind ${sub} tracks available.`;
    }
    if (sub === 'special') {
      const kind = String(args[1] ?? 'triumph').toLowerCase();
      if (!['title', 'death', 'triumph'].includes(kind)) {
        return 'Usage: mwmusic special <title|death|triumph>';
      }
      const ok = mwMusic.playMwSpecialTrack(/** @type {'title'|'death'|'triumph'} */ (kind), { regionIndex: playerEntity?.regionIndex ?? null });
      return ok ? `Playing Morrowind special track: ${kind}` : `Morrowind special track "${kind}" unavailable or disabled in current mode.`;
    }
    if (sub === 'stop') {
      mwMusic.stopMwMusic();
      return 'Stopped Morrowind music.';
    }
    return 'Usage: mwmusic <status|next|explore|battle|special [title|death|triumph]|stop>';
  },
);

registerCommand(
  'mwprops',
  'Morrowind 3D static props diagnostics, preview & mode switch: status | off | near | full | preview [lights|clutter|all] | clear',
  'mwprops <status|off|near|full|preview|clear>',
  async (args = []) => {
    const [props3d, prefs] = await Promise.all([
      import('../scenes/mwProps3d.js'),
      import('./uiPrefs.js'),
    ]);
    const sub = String(args[0] ?? 'status').toLowerCase();
    if (sub === 'preview') {
      const group = String(args[1] ?? 'lights').toLowerCase();
      const sc = getDebugSceneContext();
      const pos = sc?.getPlayerPos?.() ?? null;
      const yaw = sc?.getPlayerYaw?.() ?? 0;
      const res = props3d.spawnMwPropsPreview(pos, yaw, group);
      if (!res.ok) return `mwprops preview: ${res.error}`;
      return `Spawned ${res.count} preview 3D props (${group}) in front of player: ${res.labels.join(', ')}`;
    }
    if (sub === 'clear') {
      const removed = props3d.clearMwPropsPreview();
      return `Cleared ${removed} preview 3D props.`;
    }
    if (sub === 'off' || sub === 'near' || sub === 'full') {
      prefs.setPref('mwProps3d', sub);
    } else if (sub !== 'status') {
      return 'Usage: mwprops <status|off|near|full|preview|clear>';
    }
    const s = props3d.mwPropsStatus();
    const errSuffix = s.templatesFailed > 0 && s.errors?.length ? ` [${s.errors.join('; ')}]` : '';
    return `Morrowind 3D Props: mode=${s.mode}, budget=${s.budget}, radius=${s.radius}m, active=${s.active}/${s.total}, templates(ready=${s.templatesReady}, loading=${s.templatesLoading}, failed=${s.templatesFailed})${errSuffix}`;
  },
);

/** THE PORT'S DOOR (the departure above). ConsoleUI.ToggleConsole
 *  refuses to open at all when `LypyL_GameConsole` is off (:51-53), so
 *  the seam answers the same way rather than running the command. */
export function installConsoleProbe(target = globalThis) {
  if (!target) return null;
  const door = (line) =>
    getBool('Enhancements', 'LypyL_GameConsole')
      ? executeConsoleLine(line)
      : 'the developer console is disabled (Enhancements/LypyL_GameConsole)';
  target.__console = door;
  if (typeof window !== 'undefined') {
    import('../ui/debugConsole.js').then((m) => m.installDebugConsole?.()).catch(() => {});
  }
  return door;
}
