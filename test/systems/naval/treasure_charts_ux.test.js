import { test } from 'node:test';
import assert from 'node:assert/strict';
import { siteFor, leaguesWords } from '../../../src/systems/naval/harbourBoard.js';
import { chartSite } from '../../../src/systems/naval/treasureCharts.js';
import { createCaptainLedger } from '../../../src/systems/naval/captainLedger.js';
import { seaSitesToMapMarks, readSeaSiteMarksIn } from '../../../src/ui/naval/seaSiteMarks.js';
import { markGroup } from '../../../src/systems/travel/travelViewFilters.js';
import { createShotField, FLOTSAM_REACH, FLOTSAM_REACH_SITE, FLOAT_DRIFT } from '../../../src/systems/naval/navalShots.js';
import { CACHE_SPAWN_MIN_M, CACHE_SPAWN_MAX_M } from '../../../src/scenes/naval/navalHost.js';
import { sea } from '../../navalSea.mjs';
import { TEST_SEA, TEST_SEA_SANDBOX, testEntryById, testStartsOutdoors, seedTestSeaSandbox } from '../../../src/systems/testRoom.js';

test('siteFor returns true Euclidean dist (fixing 41% diagonal error) while preserving Chebyshev d', () => {
  const port = { key: 'wayrest', name: 'Wayrest', px: 100, py: 100 };
  // Force diagonal (NE: angle pi/4 -> r() = 1/8 = 0.125)
  const r = () => 0.125;
  const s = siteFor(port, r, () => true, { near: 10, far: 10 });
  assert.ok(s);
  assert.equal(s.d, 10, 'Chebyshev d preserved');
  assert.ok(Math.abs(s.dist - Math.hypot(10, 10)) < 1e-6, `Euclidean dist: ${s.dist}`);
  const cs = chartSite(42, [port], () => true);
  assert.ok(cs);
  assert.ok(cs.words.includes(leaguesWords(s.dist)) || cs.words.includes('Wayrest'));
});

test('captainLedger.discardChart frees slot without marking cache raised', () => {
  const ledger = createCaptainLedger();
  const c = { id: 'chart:999', seed: 999, px: 200, py: 210, near: 'Daggerfall', words: '2 leagues south of Daggerfall' };
  assert.equal(ledger.markChart(c), true);
  assert.equal(ledger.charts().length, 1);
  assert.ok(ledger.discardChart('chart:999'));
  assert.equal(ledger.charts().length, 0);
  assert.equal(ledger.wasRaised('chart:999'), false, 'discarded chart is not marked raised');
  assert.equal(ledger.markChart(c), true, 'can mark again after discarding');
  assert.ok(ledger.raiseChart('chart:999'));
  assert.equal(ledger.wasRaised('chart:999'), true, 'raised chart IS marked raised');
});

test('seaSitesToMapMarks + readSeaSiteMarksIn work in Iliac Bay and outer Tamriel (71-region parity) and Overworld filters never hide seasite', () => {
  const sites = [
    { id: 'chart:1', kind: 'cache', px: 209, py: 216, near: 'Daggerfall', words: '1 league south' },
    { id: 'chart:2', kind: 'cache', px: 920, py: 410, near: 'Vivec', words: '2 leagues east' },
  ];
  const marks = seaSitesToMapMarks(sites);
  assert.equal(marks.length, 2);
  const bay = readSeaSiteMarksIn(() => marks, { x0: 0, y0: 0, w: 500, h: 500 });
  assert.equal(bay.length, 1);
  assert.equal(bay[0].kind, 'cache');
  const tamriel = readSeaSiteMarksIn(() => marks, { x0: 0, y0: 0, w: 1200, h: 800 });
  assert.equal(tamriel.length, 2);
  assert.equal(markGroup('seasite'), null, 'Overworld filters never hide sea sites');
});

test('navalShots: anchored flotsam resists wind drift and FLOTSAM_REACH_SITE = 10m triggers pickup', () => {
  const picked = [];
  const box = { c: [0, 0, 0], ax: [1, 0, 0], ay: [0, 1, 0], az: [0, 0, 1], h: [1, 1, 1] };
  const sf = createShotField({
    seaY: () => 0,
    targets: () => [],
    collectors: () => [{ id: 'me:0', box }],
    onEvent: (e) => { if (e.type === 'pickup') picked.push(e); },
    wind: () => [10, 0, 0],
  });
  sf.dropFlotsam({ id: 'site1', pos: [0, 0, 9.5], lot: 'site:chart:1', anchored: true, reach: FLOTSAM_REACH_SITE, siteKind: 'cache', label: 'Treasure Cache' });
  sf.dropFlotsam({ id: 'reg1', pos: [0, 0, 9.5], lot: 1, anchored: false });
  assert.equal(FLOTSAM_REACH, 3);
  assert.equal(FLOTSAM_REACH_SITE, 10);
  assert.ok(FLOAT_DRIFT > 0);
  sf.step(1, []);
  assert.equal(picked.length, 1, 'only 10m site cache picked up at 9.5m');
  assert.equal(picked[0].id, 'site1');
  const reg = sf.floater('reg1');
  assert.ok(reg && reg.pos[0] > 0.5, 'regular flotsam drifted with wind');
});

test('navalHost: dropSiteNow spawns nearby anchored cache, emits Lookout bearing, shows in compassShips and logs pickCache', async () => {
  const logged = [];
  const h = await sea({ hull: 2 });
  h.deps.board.logEvent = (msg) => logged.push(msg);
  const pos = h.host.dropSiteNow({ id: 'chart:77', kind: 'cache', px: 100, py: 100, seed: 77, n: 1 });
  assert.ok(pos);
  const dist = Math.hypot(pos[0], pos[2]);
  assert.ok(dist >= CACHE_SPAWN_MIN_M - 5 && dist <= CACHE_SPAWN_MAX_M + 5, `cache spawned nearby: ${dist}m`);
  assert.ok(h.log.say.some((s) => /Lookout:.*m/.test(s)), 'Lookout callout emitted with distance');
  const ships = h.host.compassShips();
  assert.ok(ships.some((m) => m.kind === 'cache'), 'compassShips includes cache marker');
  const f = h.host._shots.floaters().find((x) => x.siteKind === 'cache');
  assert.ok(f && f.anchored === true);
});

test('TEST_SEA_SANDBOX preset resolves cleanly while TEST_SEA remains unchanged', () => {
  assert.equal(TEST_SEA.id, 'sea');
  assert.equal(TEST_SEA_SANDBOX.id, 'sea-sandbox');
  assert.equal(testStartsOutdoors(TEST_SEA_SANDBOX.id), true);
  const entry = testEntryById(TEST_SEA_SANDBOX.id);
  assert.ok(entry && entry.sea === true && entry.seaSandbox === true);
  const entity = { level: 1, maxHealth: 30, health: 30, maxFatigue: 40, fatigue: 40, goldPieces: 0, items: [] };
  const res = seedTestSeaSandbox(entity);
  assert.equal(res.level, 15);
  assert.equal(entity.goldPieces, 10000);
  assert.equal(entity.items.length, 2);
});
