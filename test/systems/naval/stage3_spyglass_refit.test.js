import '../../modsOff.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sightBlockedBy, createSightCache } from '../../../src/net/remotePlayers.js';
import { MATERIALS, upgradeCost, materialsFor, takeAllMaterials } from '../../../src/systems/fleet.js';

const rd = (p) => readFileSync(new URL(`../../../${p}`, import.meta.url), 'utf8');

test('sightBlockedBy and createSightCache forward { skip } filter so boat colliders are skipped while static walls still block', () => {
  const collider = {
    raycast(o, d, max, filter) {
      const skip = filter?.skip;
      if (!skip?.has('csaBoat:mine:0')) return 2.5;
      if (!skip?.has('static:cliff')) return 40;
      return Infinity;
    },
  };
  const eye = [0, 5, 0];
  const target = [0, 5, 200];
  assert.equal(sightBlockedBy(collider, eye, target), true, 'without skip, boat mesh blocks');
  const boatOnlySkip = { skip: new Set(['csaBoat:mine:0']) };
  assert.equal(sightBlockedBy(collider, eye, target, 0.25, boatOnlySkip), true, 'static cliff still blocks');
  const allSkip = { skip: new Set(['csaBoat:mine:0', 'static:cliff']) };
  assert.equal(sightBlockedBy(collider, eye, target, 0.25, allSkip), false, 'when only boat buckets exist, sight is clear');

  let t = 1000;
  const cache = createSightCache({ now: () => t, every: 0, hold: 0 });
  assert.equal(cache.blocked(collider, eye, 'ship-1', target, allSkip), false);
  t += 100;
  assert.equal(cache.blocked(collider, eye, 'ship-1', target, boatOnlySkip), true);

  // 3-arg custom cast stays untouched when filter is null
  let seenArgs = 0;
  const customCache = createSightCache({ now: () => 0, cast: (...args) => { seenArgs = args.length; return false; } });
  customCache.blocked(collider, eye, 'ship-2', target);
  assert.equal(seenArgs, 3);
});

test('world.js passes navalSightFilter() to glassSight and shipSight while keeping createSightCache() pins intact', () => {
  const w = rd('src/scenes/world.js');
  assert.match(w, /const navalSightFilter = \(\) => \{/);
  assert.match(w, /sightBlocked: \(id, point\) => glassSight\.blocked\([\s\S]*?navalSightFilter\(\)\)/);
  assert.match(w, /if \(shipSight\.blocked\(player\.collider, eye, t\.id, t\.point, navalSightFilter\(\)\)\) continue;/);
});

test('Stage 3 refit economy & materials: Pitch accepts Oil/Amber/Stores, Iron accepts Exchange & plain gear, no double-counting Carpenter Stores', () => {
  const oil = { group: 'UselessItems2', templateIndex: 252, stackCount: 2 };
  const amber = { group: 'MetalIngredients', templateIndex: 7, stackCount: 2 };
  const stores = { group: 'UselessItems2', templateIndex: 1330, stackCount: 3 };
  const exchangeIron = { group: 'UselessItems2', templateIndex: 1334, stackCount: 2 };
  const plainIronSword = { group: 'Weapons', templateIndex: 120, material: 0, stackCount: 1 };

  const hullI = upgradeCost(2, 'hull', 0);
  assert.deepEqual(hullI, {
    gold: 300,
    mats: [{ kind: 'timber', n: 2 }, { kind: 'pitch', n: 2 }, { kind: 'iron', n: 2 }],
    level: 1,
  });

  // Oil + Exchange Iron + plain Iron sword + Wood Bundles works
  assert.equal(materialsFor([[{ templateIndex: 1604, stackCount: 2 }, oil, exchangeIron]], hullI.mats), true);
  assert.equal(materialsFor([[{ templateIndex: 1604, stackCount: 2 }, amber, { templateIndex: 71, stackCount: 1 }, plainIronSword]], hullI.mats), true);

  // Carpenter's Stores counts as Timber AND Pitch, but 3 stores cannot satisfy 2 Timber + 2 Pitch (4 needed)
  assert.equal(materialsFor([[stores, exchangeIron]], hullI.mats), false);
  const fourStores = { group: 'UselessItems2', templateIndex: 1330, stackCount: 4 };
  const list = [fourStores, exchangeIron];
  assert.equal(materialsFor([list], hullI.mats), true);
  assert.equal(takeAllMaterials([list], hullI.mats), true);
  assert.equal(list.length, 0);

  // Rebalanced Carrack Hull III / Daedric Guns XII
  assert.equal(upgradeCost(4, 'hull', 2).gold, 2560);
  assert.equal(upgradeCost(4, 'guns', 11).gold, 51200);
  assert.ok(MATERIALS.pitch.hint.includes('Oil') && MATERIALS.pitch.hint.includes('Amber'));
});

test('shipyardWindow.js refitsPage shows current stock and missing material hints', () => {
  const src = rd('src/ui/shipyardWindow.js');
  assert.match(src, /You hold /);
  assert.match(src, /naval\.refit\.whereToFind/);
});

test('playtest fixes: helm suppresses RMB block, StartSailing cancels disembark, post-duel resets console/aim, sea shipyard & tall beacon wired', () => {
  const world = rd('src/scenes/world.js');
  assert.match(world, /blockHeld: \(\) => !csaRuntime\?\.isSailing\?\.\(\) && !naval\?\.aiming && blockActionHeld\(keys\)/);
  assert.match(world, /function navalOpenPlunder\(model\) \{\s+closeDebugConsole\(\);/);
  assert.match(world, /addEventListener\('blur', \(\) => \{ naval\?\.cancelAim\?\.\(\); \}\);/);
  assert.match(world, /if \(sub === 'shipyard' \|\| sub === 'yard'\)/);
  assert.match(world, /titleDeed\(deed, \{ port: \{ name: 'Daggerfall' \} \}\);/);
  assert.match(rd('src/systems/comeSailAway/comeSailAway.js'), /function StartSailing\(boat\) \{\s+state\.disembarking = null;/);
  assert.match(rd('src/render/navalRender.js'), /if \(siteBeams\.length\)/);
  assert.match(rd('src/render/navalRender.js'), /flatAcross\(b\.pos, eye, 2\.0\)/);
});
