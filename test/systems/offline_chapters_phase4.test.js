import test from 'node:test';
import assert from 'node:assert/strict';

import {
  offlineSeatStipendGold,
  createChapterRecord,
  stepRegionChaptersWeek,
} from '../../src/systems/offlineChapterSim.js';
import {
  OFFLINE_PATRON_GUILD_ID,
  OFFLINE_PATRON_TAG,
  OFFLINE_PATRON_COST_GOLD,
  setOfflineChapterSeat,
  setOfflineChapterFocus,
  setOfflineChapterStrength,
  sponsorOfflineChapterPatron,
  setOfflineChapterHeraldry,
  getOfflineChapterHeraldry,
  offlineSeatRankHere,
  claimOfflineChapterStipend,
  createOfflineChapterSheet,
  offlineHallOfRecordsData,
  offlineRegionWritTable,
  recordOfflineWritFill,
  advanceOfflineChaptersTo,
  _resetOfflineChaptersForTests,
} from '../../src/systems/offlineChapters.js';
import { setPref } from '../../src/systems/uiPrefs.js';
import { GUILD_FACTION_IDS } from '../../src/systems/guild/guildFactions.js';
import { GUILD_ID_RE, GUILD_TAG_RE } from '../../src/net/guild/guildLaw.js';
import { chapterHallFactor, chapterFocusesOf } from '../../src/net/npcChapterLaw.js';
import { hallOfRecordsTokens } from '../../src/ui/hallOfRecords.js';
import { executeConsoleLine } from '../../src/systems/consoleCommands.js';
import { addGold, totalGoldAmount } from '../../src/systems/court.js';

test.beforeEach(() => {
  _resetOfflineChaptersForTests();
  setPref('offlineProfessions', true);
  setPref('offlineChapters', true);
  setPref('regionalRiskZones', 'standard');
});

test('council seat progression, High Master stipend math, and stipend claim', () => {
  assert.equal(offlineSeatStipendGold(null, 50), 0);
  assert.equal(offlineSeatStipendGold('officer', 50), 250);
  assert.equal(offlineSeatStipendGold('master', 50), 500);
  assert.equal(offlineSeatStipendGold('master', 75), 625);
  assert.equal(offlineSeatStipendGold('master', 95), 750);

  const f = GUILD_FACTION_IDS.FightersGuild;
  const regMap = new Map([[f, createChapterRecord(f, 17, 0)]]);
  const r1 = stepRegionChaptersWeek(regMap, 0, new Map([[f, 450]]), new Set([f]));
  assert.equal(regMap.get(f).playerSeat, 'master');
  assert.ok(r1.stipendGold >= 500);
  assert.ok(r1.events.some((e) => e.kind === 'seat'));

  // Low merit drops seat
  stepRegionChaptersWeek(regMap, 1, new Map([[f, 0]]), new Set([f]));
  assert.equal(regMap.get(f).playerSeat, null);

  // Claim via offlineChapters
  const player = { name: 'StipendHero', items: [], goldPieces: 0 };
  setOfflineChapterSeat(f, 17, 'master', 0);
  recordOfflineWritFill({ gameDay: 1, worldMinutes: 0, writId: 'm:1:17:41:s1', faction: f, region: 17, kind: 'member', isMember: true });
  for (let i = 0; i < 4; i++) {
    recordOfflineWritFill({ gameDay: 2, worldMinutes: 1440, writId: `m:2:17:41:s${i}`, faction: f, region: 17, kind: 'member', isMember: true });
  }
  advanceOfflineChaptersTo(0);
  const adv = advanceOfflineChaptersTo(7 * 1440, { memberFactions: [f] });
  assert.ok(adv.stipendGold >= 500);
  const claim = claimOfflineChapterStipend(player);
  assert.equal(claim.gold, adv.stipendGold);
  assert.equal(totalGoldAmount(player), adv.stipendGold);
  assert.equal(claimOfflineChapterStipend(player).gold, 0);
});

test('Master Focus requires master chair, validates family, updates writ table, and resets on Turning', () => {
  const f = GUILD_FACTION_IDS.MagesGuild;
  const fams = chapterFocusesOf(f);
  assert.ok(fams.length > 0);

  const denied = setOfflineChapterFocus(f, 17, fams[0], 0);
  assert.equal(denied.ok, false);
  assert.equal(denied.error, 'not-master');

  setOfflineChapterSeat(f, 17, 'master', 0);
  assert.equal(offlineSeatRankHere(f, 17, 0), 9);

  const ok = setOfflineChapterFocus(f, 17, fams[0], 0);
  assert.equal(ok.ok, true);
  const tbl = offlineRegionWritTable(17, 1, { worldMinutes: 0 });
  assert.equal(tbl.chapters.find((c) => c.faction === f)?.focus, fams[0]);

  const bad = setOfflineChapterFocus(f, 17, 'nonexistent-family', 0);
  assert.equal(bad.ok, false);

  advanceOfflineChaptersTo(0);
  advanceOfflineChaptersTo(7 * 1440);
  const afterTurn = offlineRegionWritTable(17, 8, { worldMinutes: 7 * 1440 });
  assert.equal(afterTurn.chapters.find((c) => c.faction === f)?.focus, null);
});

test('personal Patronage matches GUILD_ID_RE/TAG_RE, deducts gold, applies Thriving discount, and feeds chapterSheet banners', () => {
  assert.match(OFFLINE_PATRON_GUILD_ID, GUILD_ID_RE);
  assert.match(OFFLINE_PATRON_TAG, GUILD_TAG_RE);

  const mages = GUILD_FACTION_IDS.MagesGuild;
  const thieves = GUILD_FACTION_IDS.ThievesGuild;
  const player = { name: 'Alda', items: [], goldPieces: 0 };

  // Hidden guilds refused
  assert.equal(sponsorOfflineChapterPatron(thieves, 17, 0, player, { free: true }).ok, false);

  // Short gold refused
  assert.equal(sponsorOfflineChapterPatron(mages, 17, 0, player).error, 'not-enough-gold');

  // Fund & sponsor
  addGold(player, OFFLINE_PATRON_COST_GOLD + 500);
  const res = sponsorOfflineChapterPatron(mages, 17, 0, player);
  assert.equal(res.ok, true);
  assert.equal(totalGoldAmount(player), 500);

  // Weak chapter still gives Patron Thriving price (0.9)
  setOfflineChapterStrength(mages, 17, 10, 0); // Failing (1.25 normally)
  const sheet = createOfflineChapterSheet({ getWorldMinutes: () => 0, getPlayerName: () => 'Alda' });
  const ch = sheet.chapterOf(mages, 17);
  assert.ok(ch?.patron?.heraldry);
  assert.equal(chapterHallFactor(ch, 'spells', null), 1.25);
  assert.equal(chapterHallFactor(ch, 'spells', OFFLINE_PATRON_GUILD_ID), 0.9);
});

test('setOfflineChapterHeraldry validates rules & Hall of Records renders Chronicle and Roll of Arms', () => {
  assert.equal(setOfflineChapterHeraldry('azure', 'azure', 'dragon').ok, false); // field === border
  assert.equal(setOfflineChapterHeraldry('ash', 'gold', 'dragon').ok, false); // field === ash
  const ok = setOfflineChapterHeraldry('crimson', 'gold', 'raven');
  assert.equal(ok.ok, true);
  assert.deepEqual(getOfflineChapterHeraldry(), { field: 'crimson', border: 'gold', device: 'raven' });

  const mages = GUILD_FACTION_IDS.MagesGuild;
  setOfflineChapterSeat(mages, 17, 'master', 0);
  const data = offlineHallOfRecordsData(17, { name: 'Alda' });
  assert.ok(data.offlineLines.some((l) => l.includes('Alda')));
  assert.ok(data.offlineArms[0].includes('Alda'));

  const tokens = hallOfRecordsTokens({ name: 'Daggerfall', region: 17 }, [], null, null, data);
  assert.ok(tokens.length > 5);
});

test('console commands: chapters seat, focus, patron, heraldry, stipend', () => {
  assert.match(String(executeConsoleLine('chapters seat 40 master 17')), /chair=master/);
  assert.match(String(executeConsoleLine('chapters focus 40 herbs 17')), /focus to 'herbs'/);
  assert.match(String(executeConsoleLine('chapters patron 40 on 17')), /Patron=YES/);
  assert.match(String(executeConsoleLine('chapters heraldry vert argent stag')), /field=vert, border=argent, device=stag/);
  assert.match(String(executeConsoleLine('chapters stipend')), /stipend|waiting/);
});
