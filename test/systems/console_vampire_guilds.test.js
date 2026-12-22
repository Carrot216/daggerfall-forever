// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { getConsoleCommand } from '../../src/systems/consoleCommands.js';
import { playerEntity } from '../../src/characters/playerEntity.js';
import { VAMPIRE_CLANS } from '../../src/systems/infection.js';
import { liveVampirism } from '../../src/systems/vampirism.js';
import { GUILDS, activeMemberships, membershipOf } from '../../src/systems/guild/guilds.js';
import { templeOf, orderOf } from '../../src/systems/guild/guildVariants.js';
import { canAccessService } from '../../src/systems/guild/guildServices.js';
import { createFactionRep, getReputation } from '../../src/systems/faction/factionRep.js';

function snapshotPlayer() {
  return {
    activeEffects: playerEntity.activeEffects ? structuredClone(playerEntity.activeEffects) : undefined,
    racialOverride: playerEntity.racialOverride ? structuredClone(playerEntity.racialOverride) : playerEntity.racialOverride,
    previousVampireClan: playerEntity.previousVampireClan,
    minMetalToHit: playerEntity.minMetalToHit,
    spells: playerEntity.spells ? structuredClone(playerEntity.spells) : undefined,
    guildMemberships: playerEntity.guildMemberships ? structuredClone(playerEntity.guildMemberships) : undefined,
    factionRep: playerEntity.factionRep ? structuredClone(playerEntity.factionRep) : undefined,
  };
}

/** @param {ReturnType<typeof snapshotPlayer>} snap */
function restorePlayer(snap) {
  playerEntity.activeEffects = snap.activeEffects;
  playerEntity.racialOverride = snap.racialOverride;
  playerEntity.previousVampireClan = snap.previousVampireClan;
  playerEntity.minMetalToHit = snap.minMetalToHit;
  playerEntity.spells = snap.spells;
  playerEntity.guildMemberships = snap.guildMemberships;
  playerEntity.factionRep = snap.factionRep;
}

test('vampire command applies default/specific clan, reports status, feeds, cures, and respects overrides', async () => {
  const snap = snapshotPlayer();
  try {
    playerEntity.activeEffects = [];
    playerEntity.racialOverride = null;
    playerEntity.spells = [];

    const vampire = getConsoleCommand('vampire');
    assert.ok(vampire, 'vampire command must be registered');
    assert.ok(getConsoleCommand('vamp'), 'vamp alias must be registered');
    assert.ok(getConsoleCommand('vampirism'), 'vampirism alias must be registered');

    const msgDefault = await vampire.callback([]);
    assert.match(msgDefault, /Lyrezi/);
    assert.equal(liveVampirism(playerEntity)?.clan, VAMPIRE_CLANS.Lyrezi);

    const msgStatus = await vampire.callback(['status']);
    assert.match(msgStatus, /Vampirism: Lyrezi/);
    assert.match(msgStatus, /statMod=/);

    const msgClan = await vampire.callback(['anthotis']);
    assert.match(msgClan, /Anthotis/);
    assert.equal(liveVampirism(playerEntity)?.clan, VAMPIRE_CLANS.Anthotis);

    const msgFeed = await vampire.callback(['feed']);
    assert.match(msgFeed, /fed/i);

    const msgCure = await vampire.callback(['cure']);
    assert.match(msgCure, /cured/i);
    assert.equal(liveVampirism(playerEntity), null);

    // Refuses when another racial override (e.g. lycanthropy) is active
    playerEntity.racialOverride = { kind: 'racialOverride', racial: 'lycanthropy', ended: false };
    const msgBlocked = await vampire.callback(['lyrezi']);
    assert.match(msgBlocked, /another racial override is active/i);
  } finally {
    restorePlayer(snap);
  }
});

test('guild_max / guild_rank sets max rank or target rank across all guilds or a specific guild', async () => {
  const snap = snapshotPlayer();
  try {
    playerEntity.activeEffects = [];
    playerEntity.racialOverride = null;
    playerEntity.guildMemberships = undefined;
    const dict = new Map([
      [GUILDS.FightersGuild.factionId, { id: GUILDS.FightersGuild.factionId, rep: 0, power: 1, flags: 0, children: [] }],
      [GUILDS.MagesGuild.factionId, { id: GUILDS.MagesGuild.factionId, rep: 0, power: 1, flags: 0, children: [] }],
      [GUILDS.ThievesGuild.factionId, { id: GUILDS.ThievesGuild.factionId, rep: 0, power: 1, flags: 0, children: [] }],
      [GUILDS.DarkBrotherhood.factionId, { id: GUILDS.DarkBrotherhood.factionId, rep: 0, power: 1, flags: 0, children: [] }],
      [templeOf('Arkay').factionId, { id: templeOf('Arkay').factionId, rep: 0, power: 1, flags: 0, children: [] }],
      [orderOf('Rose').factionId, { id: orderOf('Rose').factionId, rep: 0, power: 1, flags: 0, children: [] }],
    ]);
    playerEntity.factionRep = createFactionRep(dict);

    const guildMax = getConsoleCommand('guild_max');
    assert.ok(guildMax, 'guild_max command must be registered');
    assert.ok(getConsoleCommand('guild_rank'), 'guild_rank alias must be registered');
    assert.ok(getConsoleCommand('set_guild_rank'), 'set_guild_rank alias must be registered');

    // Join specific temple & order first to verify `guild_max` preserves them
    await guildMax.callback(['arkay', '2']);
    await guildMax.callback(['rose', '3']);

    const msgAll = await guildMax.callback([]);
    assert.match(msgAll, /FightersGuild -> Rank 9/);
    assert.match(msgAll, /MagesGuild -> Rank 9/);
    assert.match(msgAll, /ThievesGuild -> Rank 9/);
    assert.match(msgAll, /DarkBrotherhood -> Rank 9/);
    assert.match(msgAll, /Temple:Arkay -> Rank 9/);
    assert.match(msgAll, /Order:Rose -> Rank 9/);

    const book = activeMemberships(playerEntity);
    const mg = membershipOf(book, GUILDS.MagesGuild);
    assert.equal(mg?.rank, 9);
    assert.equal(canAccessService(GUILDS.MagesGuild, mg, 'MakeMagicItems'), true);
    assert.equal(getReputation(playerEntity.factionRep, GUILDS.MagesGuild.factionId), 100);
    assert.equal(membershipOf(book, templeOf('Arkay'))?.rank, 9);
    assert.equal(membershipOf(book, orderOf('Rose'))?.rank, 9);

    // Specific guild & rank
    const msgMg5 = await guildMax.callback(['mages', '5']);
    assert.match(msgMg5, /MagesGuild -> Rank 5/);
    assert.equal(membershipOf(book, GUILDS.MagesGuild)?.rank, 5);
    assert.equal(canAccessService(GUILDS.MagesGuild, membershipOf(book, GUILDS.MagesGuild), 'MakeMagicItems'), true);

    const msgStatus = await guildMax.callback(['status']);
    assert.match(msgStatus, /MagesGuild: Rank 5/);

    // Vampire guild book parity: running guild_max after vampire populates the vampire book
    const vampire = getConsoleCommand('vampire');
    await vampire.callback(['lyrezi']);
    await guildMax.callback(['mages']);
    const vampBook = activeMemberships(playerEntity);
    assert.notEqual(vampBook, book);
    assert.equal(membershipOf(vampBook, GUILDS.MagesGuild)?.rank, 9);
  } finally {
    restorePlayer(snap);
  }
});
