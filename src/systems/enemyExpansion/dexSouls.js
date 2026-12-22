// @ts-check
// The classic soul each of the mod's monsters binds as at the Item Maker. Soul Bound's costs and its forced
// enchantments are a table of the 43 classic monsters (SoulBound.cs enchantmentPointsGeneratedOrUsed,
// MobileForcedEnchantmentSets), and the mod adds none for its own. DFU's EnumerateFilledTraps counts only a soul
// under 43, so a gem the trap filled from one of the mod's monsters could never be bound. Departure: each binds as the
// classic monster of its kind, the nearest in level, and the item records that classic soul.
import { MOBILE_TYPES } from '../../characters/mobile/mobileTypes.js';

const M = MOBILE_TYPES;

/** Each of the mod's monsters (256-290) by its mobile id: the classic soul it binds as. Its people (384-398) are
 *  humanoids, whom no trap takes. */
export const DEX_SOUL_BINDS = Object.freeze({
  256: M.Orc, // Goblin
  257: M.Imp, // Homunculus
  258: M.Orc, // Lizard Man
  259: M.OrcSergeant, // Lizard Warrior
  260: M.GiantBat, // Bat
  261: M.Lamia, // Medusa
  262: M.GrizzlyBear, // Wolf
  263: M.GrizzlyBear, // Snow Wolf
  264: M.Daedroth, // Hell Hound
  265: M.Gargoyle, // Grotesque
  266: M.SkeletalWarrior, // Skeletal Soldier
  267: M.GrizzlyBear, // Dog
  268: M.Nymph, // Nymph
  269: M.Centaur, // Minotaur
  270: M.IronAtronach, // Iron Golem
  271: M.Spider, // Blood Spider
  272: M.Giant, // Troll
  273: M.Wraith, // Gloom Wraith
  274: M.Ghost, // Faded Ghost
  275: M.Ghost, // Vengeful King Lysandus
  276: M.FireDaedra, // Fire Daemon
  277: M.Zombie, // Ghoul
  278: M.GrizzlyBear, // Boar
  279: M.Dreugh, // Land Dreugh
  280: M.SabertoothTiger, // Mountain Lion
  281: M.Slaughterfish, // Mudcrab
  282: M.Giant, // Ogre
  283: M.Nymph, // Will-o'-wisp
  284: M.IceAtronach, // Ice Golem
  285: M.Daedroth, // Dremora Churl
  286: M.IronAtronach, // Stone Golem
  287: M.Mummy, // Dire Ghoul
  288: M.Imp, // Scamp
  289: M.IronAtronach, // Centurion Sphere
  290: M.IronAtronach, // Steam Centurion
});
