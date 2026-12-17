// Pure leaf mappings between Daggerfall Forever audio IDs / creatures / races
// and retail Morrowind Sound/Cr/, Sound/Fx/, and Sound/Vo/ asset paths.
// All paths are lowercase canonical loose keys matching dataSource.js MW_STORE.

const stdCr = (dir) => ({
  bark: `sound/cr/${dir}/roar.wav`,
  move: `sound/cr/${dir}/moan.wav`,
  attack: `sound/cr/${dir}/scrm.wav`,
});

/**
 * ENEMY_BASICS mobileType -> ordered candidate Morrowind Sound/Cr/ triplets.
 * Most specific (Tribunal/Bloodmoon) first, base Morrowind fallback second.
 */
export const MW_CREATURE_AUDIO = Object.freeze({
  0: Object.freeze([stdCr('rat')]),
  1: Object.freeze([stdCr('scamp')]),
  2: Object.freeze([stdCr('sggn')]),
  4: Object.freeze([stdCr('bear')]),
  6: Object.freeze([stdCr('kwamwr')]),
  9: Object.freeze([
    stdCr('were'),
    { bark: 'sound/vo/ww/roar.mp3', move: 'sound/vo/ww/moan.mp3', attack: 'sound/vo/ww/scrm.mp3' },
  ]),
  11: Object.freeze([stdCr('slfish')]),
  13: Object.freeze([stdCr('cliffr')]),
  14: Object.freeze([stdCr('boar')]),
  15: Object.freeze([stdCr('skel')]),
  16: Object.freeze([stdCr('frgt')]),
  17: Object.freeze([stdCr('bnwlk')]),
  18: Object.freeze([stdCr('ancghst')]),
  19: Object.freeze([stdCr('corp')]),
  20: Object.freeze([stdCr('shalk')]),
  22: Object.freeze([stdCr('ogrim')]),
  23: Object.freeze([stdCr('bnlrd')]),
  25: Object.freeze([stdCr('atrofr')]),
  26: Object.freeze([stdCr('atrofl')]),
  27: Object.freeze([stdCr('daed')]),
  29: Object.freeze([stdCr('wngtwl')]),
  31: Object.freeze([stdCr('drem')]),
  32: Object.freeze([
    { bark: 'sound/cr/lchlrd/lchlrdr.wav', move: 'sound/cr/lchlrd/lchlrdm.wav', attack: 'sound/cr/lchlrd/lchlrds.wav' },
    stdCr('bnlrd'),
  ]),
  33: Object.freeze([
    { bark: 'sound/cr/lchlrd/lchlrdr.wav', move: 'sound/cr/lchlrd/lchlrdm.wav', attack: 'sound/cr/lchlrd/lchlrds.wav' },
    stdCr('bnlrd'),
  ]),
  35: Object.freeze([stdCr('atrofl')]),
  36: Object.freeze([stdCr('centstm')]),
  37: Object.freeze([stdCr('atrost')]),
  38: Object.freeze([stdCr('atrofr')]),
  41: Object.freeze([stdCr('druegh')]), // Retail Bethesda spelling
});

/** DAGGER.SND record IDs (SPELL_CAST_SOUND in enemySpells.js) -> Morrowind spell cast WAVs. */
export const MW_SPELL_CAST_ID_SFX = Object.freeze({
  352: 'sound/fx/magic/firec.wav',
  353: 'sound/fx/magic/frstc.wav',
  350: 'sound/fx/magic/poisc.wav',
  351: 'sound/fx/magic/shokc.wav',
  349: 'sound/fx/magic/mystc.wav',
});

/** Registered string keys (IMPACT_SOUND_KEYS in spellImpactSound.js) -> Morrowind hit WAVs. */
export const MW_SPELL_IMPACT_KEY_SFX = Object.freeze({
  'spellfx:fire': 'sound/fx/magic/fireh.wav',
  'spellfx:frost': 'sound/fx/magic/frsth.wav',
  'spellfx:poison': 'sound/fx/magic/poish.wav',
  'spellfx:shock': 'sound/fx/magic/shokh.wav',
  'spellfx:magic': 'sound/fx/magic/mysth.wav',
  'spellfx:heal': 'sound/fx/magic/resth.wav',
});

/** Curated DAGGER.SND record indices (SOUND in soundClips.js) -> candidate Morrowind Fx WAVs. */
export const MW_CURATED_CLIP_SFX = Object.freeze({
  384: Object.freeze(['sound/fx/item/bookopen.wav', 'sound/fx/bookopn1.wav']), // SOUND.OpenBook
  362: Object.freeze(['sound/fx/item/bookpag1.wav', 'sound/fx/bookpag1.wav']), // SOUND.PageTurn
  364: Object.freeze(['sound/fx/magic/enchant.wav']), // SOUND.MakeItem
  365: Object.freeze(['sound/fx/item/potion.wav', 'sound/fx/item/potnpour.wav']), // SOUND.MakePotion
  361: Object.freeze(['sound/fx/item/money.wav']), // SOUND.GoldPieces
  3: Object.freeze(['sound/fx/item/bowshoot.wav']), // SOUND.ArrowShoot
  15: Object.freeze(['sound/fx/bodyfallmed.wav', 'sound/fx/bodyfal1.wav']), // SOUND.BodyFall
  94: Object.freeze(['sound/fx/doorw1.wav']), // SOUND.NormalDoorOpen
  93: Object.freeze(['sound/fx/doorw1.wav']), // SOUND.NormalDoorClose
  25: Object.freeze(['sound/fx/doorm1.wav']), // SOUND.DungeonDoorOpen
  24: Object.freeze(['sound/fx/doorm1.wav']), // SOUND.DungeonDoorClose
  377: Object.freeze(['sound/fx/item/shrtbladout.wav']), // SOUND.EquipShortBlade
  378: Object.freeze(['sound/fx/item/longbladout.wav']), // SOUND.EquipLongBlade
  379: Object.freeze(['sound/fx/item/longbladout.wav']), // SOUND.EquipTwoHandedBlade
  413: Object.freeze(['sound/fx/item/bluntout.wav']), // SOUND.EquipMaceOrHammer
  415: Object.freeze(['sound/fx/item/axeout.wav']), // SOUND.EquipAxe
  416: Object.freeze(['sound/fx/item/bowout.wav']), // SOUND.EquipBow
  81: Object.freeze(['sound/fx/magic/mystc.wav']), // SOUND.CastSpell1
  82: Object.freeze(['sound/fx/magic/firec.wav']), // SOUND.CastSpell2
  83: Object.freeze(['sound/fx/magic/frstc.wav']), // SOUND.CastSpell3
  84: Object.freeze(['sound/fx/magic/poisc.wav']), // SOUND.CastSpell4
  85: Object.freeze(['sound/fx/magic/shokc.wav']), // SOUND.CastSpell5
  86: Object.freeze(['sound/fx/magic/mysth.wav']), // SOUND.SpellImpactMagic
  87: Object.freeze(['sound/fx/magic/poish.wav']), // SOUND.SpellImpactPoison
  89: Object.freeze(['sound/fx/magic/fireh.wav']), // SOUND.SpellImpactFire
});

/** Core magic WAVs pre-warmed at audio index ready so the very first spell cast/hit never cold-misses. */
export const MW_CORE_PREWARM_SFX = Object.freeze([
  'sound/fx/magic/firec.wav',
  'sound/fx/magic/frstc.wav',
  'sound/fx/magic/poisc.wav',
  'sound/fx/magic/shokc.wav',
  'sound/fx/magic/mystc.wav',
  'sound/fx/magic/fireh.wav',
  'sound/fx/magic/frsth.wav',
  'sound/fx/magic/poish.wav',
  'sound/fx/magic/shokh.wav',
  'sound/fx/magic/mysth.wav',
  'sound/fx/magic/resth.wav',
]);

export const DF_RACE_TO_MW_VO_DIR = Object.freeze({
  1: 'b',
  2: 'r',
  3: 'n',
  4: 'd',
  5: 'h',
  6: 'w',
  7: 'k',
  8: 'a',
  breton: 'b',
  redguard: 'r',
  nord: 'n',
  darkelf: 'd',
  'dark elf': 'd',
  dunmer: 'd',
  highelf: 'h',
  'high elf': 'h',
  altmer: 'h',
  woodelf: 'w',
  'wood elf': 'w',
  bosmer: 'w',
  khajiit: 'k',
  argonian: 'a',
  imperial: 'i',
  orc: 'o',
  orsimer: 'o',
});

/** Resolve a race ID or name to a Morrowind Sound/Vo/<code >/ folder letter. */
export function resolveMwVoRaceCode(race) {
  if (typeof race === 'number' && DF_RACE_TO_MW_VO_DIR[race]) {
    return DF_RACE_TO_MW_VO_DIR[race];
  }
  if (typeof race === 'string') {
    const key = race.trim().toLowerCase();
    if (DF_RACE_TO_MW_VO_DIR[key]) return DF_RACE_TO_MW_VO_DIR[key];
    if (key.length === 1 && 'abdhiknorw'.includes(key)) return key;
  }
  return 'i';
}

/** Resolve gender string to Morrowind Sound/Vo/<race>/<m|f>/ code. */
export function resolveMwVoGender(gender) {
  const g = typeof gender === 'string' ? gender.trim().toLowerCase() : '';
  return g === 'female' || g === 'f' ? 'f' : 'm';
}

/**
 * Resolve the first available Morrowind creature sound key for a mobileType and kind ('bark' | 'move' | 'attack').
 * @param {number} mobileType
 * @param {'bark'|'move'|'attack'} kind
 * @param {Set<string>} soundSet
 * @returns {string|null}
 */
export function resolveMwCreatureKey(mobileType, kind, soundSet) {
  if (!soundSet || soundSet.size === 0) return null;
  const list = MW_CREATURE_AUDIO[mobileType];
  if (!list) return null;
  const k = kind === 'move' || kind === 'attack' ? kind : 'bark';
  for (const entry of list) {
    const p = entry[k];
    if (p && soundSet.has(p)) return p;
  }
  // Fallback to bark if move/attack is missing in a partial pack
  if (k !== 'bark') {
    for (const entry of list) {
      const p = entry.bark;
      if (p && soundSet.has(p)) return p;
    }
  }
  return null;
}

/**
 * Resolve a Morrowind SFX key for an AudioEngine one-shot request.
 * @param {{ mode: string, id?: number, index?: number|string }} req
 * @param {Set<string>} soundSet
 * @returns {string|null}
 */
export function resolveMwSfxKey(req, soundSet) {
  if (!req || !soundSet || soundSet.size === 0) return null;
  if (req.mode === '2d-id' || req.mode === '3d-id') {
    const p = MW_SPELL_CAST_ID_SFX[req.id];
    return p && soundSet.has(p) ? p : null;
  }
  if (typeof req.index === 'string') {
    const p = MW_SPELL_IMPACT_KEY_SFX[req.index];
    return p && soundSet.has(p) ? p : null;
  }
  if (typeof req.index === 'number') {
    const candidates = MW_CURATED_CLIP_SFX[req.index];
    if (!candidates) return null;
    for (const p of candidates) {
      if (soundSet.has(p)) return p;
    }
  }
  return null;
}

/**
 * Index all Sound/Vo/ .mp3 paths into fast lookup buckets.
 * Ignores non-audio files (e.g. .pk) and unrelated Misc quest lines.
 * @param {Iterable<string>} soundKeys
 * @returns {Map<string, string[]>}
 */
export function buildMwVoBuckets(soundKeys) {
  const buckets = new Map();
  const push = (bucketKey, path) => {
    let arr = buckets.get(bucketKey);
    if (!arr) { arr = []; buckets.set(bucketKey, arr); }
    arr.push(path);
  };
  for (const raw of soundKeys ?? []) {
    const p = String(raw).replace(/\\/g, '/').toLowerCase();
    if (!p.startsWith('sound/vo/') || !/\.(mp3|wav)$/i.test(p)) continue;
    const rest = p.slice('sound/vo/'.length);
    const parts = rest.split('/');
    if (parts.length === 2 && parts[0] === 'ord') {
      const file = parts[1];
      if (file.startsWith('atk_')) push('ord:attack', p);
      else if (file.startsWith('hlo_')) push('ord:hello', p);
      continue;
    }
    if (parts.length === 2 && parts[0] === 'v') {
      const file = parts[1];
      if (file.startsWith('cratk_')) push('v:attack', p);
      continue;
    }
    if (parts.length === 3 && 'abdhiknorw'.includes(parts[0]) && (parts[1] === 'm' || parts[1] === 'f')) {
      const [race, gender, file] = parts;
      if (file.startsWith('atk_') || file.startsWith('batk_')) push(`${race}:${gender}:attack`, p);
      else if (file.startsWith('hit_')) push(`${race}:${gender}:hit`, p);
      else if (file.startsWith('hlo_') || file.startsWith('bhlo_')) push(`${race}:${gender}:hello`, p);
      else if (file.startsWith('idl_') || file.startsWith('bidl_')) push(`${race}:${gender}:idle`, p);
    }
  }
  for (const arr of buckets.values()) arr.sort();
  return buckets;
}
