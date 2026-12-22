// @ts-check
// Lysandus' Revenge starts the Totem only when the curse is lifted and Queen Mynisera and the King of Worms are both
// satisfied (its `_S.13_`). Once the curse lifts, its journal names the two that are still owed and where each begins,
// so a player who has dealt with Woodborne is never left with a quest that says nothing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { packMachine, parsedQuest } from '../../qlSources.mjs';
import { readObjectives } from '../../../src/systems/questlines/qlLaw.js';
import { sheetFor } from '../../../src/systems/questlines/qlSheets.js';

/** The Quests-GlobalVars ids of the three flags the Totem waits on. */
const LIFTED_CURSE = 0;
const MYNISERA_SATISFIED = 29;
const KING_OF_WORMS_SATISFIED = 33;

/** Lysandus' Revenge's objectives, by id, in a game where only the given globals are set. */
function objectivesWith(globalsSet) {
  const machine = packMachine();
  for (const globalId of globalsSet) machine.globalVars.set(globalId, true);
  const parsed = parsedQuest('S0000015', machine);
  assert.ok(parsed, "Lysandus' Revenge parses");
  const objectives = readObjectives(parsed.quest, sheetFor('S0000015'));
  return Object.fromEntries(objectives.map((objective) => [objective.id, objective]));
}

test("Lysandus' Revenge names nothing the Totem waits on while the curse holds", () => {
  const objectives = objectivesWith([MYNISERA_SATISFIED]);
  assert.equal(objectives.mynisera.state, 'hidden');
  assert.equal(objectives.kingofworms.state, 'hidden');
});

test('Once the curse lifts, the journal names Queen Mynisera and the King of Worms, and where each begins', () => {
  const objectives = objectivesWith([LIFTED_CURSE]);
  assert.equal(objectives.woodborne.state, 'done');
  assert.equal(objectives.mynisera.state, 'open');
  assert.equal(objectives.kingofworms.state, 'open');
  assert.match(objectives.mynisera.text, /Cyndassa at Castle Daggerfall/, 'The Werebeast is the first step to Mynisera');
  assert.match(objectives.kingofworms.text, /Princess Morgiah at Castle Wayrest/, "Morgiah's Wedding leads to him");
});

test('Each one is done when its own flag is set', () => {
  const kingOfWormsOnly = objectivesWith([LIFTED_CURSE, KING_OF_WORMS_SATISFIED]);
  assert.equal(kingOfWormsOnly.mynisera.state, 'open');
  assert.equal(kingOfWormsOnly.kingofworms.state, 'done');
  const both = objectivesWith([LIFTED_CURSE, KING_OF_WORMS_SATISFIED, MYNISERA_SATISFIED]);
  assert.equal(both.mynisera.state, 'done');
  assert.equal(both.kingofworms.state, 'done');
});
