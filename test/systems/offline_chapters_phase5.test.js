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
  _resetOfflineChaptersForTests,
  syncOfflineChaptersChar,
  getOfflineChapterHeraldry,
  OFFLINE_CHAPTERS_STORAGE_PREFIX,
  offlineWeeksPerSeason,
  offlineEffectiveWeek,
  LT_SETTLEMENT_DEFENSE_EVENTS,
  isLtSettlementDefenseEvent,
  recordOfflineLtDefenseDuty,
  createOfflineChapterSheet,
  offlineHallOfRecordsData,
  forceOfflineChapterTurning,
} from '../../src/systems/offlineChapters.js';
import { FORK_FLAGS } from '../../src/config/forkFlags.js';
import { layoutBookLines } from '../../src/ui/bookReader.js';
import { CRISIS_EVENTS } from '../../src/systems/living/crisisRegistry.js';
import { SMITH_STOCK } from '../../src/net/professionLaw.js';
import { whereIs } from '../../src/ui/settings/settingsMap.js';
import { FEATURES, checkFeatures } from '../../src/systems/features.js';
import { pieceOf } from '../../src/net/craftWritLaw.js';
import { recipeById } from '../../src/net/recipeLaw.js';
import { createProfBook } from '../../src/net/profBook.js';
import {
  OFFLINE_RAID_DURATION_MINUTES,
  rollOfflineNearbyRaids,
  spawnOfflineRaidNow,
  listActiveOfflineRaids,
} from '../../src/systems/raidingParties.js';
import { restoreModSaveRecords } from '../../src/systems/modSaveData.js';
import { appStorage } from '../../src/systems/appStorage.js';
import { characterIdOf } from '../../src/systems/characterId.js';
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

test('Cold save load regression: restoreModSaveRecords is not overwritten by stale appStorage', () => {
  _resetOfflineChaptersForTests();
  const player = makePlayer(1000, [GUILD_FACTION_IDS.FightersGuild]);
  const charId = characterIdOf(player);
  const olderSave = {
    version: 2,
    heraldry: { field: 'azure', border: 'gold', device: 'dragon' },
    pendingStipendGold: 0,
    merit: {},
  };
  const newerCached = {
    version: 2,
    heraldry: { field: 'crimson', border: 'argent', device: 'skull' },
    pendingStipendGold: 750,
    merit: { [GUILD_FACTION_IDS.FightersGuild]: { week: 1, region: 17, earned: 400 } },
  };
  const store = appStorage();
  const mem = new Map([[`${OFFLINE_CHAPTERS_STORAGE_PREFIX}${charId}`, JSON.stringify(newerCached)]]);
  const prevGet = store?.getItem?.bind(store);
  const prevSet = store?.setItem?.bind(store);
  if (store) {
    store.getItem = (k) => mem.get(k) ?? null;
    store.setItem = (k, v) => { mem.set(k, String(v)); };
  }
  try {
    // Simulate cold boot: restore older save BEFORE syncOfflineChaptersChar runs.
    _resetOfflineChaptersForTests();
    restoreModSaveRecords({ chapters: olderSave });
    syncOfflineChaptersChar(player);

    assert.deepEqual(getOfflineChapterHeraldry(), olderSave.heraldry);
    assert.equal(getOfflineChaptersState().pendingStipendGold, 0);
    assert.deepEqual(getOfflineChaptersState().merit, {});
  } finally {
    if (store) {
      if (prevGet) store.getItem = prevGet;
      if (prevSet) store.setItem = prevSet;
    }
    _resetOfflineChaptersForTests();
  }
});

test('Playtest Round 1: Offline Guilds settings category, season length tiers, and dynamic weeks', () => {
  const chPlace = whereIs('feat:dff-offline-chapters');
  const slPlace = whereIs('feat:dff-chapter-season-length');
  assert.equal(chPlace?.tab?.id, 'dff');
  assert.equal(chPlace?.section?.id, 'offlineGuilds');
  assert.equal(slPlace?.tab?.id, 'dff');
  assert.equal(slPlace?.section?.id, 'offlineGuilds');
  assert.deepEqual(
    checkFeatures(FEATURES.filter((f) => f.id === 'dff-offline-chapters' || f.id === 'dff-chapter-season-length')),
    [],
  );

  setPref('offlineChapterSeasonLength', 'week');
  assert.equal(offlineWeeksPerSeason(), 1);
  setPref('offlineChapterSeasonLength', 'month');
  assert.equal(offlineWeeksPerSeason(), 4);
  setPref('offlineChapterSeasonLength', 'quarter');
  assert.equal(offlineWeeksPerSeason(), 12);
  setPref('offlineChapterSeasonLength', 'year');
  assert.equal(offlineWeeksPerSeason(), 48);
});

test('Playtest Round 1: Any-origin goods, SMITH_STOCK, tracks Map parity, and filtered commission recipes', async () => {
  resetOfflineChaptersState();
  _resetOfflineProfessionsForTests();
  setPref('offlineChapters', true);
  setPref('offlineProfessions', true);

  // SMITH_STOCK included in OFFLINE_SUPPLIER_STOCK
  for (const s of SMITH_STOCK) {
    assert.ok(OFFLINE_SUPPLIER_STOCK.some((x) => x.key === s.key), `Expected smith stock ${s.key}`);
  }

  // offlineAnyGoods: counts gold-origin store items and walls nothing
  const book = createProfBook({
    door: {
      state: async () => ({
        ok: true,
        data: {
          stores: [{ material: 'iron', own: 1, bought: 2, loose: 3, gold: 4 }],
          tracks: [],
        },
      }),
    },
    character: () => 'test-char',
    offlineAnyGoods: true,
  });
  await book.refresh({ force: true });
  assert.equal(book.storesHeld('iron'), 10);
  assert.equal(book.walled('iron'), 0);

  // Non-provenance Repair Kit (templateIndex: 692) matches with allowAnyOrigin
  const kitItem = { templateIndex: 692, currentCondition: 100 };
  assert.equal(pieceOf(kitItem, 'kit:iron', { allowAnyOrigin: true }), true);
  assert.equal(pieceOf(kitItem, 'kit:iron', { allowAnyOrigin: false }), false);

  // tracks Map parity + excluded online-only/spec recipes
  const player = makePlayer(1000, [GUILD_FACTION_IDS.FightersGuild]);
  const tracksMap = new Map([
    ['smithing', { rank: 3, xp: 0 }],
    ['tailoring', { rank: 3, xp: 0 }],
    ['jewelcrafting', { rank: 3, xp: 0 }],
  ]);
  const comm = offlineRegionCommissions(17, 10, { playerEntity: player, worldMinutes: 12 * 1440, tracks: tracksMap });
  assert.equal(comm.commissions.length, OFFLINE_COMMISSIONS_PER_DAY);
  for (const c of comm.commissions) {
    assert.ok(!c.recipeId.endsWith(':warforged'), `Excluded warforged leaked: ${c.recipeId}`);
    assert.ok(!String(c.recipeId).includes(':standard'), `Excluded cloth:standard leaked: ${c.recipeId}`);
  }

  // findCommissionPackPieces matches non-provenance item by templateIndex + material
  const target = comm.commissions[0];
  const rec = recipeById(target.recipeId);
  assert.ok(rec, `Expected recipe for ${target.recipeId}`);
  player.items.push({ templateIndex: rec.templateIndex, nativeMaterialValue: Number.isInteger(rec.material) ? rec.material : 0, currentCondition: 100 });
  assert.equal(findCommissionPackPieces(target, player).length, 1);

  // Vanilla looted jewel (no material/nativeMaterialValue) matches ring:silver:ruby (material 0)
  const jewelPlayer = makePlayer(0, []);
  jewelPlayer.items.push({ templateIndex: 135, currentCondition: 100 });
  assert.equal(findCommissionPackPieces({ recipeId: 'ring:silver:ruby' }, jewelPlayer).length, 1);

  // Weapons enforce exact material (steel dagger matches dagger:steel, iron dagger does not)
  const weapPlayer = makePlayer(0, []);
  weapPlayer.items.push(
    { templateIndex: 113, material: 1, currentCondition: 100 },
    { templateIndex: 113, material: 0, currentCondition: 100 },
  );
  assert.equal(findCommissionPackPieces({ recipeId: 'dagger:steel' }, weapPlayer).length, 1);

  // Protected / temporary items are never taken for commissions
  const guardPlayer = makePlayer(0, []);
  guardPlayer.items.push(
    { templateIndex: 113, material: 1, currentCondition: 100, locked: true },
    { templateIndex: 113, material: 1, currentCondition: 100, questItem: true },
    { templateIndex: 113, material: 1, currentCondition: 100, boundConjured: true },
    { templateIndex: 113, material: 1, currentCondition: 100, timeForItemToDisappear: 60 },
  );
  assert.equal(findCommissionPackPieces({ recipeId: 'dagger:steel' }, guardPlayer).length, 0);
});

test('Playtest Round 1: Offline Raiding Parties proximity, 12h duration, and console commands', () => {
  const day = 10;
  const nowMin = day * 1440 + 600;
  const regions = [
    {
      region: 17,
      towns: [
        { index: -1, name: 'NearTown', px: 105, py: 168 },
        { index: -2, name: 'MidTown', px: 112, py: 170 },
        { index: -3, name: 'FarTown', px: 500, py: 500 },
      ],
    },
  ];
  const rolled = rollOfflineNearbyRaids(day, regions, { x: 104, y: 168 }, { dummy: true }, nowMin);
  assert.ok(rolled.length >= 1);
  for (const r of rolled) {
    assert.equal(Number.isInteger(r.type), true);
    assert.equal(r.endMinute - r.startMinute, OFFLINE_RAID_DURATION_MINUTES);
    assert.notEqual(r.locationName, 'FarTown');
  }

  const spawned = spawnOfflineRaidNow({
    regionIndex: 17,
    locationIndex: -99,
    locationName: 'Testburg',
    px: 104,
    py: 168,
    nowMinutes: nowMin,
    type: 'orcs',
  });
  assert.equal(spawned.endMinute - spawned.startMinute, OFFLINE_RAID_DURATION_MINUTES);
  const active = listActiveOfflineRaids(nowMin);
  assert.ok(active.some((r) => r.locationName === 'Testburg'));

  // Console commands return strings and never throw
  const dutyList = executeConsoleLine('chapters duty');
  assert.equal(typeof dutyList, 'string');
  assert.match(dutyList, /EVT_UNDEAD_HORDE_INVASION/);
  assert.match(dutyList, /16/);
  const dutyDef = executeConsoleLine('chapters duty defend EVT_UNDEAD_HORDE_INVASION 17');
  assert.equal(typeof dutyDef, 'string');
  const giveWrit = executeConsoleLine('chapters give writ 0');
  assert.equal(typeof giveWrit, 'string');
  const giveComm = executeConsoleLine('chapters give comm 0');
  assert.equal(typeof giveComm, 'string');
});

test('Playtest Round 2: FORK_FLAGS disables DFO raids, 16 LT settlement-defense duties, effective week, banners for Master, and book image token', () => {
  resetOfflineChaptersState();
  setPref('offlineChapters', true);
  setPref('offlineProfessions', true);

  assert.equal(FORK_FLAGS.ENABLE_DFO_RAIDING_PARTIES, false);
  assert.equal(LT_SETTLEMENT_DEFENSE_EVENTS.size, 16);
  const crisisIds = new Set(CRISIS_EVENTS.map((e) => e.id));
  for (const id of LT_SETTLEMENT_DEFENSE_EVENTS) {
    assert.ok(crisisIds.has(id), `LT defense event ID missing from CRISIS_EVENTS: ${id}`);
  }
  assert.equal(isLtSettlementDefenseEvent('EVT_UNDEAD_HORDE_INVASION'), true);
  assert.equal(isLtSettlementDefenseEvent('EVT_TAVERN_CHESS_WAGER'), false);

  const player = makePlayer(1000, [GUILD_FACTION_IDS.FightersGuild]);
  ensureRegionChapterRecords(17, 0);
  const strBefore = getOfflineChaptersState().chapters[`${GUILD_FACTION_IDS.FightersGuild}|17`].strength;

  // Refuses attackers / neutral / non-defense event
  assert.equal(recordOfflineLtDefenseDuty({ eventId: 'EVT_WAR_ORSINIUM_RAID', stance: 'attackers', region: 17, worldMinutes: 1440, playerEntity: player }).ok, false);
  assert.equal(recordOfflineLtDefenseDuty({ eventId: 'EVT_WAR_ORSINIUM_RAID', stance: 'neutral', region: 17, worldMinutes: 1440, playerEntity: player }).ok, false);
  assert.equal(recordOfflineLtDefenseDuty({ eventId: 'EVT_TAVERN_CHESS_WAGER', stance: 'defenders', region: 17, worldMinutes: 1440, playerEntity: player }).ok, false);

  // Credits defenders (normal) and peace
  const r1 = recordOfflineLtDefenseDuty({ eventId: 'EVT_WAR_ORSINIUM_RAID', stance: 'defenders', region: 17, worldMinutes: 1440, playerEntity: player, id: 'lt-test-1' });
  assert.equal(r1.ok, true);
  assert.ok(r1.credited[0].merit > 0);
  const mNormal = r1.credited[0].merit;

  // Undead Horde grants 2x Merit (on a fresh day so firstToday matches)
  const r2 = recordOfflineLtDefenseDuty({ eventId: 'EVT_UNDEAD_HORDE_INVASION', stance: 'peace', region: 17, worldMinutes: 2 * 1440, playerEntity: player, id: 'lt-test-horde' });
  assert.equal(r2.ok, true);
  assert.equal(r2.credited[0].merit, mNormal * 2);
  const strAfter = getOfflineChaptersState().chapters[`${GUILD_FACTION_IDS.FightersGuild}|17`].strength;
  assert.ok(strAfter > strBefore, `Expected strength boost (${strAfter} > ${strBefore})`);

  // Effective week stays synced with manual forceOfflineChapterTurning
  const w0 = offlineEffectiveWeek(0);
  forceOfflineChapterTurning(3, 0, { playerEntity: player });
  const ov = getOfflineMyChaptersOverview(0, player);
  assert.equal(ov.week, w0 + 3);

  // Banner heraldry appears for Master seat even when patron === false
  setOfflineChapterPatron(GUILD_FACTION_IDS.FightersGuild, 17, false, 0);
  setOfflineChapterSeat(GUILD_FACTION_IDS.FightersGuild, 17, 'master', 0);
  const sheet = createOfflineChapterSheet({ getWorldMinutes: () => 0, getPlayerEntity: () => player });
  const ch = sheet.chapterOf(GUILD_FACTION_IDS.FightersGuild, 17);
  assert.equal(ch.patron, null);
  assert.ok(ch.bannerHeraldry?.field, 'Expected bannerHeraldry for Master seat');

  // Hall of Records includes offlineHeraldry & layoutBookLines keeps image tokens
  const hor = offlineHallOfRecordsData(17, player);
  assert.ok(hor.offlineHeraldry?.field);
  const dummyImg = { bitmap: { width: 52, height: 156 }, width: 52, height: 156 };
  const lines = layoutBookLines({ pageCount: 1, getPageTokens: () => [{ formatting: 0, image: dummyImg }] });
  assert.equal(lines.length, 1);
  assert.equal(lines[0].image, dummyImg);

  // chapters give craft all mints items without silent null failures
  const craftOut = executeConsoleLine('chapters give craft all');
  assert.equal(typeof craftOut, 'string');
  assert.doesNotMatch(craftOut, /Could not mint/);
});
