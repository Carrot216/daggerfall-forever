import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { AudioEngine } from '../../../src/systems/audio.js';
import {
  MW_CREATURE_AUDIO,
  MW_SPELL_CAST_ID_SFX,
  MW_SPELL_IMPACT_KEY_SFX,
  MW_CURATED_CLIP_SFX,
  MW_CORE_PREWARM_SFX,
  buildMwVoBuckets,
  resolveMwCreatureKey,
  resolveMwSfxKey,
  resolveMwVoRaceCode,
  resolveMwVoGender,
} from '../../../src/formats/morrowind/mwAudioMap.js';
import {
  MW_AUDIO_CACHE_CAP,
  mwCreatureSoundsOn,
  mwSfxOn,
  mwVoicesOn,
  tryPlayMwCreatureSound,
  mwSfxInterceptor,
  tryPlayMwVoice,
  tryPlayMwNpcGreeting,
  mwAudioStatus,
  setMwAudioIndexForTests,
  seedMwAudioBufferForTests,
  _resetMwAudioForTests,
} from '../../../src/systems/mwAudio.js';
import { playEnemyClip, playEnemyVoiceClip } from '../../../src/scenes/hostCombat.js';
import { EnemySoundSource } from '../../../src/characters/enemy/enemySounds.js';
import { setPref, getPref } from '../../../src/systems/uiPrefs.js';
import { FEATURES, checkFeature } from '../../../src/systems/features.js';
import { whereIs } from '../../../src/ui/settings/settingsMap.js';
import { SOUND } from '../../../src/systems/soundClips.js';

const RETAIL_SOUND_DIR = 'D:\\Steam\\steamapps\\common\\Morrowind\\Data Files\\Sound';
const HAS_RETAIL_SOUND = fs.existsSync(RETAIL_SOUND_DIR);

function makeMockAudioEngine({ running = true } = {}) {
  const calls = {
    decoded2d: [],
    decoded3d: [],
    classic2d: [],
    classic3d: [],
    stoppedChannels: [],
  };
  const makeNode = () => ({
    gain: { value: 1, cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime() {} },
    playbackRate: { value: 1 },
    positionX: { value: 0 },
    positionY: { value: 0 },
    positionZ: { value: 0 },
    panningModel: 'HRTF',
    distanceModel: 'inverse',
    refDistance: 1,
    maxDistance: 500,
    rolloffFactor: 1,
    connect(dest) { return dest; },
    disconnect() {},
    start() {},
    stop() {},
    onended: null,
  });

  const engine = new AudioEngine();
  engine.enabled = true;
  engine.ctx = {
    state: running ? 'running' : 'suspended',
    currentTime: 0,
    destination: makeNode(),
    createGain: () => makeNode(),
    createPanner: () => makeNode(),
    createBufferSource: () => {
      const s = makeNode();
      s._isClassicSource = true;
      return s;
    },
    createBuffer: (ch, len, rate) => ({
      numberOfChannels: ch,
      length: len,
      sampleRate: rate,
      duration: len / rate,
      getChannelData: () => new Float32Array(len),
    }),
    decodeAudioData: async () => ({ duration: 0.75, numberOfChannels: 1, sampleRate: 22050 }),
  };

  // Seed a classic buffer at index 116 (rat bark) and 384 (OpenBook) and 352 (fire cast ID)
  const classicBuf = { duration: 0.4, numberOfChannels: 1, sampleRate: 11025 };
  engine.buffers.set(116, classicBuf);
  engine.buffers.set(384, classicBuf);
  engine.buffers.set(10, classicBuf);
  engine.snd = {
    getRecordIndex: (id) => (id === 352 ? 10 : -1),
    getSound: () => ({ waveData: new Uint8Array(100) }),
  };

  const origPlayDecoded = engine.playDecodedBuffer.bind(engine);
  const origPlay3dDecoded = engine.play3dDecodedBuffer.bind(engine);
  const origPlayOneShot = engine.playOneShot.bind(engine);
  const origPlay3d = engine.play3d.bind(engine);
  const origStopChannel = engine.stopChannel.bind(engine);

  engine.playDecodedBuffer = (buf, opts) => {
    calls.decoded2d.push({ buf, opts });
    return origPlayDecoded(buf, opts);
  };
  engine.play3dDecodedBuffer = (buf, pos, opts) => {
    calls.decoded3d.push({ buf, pos, opts });
    return origPlay3dDecoded(buf, pos, opts);
  };
  engine.playOneShot = (index, vol, pitch) => {
    calls.classic2d.push({ index, vol, pitch });
    return origPlayOneShot(index, vol, pitch);
  };
  engine.play3d = (index, pos, vol, opts) => {
    calls.classic3d.push({ index, pos, vol, opts });
    return origPlay3d(index, pos, vol, opts);
  };
  engine.stopChannel = (ch) => {
    calls.stoppedChannels.push(ch);
    return origStopChannel(ch);
  };
  // Track raw classic BufferSource starts (to prove interceptor suppresses classic BufferSource)
  let classicStarts = 0;
  const origCreateSrc = engine.ctx.createBufferSource;
  engine.ctx.createBufferSource = () => {
    const s = origCreateSrc();
    const origStart = s.start;
    s.start = () => {
      if (!s._mwMarker) classicStarts++;
      return origStart.call(s);
    };
    return s;
  };
  return { engine, calls, getClassicStarts: () => classicStarts };
}

test('Stage 6: dataSource.js classifies sound/**/*.mp3 under sounds, not music', () => {
  const src = fs.readFileSync(path.resolve('src/scenes/dataSource.js'), 'utf8');
  assert.ok(src.includes("if (p.startsWith('sound/')) sounds++;"), 'mediaCountsOf must check sound/ before MW_MEDIA_EXT');
  assert.ok(src.includes("if (p.startsWith('sound/')) sounds.push(p);"), 'listMorrowindMedia must check sound/ before MW_MEDIA_EXT');
});

test('Stage 6: settings contract, defaults enabled, and 26-locale parity', () => {
  for (const [id, key, pref] of [
    ['mw-creature-sounds', 'mwCreatureSounds', 'mwCreatureSounds'],
    ['mw-sfx', 'mwSfx', 'mwSfx'],
    ['mw-voices', 'mwVoices', 'mwVoices'],
  ]) {
    const feat = FEATURES.find((f) => f.id === id);
    assert.ok(feat, `Missing feature ${id}`);
    assert.deepEqual(checkFeature(feat), []);
    assert.equal(feat.control.initial, true, `${id} must be enabled by default`);
    assert.equal(feat.control.key, key);
    const loc = whereIs(`feat:${id}`);
    assert.equal(loc?.tab?.id, 'audio');
    assert.equal(loc?.section?.id, 'morrowindAudio');
    assert.equal(getPref(pref), true);
  }

  const localeDirs = fs.readdirSync('locales').filter((d) => fs.statSync(path.join('locales', d)).isDirectory());
  assert.equal(localeDirs.length, 26);
  const reqKeys = [
    'settings.sec.morrowindAudio',
    'features.mwCreatureSounds.title',
    'features.mwCreatureSounds.note',
    'features.mwSfx.title',
    'features.mwSfx.note',
    'features.mwVoices.title',
    'features.mwVoices.note',
  ];
  const enCsv = fs.readFileSync('locales/en/Port_Strings.csv', 'utf8');
  for (const lang of localeDirs) {
    const csv = fs.readFileSync(path.join('locales', lang, 'Port_Strings.csv'), 'utf8');
    for (const k of reqKeys) {
      assert.ok(csv.includes(`${k},`), `${lang} missing ${k}`);
    }
    if (lang !== 'en') {
      const enTitle = enCsv.match(/features\.mwSfx\.title,([^\r\n]+)/)?.[1];
      const langTitle = csv.match(/features\.mwSfx\.title,([^\r\n]+)/)?.[1];
      assert.notEqual(langTitle, enTitle, `${lang} must have genuine translation, not English copy-paste`);
    }
  }
});

test('Stage 6: pure mapping helpers, Vo bucket builder & non-audio .pk exclusion', () => {
  assert.equal(resolveMwVoRaceCode(4), 'd');
  assert.equal(resolveMwVoRaceCode('DarkElf'), 'd');
  assert.equal(resolveMwVoRaceCode('Imperial'), 'i');
  assert.equal(resolveMwVoGender('female'), 'f');
  assert.equal(resolveMwVoGender('male'), 'm');

  const buckets = buildMwVoBuckets([
    'sound/vo/d/m/atk_dm001.mp3',
    'sound/vo/d/m/hit_dm001.mp3',
    'sound/vo/d/m/hlo_dm001.mp3',
    'sound/vo/ord/atk_orm001.mp3',
    'sound/vo/ord/hlo_orm001.mp3',
    'sound/cr/were/wolf pissed 12.pk',
  ]);
  assert.deepEqual(buckets.get('d:m:attack'), ['sound/vo/d/m/atk_dm001.mp3']);
  assert.deepEqual(buckets.get('d:m:hit'), ['sound/vo/d/m/hit_dm001.mp3']);
  assert.deepEqual(buckets.get('d:m:hello'), ['sound/vo/d/m/hlo_dm001.mp3']);
  assert.deepEqual(buckets.get('ord:attack'), ['sound/vo/ord/atk_orm001.mp3']);
  assert.deepEqual(buckets.get('ord:hello'), ['sound/vo/ord/hlo_orm001.mp3']);

  const set = new Set(['sound/cr/rat/roar.wav', 'sound/fx/magic/firec.wav', 'sound/fx/magic/fireh.wav', 'sound/fx/item/bookopen.wav']);
  assert.equal(resolveMwCreatureKey(0, 'bark', set), 'sound/cr/rat/roar.wav');
  assert.equal(resolveMwSfxKey({ mode: '2d-id', id: 352 }, set), 'sound/fx/magic/firec.wav');
  assert.equal(resolveMwSfxKey({ mode: '3d', index: 'spellfx:fire' }, set), 'sound/fx/magic/fireh.wav');
  assert.equal(resolveMwSfxKey({ mode: '2d', index: SOUND.OpenBook }, set), 'sound/fx/item/bookopen.wav');
});

test('Stage 6: zero double-play contract for creatures, SFX, voices, and NPC greetings', () => {
  _resetMwAudioForTests();
  const prevSkin = getPref('uiSkin');
  setPref('uiSkin', 'enhanced');
  setPref('mwCreatureSounds', true);
  setPref('mwSfx', true);
  setPref('mwVoices', true);

  try {
    setMwAudioIndexForTests([
      'sound/cr/rat/roar.wav',
      'sound/fx/magic/firec.wav',
      'sound/fx/magic/fireh.wav',
      'sound/fx/item/bookopen.wav',
      'sound/vo/d/m/atk_dm001.mp3',
      'sound/vo/ord/hlo_orm001.mp3',
      'sound/vo/b/f/hlo_bf001.mp3',
      'sound/cr/were/wolf pissed 12.pk',
    ]);
    const st = mwAudioStatus();
    assert.equal(st.indexed, 7, '.pk file must be excluded from sound index');

    const mwBuf = { duration: 1.25, numberOfChannels: 1, sampleRate: 22050 };
    seedMwAudioBufferForTests('sound/cr/rat/roar.wav', mwBuf);
    seedMwAudioBufferForTests('sound/fx/magic/firec.wav', mwBuf);
    seedMwAudioBufferForTests('sound/fx/magic/fireh.wav', mwBuf);
    seedMwAudioBufferForTests('sound/fx/item/bookopen.wav', mwBuf);
    seedMwAudioBufferForTests('sound/vo/d/m/atk_dm001.mp3', mwBuf);
    seedMwAudioBufferForTests('sound/vo/ord/hlo_orm001.mp3', mwBuf);
    seedMwAudioBufferForTests('sound/vo/b/f/hlo_bf001.mp3', mwBuf);

    // 1. Creature sound: cached MW clip plays via play3dDecodedBuffer, NEVER calls classic play3d
    const { engine, calls } = makeMockAudioEngine();
    const src = new EnemySoundSource(0, () => 0.1); // bark
    const out = src._attract(() => false);
    assert.equal(out.mobileType, 0);
    assert.equal(out.kind, 'bark');
    playEnemyClip(engine, out, new Float32Array([1, 2, 3]), 1, 1);
    assert.equal(calls.decoded3d.length, 1);
    assert.equal(calls.classic3d.length, 0, 'Cached MW creature sound must suppress classic play3d');

    // Cold miss creature sound: falls back to classic once without double-playing
    setMwAudioIndexForTests(['sound/cr/skel/roar.wav']);
    const skelSrc = new EnemySoundSource(15, () => 0.1);
    playEnemyClip(engine, skelSrc._attract(() => false), [1, 2, 3], 1, 1);
    assert.equal(calls.classic3d.length, 1, 'Uncached creature sound must fall back to classic once');

    // 2. SFX interceptor: spell cast ID, spell impact key, curated UI clip
    setMwAudioIndexForTests([
      'sound/fx/magic/firec.wav',
      'sound/fx/magic/fireh.wav',
      'sound/fx/item/bookopen.wav',
    ]);
    seedMwAudioBufferForTests('sound/fx/magic/firec.wav', mwBuf);
    seedMwAudioBufferForTests('sound/fx/magic/fireh.wav', mwBuf);
    seedMwAudioBufferForTests('sound/fx/item/bookopen.wav', mwBuf);

    const castDur = engine.playOneShotId(352, 1);
    assert.equal(castDur, 1.25);
    assert.equal(calls.decoded2d.length, 1);
    assert.equal(calls.classic2d.length, 0, 'playOneShotId(352) must NOT fall through to classic playOneShot');

    // Toggling pref off at runtime immediately disables interception
    setPref('mwSfx', false);
    assert.equal(mwSfxOn(), false);
    assert.equal(mwSfxInterceptor(engine, { mode: '2d', index: SOUND.OpenBook, volume: 1 }), null);
    setPref('mwSfx', true);

    // 3. Voices & NPC greeting channel interruption
    setMwAudioIndexForTests([
      'sound/vo/d/m/atk_dm001.mp3',
      'sound/vo/ord/hlo_orm001.mp3',
      'sound/vo/b/f/hlo_bf001.mp3',
    ]);
    seedMwAudioBufferForTests('sound/vo/d/m/atk_dm001.mp3', mwBuf);
    seedMwAudioBufferForTests('sound/vo/ord/hlo_orm001.mp3', mwBuf);
    seedMwAudioBufferForTests('sound/vo/b/f/hlo_bf001.mp3', mwBuf);

    const before3d = calls.classic3d.length;
    playEnemyVoiceClip(engine, {
      clip: 399,
      pitchLift: 0.2,
      mwVoice: { kind: 'attack', race: 4, gender: 'male', isOrdinator: false, actorId: 'f1' },
    }, [2, 1, 2], 1, { maxDistance: 16 });
    assert.equal(calls.classic3d.length, before3d, 'Cached MW voice must suppress classic play3d');

    // Cooldown prevents immediate spam on same actor
    const playedAgain = tryPlayMwVoice(engine, { kind: 'attack', race: 4, gender: 'male', isOrdinator: false, actorId: 'f1' }, [2, 1, 2], 1);
    assert.equal(playedAgain, false);

    // NPC greeting interrupts previous greeting on 'mw:npc-greeting'
    assert.equal(tryPlayMwNpcGreeting(engine, { race: 1, gender: 'female', npcId: 'npc1' }), true);
    assert.ok(calls.stoppedChannels.includes('mw:npc-greeting'));
  } finally {
    setPref('uiSkin', prevSkin);
    _resetMwAudioForTests();
  }
});

test('Stage 6: crash-safety (NaN/Infinity coords, Float32Array, suspended ctx, LRU-64 cap)', () => {
  _resetMwAudioForTests();
  const { engine } = makeMockAudioEngine();
  const mwBuf = { duration: 0.5, numberOfChannels: 1, sampleRate: 22050 };

  assert.equal(engine.play3dDecodedBuffer(mwBuf, [NaN, 0, 0]), undefined);
  assert.equal(engine.play3dDecodedBuffer(mwBuf, [0, Infinity, 0]), undefined);
  assert.equal(engine.play3dDecodedBuffer(mwBuf, null), undefined);
  assert.equal(typeof engine.play3dDecodedBuffer(mwBuf, new Float32Array([1, 2, 3])), 'number');

  // Suspended context must safely return undefined / false
  const { engine: susp } = makeMockAudioEngine({ running: false });
  assert.equal(susp.playDecodedBuffer(mwBuf), undefined);
  assert.equal(tryPlayMwCreatureSound(susp, 0, 'bark', [0, 0, 0]), false);

  // LRU-64 eviction cap
  for (let i = 0; i < MW_AUDIO_CACHE_CAP + 10; i++) {
    seedMwAudioBufferForTests(`sound/fx/test_${i}.wav`, mwBuf);
  }
  assert.equal(mwAudioStatus().cached, MW_AUDIO_CACHE_CAP);
  _resetMwAudioForTests();
});

test('Stage 6: retail Sound/ assets exist and all mapped WAVs are valid PCM', { skip: !HAS_RETAIL_SOUND }, () => {
  const checkWav = (rel) => {
    const full = path.join(RETAIL_SOUND_DIR, rel.replace(/^sound\//, '').replace(/\//g, '\\'));
    assert.ok(fs.existsSync(full), `Missing retail audio file: ${rel}`);
    if (rel.endsWith('.wav')) {
      const fd = fs.openSync(full, 'r');
      const hdr = Buffer.alloc(24);
      fs.readSync(fd, hdr, 0, 24, 0);
      fs.closeSync(fd);
      assert.equal(hdr.toString('ascii', 0, 4), 'RIFF', `Invalid RIFF header: ${rel}`);
      assert.equal(hdr.toString('ascii', 8, 12), 'WAVE', `Invalid WAVE header: ${rel}`);
      assert.equal(hdr.readUInt16LE(20), 1, `Expected PCM format=1: ${rel}`);
    }
  };

  for (const list of Object.values(MW_CREATURE_AUDIO)) {
    for (const entry of list) {
      checkWav(entry.bark);
      checkWav(entry.move);
      checkWav(entry.attack);
    }
  }
  for (const rel of Object.values(MW_SPELL_CAST_ID_SFX)) checkWav(rel);
  for (const rel of Object.values(MW_SPELL_IMPACT_KEY_SFX)) checkWav(rel);
  for (const cands of Object.values(MW_CURATED_CLIP_SFX)) {
    for (const rel of cands) checkWav(rel);
  }
  for (const rel of MW_CORE_PREWARM_SFX) checkWav(rel);
});
