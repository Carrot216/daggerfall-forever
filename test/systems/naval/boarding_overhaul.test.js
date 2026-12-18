import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  MUSTER_MIN,
  MUSTER_MAX,
  BOARDING_TIER_BASE,
  DECK_ACTIVE_CAP,
  REINFORCE_INTERVAL_S,
  GRAPPLE_S,
  boardingTierOf,
  boardingBaseOf,
  boardingActiveCapOf,
  surrenderShareOf,
  captainProfileOf,
  officerProfileOf,
  musterOf,
  boardingPreviewOf,
  boardingWon,
} from '../../../src/systems/naval/navalBoarding.js';
import { classById, GUNS, SHIP_TOUGHNESS } from '../../../src/systems/naval/navalShips.js';
import { SHOT, GRAPE_FULL_S, shotGun } from '../../../src/systems/naval/shotKinds.js';
import { ROUND_CREW_FACTOR, shotDamage, shotMen, SHIP_STATES } from '../../../src/systems/naval/navalDamage.js';
import { sea } from '../../navalSea.mjs';
import { STRONGBOX_KEY } from '../../../src/systems/naval/navalPlunder.js';
import { navalHudText } from '../../../src/ui/naval/navalHud.js';
import { glassCard, KNOW } from '../../../src/systems/naval/shipKnowledge.js';

const WORLD_SRC = readFileSync(new URL('../../../src/scenes/world.js', import.meta.url), 'utf8');

test('Boarding tiers (5/10/15/20), +/-35% deterministic variance, linear crewShare, and fishers/legends', () => {
  assert.deepEqual(BOARDING_TIER_BASE, { 1: 5, 2: 10, 3: 15, 4: 20 });
  assert.equal(boardingTierOf(classById('pirateSloop')), 1);
  assert.equal(boardingTierOf(classById('pirateBrig')), 2);
  assert.equal(boardingTierOf(classById('pirateGalley')), 3);
  assert.equal(boardingTierOf(classById('merchantCarrack')), 3);
  assert.equal(boardingTierOf(classById('pirateFlagship')), 4);
  assert.equal(boardingTierOf(classById('legendQueen')), 4);
  assert.equal(boardingTierOf(classById('fishingSkiff')), 0);

  assert.equal(boardingBaseOf(classById('pirateSloop')), 5);
  assert.equal(boardingBaseOf(classById('pirateBrig')), 10);
  assert.equal(boardingBaseOf(classById('navyGalley')), 15);
  assert.equal(boardingBaseOf(classById('pirateFlagship')), 20);
  assert.ok(boardingBaseOf(classById('legendHunger')) <= 30 && boardingBaseOf(classById('legendHunger')) >= 20);

  const flagship = classById('pirateFlagship');
  const counts = new Set();
  for (let seed = 1; seed <= 40; seed++) {
    const m = musterOf(flagship, 1, { seed });
    assert.ok(m.total >= Math.round(20 * 0.65) && m.total <= Math.round(20 * 1.35), `flagship seed ${seed}: ${m.total}`);
    assert.ok(m.total <= MUSTER_MAX);
    counts.add(m.total);
  }
  assert.ok(counts.size > 3, 'seeded variance produces varied crew counts');
  assert.deepEqual(musterOf(flagship, 1, { seed: 42 }), musterOf(flagship, 1, { seed: 42 }), 'deterministic by seed');

  // Linear scaling with crewShare
  const half = musterOf(flagship, 0.5, { seed: 42 });
  const full = musterOf(flagship, 1.0, { seed: 42 });
  assert.equal(half.total, Math.max(MUSTER_MIN, Math.round(full.total * 0.5)));

  // Fisher never scales into duel
  const fisher = musterOf(classById('fishingSkiff'), 0, { seed: 5 });
  assert.equal(fisher.duel, false);
  assert.equal(fisher.total, 1);
});

test('Captain Duel triggers at 0 crew, and Captain/Officer profiles damp Combat Lethality and respect trait exclusions', () => {
  const brig = classById('pirateBrig');
  const duel = musterOf(brig, 0, { seed: 101, crew: 0 });
  assert.equal(duel.duel, true);
  assert.equal(duel.total, 1);
  assert.equal(duel.activeCap, 1);
  assert.deepEqual(duel.men, []);
  assert.equal(boardingWon({ captainDown: true, down: 1, total: 1, duel: true }), true);
  assert.equal(boardingWon({ captainDown: false, down: 0, total: 1, duel: true }), false);

  for (let seed = 0; seed < 30; seed++) {
    const prof = captainProfileOf(classById('pirateFlagship'), { duel: true, seed, lethalityDamage: 1.75 });
    assert.equal(prof.isBoss, true);
    assert.equal(prof.hpMult, 4.5);
    assert.equal(prof.traits.length, 2);
    assert.ok(!(prof.traits.includes('bladeturning') && prof.traits.includes('stoneskin')), 'exclusive traits never paired');
    assert.ok(prof.damageMult < 1.7, `lethality damping reduces damageMult from 1.70: ${prof.damageMult}`);
  }

  const off = officerProfileOf(classById('navyGalley'), { lethalityDamage: 1.45 });
  assert.equal(off.hpMult, 1.45);
  assert.ok(off.damageMult >= 1 && off.damageMult < 1.15);
  assert.equal(surrenderShareOf(classById('merchantGalleon')), 0.65);
  assert.equal(surrenderShareOf(classById('pirateFlagship'), { captainFellEarly: true }), 0.7);
});

test('Round shot crew damage reduced (ROUND_CREW_FACTOR = 0.45) while Grapeshot buffed (6x, 1.5s) and shotMen preserved', () => {
  assert.equal(SHOT.grape.crew, 6);
  assert.equal(GRAPE_FULL_S, 1.5);
  assert.equal(ROUND_CREW_FACTOR, 0.45);
  assert.equal(GUNS.long.crew, 1);
  assert.equal(shotMen(GUNS.long, 'hull'), 1);

  const roundHit = shotDamage(GUNS.long, 'hull', { roll: 0.5, tough: SHIP_TOUGHNESS, crewFactor: ROUND_CREW_FACTOR });
  const grapeGun = shotGun('long', GUNS.long, 'grape');
  const grapeHit = shotDamage(grapeGun, 'hull', { roll: 0.5, tough: SHIP_TOUGHNESS, crewFactor: 1 });
  assert.equal(roundHit.crew, 0);
  assert.ok(grapeHit.crew >= 3, `grape deals heavy crew damage: ${grapeHit.crew}`);
});

test('Host integration: reinforcement waves from below decks, Captain Duel suppresses hands and awards Pure Duel bonus, and Parley immunity wired', async () => {
  assert.match(WORLD_SRC, /f\.entity\.pacifyImmune\s*=\s*true/);

  const logged = [];
  let pureBonusCalled = false;
  const h = await sea({ hull: 2 });
  const spawned = h.log.foes;
  const origSpawn = h.deps.board.spawnFoe;
  h.deps.board.spawnFoe = (mobile, pos, yaw, side, opts) => {
    const rec = origSpawn(mobile, pos, yaw, side, opts);
    rec.opts = opts;
    return rec;
  };
  h.deps.board.hatchSpot = () => [[[20, 5, 0], 0]];
  h.deps.board.duelAssisted = () => false;
  h.deps.board.lethalityDamage = () => 1.25;
  h.deps.board.logEvent = (msg) => logged.push(msg);
  const origPlunder = h.deps.board.openPlunder;
  h.deps.board.openPlunder = (m) => {
    pureBonusCalled = m.items.some((it) => String(it.name ?? '').startsWith(STRONGBOX_KEY));
    return origPlunder(m);
  };

  // 1) Tier IV flagship boarding with full crew: spawns capped at activeCap (10), reserves arrive in waves
  const flagId = h.host.spawnShip('pirateFlagship', { range: 20, bearing: Math.PI / 2, yaw: 0 });
  const flagEntry = h.host._sea.get(flagId);
  flagEntry.ship.pos = [20, 0, 0];
  h.host.frame(0.1);
  flagEntry.ship.damage.apply({ hull: Math.ceil(flagEntry.ship.damage.maxHull * 0.8), sail: 0, crew: 0 });
  h.host.frame(0.1);
  assert.equal(h.host.activate(), true);
  h.run(GRAPPLE_S + 0.5);
  assert.equal(h.host.boarding?.phase, 'fight');
  const mFlag = h.host.hudModel().boarding;
  assert.equal(mFlag.duel, false);
  assert.equal(mFlag.total > DECK_ACTIVE_CAP[4], true, `flagship total (${mFlag.total}) exceeds active cap`);
  assert.equal(spawned.filter((f) => f.side === 'enemy').length, DECK_ACTIVE_CAP[4]);
  assert.equal(mFlag.reserves, mFlag.total - DECK_ACTIVE_CAP[4]);

  // Kill 3 active sailors -> wave reinforces from hatch after REINFORCE_INTERVAL_S
  const activeEnemies = spawned.filter((f) => f.side === 'enemy');
  for (const f of activeEnemies.slice(1, 4)) f.dead = true;
  h.run(REINFORCE_INTERVAL_S + 0.5);
  assert.ok(spawned.filter((f) => f.side === 'enemy').length > DECK_ACTIVE_CAP[4], 'reinforcements spawned from hatch');

  // Cleanup flagship boarding: kill active waves until surrender/win
  for (let step = 0; step < 6 && h.host.boarding; step++) {
    for (const f of spawned.filter((x) => x.side === 'enemy')) f.dead = true;
    h.run(REINFORCE_INTERVAL_S + 0.2);
  }
  assert.equal(h.host.boarding == null, true, 'flagship boarding completed');
  assert.ok(logged.length >= 1);

  // 2) Captain's Duel at 0 crew: myHands suppressed, 1 boss captain, Pure Duel strongbox bonus
  const h2 = await sea({ hull: 2 });
  const spawned2 = h2.log.foes;
  const origSpawn2 = h2.deps.board.spawnFoe;
  h2.deps.board.spawnFoe = (mobile, pos, yaw, side, opts) => {
    const rec = origSpawn2(mobile, pos, yaw, side, opts);
    rec.opts = opts;
    return rec;
  };
  h2.deps.board.duelAssisted = () => false;
  h2.deps.board.lethalityDamage = () => 1.25;
  pureBonusCalled = false;
  const origPlunder2 = h2.deps.board.openPlunder;
  h2.deps.board.openPlunder = (m) => {
    pureBonusCalled = m.items.some((it) => String(it.name ?? '').startsWith(STRONGBOX_KEY));
    return origPlunder2(m);
  };
  const duelId = h2.host.spawnShip('pirateBrig', { range: 20, bearing: Math.PI / 2, yaw: 0 });
  const duelEntry = h2.host._sea.get(duelId);
  duelEntry.ship.pos = [20, 0, 0];
  h2.host.frame(0.1);
  duelEntry.ship.damage.apply({ hull: Math.ceil(duelEntry.ship.damage.maxHull * 0.8), sail: 0, crew: duelEntry.ship.damage.crew });
  assert.equal(duelEntry.ship.damage.state, SHIP_STATES.struck);
  h2.host.frame(0.1);
  assert.equal(h2.host.activate(), true);
  h2.run(GRAPPLE_S + 0.5);
  assert.equal(h2.host.boarding?.phase, 'fight');
  const duelEnemies = spawned2.filter((f) => f.side === 'enemy');
  const duelAllies = spawned2.filter((f) => f.side === 'ally');
  assert.equal(duelEnemies.length, 1, 'only captain spawns in Captain Duel');
  assert.equal(duelAllies.length, 0, 'player crew holds back in Captain Duel');
  assert.equal(duelEnemies[0].opts.isCaptain, true);
  assert.ok(duelEnemies[0].opts.hpMult >= 2.5);
  assert.equal(navalHudText(h2.host.hudModel()).fight.kind, 'duel');

  // Spyglass preview shows Captain's Duel
  const card = glassCard({
    hull: 2, name: 'Test', classLine: 'Brig', faction: 'pirate', flag: null, falseFlag: null,
    distance: 100, speed: 0, crew: 0, hullShare: 0.5, sailShare: 1, fire: false, cargo: 2,
    boarders: boardingPreviewOf(classById('pirateBrig'), 0, { seed: 1, crew: 0 }),
  }, KNOW.studied);
  assert.ok(card.rows.some(([k, v]) => k === 'Boarders' && /Duel/i.test(v)));

  duelEnemies[0].dead = true;
  h2.run(0.2);
  assert.equal(h2.host.boarding == null, true, 'duel boarding completed');
  assert.equal(pureBonusCalled, true, 'pure duel grants bonus strongbox');
});
