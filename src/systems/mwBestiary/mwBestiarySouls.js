// @ts-check
// The classic soul (0-42) each Morrowind Bestiary creature (IDs 300-328) binds as at the Item Maker.
// Mirrors src/systems/enemyExpansion/dexSouls.js: SoulBound's cost and forced-enchantment tables index only the 43
// classic monsters (0-42), so without a classic binding map, Soul Trap gems filled with Morrowind Bestiary creatures
// were invisible at the Item Maker and Azura's Star produced a dead SoulBound picker option.
import { MOBILE_TYPES } from '../../characters/mobile/mobileTypes.js';
import { MW_BESTIARY_IDS as B } from './mwBestiaryData.js';

const M = MOBILE_TYPES;

/** Each Morrowind Bestiary creature (300-328) by its mobile id: the classic soul (0-42) it binds as. */
export const MW_BESTIARY_SOUL_BINDS = Object.freeze({
  [B.Clannfear]: M.Daedroth, // Clannfear (lvl 11 Daedra)
  [B.GoldenSaint]: M.DaedraLord, // Golden Saint (lvl 20 Grand Daedra)
  [B.Bonelord]: M.Wraith, // Bonelord (lvl 14 Undead)
  [B.DwarvenSpectre]: M.Ghost, // Dwarven Spectre (lvl 10 Undead)
  [B.DraugrLord]: M.Lich, // Draugr Lord (lvl 16 Undead)
  [B.Bonewolf]: M.SkeletalWarrior, // Bonewolf (lvl 8 Undead Beast)
  [B.PlagueWolf]: M.GrizzlyBear, // Plague Wolf (lvl 6 Beast)
  [B.SnowBear]: M.GrizzlyBear, // Snow Bear (lvl 9 Beast)
  [B.PlagueBear]: M.GrizzlyBear, // Plague Bear (lvl 8 Beast)
  [B.CenturionSpider]: M.IronAtronach, // Centurion Spider (lvl 4 Dwemer Construct)
  [B.GoblinOfficer]: M.OrcSergeant, // Goblin Officer (lvl 10 Goblinoid)
  [B.GoblinWarchief]: M.OrcWarlord, // Goblin Warchief (lvl 15 Goblinoid)
  [B.WildDurzog]: M.SabertoothTiger, // Wild Durzog (lvl 7 Beast)
  [B.WarDurzog]: M.SabertoothTiger, // War Durzog (lvl 12 Beast)
  [B.Udyrfrykte]: M.Giant, // Udyrfrykte (lvl 17 Troll/Giant)
  [B.HircineStrength]: M.DaedraLord, // Hircine's Aspect of Strength (lvl 21 Daedric Aspect)
  [B.HircineSpeed]: M.DaedraLord, // Hircine's Aspect of Speed (lvl 21 Daedric Aspect)
  [B.Hunger]: M.FireDaedra, // Hunger (lvl 15 Daedra)
  [B.Riekling]: M.Orc, // Riekling (lvl 7 Goblinoid)
  [B.VerminousFabricant]: M.FleshAtronach, // Verminous Fabricant (lvl 12 Construct)
  [B.HulkingFabricant]: M.IronAtronach, // Hulking Fabricant (lvl 18 Construct)
  [B.Imperfect]: M.IronAtronach, // Imperfect (lvl 24 Construct)
  [B.HircineGuile]: M.DaedraLord, // Hircine's Aspect of Guile (lvl 22 Daedric Aspect)
  [B.Kagouti]: M.SabertoothTiger, // Kagouti (lvl 5 Beast)
  [B.Shalk]: M.GiantScorpion, // Shalk (lvl 6 Insectoid)
  [B.CorprusStalker]: M.Zombie, // Corprus Stalker (lvl 6 Corprus)
  [B.AshZombie]: M.Zombie, // Ash Zombie (lvl 9 Sixth House)
  [B.AshGhoul]: M.Mummy, // Ash Ghoul (lvl 15 Sixth House)
  [B.AscendedSleeper]: M.AncientLich, // Ascended Sleeper (lvl 20 Sixth House)
});
