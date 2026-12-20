import test from 'node:test';
import assert from 'node:assert/strict';

import {
  OFFLINE_WEEKS_PER_SEASON,
  offlineSeasonOfWeek,
  offlineWeekInSeason,
  createChapterRecord,
  npcWeeklyMerit,
  stepRegionChaptersWeek,
} from '../../src/systems/offlineChapterSim.js';
import {
  ensureRegionChapterRecords,
  advanceOfflineChaptersTo,
  forceOfflineChapterTurning,
  setOfflineChapterStrength,
  setOfflineChapterEvent,
  setOfflineChapterShut,
  backOfflineChapterSide,
  createOfflineChapterSheet,
  offlineRegionWritTable,
  recordOfflineWritFill,
  getOfflineChaptersState,
  resetOfflineChaptersState,
  _resetOfflineChaptersForTests,
} from '../../src/systems/offlineChapters.js';
import { setPref } from '../../src/systems/uiPrefs.js';
import { GUILD_FACTION_IDS } from '../../src/systems/guild/guildFactions.js';
import {
  chapterHallFactor,
  chapterHallShelf,
  chapterHallShut,
  chapterRollTitle,
  chapterRollLines,
  crackdownMerit,
  MERIT_WRIT,
} from '../../src/net/npcChapterLaw.js';
import { executeConsoleLine } from '../../src/systems/consoleCommands.js';

test.beforeEach(() => {
  _resetOfflineChaptersForTests();
  setPref('offlineProfessions', true);
  setPref('offlineChapters', true);
  setPref('regionalRiskZones', 'standard');
});

test('calendar helpers compute 4-week seasons and week-in-season cleanly', () => {
  assert.equal(OFFLINE_WEEKS_PER_SEASON, 4);
  assert.equal(offlineSeasonOfWeek(0), 0);
  assert.equal(offlineSeasonOfWeek(3), 0);
  assert.equal(offlineSeasonOfWeek(4), 1);
  assert.equal(offlineWeekInSeason(0), 0);
  assert.equal(offlineWeekInSeason(2), 2);
  assert.equal(offlineWeekInSeason(4), 0);
  const m1 = npcWeeklyMerit(GUILD_FACTION_IDS.FightersGuild, 17, 1);
  const m2 = npcWeeklyMerit(GUILD_FACTION_IDS.FightersGuild, 17, 1);
  assert.equal(m1, m2);
  assert.ok(m1 >= 0 && m1 <= 210);
});

test('weekly Turning moves strength, resolves Succession on 3rd Turning, and rolls Seasons', () => {
  const f = GUILD_FACTION_IDS.FightersGuild;
  const m = GUILD_FACTION_IDS.MagesGuild;
  const regMap = new Map([
    [f, createChapterRecord(f, 17, 0)],
    [m, createChapterRecord(m, 17, 0)],
  ]);
  const fighters = regMap.get(f);
  fighters.event = 'succession';
  fighters.backed = 1;

  // Week 0, 1 -> Succession still open
  stepRegionChaptersWeek(regMap, 0, new Map([[f, 600]]));
  assert.equal(fighters.heir, null);
  assert.ok(fighters.strength > 50, 'strong player Merit raises Strength');
  stepRegionChaptersWeek(regMap, 1, new Map());
  assert.equal(fighters.heir, null);

  // Week 2 (3rd Turning) -> resolves Succession to player's backed candidate
  const r2 = stepRegionChaptersWeek(regMap, 2, new Map());
  assert.equal(fighters.heir, 1);
  assert.ok(r2.events.some((e) => e.kind === 'succession'));

  // Week 3 (Season end) -> soft reset toward 50 and advances to Season 1
  stepRegionChaptersWeek(regMap, 3, new Map());
  assert.equal(fighters.season, 1);
  assert.equal(fighters.heir, null);
  assert.equal(fighters.backed, null);
});

test('Crackdown boosts member writ Merit 1.5x and shuts halls below 30 Strength at Season end', () => {
  const f = GUILD_FACTION_IDS.MagesGuild;
  ensureRegionChapterRecords(17, 0);
  setOfflineChapterEvent(f, 17, 'crackdown', 0);
  setOfflineChapterStrength(f, 17, 20, 0);

  const fill = recordOfflineWritFill({
    gameDay: 1,
    worldMinutes: 0,
    writId: 'm:1:17:40:test',
    faction: f,
    region: 17,
    kind: 'member',
    isMember: true,
  });
  assert.equal(fill.meritEarned, crackdownMerit(MERIT_WRIT)); // 150

  // Roll through Season end (4 weeks)
  const regMap = new Map([[f, createChapterRecord(f, 17, 0)]]);
  const c = regMap.get(f);
  c.event = 'crackdown';
  c.strength = 20;
  stepRegionChaptersWeek(regMap, 3, new Map());
  assert.equal(c.shut, true);
});

test('createOfflineChapterSheet drives hall prices, shelves, shut status, Hall Roll, and hides secret guilds', () => {
  let wm = 0;
  const sheet = createOfflineChapterSheet({ getWorldMinutes: () => wm });
  const mages = GUILD_FACTION_IDS.MagesGuild;
  const thieves = GUILD_FACTION_IDS.ThievesGuild;
  const dark = GUILD_FACTION_IDS.DarkBrotherhood;

  // Hidden guilds always return null on the sheet
  assert.equal(sheet.chapterOf(thieves, 17), null);
  assert.equal(sheet.chapterOf(dark, 17), null);

  setOfflineChapterStrength(mages, 17, 92, wm); // Ascendant (price 0.8, shelf +4)
  const ch = sheet.chapterOf(mages, 17);
  assert.ok(ch);
  assert.equal(chapterHallFactor(ch, 'spells'), 0.8);
  assert.equal(chapterHallShelf(2, ch), 6);
  assert.equal(chapterHallShut(ch), false);

  const title = chapterRollTitle(mages, 17);
  assert.ok(title?.includes('Mages Guild'));
  const lines = chapterRollLines(mages, ch);
  assert.ok(lines.some((l) => l.includes('Ascendant')));

  // Shut halls stop writs and mark chapterHallShut true
  setOfflineChapterShut(mages, 17, true, wm);
  assert.equal(chapterHallShut(sheet.chapterOf(mages, 17)), true);
  const tbl = offlineRegionWritTable(17, 1, { worldMinutes: wm });
  assert.equal(tbl.writs.filter((w) => w.kind === 'hall' && w.faction === mages).length, 0);

  // Live setting toggle off returns null immediately
  setPref('offlineChapters', false);
  assert.equal(sheet.chapterOf(mages, 17), null);
  assert.equal(sheet.stopped, true);
});

test('backOfflineChapterSide validates membership & active Schism/Succession', () => {
  const mages = GUILD_FACTION_IDS.MagesGuild;
  const player = { name: 'Voter', guildMemberships: { mortal: { [mages]: { rank: 1 } } } };
  setOfflineChapterEvent(mages, 17, 'schism', 0);

  const denied = backOfflineChapterSide(mages, 17, 0, 0, { name: 'Stranger', guildMemberships: { mortal: {} } });
  assert.equal(denied.ok, false);
  assert.equal(denied.error, 'not-member');

  const ok = backOfflineChapterSide(mages, 17, 1, 0, player);
  assert.equal(ok.ok, true);
  const tbl = offlineRegionWritTable(17, 1, { playerEntity: player, worldMinutes: 0 });
  assert.equal(tbl.chapters.find((c) => c.faction === mages)?.backed, 1);
});

test('dynamic writ counts scale with band & writs doctrine, and v1 saves migrate cleanly to v2', () => {
  const f = GUILD_FACTION_IDS.FightersGuild;
  setOfflineChapterStrength(f, 17, 10, 0); // Failing -> 1 hall writ
  assert.equal(offlineRegionWritTable(17, 1, { worldMinutes: 0 }).writs.filter((w) => w.kind === 'hall' && w.faction === f).length, 1);

  setOfflineChapterStrength(f, 17, 50, 0); // Steady -> 2 hall writs
  assert.equal(offlineRegionWritTable(17, 1, { worldMinutes: 0 }).writs.filter((w) => w.kind === 'hall' && w.faction === f).length, 2);

  setOfflineChapterStrength(f, 17, 80, 0); // Thriving -> 3 hall writs
  assert.equal(offlineRegionWritTable(17, 1, { worldMinutes: 0 }).writs.filter((w) => w.kind === 'hall' && w.faction === f).length, 3);

  // Migrate v1 save shape
  resetOfflineChaptersState({ version: 1, knownHalls: { 17: [40, 41] }, writFills: {}, merit: {}, seenBoardAt: { 5: 100 } });
  const st = getOfflineChaptersState();
  assert.equal(st.version, 2);
  assert.deepEqual(st.knownHalls['17'], [40, 41]);
  assert.equal(st.lastTurnedWeek, null);
  assert.deepEqual(st.chapters, {});
  assert.deepEqual(st.history, []);

  // First advance initializes lastTurnedWeek; advancing 2 weeks runs 2 Turnings
  assert.equal(advanceOfflineChaptersTo(0).weeksAdvanced, 0);
  const adv = advanceOfflineChaptersTo(14 * 1440);
  assert.equal(adv.weeksAdvanced, 2);
});

test('console command `chapters` handles status, set, event, shut, turn, season, and history', () => {
  const s0 = executeConsoleLine('chapters status 17');
  assert.match(String(s0), /Offline Chapters \[ACTIVE\]/);
  const sSet = executeConsoleLine('chapters set 40 85 17');
  assert.match(String(sSet), /Strength 85 \(Thriving\)/);
  const sEv = executeConsoleLine('chapters event 40 schism 17');
  assert.match(String(sEv), /event to schism/);
  const sShut = executeConsoleLine('chapters shut 40 on 17');
  assert.match(String(sShut), /shut=YES/);
  const sTurn = executeConsoleLine('chapters turn 2');
  assert.match(String(sTurn), /Advanced 2 turning/);
  const sSeason = executeConsoleLine('chapters season 17');
  assert.match(String(sSeason), /Rolled over/);
  const sHist = executeConsoleLine('chapters history 5');
  assert.ok(String(sHist).length > 0);
  // Keep clean state after test
  forceOfflineChapterTurning(0);
});
