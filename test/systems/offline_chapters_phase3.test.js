import test from 'node:test';
import assert from 'node:assert/strict';

import {
  OFFLINE_DUTY_KINDS,
  offlineChapterDutyKinds,
  recordOfflineDuty,
  offlineRegionWritTable,
  setOfflineChapterShut,
  getOfflineMeritRow,
  _resetOfflineChaptersForTests,
} from '../../src/systems/offlineChapters.js';
import { setPref } from '../../src/systems/uiPrefs.js';
import { GUILD_FACTION_IDS, DIVINES, ORDERS } from '../../src/systems/guild/guildFactions.js';
import { MERIT_CAP_WEEK, meritOfReceipt, RECEIPT_REP, HALL_WRIT_REP } from '../../src/net/npcChapterLaw.js';
import { canParleyInteract } from '../../src/systems/parley/parleyCore.js';
import { executeConsoleLine } from '../../src/systems/consoleCommands.js';
import { raidingPartiesOn } from '../../src/systems/raidingParties.js';
import { readFileSync } from 'node:fs';

test.beforeEach(() => {
  _resetOfflineChaptersForTests();
  setPref('offlineProfessions', true);
  setPref('offlineChapters', true);
  setPref('regionalRiskZones', 'standard');
});

test('offlineChapterDutyKinds covers all guild archetypes', () => {
  assert.deepEqual(OFFLINE_DUTY_KINDS, ['raid', 'starfall', 'bounty', 'quest']);
  assert.deepEqual(offlineChapterDutyKinds(GUILD_FACTION_IDS.FightersGuild), ['raid', 'bounty', 'quest']);
  assert.deepEqual(offlineChapterDutyKinds(GUILD_FACTION_IDS.MagesGuild), ['starfall', 'quest']);
  assert.deepEqual(offlineChapterDutyKinds(GUILD_FACTION_IDS.ThievesGuild), ['bounty', 'quest']);
  assert.deepEqual(offlineChapterDutyKinds(GUILD_FACTION_IDS.DarkBrotherhood), ['raid', 'bounty', 'quest']);
  assert.deepEqual(offlineChapterDutyKinds(DIVINES.Stendarr), ['starfall', 'quest']);
  assert.deepEqual(offlineChapterDutyKinds(ORDERS.Dragon), ['raid', 'starfall', 'quest']);
});

test('recordOfflineDuty credits shared Merit, first-today bonus, deduplicates, and skips shut chapters', () => {
  const f = GUILD_FACTION_IDS.FightersGuild;
  const db = GUILD_FACTION_IDS.DarkBrotherhood;
  const player = {
    name: 'DutyHero',
    guildMemberships: { mortal: { [f]: { rank: 2 }, [db]: { rank: 1 } } },
  };

  // Both Fighters & DB ask for 'raid' -> shared base meritOfReceipt(2) = 25, +25 first today = 50 each
  const r1 = recordOfflineDuty({ kind: 'raid', id: 'raid-1', region: 17, worldMinutes: 0, playerEntity: player });
  assert.equal(r1.ok, true);
  assert.equal(r1.firstToday, true);
  assert.equal(r1.credited.length, 2);
  const expectedFirstMerit = meritOfReceipt(2) + 25;
  assert.equal(r1.credited.find((c) => c.faction === f)?.merit, expectedFirstMerit);
  assert.equal(r1.credited.find((c) => c.faction === f)?.rep, RECEIPT_REP + HALL_WRIT_REP);
  assert.ok(r1.summaryLine.includes('Fighters Guild'));

  // Duplicate same-day ID rejected
  const dup = recordOfflineDuty({ kind: 'raid', id: 'raid-1', region: 17, worldMinutes: 0, playerEntity: player });
  assert.equal(dup.ok, false);
  assert.equal(dup.duplicate, true);

  // Second distinct raid today: no first-today bonus
  const r2 = recordOfflineDuty({ kind: 'raid', id: 'raid-2', region: 17, worldMinutes: 0, playerEntity: player });
  assert.equal(r2.ok, true);
  assert.equal(r2.firstToday, false);
  assert.equal(r2.credited.find((c) => c.faction === f)?.merit, meritOfReceipt(2));
  assert.equal(r2.credited.find((c) => c.faction === f)?.rep, RECEIPT_REP);

  // Shut chapter is skipped entirely
  setOfflineChapterShut(f, 17, true, 0);
  const r3 = recordOfflineDuty({ kind: 'bounty', id: 'bounty-1', region: 17, worldMinutes: 0, playerEntity: player });
  assert.equal(r3.ok, true);
  assert.equal(r3.credited.find((c) => c.faction === f), undefined);
  assert.ok(getOfflineMeritRow(db, 17, 0).merit <= MERIT_CAP_WEEK);

  // Board table includes offlineDuties with member & done flags
  const tbl = offlineRegionWritTable(17, 1, { playerEntity: player, worldMinutes: 0 });
  assert.ok(tbl.offlineDuties.some((d) => d.faction === f && d.kind === 'raid' && d.member && d.done));
});

test('Parley excludes active Raiding Party attackers (foe.raidKey != null)', () => {
  const normalBandit = {
    dead: false,
    entity: { mobileType: 128, level: 3 },
    ai: { isHostile: true },
  };
  const raider = {
    dead: false,
    raidKey: '10,20:100',
    entity: { mobileType: 128, level: 3 },
    ai: { isHostile: true },
  };
  assert.equal(canParleyInteract(raider), false);
  assert.equal(typeof canParleyInteract(normalBandit), 'boolean');
});

test('offline Raiding Parties wiring, bidirectional LT isolation, and chapters duty console command', () => {
  const raidHostSrc = readFileSync('src/scenes/raidHost.js', 'utf8');
  assert.match(raidHostSrc, /FORK_FLAGS\.ENABLE_DFO_RAIDING_PARTIES/);
  assert.match(raidHostSrc, /onRaidCleanse:/);
  assert.match(raidHostSrc, /isTownBusyByLiving:/);

  const raidSysSrc = readFileSync('src/systems/raidingParties.js', 'utf8');
  assert.match(raidSysSrc, /host\(\)\.onRaidCleanse\?\.\(raid, held\);/);
  assert.match(raidSysSrc, /h\.isTownBusyByLiving\?\.\(raid\.px, raid\.py\) === true/);

  const ltSrc = readFileSync('src/systems/living/livingWorldSpawner.js', 'utf8');
  assert.match(ltSrc, /deps\.isTownRaided\(\)/);
  assert.match(ltSrc, /hasActiveTownSiteAt\(px, py\)/);

  const out = executeConsoleLine('chapters duty starfall 17');
  assert.match(String(out), /Recorded duty 'starfall'|Chapter duty/);

  // raidingPartiesOn stays boolean and never throws
  assert.equal(typeof raidingPartiesOn(), 'boolean');
});
