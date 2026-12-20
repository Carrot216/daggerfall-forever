import test from 'node:test';
import assert from 'node:assert/strict';

import {
  offlineRealmCharId,
  offlineRiskMultiplier,
  discoverRegionChapters,
  offlineRegionWritTable,
  recordOfflineWritFill,
  createOfflineNoticeBook,
  getOfflineMeritRow,
  resetOfflineChaptersState,
  getOfflineChaptersState,
  _resetOfflineChaptersForTests,
} from '../../src/systems/offlineChapters.js';
import { setPref } from '../../src/systems/uiPrefs.js';
import { GUILD_FACTION_IDS } from '../../src/systems/guild/guildFactions.js';
import { MERIT_CAP_WEEK, memberWrit } from '../../src/net/npcChapterLaw.js';
import {
  CRAFT_WRIT_ID_RE,
  craftWritId,
  skyrimPotionWritId,
  craftGoodsHeld,
  craftGoodsPick,
  craftPayText,
  craftFilledText,
} from '../../src/net/craftWritLaw.js';
import { createLocalProfDoor } from '../../src/systems/professions/localProfDoor.js';
import { createCraftWritHost } from '../../src/scenes/craftWritHost.js';
import { potionRecipeKey } from '../../src/systems/potionRecipes.js';

const HEALING_KEY = potionRecipeKey([16, 42, 62, 65]);

test.beforeEach(() => {
  _resetOfflineChaptersForTests();
  setPref('offlineProfessions', true);
  setPref('offlineChapters', true);
  setPref('regionalRiskZones', 'standard');
});

test('offlineRealmCharId matches /^r[0-9a-f]{20}$/ and satisfies CRAFT_WRIT_ID_RE + memberWrit', () => {
  const idA = offlineRealmCharId({ name: 'Hero', characterId: 'hero-1' });
  const idB = offlineRealmCharId({ name: 'Other', characterId: 'hero-2' });
  assert.match(idA, /^r[0-9a-f]{20}$/);
  assert.match(idB, /^r[0-9a-f]{20}$/);
  assert.notEqual(idA, idB);
  assert.match(craftWritId(5, idA, 0), CRAFT_WRIT_ID_RE);
  const mw = memberWrit(5, 17, GUILD_FACTION_IDS.FightersGuild, idA, [
    { material: 'metal:iron', tier: 1, value: 10 },
  ]);
  assert.ok(mw, 'memberWrit accepts offlineRealmCharId');
});

test('71-region parity: discoverRegionChapters & offlineRegionWritTable succeed for regions 0..70', () => {
  const player = { name: 'ParityHero', guildMemberships: { mortal: { [GUILD_FACTION_IDS.MagesGuild]: { rank: 2 } } } };
  for (let r = 0; r <= 70; r++) {
    const ch = discoverRegionChapters(r);
    assert.ok(ch.length >= 2, `region ${r} should have chapters`);
    const table = offlineRegionWritTable(r, 3, { playerEntity: player, worldMinutes: 2 * 1440 + 600 });
    assert.equal(table.region, r);
    assert.ok(table.writs.length >= 5, `region ${r} should have writs`);
    assert.ok(table.chapters.length === ch.length, `region ${r} chapter cards match`);
    assert.equal(table.crafts.writs.length, 3, `region ${r} has 3 crafting writs`);
  }
});

test('regional risk zones multiplier scales gold pay and resets to 1.0 when off', () => {
  setPref('regionalRiskZones', 'standard');
  assert.equal(offlineRiskMultiplier(17), 1.0); // Daggerfall (heartland)
  assert.equal(offlineRiskMultiplier(2), 1.15); // Glenpoint Foothills (frontier)
  assert.equal(offlineRiskMultiplier(0), 1.3); // Alik'r Desert (wilds)
  assert.equal(offlineRiskMultiplier(65), 1.5); // Morrowind (perilous)

  const perilousTable = offlineRegionWritTable(65, 10, { playerEntity: { name: 'RiskTester' } });
  setPref('regionalRiskZones', 'off');
  assert.equal(offlineRiskMultiplier(65), 1.0);
  const offTable = offlineRegionWritTable(65, 10, { playerEntity: { name: 'RiskTester' } });
  assert.ok(perilousTable.writs[0].pay > offTable.writs[0].pay);
});

test('Merit credits up to 600/week in one chapter per guild with no real-time tenure wait', () => {
  const f = GUILD_FACTION_IDS.FightersGuild;
  const r1 = recordOfflineWritFill({ gameDay: 1, worldMinutes: 0, writId: 'h:1:17:41:0', faction: f, region: 17, kind: 'hall', isMember: true });
  assert.equal(r1.meritEarned, 100);
  assert.equal(getOfflineMeritRow(f, 17, 0).merit, 100);
  assert.equal(getOfflineMeritRow(f, 17, 0).from, null);

  // Another region's chapter in the same game week earns 0 Merit and marks elsewhere: true
  const rOther = recordOfflineWritFill({ gameDay: 2, worldMinutes: 1440, writId: 'h:2:18:41:0', faction: f, region: 18, kind: 'hall', isMember: true });
  assert.equal(rOther.meritEarned, 0);
  assert.equal(getOfflineMeritRow(f, 18, 0).elsewhere, true);

  // Cap at MERIT_CAP_WEEK (600)
  for (let i = 0; i < 6; i++) {
    recordOfflineWritFill({ gameDay: 2, worldMinutes: 1440, writId: `h:2:17:41:${i + 1}`, faction: f, region: 17, kind: 'hall', isMember: true });
  }
  assert.equal(getOfflineMeritRow(f, 17, 0).merit, MERIT_CAP_WEEK);

  // Next game week resets lock & allows another region
  const nextWeek = recordOfflineWritFill({ gameDay: 8, worldMinutes: 7 * 1440, writId: 'h:8:18:41:0', faction: f, region: 18, kind: 'hall', isMember: true });
  assert.equal(nextWeek.meritEarned, 100);
  assert.equal(getOfflineMeritRow(f, 18, 1).elsewhere, false);
});

test('localProfDoor delivers Court writ, deducts stores, enforces daily cap & rejects duplicates', async () => {
  const player = { name: 'WritHero', guildMemberships: { mortal: {} } };
  let rec = { tracks: {}, stores: {}, carried: {}, made: { crafts: [], works: [], brews: [] }, brewCounts: {}, harvestedNodes: { day: 0, keys: [] }, hunt: { hides: 0, high: 0 }, hauls: 0 };
  const door = createLocalProfDoor(player, {
    getRecord: () => rec,
    saveRecord: (r) => { rec = r; },
    nowMinutes: () => 2 * 1440,
  });

  const listed = await door.writs(offlineRealmCharId(player), 17);
  assert.equal(listed.ok, true);
  const w0 = listed.data.writs[0];
  rec.stores[w0.material] = { material: w0.material, own: w0.qty + 5, bought: 0 };

  const res = await door.deliver(offlineRealmCharId(player), w0.id, 'rid-1');
  assert.equal(res.ok, true);
  assert.equal(res.data.offline, true);
  assert.equal(res.data.pay, w0.pay);
  assert.equal(rec.stores[w0.material].own, 5);

  const dup = await door.deliver(offlineRealmCharId(player), w0.id, 'rid-2');
  assert.equal(dup.ok, false);
  assert.equal(dup.error, 'writ-filled');

  // Fill 2 more to hit cap 3
  for (let i = 1; i <= 2; i++) {
    const w = listed.data.writs[i];
    rec.stores[w.material] = { material: w.material, own: (rec.stores[w.material]?.own ?? 0) + w.qty, bought: 0 };
    const r = await door.deliver(offlineRealmCharId(player), w.id, `rid-cap-${i}`);
    assert.equal(r.ok, true);
  }
  const w3 = listed.data.writs[3];
  rec.stores[w3.material] = { material: w3.material, own: (rec.stores[w3.material]?.own ?? 0) + w3.qty, bought: 0 };
  const over = await door.deliver(offlineRealmCharId(player), w3.id, 'rid-over');
  assert.equal(over.ok, false);
  assert.equal(over.error, 'writ-cap');
});

test('Skyrim Alchemy mapping & craftWritHost offline delivery with rollback on failure', async () => {
  assert.equal(skyrimPotionWritId({ kind: 'potion', effects: [{ id: 'restore_health', mag: 20, dur: 0 }] }), 'healing');
  assert.equal(skyrimPotionWritId({ kind: 'poison', effects: [{ id: 'restore_health', mag: 20, dur: 0 }] }), null);
  assert.equal(skyrimPotionWritId({ kind: 'potion', effects: [{ id: 'nonexistent', mag: 1, dur: 0 }] }), null);

  const classicBottle = { group: 'UselessItems1', templateIndex: 83, potionRecipeKey: HEALING_KEY, stackCount: 1 };
  const skyrimBottle = { group: 'UselessItems1', templateIndex: 83, potionRecipeKey: 0, stackCount: 2, alch: { kind: 'potion', effects: [{ id: 'restore_health', mag: 30, dur: 0 }] } };
  const writ = { id: 'k:1:r00000000000000000000:0', product: 'potion:healing', kind: 'potion', qty: 2, brewed: 2 };

  // Online default rejects Skyrim custom bottles
  assert.equal(craftGoodsHeld([classicBottle, skyrimBottle], writ), 1);
  // Offline flag accepts both (and picks classic first, then Skyrim)
  assert.equal(craftGoodsHeld([classicBottle, skyrimBottle], writ, { allowSkyrimMix: true }), 3);
  const pick = craftGoodsPick([skyrimBottle, classicBottle], writ, null, { allowSkyrimMix: true });
  assert.deepEqual(pick, [{ at: 1, n: 1 }, { at: 0, n: 1 }]);

  // Rollback test on failed offline delivery
  const player = { items: [classicBottle, skyrimBottle] };
  let savedCalled = false;
  const host = createCraftWritHost({
    player: () => player,
    session: () => null,
    checkpoint: () => {},
    saved: () => { savedCalled = true; },
    book: () => ({ craftDeliver: async () => ({ ok: false, error: 'craft-writ-brews' }) }),
    offline: () => true,
  });
  const fail = await host.deliver(writ);
  assert.equal(fail.ok, false);
  assert.equal(savedCalled, false);
  assert.equal(player.items.length, 2);
  assert.equal(player.items[1].stackCount, 2);

  // Success test
  const okHost = createCraftWritHost({
    player: () => player,
    session: () => null,
    checkpoint: () => {},
    saved: () => { savedCalled = true; },
    book: () => ({ craftDeliver: async () => ({ ok: true, data: { pay: 80, xp: 160, renown: { credited: 20 } } }) }),
    offline: () => true,
  });
  const ok = await okHost.deliver(writ);
  assert.equal(ok.ok, true);
  assert.equal(savedCalled, true);

  // Pay/filled text offline uses gold, online stays silver
  assert.match(craftPayText({ pay: 50, xp: 100, renown: 10, faction: 40, track: 'provisioning' }), /silver/);
  assert.match(craftPayText({ pay: 50, xp: 100, renown: 10, faction: 40, track: 'provisioning' }, { offline: true }), /gold/);
  assert.match(craftFilledText({ faction: 40, track: 'provisioning' }, { pay: 50, xp: 100, renown: { credited: 10 } }, { offline: true }), /gold/);
});

test('resetOfflineChaptersState wipes caches & createOfflineNoticeBook implements noticeWindow contract', async () => {
  discoverRegionChapters(17);
  recordOfflineWritFill({ gameDay: 1, writId: 'c:1:17:0', region: 17 });
  const nb = createOfflineNoticeBook();
  assert.equal(nb.open, true);
  assert.equal(nb.seenAt(123), 0);
  nb.markSeen(123);
  assert.ok(nb.seenAt(123) > 0);
  const read = await nb.read(123);
  assert.deepEqual(read.board, { mapId: 123, notes: [], count: 0 });
  assert.equal(nb.unseen(123), 0);
  assert.ok(nb.draft(123));
  assert.ok(nb.noticeDraft());

  resetOfflineChaptersState(null);
  const st = getOfflineChaptersState();
  assert.deepEqual(st.knownHalls, {});
  assert.deepEqual(st.writFills, {});
  assert.deepEqual(st.merit, {});
  assert.deepEqual(st.seenBoardAt, {});
});
