// A spell slot names its spell by index and name (src/systems/quickslots.js slotSpellOf). Two book entries can share an
// index, and the realm gives a made spell a new index when its own was reserved or another's, so the index alone
// casts the wrong spell, or none. Each case below is a book as live saves hold it: made spells collapsed onto -1, and
// slots saved under indices the book no longer uses.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as HB from '../../src/systems/quickslots.js';

const spell = (name, index) => ({ name, index, element: 4, rangeType: 2, effects: [{ type: 4, subType: 0 }], custom: true });

/** A cast engine that keeps what it readied and what it fired, by the entry itself. */
function engine() {
  const out = { held: null, readied: [], fired: [] };
  out.magic = {
    readied: () => out.held,
    readiedIndex: () => out.held?.index ?? null,
    readySpell: (sp) => {
      out.readied.push(sp.name);
      out.held = sp;
      return true;
    },
    interceptAttack: () => {
      out.fired.push(out.held.name);
      out.held = null;
      return true;
    },
    abortReadySpell: () => {
      out.held = null;
      return true;
    },
  };
  return out;
}

/** The bar's spell key, with the host's own door behind it. */
const pressBar = (i, player, cast) =>
  HB.hotbarPress(i, { entity: player, doors: { quickSpell: () => HB.spellQuickslotPress({ entity: player, magic: cast.magic }) } });

const reset = () => {
  HB.clearQuickslots();
  HB.resetQuickslotHolds();
};

test('two spells under one index each sit on a slot and each cast their own from it (mutants: the slot matched by index alone; one index per slot; the spell in hand known by its index alone; the cycle by index alone)', () => {
  reset();
  const player = { spells: [spell('Mind Ward', -1), spell('Julianos Logic', -1)] };
  const cast = engine();
  assert.equal(HB.setHotbarSlot(0, HB.hotbarEntryForSpell(player.spells[0])), true);
  assert.equal(HB.setHotbarSlot(1, HB.hotbarEntryForSpell(player.spells[1])), true);
  assert.deepEqual(
    HB.hotbarView(player, { size: 2 }).map((v) => v.name),
    ['Mind Ward', 'Julianos Logic'],
    'the second does not push the first off the bar',
  );
  pressBar(1, player, cast);
  pressBar(0, player, cast);
  assert.deepEqual(cast.fired, ['Julianos Logic', 'Mind Ward']);
  cast.held = player.spells[0];
  pressBar(1, player, cast);
  assert.equal(cast.fired.at(-1), 'Julianos Logic', 'the other spell in hand is not the slot\'s, though it shares the index');
  assert.deepEqual(
    HB.spellCandidates(player).map((sp) => sp.name),
    ['Mind Ward', 'Julianos Logic'],
    'the spell slot cycles through both',
  );
});

test('a slot finds its spell by name once the book moved it to a new index, and keeps the new index (mutants: no fallback by name; the slot not repointed)', () => {
  reset();
  const player = { spells: [spell('Mind Ward', -1), spell('Julianos Logic', -28), spell('Thundaga', -29)] };
  HB.restoreQuickslotSaveData({
    hotbar: [
      { type: 'spell', index: -1, name: 'Julianos Logic' },
      { type: 'spell', index: -45037, name: 'Thundaga' },
    ],
  });
  const view = HB.hotbarView(player, { size: 2 });
  assert.deepEqual(
    view.map((v) => [v.name, v.index, v.ghost]),
    [
      ['Julianos Logic', -28, false],
      ['Thundaga', -29, false],
    ],
  );
  assert.deepEqual(
    HB.quickslotSaveData().hotbar.slice(0, 2).map((e) => e.index),
    [-28, -29],
    'the save keeps the new indices',
  );
  const cast = engine();
  pressBar(0, player, cast);
  assert.deepEqual(cast.fired, ['Julianos Logic']);
});

test('a slot keeps its index for a renamed spell, and stays empty rather than guess (mutants: a renamed spell ghosted; a shared name taken; a name taken while stock spells wait)', () => {
  reset();
  const player = { spells: [spell('Frost Bite', -5), spell('Sanctuary', -1), spell('Sanctuary', -25)] };
  HB.restoreQuickslotSaveData({
    hotbar: [
      { type: 'spell', index: -5, name: 'Ice Bolt' },
      { type: 'spell', index: -9, name: 'Sanctuary' },
      { type: 'spell', index: -12, name: 'Forgotten' },
    ],
  });
  assert.deepEqual(
    HB.hotbarView(player, { size: 3 }).map((v) => [v.name, v.ghost]),
    [
      ['Frost Bite', false],
      ['Sanctuary', true],
      ['Forgotten', true],
    ],
    'a rename follows its index; two spells of one name and none at the index, or no spell at all, name nothing',
  );
  assert.equal(HB.quickslotSaveData().hotbar[0].name, 'Frost Bite', 'the slot takes the new name');

  reset();
  const waiting = { spells: [spell('Shock', -3)], spellsPending: [8] };
  HB.restoreQuickslotSaveData({ hotbar: [{ type: 'spell', index: 8, name: 'Shock' }] });
  assert.equal(HB.hotbarView(waiting, { size: 1 })[0].ghost, true, 'a stock spell whose record has not loaded is not another spell');
  assert.equal(HB.quickslotSaveData().hotbar[0].index, 8);
});

test('the spell slot of the diamond finds its spell as the bar does', () => {
  reset();
  const player = { spells: [spell('Mind Ward', -1), spell('Julianos Logic', -28)] };
  HB.restoreQuickslotSaveData({ spell: { index: -1, name: 'Julianos Logic' } });
  const r = HB.resolveSpellQuickslot(player);
  assert.deepEqual([r.spell?.name, r.index], ['Julianos Logic', -28]);
  const cast = engine();
  HB.spellQuickslotPress({ entity: player, magic: cast.magic });
  assert.deepEqual(cast.readied, ['Julianos Logic']);
});
