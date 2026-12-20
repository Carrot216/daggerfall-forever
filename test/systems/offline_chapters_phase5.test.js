import test from 'node:test';
import assert from 'node:assert/strict';

import {
  OFFLINE_SUPPLIER_STOCK,
  OFFLINE_SUPPLIER_GOLD_PER_MARK,
  OFFLINE_COMMISSIONS_PER_DAY,
  offlineSupplierUnitGold,
  buyOfflineSupplierStock,
  offlineRegionCommissions,
  findCommissionPackPieces,
  deliverOfflineCommission,
  getOfflineMyChaptersOverview,
  setOfflineChapterHeraldry,
  setOfflineChapterSeat,
  setOfflineChapterPatron,
  setOfflineChapterStrength,
  resetOfflineChaptersState,
  ensureRegionChapterRecords,
  createOfflineNoticeBook,
  playerGuildFactions,
  discoverRegionChapters,
  witnessOfflineRegionHalls,
  setOfflineChapterMerit,
  advanceOfflineChaptersTo,
  buyOfflineSupplierStockSync,
  getOfflineChaptersState,
} from '../../src/systems/offlineChapters.js';
import { creditOfflineStore, createNewRecord, _resetOfflineProfessionsForTests } from '../../src/systems/offlineProfessions.js';
import { executeConsoleLine } from '../../src/systems/consoleCommands.js';
import { GUILDS } from '../../src/systems/guild/guilds.js';
import { createLocalProfDoor } from '../../src/systems/professions/localProfDoor.js';
import { GUILD_FACTION_IDS } from '../../src/systems/guild/guildFactions.js';
import { setPref } from '../../src/systems/uiPrefs.js';
import { addGold, totalGoldAmount } from '../../src/systems/court.js';

function makePlayer(gold = 10000, guilds = [GUILD_FACTION_IDS.FightersGuild]) {
  const player = {
    name: 'Tester',
    characterId: 'phase5-hero-01',
    items: [],
    guildMembership: guilds.map((factionId) => ({ factionId, rank: 2 })),
  };
  if (gold > 0) addGold(player, gold);
  return player;
}

test('Phase 5: Offline Suppliers pricing, purchase, gold deduction, refund on failure, and localProfDoor.stock', async () => {
  resetOfflineChaptersState();
  _resetOfflineProfessionsForTests();
  setPref('offlineChapters', true);
  setPref('offlineProfessions', true);

  assert.ok(OFFLINE_SUPPLIER_STOCK.length >= 18, 'Expected Weavers + Apothecaries stock');
  const first = OFFLINE_SUPPLIER_STOCK[0];
  const unit = offlineSupplierUnitGold(first.key);
  assert.equal(unit, first.marks * OFFLINE_SUPPLIER_GOLD_PER_MARK);
  assert.equal(offlineSupplierUnitGold('nonexistent:item'), null);

  const player = makePlayer(unit * 5);
  let rec = createNewRecord();
  const door = createLocalProfDoor(player, {
    getRecord: () => rec,
    saveRecord: (r) => { rec = r; },
    nowMinutes: () => 0,
  });

  // Invalid key and qty
  const badKey = await buyOfflineSupplierStock('no:such', 1, player, (k, n) => door.stock('c', k, n, 'r1'));
  assert.equal(badKey.ok, false);
  assert.equal(badKey.error, 'no-stock');
  const badQty = await buyOfflineSupplierStock(first.key, 0, player, (k, n) => door.stock('c', k, n, 'r1'));
  assert.equal(badQty.ok, false);
  assert.equal(badQty.error, 'bad-qty');

  // Buy 3 units
  const ok = await buyOfflineSupplierStock(first.key, 3, player, (k, n) => door.stock('c', k, n, 'r1'));
  assert.equal(ok.ok, true);
  assert.equal(ok.qty, 3);
  assert.equal(ok.cost, unit * 3);
  assert.equal(ok.store.bought, 3);
  assert.equal(totalGoldAmount(player), unit * 2);

  // Insufficient gold refused
  const poor = await buyOfflineSupplierStock(first.key, 5, player, (k, n) => door.stock('c', k, n, 'r2'));
  assert.equal(poor.ok, false);
  assert.equal(poor.error, 'no-gold');
  assert.equal(totalGoldAmount(player), unit * 2);

  // Failure in creditStoreFn refunds gold
  const refund = await buyOfflineSupplierStock(first.key, 2, player, () => ({ ok: false, error: 'disk-full' }));
  assert.equal(refund.ok, false);
  assert.equal(refund.error, 'disk-full');
  assert.equal(totalGoldAmount(player), unit * 2);
});

test('Phase 5: Offline NPC Commissions generation, 71-region parity, pack match, and delivery', () => {
  resetOfflineChaptersState();
  setPref('offlineChapters', true);
  setPref('offlineProfessions', true);
  setPref('regionalRiskZones', 'on');

  const player = makePlayer(100, [GUILD_FACTION_IDS.FightersGuild]);
  // Check Iliac Bay (17) and outer Tamriel (65)
  const bay = offlineRegionCommissions(17, 10, { playerEntity: player, worldMinutes: 9 * 1440 });
  const outer = offlineRegionCommissions(65, 10, { playerEntity: player, worldMinutes: 9 * 1440 });
  assert.equal(bay.commissions.length, OFFLINE_COMMISSIONS_PER_DAY);
  assert.equal(outer.commissions.length, OFFLINE_COMMISSIONS_PER_DAY);
  assert.equal(bay.today.max, OFFLINE_COMMISSIONS_PER_DAY);

  // Deterministic across calls
  const bay2 = offlineRegionCommissions(17, 10, { playerEntity: player, worldMinutes: 9 * 1440 });
  assert.deepEqual(bay.commissions.map((c) => c.recipeId), bay2.commissions.map((c) => c.recipeId));

  const target = bay.commissions[0];
  // Missing piece refused
  const miss = deliverOfflineCommission(target.id, null, { region: 17, worldMinutes: 9 * 1440, playerEntity: player });
  assert.equal(miss.ok, false);
  assert.equal(miss.error, 'no-piece');

  // Equipped piece is ignored
  player.items.push({ recipe: target.recipeId, provenance: '0123456789abcdef', equipSlot: 0 });
  assert.equal(findCommissionPackPieces(target, player).length, 0);

  // Unequipped crafted piece matches
  player.items.push({ recipe: target.recipeId, provenance: 'fedcba9876543210' });
  assert.equal(findCommissionPackPieces(target, player).length, 1);

  let gainedXp = 0;
  let gainedRenown = 0;
  const goldBefore = totalGoldAmount(player);
  const done = deliverOfflineCommission(target.id, 'fedcba9876543210', {
    region: 17,
    worldMinutes: 9 * 1440,
    playerEntity: player,
    grantTrackXp: (_prof, xp) => { gainedXp += xp; },
    onRenown: (r) => { gainedRenown += r; },
  });
  assert.equal(done.ok, true);
  assert.equal(done.gold, target.gold);
  assert.equal(gainedXp, target.xp);
  assert.equal(gainedRenown, target.renown);
  assert.equal(totalGoldAmount(player), goldBefore + target.gold);
  assert.equal(findCommissionPackPieces(target, player).length, 0);

  // Duplicate delivery rejected
  player.items.push({ recipe: target.recipeId, provenance: 'aaaaaaaaaaaaaaaa' });
  const dup = deliverOfflineCommission(target.id, 'aaaaaaaaaaaaaaaa', {
    region: 17,
    worldMinutes: 9 * 1440,
    playerEntity: player,
  });
  assert.equal(dup.ok, false);
  assert.equal(dup.error, 'commission-filled');
});

test('Phase 5: My Chapters overview sorting and Heraldry validation', () => {
  resetOfflineChaptersState();
  setPref('offlineChapters', true);
  setPref('offlineProfessions', true);

  const player = makePlayer(5000, [GUILD_FACTION_IDS.FightersGuild]);
  ensureRegionChapterRecords(17, 0);
  ensureRegionChapterRecords(65, 0);
  setOfflineChapterSeat(GUILD_FACTION_IDS.FightersGuild, 17, 'master', 0);
  setOfflineChapterStrength(GUILD_FACTION_IDS.FightersGuild, 17, 92, 0);
  setOfflineChapterPatron(GUILD_FACTION_IDS.MagesGuild, 65, true, 0);

  const ov = getOfflineMyChaptersOverview(0, player, Array.from({ length: 71 }, (_, i) => `Reg${i}`));
  assert.ok(ov.totalChapters >= 2);
  assert.equal(ov.seatedCount, 1);
  assert.equal(ov.patronCount, 1);
  assert.equal(ov.rows[0].faction, GUILD_FACTION_IDS.FightersGuild);
  assert.equal(ov.rows[0].region, 17);
  assert.equal(ov.rows[0].isHighMaster, true);
  assert.equal(ov.rows[0].weeklyStipendGold, 750);
  assert.equal(ov.rows[1].patron, true);
  assert.equal(ov.rows[1].region, 65);

  // Heraldry validation
  assert.equal(setOfflineChapterHeraldry('ash', 'gold', 'lion').ok, false);
  assert.equal(setOfflineChapterHeraldry('azure', 'azure', 'lion').ok, false);
  const h = setOfflineChapterHeraldry('crimson', 'gold', 'crown');
  assert.equal(h.ok, true);
  assert.deepEqual(h.heraldry, { field: 'crimson', border: 'gold', device: 'crown' });
});

test('Bug-Fix Pass regressions: noticeBook contract, DFU guildMemberships, auto seats/stipend, temple/hall witness, sync console buy/merit', () => {
  resetOfflineChaptersState();
  _resetOfflineProfessionsForTests();
  setPref('offlineChapters', true);
  setPref('offlineProfessions', true);

  // Bug #1: createOfflineNoticeBook live open getter, heartbeatPart, modRemoveAnywhere
  const nb = createOfflineNoticeBook();
  assert.equal(nb.open, true);
  const hb = nb.heartbeatPart();
  assert.equal(hb.due(), false);
  assert.equal(hb.soon(), false);
  assert.equal(hb.body(), undefined);
  assert.equal(typeof hb.take, 'function');
  assert.equal(typeof nb.modRemoveAnywhere, 'function');
  setPref('offlineChapters', false);
  assert.equal(nb.open, false);
  setPref('offlineChapters', true);

  // Bug #2: real DFU GuildGroups-keyed guildMemberships
  const dfuPlayer = {
    name: 'Agent',
    characterId: 'dfu-real-01',
    items: [],
    guildMemberships: {
      mortal: {
        [GUILDS.FightersGuild.guildGroup]: { guild: 'FightersGuild', rank: 3 },
        [GUILDS.MagesGuild.guildGroup]: { guild: 'MagesGuild', rank: 1 },
        4: { guild: 'Temple:Kynareth', rank: 2 },
        9: { guild: 'Order:Dragon', rank: 1 },
      },
      vampire: {},
    },
  };
  addGold(dfuPlayer, 1000);
  const fids = playerGuildFactions(dfuPlayer);
  assert.ok(fids.includes(GUILD_FACTION_IDS.FightersGuild));
  assert.ok(fids.includes(GUILD_FACTION_IDS.MagesGuild));
  assert.ok(fids.includes(35), 'Expected Kynareth (35)');
  assert.ok(fids.includes(368), 'Expected Knights of the Dragon (368)');

  // Bug #4: REGION_TEMPLES[17] = 36 resolves to Kynareth (35), witness adds Knightly Order (368)
  const reg17 = discoverRegionChapters(17);
  assert.ok(reg17.includes(35), 'Daggerfall should discover Temple of Kynareth (35)');
  const witnessed = witnessOfflineRegionHalls(17, [368], 0);
  assert.ok(witnessed.includes(368), 'witnessOfflineRegionHalls should add Order 368');

  // Bug #3: advanceOfflineChaptersTo auto-evaluates seats & stipends without explicit memberFactions
  ensureRegionChapterRecords(17, 0);
  advanceOfflineChaptersTo(0, { playerEntity: dfuPlayer });
  const m = setOfflineChapterMerit(GUILD_FACTION_IDS.FightersGuild, 17, 450, 0);
  assert.equal(m.earned, 450);
  const adv = advanceOfflineChaptersTo(7 * 1440, { playerEntity: dfuPlayer });
  assert.equal(adv.weeksAdvanced, 1);
  assert.ok(adv.stipendGold >= 500, `Expected master stipend >= 500, got ${adv.stipendGold}`);
  const st = getOfflineChaptersState();
  assert.equal(st.chapters[`${GUILD_FACTION_IDS.FightersGuild}|17`].playerSeat, 'master');
  assert.ok(st.pendingStipendGold >= 500);

  // Bug #9: synchronous supplier buy & console commands return strings (not Promises)
  const first = OFFLINE_SUPPLIER_STOCK[0];
  const syncBuy = buyOfflineSupplierStockSync(first.key, 2, dfuPlayer, (k, n) => creditOfflineStore(k, n, 'bought'));
  assert.equal(syncBuy.ok, true);
  assert.equal(syncBuy.store.bought, 2);

  const meritOut = executeConsoleLine('chapters merit 40 250 17');
  assert.equal(typeof meritOut, 'string');
  assert.match(meritOut, /250\/600/);
  const buyOut = executeConsoleLine(`chapters buy ${first.key} 1`);
  assert.equal(typeof buyOut, 'string');
  assert.ok(!buyOut.includes('[object Promise]'));
});
