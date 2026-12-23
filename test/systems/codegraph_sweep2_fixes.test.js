// Regression tests for CodeGraph Sweep 2 bugfixes (#1-#6):
// 1. Morrowind Bestiary souls (300-328) bind at the Item Maker via MW_BESTIARY_SOUL_BINDS.
// 2. zoneHallsHost.standOf short-circuits via wildHallMayStand before invoking wildHallPicks.
// 3. overworldForecastHost.hereAt uses a single weatherSpan walk with exact forecast parity.
// 4. dragonHost.swing uses bodySight (aimed axis fallback) instead of surface-only bossReach.
// 5. quickslotView / hotbarViews distinguish same-index spells by readied spell object identity.
// 6. jobClient.setState / respawn state replay catch postMessage throws, and snowCoverHost /
//    worldLanesClient expose dispose() to terminate their Web Workers.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { MW_BESTIARY_IDS } from '../../src/systems/mwBestiary/mwBestiaryData.js';
import { MW_BESTIARY_SOUL_BINDS } from '../../src/systems/mwBestiary/mwBestiarySouls.js';
import {
  attemptSoulTrap,
  enumerateFilledTraps,
  removeFilledTrap,
  soulBindsAs,
  SOUL_BOUND_MONSTER_ID_COUNT,
} from '../../src/systems/mysticism.js';
import { primaryPick, enchantmentCost } from '../../src/systems/enchantmentCatalogue.js';
import { createEmptySoulTrap } from '../../src/systems/shopStock.js';
import { MOBILE_TYPES as M } from '../../src/characters/mobile/mobileTypes.js';
import { createZoneHalls } from '../../src/scenes/zoneHallsHost.js';
import { createOverworldForecast } from '../../src/scenes/overworldForecastHost.js';
import { weatherAt, forecastAt } from '../../src/systems/weather/weatherMap.js';
import { hereLine, HERE_HOURS, HERE_STEP_MIN } from '../../src/systems/weather/owForecast.js';
import { fieldFromNative } from '../../src/systems/weather/weatherField.js';
import { setWeatherMapLaw } from '../../src/systems/weather/weatherSim.js';
import { CLIMATES } from '../../src/formats/mapsFile.js';
import { createDragonHost } from '../../src/scenes/dragonHost.js';
import { installDwarvenDragon } from '../../src/characters/dwarvenDragon.js';
import { createDragonLink } from '../../src/net/dragon/dragonLink.js';
import { isDragonOmen, dragonTimes, pixelCentreNative } from '../../src/net/dragon/dragonLaw.js';
import { lineLeg } from '../../src/net/dragon/dragonBody.js';
import { validDragonOut } from '../../src/net/wire.js';
import {
  setHotbarSlot,
  hotbarEntryForSpell,
  setSpellQuickslot,
  hotbarView,
  hotbarViews,
  hotbarViewAt,
  quickslotView,
  clearQuickslots,
  resetQuickslotHolds,
} from '../../src/systems/quickslots.js';
import { createJobClient } from '../../src/systems/threads/jobClient.js';
import { createSnowCoverHost } from '../../src/scenes/snowCoverHost.js';
import { createWorldLanesAhead } from '../../src/scenes/naval/worldLanesClient.js';
import { inProcessWorker } from '../inProcessWorker.mjs';

test('fix #1: all 29 Morrowind Bestiary creatures bind as classic souls (0-42) in Soul Traps and Azura\'s Star', () => {
  const ids = Object.values(MW_BESTIARY_IDS);
  assert.equal(ids.length, 29);
  assert.deepEqual(
    Object.keys(MW_BESTIARY_SOUL_BINDS).map(Number).sort((a, b) => a - b),
    [...ids].sort((a, b) => a - b),
    'every Morrowind Bestiary id mapped and nothing extra',
  );
  for (const id of ids) {
    const bound = soulBindsAs(id);
    assert.ok(bound !== null && bound >= 0 && bound < SOUL_BOUND_MONSTER_ID_COUNT, `id ${id} -> ${bound}`);
    assert.equal(typeof enchantmentCost('SoulBound', bound), 'number', `id ${id} SoulBound cost`);
  }

  // Golden Saint trapped into a normal Soul Trap gem
  const pack = [createEmptySoulTrap()];
  const foe = { activeEffects: [{ kind: 'soulTrap', chance: 100, ended: false }] };
  assert.equal(attemptSoulTrap(foe, MW_BESTIARY_IDS.GoldenSaint, pack, 0).alert, 'trapSuccess');
  assert.equal(pack[0].trappedSoulType, MW_BESTIARY_IDS.GoldenSaint);
  const souls = enumerateFilledTraps(pack);
  assert.deepEqual([...souls], [M.DaedraLord]);
  const pick = primaryPick('SoulBound', { souls });
  assert.equal(pick?.kind, 'choose');
  assert.equal(pick.options[0].param, M.DaedraLord);

  // Verify spending on a filled gem and emptying Azura's Star
  const gemPack = [Object.assign(createEmptySoulTrap(), { trappedSoulType: MW_BESTIARY_IDS.GoldenSaint, uid: 'gs1' })];
  const spent = removeFilledTrap(gemPack, M.DaedraLord);
  assert.equal(spent?.uid, 'gs1');
  assert.equal(gemPack.length, 0);

  const star = { trappedSoulType: MW_BESTIARY_IDS.GoldenSaint };
  const isAzurasStar = (/** @type {any} */ it) => it === star;
  const starSouls = enumerateFilledTraps([star], { isAzurasStar });
  assert.deepEqual([...starSouls], [M.DaedraLord]);
  const starPick = primaryPick('SoulBound', { souls: starSouls });
  assert.equal(starPick?.kind, 'choose', 'Azura\'s Star with a Morrowind Bestiary soul offers a live picker');
  assert.equal(removeFilledTrap([star], M.DaedraLord, { isAzurasStar }), star);
  assert.equal(star.trappedSoulType, null);
});

test('fix #2: zoneHallsHost.standOf returns null outside mask.box without invoking wildHallPicks/ground checks', () => {
  let placeChecks = 0;
  let heightChecks = 0;
  const woods = {
    isTamrielGround: true,
    getHeightMapValue: () => {
      heightChecks++;
      return 20;
    },
  };
  const maps = {
    getClimateIndex: () => CLIMATES.Woodlands,
    getRegionIndexAt: () => 17,
    getPoliticIndex: () => 128,
  };
  const halls = createZoneHalls({
    maps,
    woods,
    places: {
      at: () => {
        placeChecks++;
        return null;
      },
      generation: () => 1,
    },
    locationIndex: new Map(),
    isMainStory: () => false,
    dayNow: () => 10,
    indexMoved: () => {},
  });
  const mask = {
    width: 20,
    height: 20,
    ox: 100,
    oy: 100,
    cell: 1,
    depth: new Uint8Array(400).fill(1),
    maxDepth: 1,
    box: { x0: 5, y0: 5, x1: 10, y1: 10 },
  };
  assert.equal(halls.standOf(mask, 200, 200), null);
  assert.equal(placeChecks, 0, 'places.at not queried when outside wildHallMayStand bounds');
  assert.equal(heightChecks, 0, 'woods height not queried when outside wildHallMayStand bounds');
});

test('fix #3: overworldForecastHost.placeLine uses weatherSpan with exact parity to weatherAt/forecastAt', () => {
  setWeatherMapLaw(true);
  try {
    const climateAt = () => CLIMATES.Woodlands;
    const native = { x: 120 * 32768 + 16384, z: (499 - 220) * 32768 + 16384 };
    const minute = 2_000_120;
    const [fx, fz] = fieldFromNative(native.x, native.z);

    // Reference answer using plain weatherAt / forecastAt without span
    const refFc = forecastAt(fx, fz, minute, climateAt, { hours: HERE_HOURS, step: HERE_STEP_MIN });
    const k = refFc.steps.findIndex((s) => s.word !== refFc.now.word);
    if (k >= 0) {
      let lo = k ? refFc.steps[k - 1].at : minute;
      let hi = refFc.steps[k].at;
      const word = k ? refFc.steps[k - 1].word : refFc.now.word;
      while (hi - lo > 1) {
        const mid = Math.floor((lo + hi) / 2);
        if (weatherAt(fx, fz, mid, climateAt).word === word) lo = mid;
        else hi = mid;
      }
      refFc.steps[k] = { ...refFc.steps[k], at: hi };
    }
    const expected = hereLine(refFc);

    const host = createOverworldForecast({
      climateAt,
      ground: null,
      minuteNow: () => minute,
      here: () => native,
      tvTrip: null,
      tvTripLive: () => false,
      travel: () => null,
    });
    const actual = host.placeLine(native);
    assert.equal(actual, expected);
  } finally {
    setWeatherMapLaw(null);
  }
});

test('fix #4: dragonHost.swing connects via bodySight aimed axis fallback when close-range surface point is off-screen', () => {
  installDwarvenDragon({ fetchBytes: async () => new Uint8Array(0) });
  const om = (w, s = 0x5eed1234) => ({ w, s });
  let w = 500_000;
  while (!isDragonOmen(om(w))) w++;
  const tt = dragonTimes(om(w));
  const site = { w, lane: 0, px: 205, py: 214, ...pixelCentreNative(205, 214), near: 'Here' };
  const scale = 40;
  let now = tt.landAt + 1000;
  const sent = [];
  const link = createDragonLink({ now: () => now, site: () => host.site(), say: () => {} });
  const host = createDragonHost({
    now: () => now,
    link,
    sites: { of: (o) => (o.w === w ? site : null) },
    online: { ready: () => true, send: (msg, cell) => { sent.push({ ...msg, cell }); return true; } },
    local: (nx, nz) => [nx / scale, nz / scale],
    native: (x, z) => [x * scale, z * scale],
    ground: () => 0,
    feet: () => [site.sx / scale, 0, site.sz / scale - 2],
    eye: () => [site.sx / scale, 1.6, site.sz / scale - 2],
    level: () => 20,
    player: () => ({ health: 100, maxHealth: 200, level: 20 }),
    hurt: () => {},
    save: () => 50,
    mid: () => {},
    say: () => {},
    audio: { play3d: () => {} },
  });
  host.omen(om(w));
  host.frame();
  // Ground the dragon at the site center while the player stands 2m south (inside DRAGON_BODY_R = 4.5m).
  const word = (msg) => link.word(validDragonOut({ t: 'dragon', w, sx: site.sx, sz: site.sz, ...msg }));
  word({ k: 'st', b: 0, ph: 1, h: 1000, m: 1000, md: 1, mu: now + 12_000, sh: 0, legs: [lineLeg(now - 100, 0, [0, 0, 0], [0, 0, 0], 0)], blows: [], n: 1, lv: tt.leaveAt, op: 0, fell: null, gone: null });
  word({ k: 'md', m: 1, at: now - 100, until: now + 12_000 });
  host.frame();
  now += 50;
  host.frame();

  const eye = [site.sx / scale, 1.6, site.sz / scale - 2];
  // Facing north (+z): bossReach surface point is at sz/scale - 4.5 (BEHIND eye at sz/scale - 2),
  // whereas bodyAimPoint lands on the dragon's axis at sz/scale (IN FRONT of eye).
  const inFront = (p) => p[2] > eye[2];
  const weapon = {
    strikingWeapon: null,
    resolveHit(foes, _p, canSee) {
      return foes.filter((f) => { const s = canSee(f); return s.inView && s.losClear && s.dist <= 3; }).map((foe) => ({ foe, damage: 40 }));
    },
  };
  assert.equal(host.swing(weapon, eye, [0, 0, 1], inFront), true, 'close-range swing aimed at dragon axis connects via bodySight');
});

test('fix #5: duplicate-index spells highlight only the actually readied spell when `readied` is passed', () => {
  clearQuickslots();
  resetQuickslotHolds();
  const fireball = { index: 7, name: 'Fireball', element: 0, rangeType: 2, effects: [{ type: 4, subType: 0 }], custom: true };
  const inferno = { index: 7, name: 'Inferno', element: 0, rangeType: 2, effects: [{ type: 4, subType: 0 }], custom: true };
  const entity = { spells: [fireball, inferno], items: [] };

  setHotbarSlot(0, hotbarEntryForSpell(fireball));
  setHotbarSlot(1, hotbarEntryForSpell(inferno));
  setSpellQuickslot(fireball);

  // When Inferno is readied and passed as `readied`, ONLY slot 1 lights up
  const viewInferno = hotbarView(entity, { readiedIndex: 7, readied: inferno, size: 2 });
  assert.equal(viewInferno[0].active, false, 'Fireball slot stays dim when Inferno is readied');
  assert.equal(viewInferno[1].active, true, 'Inferno slot lights up');

  const viewsMap = hotbarViews(entity, [0], { readiedIndex: 7, readied: inferno, size: 2 });
  assert.equal(viewsMap.get(0)[0].active, false);
  assert.equal(viewsMap.get(0)[1].active, true);

  const viewAt = hotbarViewAt(entity, 0, { readiedIndex: 7, readied: inferno, size: 2 });
  assert.equal(viewAt[0].active, false);
  assert.equal(viewAt[1].active, true);

  // Quickslot holds Fireball: dim when Inferno is readied, lit when Fireball is readied
  assert.equal(quickslotView(entity, { readiedIndex: 7, readied: inferno }).spell.readied, false);
  assert.equal(quickslotView(entity, { readiedIndex: 7, readied: fireball }).spell.readied, true);

  // Legacy callers passing only readiedIndex (without readied) keep backwards-compatible index match
  assert.equal(quickslotView(entity, { readiedIndex: 7 }).spell.readied, true);
  clearQuickslots();
  resetQuickslotHolds();
});

test('fix #6: jobClient.setState catches postMessage throws, and snowCoverHost & worldLanesClient expose dispose()', async () => {
  let stateHere = 0;
  let terminated = 0;
  const badWorker = () => ({
    onmessage: null,
    onerror: null,
    onmessageerror: null,
    postMessage() {
      throw new Error('DataCloneError');
    },
    terminate() {
      terminated++;
    },
  });

  const client = createJobClient({
    name: 'guard',
    makeWorker: badWorker,
    runHere: (_k, input) => input.x + stateHere,
    applyStateHere: (_k, input) => {
      stateHere = input.add;
    },
    deathsAllowed: 2,
    search: '',
    log: { warn: () => {} },
    timer: null,
  });

  // Trigger worker creation + state replay throw in workerNow() without throwing synchronously
  client.setState('cfg', { add: 10 });
  assert.equal(await client.run('inc', { x: 5 }), 15);
  assert.ok(terminated >= 1, 'broken worker terminated after state postMessage failure');

  // Trigger throw directly inside setState() when a live worker exists
  let failOnState = false;
  let liveTerminated = 0;
  const client2 = createJobClient({
    name: 'guard2',
    makeWorker: () => ({
      onmessage: null,
      onerror: null,
      onmessageerror: null,
      postMessage(msg) {
        if (failOnState && msg.type === 'state') throw new Error('DataCloneError');
      },
      terminate() {
        liveTerminated++;
      },
    }),
    runHere: (_k, input) => input.x + 1,
    search: '',
    log: { warn: () => {} },
    timer: null,
  });
  assert.equal(client2.onWorker, true);
  failOnState = true;
  assert.doesNotThrow(() => client2.setState('cfg', { bad: true }));
  assert.equal(liveTerminated, 1);

  // snowCoverHost.dispose() terminates its worker thread
  let snowTerminated = 0;
  const snowHost = createSnowCoverHost({
    renderer: { tileArrays: new Map(), setSnowFrame: () => {} },
    climateAt: () => CLIMATES.Woodlands,
    mapHeight: 500,
    stateOf: () => ({ current: { x: 500, y: 250 }, compensation: [0, 0, 0], pixelTranslation: () => [0, 0, 0] }),
    builtOf: () => new Map(),
    owns: () => true,
    markReskin: () => {},
    markRebuild: () => {},
    now: () => 0,
    keptStore: null,
    climateMap: { pak: { buffer: new Uint8Array(1002 * 500) }, tamrielLand: false, ether: false },
    makeSnowpackWorker: () => {
      const w = inProcessWorker({ states: { climate: () => {}, sky: () => {}, tamriel: () => {} }, jobs: {} });
      const orig = w.terminate.bind(w);
      w.terminate = () => {
        snowTerminated++;
        orig();
      };
      return w;
    },
  });
  assert.equal(typeof snowHost.dispose, 'function');
  snowHost.dispose();
  assert.equal(snowTerminated, 1, 'snowCoverHost.dispose() terminates snowpack worker');

  // worldLanesClient.dispose() terminates its worker thread
  let lanesTerminated = 0;
  const lanesAhead = createWorldLanesAhead({
    lanes: /** @type {any} */ ({
      bayPorts: () => [],
      makePastBay: () => ({}),
      keepPastBay: () => {},
      pastBayUnmade: () => true,
    }),
    ports: { list: () => [], version: () => 'v1' },
    world: () => ({
      woodsBytes: new Uint8Array(0),
      climatePak: { buffer: new Uint8Array(0) },
      tamriel: false,
      ether: false,
    }),
    makeWorker: () => {
      const w = inProcessWorker({ states: {}, jobs: {} });
      const orig = w.terminate.bind(w);
      w.terminate = () => {
        lanesTerminated++;
        orig();
      };
      return w;
    },
    search: '',
    log: { warn: () => {} },
    timer: null,
  });
  assert.equal(lanesAhead.client.onWorker, true);
  assert.equal(typeof lanesAhead.dispose, 'function');
  lanesAhead.dispose();
  assert.equal(lanesTerminated, 1, 'worldLanesAhead.dispose() terminates lanes worker');
});
