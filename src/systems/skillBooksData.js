// @ts-check
// SKILL-BOOKS: Pure, zero-DOM catalog of skill-training books and lore series
// across all 35 classic Daggerfall skills and 5 built-in CSF skills.
//
// Invariants:
// - Never modifies classic booksData.js (pinned to 92 entries in books.test.js).
// - Never includes IDs 112/113 (Bourn in Wood I/II, absent from classic ARENA2).
// - Custom manual IDs live in 430..505 (low bytes 174..249), strictly disjoint from
//   classic IDs (0..113) and portBooks.js (417..419 -> low bytes 161..163).

import { BOOK_ID_TITLES } from './booksData.js';
import { isSkillActive } from './skills/skillRegistry.js';

export const SKILL_BOOK_TIERS = Object.freeze({
  1: Object.freeze({
    tier: 1,
    nameKey: 'skillbooks.tier1',
    nameFallback: 'Primer',
    cap: 45,
    langCap: 35,
    hours: 1,
    fatigueFrac: 0.12,
    minInt: 0,
    minSkill: 0,
    insightShare: 0.75,
    langGain: 2,
    priceMin: 300,
    priceMax: 800,
  }),
  2: Object.freeze({
    tier: 2,
    nameKey: 'skillbooks.tier2',
    nameFallback: 'Treatise',
    cap: 75,
    langCap: 65,
    hours: 2,
    fatigueFrac: 0.24,
    minInt: 40,
    minSkill: 30,
    insightShare: 0.90,
    langGain: 3,
    priceMin: 1200,
    priceMax: 2200,
  }),
  3: Object.freeze({
    tier: 3,
    nameKey: 'skillbooks.tier3',
    nameFallback: 'Master Codex',
    cap: 95,
    langCap: 90,
    hours: 3,
    fatigueFrac: 0.36,
    minInt: 60,
    minSkill: 60,
    insightShare: 1.00,
    langGain: 4,
    priceMin: 4500,
    priceMax: 7500,
  }),
});

export const LANGUAGE_SKILL_IDS = new Set([4, 5, 6, 7, 8, 9, 10, 11, 12]);

export const SKILL_BOOK_CATEGORIES = Object.freeze({
  combat: 'combat',
  magic: 'magic',
  stealth: 'stealth',
  social: 'social',
});

const COMBAT_IDS = new Set([
  19, 20, 28, 29, 30, 31, 32, 33, 34,
  'dff:light_armor', 'dff:medium_armor', 'dff:heavy_armor',
]);
const MAGIC_IDS = new Set([
  22, 23, 24, 25, 26, 27,
  'dff:conjuration', 'dff:chronomancy',
]);
const SOCIAL_IDS = new Set([1, 2, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14]);

export function skillBookCategory(skillId) {
  if (COMBAT_IDS.has(skillId)) return SKILL_BOOK_CATEGORIES.combat;
  if (MAGIC_IDS.has(skillId)) return SKILL_BOOK_CATEGORIES.magic;
  if (SOCIAL_IDS.has(skillId)) return SKILL_BOOK_CATEGORIES.social;
  return SKILL_BOOK_CATEGORIES.stealth;
}

/** Canonicalize legacy 10000 -> 5 alias and preserve `mw:<id>` Morrowind book IDs. */
export function canonicalBookId(id) {
  if (typeof id === 'string') {
    const trimmed = id.trim();
    if (trimmed.length > 3 && trimmed.slice(0, 3).toLowerCase() === 'mw:') {
      return `mw:${trimmed.slice(3).toLowerCase()}`;
    }
  }
  const n = Number(id);
  if (!Number.isInteger(n) || n < 0) return null;
  return n === 10000 ? 5 : n;
}

let _mwSkillBookResolver = null;
/** Register runtime resolver for `mw:<id>` Morrowind skill books (avoids circular imports). */
export function setMwSkillBookResolver(fn) {
  _mwSkillBookResolver = typeof fn === 'function' ? fn : null;
}

/**
 * Custom UTF-8 skill manuals (IDs 430..505 -> low bytes 174..249).
 * Rendered via the LocalizedBook UTF-8 path so all 26 locales & punctuation render cleanly.
 * @type {ReadonlyMap<number, { title: string, author: string, price: number, body: string }>}
 */
export const SKILL_MANUAL_BOOKS = new Map([
  [430, { title: 'The Shehai Way: Notes of a Swordmaster', author: 'Frandar Hunding', price: 5400, body: 'A Redguard swordmaster treatise on stance, breath, and cutting through steel as though it were mist. Every motion begins before the blade leaves its scabbard.' }],
  [431, { title: 'Wayrest Daggercraft', author: 'Corvus Direnni', price: 1650, body: 'Short blades win where longswords cannot swing. Keep the wrist loose, step inside the opponent reach, and strike the seams between plate and mail.' }],
  [432, { title: 'Silent Steel of the Brotherhood', author: 'Unknown Listener', price: 5200, body: 'A chilling manual on nerve clusters, throat angles, and vanishing before the blood cools. The best blade is the one never seen.' }],
  [433, { title: 'Axe and Shield: Northern Notes', author: 'Torvald Frost-Beard', price: 1550, body: 'Do not swing an axe like a woodsman; hook the shield rim, pull the guard wide, and drive the beard of the iron down behind it.' }],
  [434, { title: "Hrothgar's Oath: The Cleaving Blow", author: 'Hrothgar Stone-Arm', price: 5300, body: 'Mass and commitment turn an axe into a siege engine. Pivot the hips, drop the shoulder, and let iron weight finish what muscle starts.' }],
  [435, { title: 'Weight of the Mace: Paladin Rules', author: 'Sir Amiel of Stendarr', price: 1600, body: 'Chain and plate turn an edge, but they carry every tremor of a flanged mace straight into bone. Strike joints, helms, and shield bosses.' }],
  [436, { title: 'Breaker of Mail: Codex of Volendrung', author: 'Dwarven-Scholar Haran', price: 5500, body: 'An ancient study of momentum and shock transference. Even the finest mithril buckles when the impact has nowhere left to disperse.' }],
  [437, { title: "Sentinel's Arena Rules: Unarmed Combat", author: 'Master Kahlid', price: 520, body: 'Fists break on careless swings. Tuck the thumb, turn the knuckles at impact, and use footwork to turn a swordsman reach against him.' }],
  [438, { title: 'Breath and Bone: The Monk Path', author: 'Brother Jauffre', price: 1700, body: 'Hardening the shins and forearms, deflecting steel with open-palm checks, and striking with the full weight of a grounded step.' }],
  [439, { title: 'Whispering Fang: Fist of the Khajiit', author: 'Ra-Darri', price: 5600, body: 'Secret forms of Claw-Dance and pressure strikes. Flow around heavy swings like water and shatter balance in a single heartbeat.' }],
  [440, { title: 'Song of the Valenwood Bowstring', author: 'Falinesti Fletcher', price: 5400, body: 'Draw to the ear, loose on the stillness between heartbeats, and read the wind across treetops before the arrow ever leaves the shelf.' }],
  [441, { title: 'Anatomy of the Weak Link', author: 'Master-at-Arms Delacroix', price: 5500, body: 'Every armor has a gap, every beast a vital artery. Precision multiplies force tenfold when you know where life is anchored.' }],
  [442, { title: 'Shadow Behind You: Assassin Primer', author: 'Vasha of Senchal', price: 1650, body: 'Approaching unaware sentries, muffling leather soles on stone, and timing a lunge to the turn of a patrol.' }],
  [443, { title: 'Five Tenets of the Night Blade', author: 'Anonymous', price: 5700, body: 'Strike from the blind quarter, never linger for a second blow if the first was true, and let darkness carry your retreat.' }],
  [444, { title: 'Dance of Blade and Wind', author: 'Cyril of Anticlere', price: 5100, body: 'Reading the shoulder before the sword moves. A half-step aside saves more blood than the thickest shield.' }],
  [445, { title: 'On Elemental Flame and Frost', author: 'Archmagister Galerion', price: 1750, body: 'Channeling raw Aetherius through destruction sigils without scorching the caster hand. Balance range, area, and thermal shear.' }],
  [446, { title: 'Grimoire of the Battlespire', author: 'Imperial Battlemage Corps', price: 6200, body: 'Advanced destructive geometry used by the elite battlemages of the Empire. Compresses shock, frost, and fire into lethal bursts.' }],
  [447, { title: 'Light of Stendarr: Spirit and Flesh', author: 'High Prelate Maron', price: 5300, body: 'Mending shattered bone, purging virulent plagues, and fortifying mortal resolve against the darkest curses.' }],
  [448, { title: 'Mirror of the Mind: Codex of Vaermina', author: 'Dream-Walker Soren', price: 5400, body: 'Bending light, sound, and memory. A true illusionist does not hide from the eye; they persuade the mind not to look.' }],
  [449, { title: 'Laws of Weight, Flesh, and Barrier', author: 'Archmage Shalidor', price: 5800, body: 'Altering density, levitating burden, and weaving oak or ebony hardness directly into living skin.' }],
  [450, { title: 'Treatise on Levitation and Reflection', author: 'Mages Guild of Wayrest', price: 5600, body: 'The classical thaumaturgical arts of bending gravity, walking upon water, and turning hostile spells back upon their source.' }],
  [451, { title: 'Quiet Soles in the Dark', author: 'Barenziah-Clerk', price: 490, body: 'Weight distribution on creaking floorboards, keeping lanterns hooded, and reading guard sightlines around corners.' }],
  [452, { title: 'Step Without Echo: Nocturnal Codex', author: 'Gray Fox Chronicler', price: 5900, body: 'Moving unseen even in torchlight by matching rhythm to ambient noise and melting into broken silhouettes.' }],
  [453, { title: 'Locks and Springs: A Locksmith Guide', author: 'Garrick Iron-Pin', price: 510, body: 'Understanding warded tumblers, tension wrenches, and how Iliac Bay smiths temper their chest clasps.' }],
  [454, { title: 'Dwemer Pins and Master Picks', author: 'Sinderion of Skingrad', price: 1750, body: 'Precision picking of multi-lever dwarven mechanisms and spring-loaded vault locks without snapping brittle picks.' }],
  [455, { title: 'The Skeleton Key: Burglar Notes', author: 'Dread-Thief Mercer', price: 5500, body: 'Master techniques for feeling the faint click of false gates and opening enchanted strongboxes in total darkness.' }],
  [456, { title: 'Sleight of Ten Fingers', author: 'Fingers-of-Gold', price: 5100, body: 'Misdirection, bumping a mark in a crowded bazaar, and lifting a coinpurse without stirring the belt.' }],
  [457, { title: 'Cliffs of High Rock: Climber Notes', author: 'Bramwell of Camlorn', price: 480, body: 'Testing handholds in wet granite, keeping hips close to the wall, and resting safely on narrow ledges.' }],
  [458, { title: 'Rooftops of Wayrest: A Thief Guide', author: 'Night-Runner Jil', price: 1550, body: 'Scaling mortar seams, crossing steep slate gables, and dropping silently from second-story balconies.' }],
  [459, { title: 'Summits of the Dragontail', author: 'Alpinist Keld', price: 4900, body: 'Ascending sheer icy faces and crumbling dungeon shafts without ropes, trusting grip strength and rhythm.' }],
  [460, { title: 'Currents of the Iliac Bay', author: 'Captain Veyra', price: 470, body: 'Conserving stamina in cold coastal swells, treading water in leather armor, and escaping undertows.' }],
  [461, { title: 'Pearl Divers of the Abecean', author: 'Selene of Stros M-Kai', price: 1500, body: 'Breath-holding drills, underwater propulsion strokes, and navigating flooded ruins without panic.' }],
  [462, { title: 'Breath of the Deep: Mariner Codex', author: 'Sea-Sage Tavi', price: 4800, body: 'Mastery of long-distance swimming through storm-tossed waters and deep subterranean aqueducts.' }],
  [463, { title: 'Roads of the Imperial Couriers', author: 'Courier-Captain Vane', price: 1500, body: 'Pacing breath over leagues of rough road, choosing firm footing, and sustaining a tireless stride.' }],
  [464, { title: 'Tireless Stride: Ranger Treatise', author: 'Warden Lyra', price: 4800, body: 'Optimal stride mechanics across sand, snow, and cobbles that turn endurance into sheer speed.' }],
  [465, { title: 'Acrobatics of Street Troupes', author: 'Jester-Master Pip', price: 1450, body: 'Tucking into rolls from high falls, springing across gaps, and landing silently on the balls of the feet.' }],
  [466, { title: 'Leap of the Mountain Lynx', author: 'Senche-Trainer Dar', price: 4700, body: 'Explosive leg drive for clearing chasms and scaling battlements in a single bound.' }],
  [467, { title: 'Field Surgery of the Legions', author: 'Chirurgeon Marcellus', price: 1650, body: 'Binding deep wounds, splinting fractures under fire, and brewing clean poultices from common herbs.' }],
  [468, { title: 'Compendium of the Healers of Arkay', author: 'Prelate Valen', price: 5200, body: 'Restorative rest, fever reduction, and rapid recovery of bruised muscle and drained stamina.' }],
  [469, { title: 'Diplomacy of the Iliac Courts', author: 'Lady Elysana', price: 5100, body: 'Navigational charts for noble etiquette, subtle flattery, and winning favors from suspicious monarchs.' }],
  [470, { title: 'Argot of Docks and Thieves Guilds', author: 'Smuggler-Boss Hroki', price: 4950, body: 'Reading tavern signs, speaking underworld cant, and extracting truth from reluctant informants.' }],
  [471, { title: 'Secret Ledger of the Bank Clerks', author: 'Master-Teller Orin', price: 5300, body: 'Appraisal, haggling leverage, and spotting shaved coins before the scales ever tip.' }],
  [472, { title: 'Customs and Tongue of Orsinium', author: 'Scholar-Envoy Ulfr', price: 1700, body: 'A structured grammar of the Orcish tongue, honorifics of the strongholds, and parley phrases.' }],
  [473, { title: 'Codex of Malacath: Fortress Oaths', author: 'Kurog gro-Bagrakh', price: 5400, body: 'Ancient Orsimer war-chant vocabulary and diplomatic terms respected by even the fiercest chieftains.' }],
  [474, { title: 'Alphabet of Oblivion: Forbidden Tome', author: 'Conjurer-Adept Morian', price: 6100, body: 'High Daedric runes, binding syllables, and ceremonial addresses for parleying with lesser and greater Daedra.' }],
  [475, { title: 'Songs of the Groves and Nymphs', author: 'Bard-Scholar Alaire', price: 1650, body: 'Phonetics of the Nymph dialect, melodic cadences, and peaceful greetings in enchanted glades.' }],
  [476, { title: 'Secret Speech of Forest Spirits', author: 'Druidess Mirelle', price: 5100, body: 'Fluent idioms of the wild groves that turn hostile nymphs into curious listeners.' }],
  [477, { title: 'Roots and Bark: Voice of the Wild', author: 'Green-Speaker Faelar', price: 5000, body: 'Deep lexicon of Spriggan rustle-speech and forest pacts honored across Tamriel.' }],
  [478, { title: 'Notes on Imps and Their Chittering', author: 'Apprentice Tovin', price: 1550, body: 'Translating rapid impish squeaks, insults, and bargaining cries in mage cellars.' }],
  [479, { title: 'Small Dictionary of the Summoner', author: 'Magister Vorian', price: 4900, body: 'Complete impish phrasing for commanding or pacifying winged familiars.' }],
  [480, { title: 'Cries Above the Crags: On Harpies', author: 'Naturalist Beren', price: 540, body: 'First steps in distinguishing harpy warning shrieks from territorial challenges.' }],
  [481, { title: 'Nests of Wrothgar: Field Notes', author: 'Scout Helga', price: 1600, body: 'Structure of harpy flock calls and how to signal non-aggression on mountain passes.' }],
  [482, { title: 'Lexicon of the Winged Seers', author: 'Sage Othrelos', price: 5000, body: 'Rare transcriptions of harpy matriarch dialect and ritual songs.' }],
  [483, { title: 'Notes of a Wrothgarian Merchant', author: 'Trader Goren', price: 550, body: 'Simple giantish trade signs, livestock words, and gestures for safe passage.' }],
  [484, { title: 'Runes of the Wandering Giants', author: 'Nordic Skald Halvar', price: 1650, body: 'Carved stone glyphs of the giants and their booming, slow-cadence speech.' }],
  [485, { title: 'Chronicle of the Ancient Colossus', author: 'Lorekeeper Ysgram', price: 5200, body: 'Deep giantish vocabulary and ancient pastoral oaths of the northern peaks.' }],
  [486, { title: 'Steppes and Hooves: Wild Encounters', author: 'Ranger Cassian', price: 540, body: 'Basic centaurian greetings and ways to avoid offending proud woodland herds.' }],
  [487, { title: 'Pacts with the Centaurs of Valen', author: 'Envoy Meridia-Vex', price: 1600, body: 'Formal grammar and treaty phrasing used along the borderlands.' }],
  [488, { title: 'Ancient Hymns of the Herds', author: 'Poet-Wanderer Lys', price: 5000, body: 'Mastery of centaurian oral poetry and celestial metaphors.' }],
  [489, { title: 'Inscriptions of the Dragon Mounds', author: 'Scholar-Priest Aelwin', price: 1950, body: 'Comparisons between ancient dragon carvings and early Tamrielic scripts.' }],
  [490, { title: 'Lexicon of Dovah: Scroll Fragments', author: 'Blades Archivist', price: 6500, body: 'Recovered draconic roots, verbs of power, and formal Dragonish syntax.' }],
  [491, { title: 'Atronach Pacts: First Summoning', author: 'Initiate Caranya', price: 560, body: 'Safe chalk circles, anchor sigils, and calling bound daggers from Oblivion.' }],
  [492, { title: 'Principles of Planar Binding', author: 'Master Conjurer Ysolde', price: 1850, body: 'Sustaining bound weapons and coordinating Daedric minions in live combat.' }],
  [493, { title: 'Grimoire of the Soul Cairn & Oblivion', author: 'Arch-Conjurer Divayth', price: 6000, body: 'Overcharging planar arms and anchoring multiple extraplanar servants at once.' }],
  [494, { title: 'Supple Hide: Light Armor Primer', author: 'Scout-Master Fenris', price: 500, body: 'Curing leather joints for full mobility and angling padded hides away from slashes.' }],
  [495, { title: 'Layered Fur and Boiled Leather', author: 'Armorer-Gildas', price: 1550, body: 'Reinforcing vital straps without sacrificing dodge speed or silent movement.' }],
  [496, { title: 'Shadow-Weave: Master Light Armor', author: 'Master-Leatherer Vex', price: 5100, body: 'Turning agility into defense by slipping blows off oiled, hardened hides.' }],
  [497, { title: 'Rings of Steel: Chain & Scale', author: 'Sergeant Roland', price: 520, body: 'Distributing mail weight across the hips and rolling with blunt impacts.' }],
  [498, { title: 'Tempered Links: Medium Armor', author: 'Smith-Captain Borin', price: 1650, body: 'Balancing gambeson padding under chain hauberks for long dungeon marches.' }],
  [499, { title: 'Aegis of Riveted Mail', author: 'Knight-Commander Daric', price: 5200, body: 'Elite conditioning for fighting at full tempo in reinforced chain and brigandine.' }],
  [500, { title: 'Walking Fortress: Plate Primer', author: 'Sir Garreth', price: 540, body: 'Properly buckling pauldrons and greaves so steel carries its own weight.' }],
  [501, { title: 'Deflection Angles: Heavy Armor', author: 'Master-Smith Horik', price: 1750, body: 'Presenting curved breastplates and gauntlets to glance away heavy blows.' }],
  [502, { title: 'Codex of the Unbroken Bastion', author: 'Paladin-Lord Aurelius', price: 5500, body: 'Moving with lethal grace inside full daedric or ebony plate without tiring.' }],
  [503, { title: 'Sands of Akatosh: Chrono Primer', author: 'AdeptChronos', price: 590, body: 'Perceiving the subtle flow of temporal eddies and anchoring a single echo step.' }],
  [504, { title: 'Folded Hours: Temporal Treatise', author: 'Time-Scholar Selene', price: 1950, body: 'Dilating local time around foes while accelerating your own blade and cast cadence.' }],
  [505, { title: 'The Dragon Break Manuscript', author: 'Psijic Chronicler', price: 6400, body: 'Bending stasis, rewinding mortal wounds, and mastering the hourglass of Akatosh.' }],
]);

/**
 * Canonical mapping: all 35 classic skills (0..34) + 5 built-in CSF skills -> [tier1Id, tier2Id, tier3Id].
 * Zero duplicates, zero 112/113.
 */
export const SKILL_BOOK_SERIES = Object.freeze({
  // Combat (9)
  29: [4, 86, 430],     // LongBlade
  28: [1, 431, 432],    // ShortBlade
  31: [83, 433, 434],   // Axe
  32: [7, 435, 436],    // BluntWeapon
  30: [437, 438, 439],  // HandToHand
  33: [81, 418, 440],   // Archery
  34: [37, 67, 441],    // CriticalStrike
  19: [26, 442, 443],   // Backstabbing
  20: [32, 419, 444],   // Dodging

  // Magic (6)
  22: [417, 445, 446],  // Destruction
  23: [72, 63, 447],    // Restoration
  24: [39, 42, 448],    // Illusion
  25: [55, 62, 449],    // Alteration
  26: [22, 38, 450],    // Thaumaturgy
  27: [40, 2, 66],      // Mysticism

  // Stealth, Movement & Medical (8)
  16: [451, 3, 452],    // Stealth
  13: [453, 454, 455],  // Lockpicking
  15: [56, 0, 456],     // Pickpocket
  18: [457, 458, 459],  // Climbing
  17: [460, 461, 462],  // Swimming
  21: [85, 463, 464],   // Running
  3:  [35, 465, 466],   // Jumping
  0:  [27, 467, 468],   // Medical

  // Social (3)
  1:  [79, 33, 469],    // Etiquette
  2:  [68, 64, 470],    // Streetwise
  14: [25, 82, 471],    // Mercantile

  // Languages (9)
  4:  [8, 472, 473],    // Orcish
  9:  [53, 80, 474],    // Daedric
  8:  [21, 475, 476],   // Nymph
  10: [73, 71, 477],    // Spriggan
  12: [6, 478, 479],    // Impish
  5:  [480, 481, 482],  // Harpy
  6:  [483, 484, 485],  // Giantish
  11: [486, 487, 488],  // Centaurian
  7:  [54, 489, 490],   // Dragonish

  // Built-in CSF Skills (5)
  'dff:conjuration':  [491, 492, 493],
  'dff:light_armor':  [494, 495, 496],
  'dff:medium_armor': [497, 498, 499],
  'dff:heavy_armor':  [500, 501, 502],
  'dff:chronomancy':  [503, 504, 505],
});

/** Reverse lookup: canonical bookId -> { bookId, skillId, tier, isLanguage, category } */
export const SKILL_BOOK_BY_ID = new Map();
for (const [rawSkillKey, ids] of Object.entries(SKILL_BOOK_SERIES)) {
  const skillId = /^\d+$/.test(rawSkillKey) ? Number(rawSkillKey) : rawSkillKey;
  const isLanguage = typeof skillId === 'number' && LANGUAGE_SKILL_IDS.has(skillId);
  const category = skillBookCategory(skillId);
  ids.forEach((bookId, idx) => {
    const tier = /** @type {1 | 2 | 3} */ (idx + 1);
    SKILL_BOOK_BY_ID.set(bookId, Object.freeze({ bookId, skillId, tier, isLanguage, category }));
  });
}

/** Multi-volume lore series (Apotheosis / Scholarly focus discount). */
export const LORE_BOOK_SERIES = Object.freeze([
  Object.freeze({ id: 'brief_history', name: 'Brief History of the Empire', ids: Object.freeze([28, 29, 30, 31]) }),
  Object.freeze({ id: 'real_barenziah', name: 'The Real Barenziah', ids: Object.freeze([43, 44, 45, 46, 47, 48, 49, 50, 51, 52]) }),
  Object.freeze({ id: 'king_edward', name: 'King Edward', ids: Object.freeze([100, 101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111]) }),
  Object.freeze({ id: 'fools_ebony', name: "Fools' Ebony", ids: Object.freeze([74, 75, 76, 77, 78, 88]) }),
  Object.freeze({ id: 'vampires', name: 'Vampires of the Iliac Bay', ids: Object.freeze([57, 58]) }),
]);

export function skillBookMeta(bookId) {
  const id = canonicalBookId(bookId);
  if (id == null) return null;
  if (typeof id === 'string' && id.startsWith('mw:')) {
    return _mwSkillBookResolver?.(id.slice(3)) ?? null;
  }
  return SKILL_BOOK_BY_ID.get(id) ?? null;
}

export function skillBooksForSkill(skillId) {
  const ids = SKILL_BOOK_SERIES[/** @type {keyof typeof SKILL_BOOK_SERIES} */ (skillId)];
  if (!ids) return [];
  return ids.map((id) => SKILL_BOOK_BY_ID.get(id)).filter(Boolean);
}

export const isSkillManualBook = (id) => {
  const key = canonicalBookId(id);
  return typeof key === 'number' && SKILL_MANUAL_BOOKS.has(key);
};

export const skillManualTitle = (id) => {
  const key = canonicalBookId(id);
  return typeof key === 'number' ? (SKILL_MANUAL_BOOKS.get(key)?.title ?? null) : null;
};

export const skillManualAuthor = (id) => {
  const key = canonicalBookId(id);
  return typeof key === 'number' ? (SKILL_MANUAL_BOOKS.get(key)?.author ?? null) : null;
};

export const skillManualPrice = (id) => {
  const key = canonicalBookId(id);
  return typeof key === 'number' ? (SKILL_MANUAL_BOOKS.get(key)?.price ?? null) : null;
};

/** Returns a LocalizedBook-shaped object so both BookReaderWindow and enhancedBook render UTF-8 cleanly. */
export function openSkillManualBook(id) {
  const key = canonicalBookId(id);
  if (typeof key !== 'number') return null;
  const manual = SKILL_MANUAL_BOOKS.get(key);
  if (!manual) return null;
  const content = [
    `[/font=5][/center]${manual.title}`,
    '',
    `[/font=4][/center]by ${manual.author}`,
    '',
    manual.body,
  ].join('\n');
  return {
    title: manual.title,
    author: manual.author,
    isNaughty: false,
    price: manual.price,
    isUnique: false,
    whenVarSet: null,
    content,
    _bookId: key,
  };
}

/** Available skill-book IDs for a given tier, filtering out inactive CSF skills when activeOnly=true. */
export function skillBookIdsByTier(tier, { activeOnly = true } = {}) {
  const out = [];
  for (const meta of SKILL_BOOK_BY_ID.values()) {
    if (meta.tier !== tier) continue;
    if (activeOnly && typeof meta.skillId === 'string' && !isSkillActive(meta.skillId)) continue;
    out.push(meta.bookId);
  }
  return out;
}

/** Count how many multi-volume lore series the character has read completely. */
export function completedLoreSeriesCount(entity) {
  const read = new Set(Array.isArray(entity?.booksRead) ? entity.booksRead.map(canonicalBookId).filter((x) => x != null) : []);
  if (!read.size) return 0;
  let count = 0;
  for (const s of LORE_BOOK_SERIES) {
    if (s.ids.every((id) => read.has(id))) count++;
  }
  return count;
}

/** Pure helper for tests: check if a classic ID is valid and not 112/113. */
export function isValidClassicBookId(id) {
  return BOOK_ID_TITLES.has(id) && id !== 112 && id !== 113;
}
