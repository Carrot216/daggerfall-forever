import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  BATTLE_EXIT_HYSTERESIS_MS,
  classifyMwMusicTracks,
  pickNextMwTrack,
  stepCombatMusicState,
} from '../../../src/formats/morrowind/mwMusicMap.js';
import {
  mwMusicMode,
  mwMusicActiveInRegion,
  tickMwMusicFrame,
  playMwSpecialTrack,
  stopMwMusic,
  isMwMusicPlaying,
  mwMusicStatus,
  setMwMusicTracksForTests,
  _resetMwMusicForTests,
} from '../../../src/systems/mwMusic.js';
import { music } from '../../../src/systems/music.js';
import { setPref, getPref } from '../../../src/systems/uiPrefs.js';
import { FEATURES, checkFeature } from '../../../src/systems/features.js';
import { whereIs } from '../../../src/ui/settings/settingsMap.js';
import { REGION_NAMES } from '../../../src/formats/mapsTables.js';

const RETAIL_MUSIC_DIR = 'D:\\Steam\\steamapps\\common\\Morrowind\\Data Files\\Music';
const HAS_RETAIL_MUSIC = fs.existsSync(RETAIL_MUSIC_DIR);
const MW_REGION_INDEX = REGION_NAMES.indexOf('Morrowind');
const OTHER_REGION_INDEX = REGION_NAMES.indexOf('Daggerfall');

function makeMockStreamEnv() {
  const createdEls = [];
  const revokedUrls = [];
  let urlSeq = 0;

  const createAudio = () => {
    const el = {
      src: '',
      loop: false,
      preload: '',
      volume: 1,
      paused: true,
      onended: null,
      onerror: null,
      playCount: 0,
      pauseCount: 0,
      play() {
        this.paused = false;
        this.playCount++;
        return Promise.resolve();
      },
      pause() {
        this.paused = true;
        this.pauseCount++;
      },
    };
    createdEls.push(el);
    return el;
  };
  const loadBlob = async (key) => ({ key, size: 1024 });
  const createObjectUrl = (blob) => `blob:test/${++urlSeq}/${blob.key}`;
  const revokeObjectUrl = (url) => { revokedUrls.push(url); };
  return { createdEls, revokedUrls, createAudio, loadBlob, createObjectUrl, revokeObjectUrl };
}

test('Stage 7: settings contract (Off / Morrowind / Everywhere, default Everywhere) & 26-locale parity', () => {
  const feat = FEATURES.find((f) => f.id === 'mw-music');
  assert.ok(feat, 'Missing feat:mw-music');
  assert.deepEqual(checkFeature(feat), []);
  assert.equal(feat.control.initial, 'everywhere');
  assert.equal(feat.control.classic, 'off');
  assert.deepEqual(feat.control.tiers.map((t) => t[0]), ['off', 'morrowind', 'everywhere']);
  const loc = whereIs('feat:mw-music');
  assert.equal(loc?.tab?.id, 'audio');
  assert.equal(loc?.section?.id, 'morrowindAudio');
  assert.equal(getPref('mwMusic'), 'everywhere');

  const localeDirs = fs.readdirSync('locales').filter((d) => fs.statSync(path.join('locales', d)).isDirectory());
  assert.equal(localeDirs.length, 26);
  const reqKeys = [
    'features.mwMusic.title',
    'features.mwMusic.note',
    'features.mwMusic.morrowind',
    'features.mwMusic.everywhere',
  ];
  const enCsv = fs.readFileSync('locales/en/Port_Strings.csv', 'utf8');
  for (const lang of localeDirs) {
    const csv = fs.readFileSync(path.join('locales', lang, 'Port_Strings.csv'), 'utf8');
    for (const k of reqKeys) {
      assert.ok(csv.includes(`${k},`), `${lang} missing ${k}`);
    }
    if (lang !== 'en') {
      const enTitle = enCsv.match(/features\.mwMusic\.title,([^\r\n]+)/)?.[1];
      const langTitle = csv.match(/features\.mwMusic\.title,([^\r\n]+)/)?.[1];
      assert.notEqual(langTitle, enTitle, `${lang} must have genuine translation, not English copy-paste`);
    }
  }
});

test('Stage 7: pure classification, shuffle no-repeat & combat hysteresis', () => {
  const classified = classifyMwMusicTracks([
    'music/explore/mx_explore_1.mp3',
    'music/explore/mx_explore_2.mp3',
    'music/battle/mw battle1.mp3',
    'music/special/morrowind title.mp3',
    'music/special/mw_death.mp3',
    'music/special/mw_triumph.mp3',
    'sound/vo/d/m/atk_dm001.mp3', // must be ignored
  ]);
  assert.equal(classified.explore.length, 2);
  assert.equal(classified.battle.length, 1);
  assert.equal(classified.special.title, 'music/special/morrowind title.mp3');
  assert.equal(classified.special.death, 'music/special/mw_death.mp3');
  assert.equal(classified.special.triumph, 'music/special/mw_triumph.mp3');
  assert.equal(classified.all.length, 6);

  // No back-to-back repeat & failedSet skipped
  const failed = new Set(['music/explore/mx_explore_2.mp3']);
  const picked = pickNextMwTrack(classified.explore, 'music/explore/mx_explore_1.mp3', failed, () => 0);
  assert.equal(picked, 'music/explore/mx_explore_1.mp3');
  const noRepeat = pickNextMwTrack(classified.explore, 'music/explore/mx_explore_1.mp3', null, () => 0);
  assert.equal(noRepeat, 'music/explore/mx_explore_2.mp3');

  // Combat exit hysteresis
  let st = { mode: 'explore', lastCombatAt: -Infinity };
  st = stepCombatMusicState(st, { inCombat: true, nowMs: 1000 });
  assert.equal(st.mode, 'battle');
  st = stepCombatMusicState(st, { inCombat: false, nowMs: 1000 + BATTLE_EXIT_HYSTERESIS_MS - 100 });
  assert.equal(st.mode, 'battle', 'Must hold battle music within hysteresis window');
  st = stepCombatMusicState(st, { inCombat: false, nowMs: 1000 + BATTLE_EXIT_HYSTERESIS_MS + 10 });
  assert.equal(st.mode, 'explore', 'Must return to explore after hysteresis window');
});

test('Stage 7: streaming mutual exclusion, region modes, Blob URL cleanup & mute sync', async () => {
  _resetMwMusicForTests();
  const prevSkin = getPref('uiSkin');
  const prevMusic = getPref('mwMusic');
  setPref('uiSkin', 'enhanced');
  setPref('mwMusic', 'everywhere');

  const env = makeMockStreamEnv();
  const origStopBuiltIn = music.stopBuiltInOnly.bind(music);
  let stopBuiltInCount = 0;
  music.stopBuiltInOnly = () => {
    stopBuiltInCount++;
    return origStopBuiltIn();
  };

  try {
    setMwMusicTracksForTests([
      'music/explore/mx_explore_1.mp3',
      'music/battle/mw battle1.mp3',
      'music/special/mw_triumph.mp3',
    ], env);

    // Everywhere mode active in any region (including Daggerfall)
    assert.ok(MW_REGION_INDEX >= 0);
    assert.ok(OTHER_REGION_INDEX >= 0);
    assert.equal(mwMusicMode(), 'everywhere');
    assert.equal(mwMusicActiveInRegion(OTHER_REGION_INDEX), true);

    const handled = tickMwMusicFrame({ regionIndex: OTHER_REGION_INDEX, inCombat: false, nowMs: 1000 });
    assert.equal(handled, true);
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(isMwMusicPlaying(), true);
    assert.ok(stopBuiltInCount >= 1, 'Starting Morrowind music must stop built-in MIDI');
    assert.equal(env.createdEls.length, 1);

    // Mute sync (video/cutscene mute)
    music.setMuted(true);
    music.resyncGain();
    assert.equal(env.createdEls[0].volume, 0);
    music.setMuted(false);
    music.resyncGain();

    // Explicit MusicService.playSong yields Morrowind music & revokes Blob URL (zero overlap)
    music.playSong('03.HMI');
    assert.equal(isMwMusicPlaying(), false);
    assert.ok(env.revokedUrls.length >= 1, 'Stopping MW music must revoke Blob URL');

    // Regional mode: off in Daggerfall, active in Morrowind
    setPref('mwMusic', 'morrowind');
    assert.equal(mwMusicActiveInRegion(OTHER_REGION_INDEX), false);
    assert.equal(mwMusicActiveInRegion(MW_REGION_INDEX), true);
    assert.equal(tickMwMusicFrame({ regionIndex: OTHER_REGION_INDEX, inCombat: false, nowMs: 2000 }), false);
    assert.equal(tickMwMusicFrame({ regionIndex: MW_REGION_INDEX, inCombat: false, nowMs: 2000 }), true);
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(mwMusicStatus().currentTrack, 'music/explore/mx_explore_1.mp3');

    // Special triumph track stops cleanly on stopMwMusic
    assert.equal(playMwSpecialTrack('triumph', { regionIndex: MW_REGION_INDEX }), true);
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(mwMusicStatus().category, 'special');
    stopMwMusic();
    assert.equal(env.revokedUrls.length >= 2, true);

    // Repeated tickMwMusicFrame while inactive does not reset the fade-out timer
    setPref('mwMusic', 'everywhere');
    assert.equal(tickMwMusicFrame({ regionIndex: OTHER_REGION_INDEX, inCombat: false, nowMs: 3000 }), true);
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(isMwMusicPlaying(), true);

    setPref('mwMusic', 'off');
    for (let i = 0; i < 6; i++) {
      assert.equal(tickMwMusicFrame({ regionIndex: OTHER_REGION_INDEX, inCombat: false, nowMs: 3100 + i * 16 }), false);
      await new Promise((r) => setTimeout(r, 20));
    }
    // Wait for fade-out (0.8s) to complete without being reset
    await new Promise((r) => setTimeout(r, 950));
    assert.equal(isMwMusicPlaying(), false);
  } finally {
    music.stopBuiltInOnly = origStopBuiltIn;
    music.setMuted(false);
    setPref('uiSkin', prevSkin);
    setPref('mwMusic', prevMusic);
    _resetMwMusicForTests();
  }
});

test('Stage 7: retail Music/ directory contains expected 18 MP3 tracks', { skip: !HAS_RETAIL_MUSIC }, () => {
  const keys = [];
  for (const sub of fs.readdirSync(RETAIL_MUSIC_DIR)) {
    const fullSub = path.join(RETAIL_MUSIC_DIR, sub);
    if (!fs.statSync(fullSub).isDirectory()) continue;
    for (const f of fs.readdirSync(fullSub)) {
      keys.push(`music/${sub.toLowerCase()}/${f.toLowerCase()}`);
    }
  }
  const c = classifyMwMusicTracks(keys);
  assert.equal(c.explore.length, 8);
  assert.equal(c.battle.length, 7);
  assert.ok(c.special.title);
  assert.ok(c.special.death);
  assert.ok(c.special.triumph);
  assert.equal(c.all.length, 18);
});
