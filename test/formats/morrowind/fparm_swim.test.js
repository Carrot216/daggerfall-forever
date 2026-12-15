// @ts-check
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  movementAnimState,
  composeMovementGroup,
  MW_WEAPON_TYPE,
} from '../../../src/formats/morrowind/mwFirstPerson.js';
import { idleBaseFor, FP_IDLE_BASE, FP_IDLE_SNEAK, FP_IDLE_SWIM } from '../../../src/combat/fpArm.js';

test('idleBaseFor: selects idleswim while swimming when available and falls back safely', () => {
  const hasSwim = (g) => g === 'idleswim' || g === 'idlesneak';
  const noSwim = (g) => g === 'idlesneak';

  assert.equal(idleBaseFor({ swimming: true, inJump: false, hasGroup: hasSwim }), FP_IDLE_SWIM);
  assert.equal(idleBaseFor({ swimming: true, sneaking: true, inJump: false, hasGroup: hasSwim }), FP_IDLE_SWIM);
  assert.equal(idleBaseFor({ swimming: true, inJump: true, hasGroup: hasSwim }), FP_IDLE_BASE);
  assert.equal(idleBaseFor({ swimming: true, inJump: false, hasGroup: noSwim }), FP_IDLE_BASE);

  // Backwards-compatible defaults
  assert.equal(idleBaseFor({ sneaking: true, inJump: false, hasGroup: hasSwim }), FP_IDLE_SNEAK);
  assert.equal(idleBaseFor({ sneaking: false, inJump: false, hasGroup: hasSwim }), FP_IDLE_BASE);
});

test('movementAnimState: derives swimwalk/swimrun/swimturn groups when swimming=true', () => {
  assert.equal(movementAnimState({ forward: 1, swimming: true }), 'swimwalkforward');
  assert.equal(movementAnimState({ forward: -1, swimming: true }), 'swimwalkback');
  assert.equal(movementAnimState({ strafe: 1, swimming: true }), 'swimwalkright');
  assert.equal(movementAnimState({ strafe: -1, swimming: true }), 'swimwalkleft');
  assert.equal(movementAnimState({ forward: 1, running: true, swimming: true }), 'swimrunforward');
  assert.equal(movementAnimState({ strafe: -1, running: true, swimming: true }), 'swimrunleft');
  assert.equal(movementAnimState({ turning: 1, thirdPerson: true, swimming: true }), 'swimturnright');
  assert.equal(movementAnimState({ turning: -1, thirdPerson: true, swimming: true, sneaking: true }), 'swimturnleft');

  // Default swimming=false unchanged
  assert.equal(movementAnimState({ forward: 1 }), 'walkforward');
  assert.equal(movementAnimState({ forward: 1, running: true }), 'runforward');
});

test('composeMovementGroup: resolves swim groups with weapon fallback and land fallback', () => {
  const swimGroups = new Set(['swimwalkforward', 'swimwalkleft', 'walkforward', 'walkforward1h']);
  assert.deepEqual(
    composeMovementGroup('swimwalkforward', MW_WEAPON_TYPE.LongBladeOneHand, (g) => swimGroups.has(g)),
    { group: 'swimwalkforward', walked: false },
  );
  assert.deepEqual(
    composeMovementGroup('swimrunforward', MW_WEAPON_TYPE.None, (g) => swimGroups.has(g)),
    { group: 'swimwalkforward', walked: true },
  );

  // Missing swim groups fall back to land walk/run
  const landOnly = new Set(['walkforward', 'walkforward1h', 'turnleft']);
  assert.deepEqual(
    composeMovementGroup('swimwalkforward', MW_WEAPON_TYPE.LongBladeOneHand, (g) => landOnly.has(g)),
    { group: 'walkforward1h', walked: false },
  );
  assert.deepEqual(
    composeMovementGroup('swimturnleft', MW_WEAPON_TYPE.None, (g) => landOnly.has(g)),
    { group: 'turnleft', walked: false },
  );
});
