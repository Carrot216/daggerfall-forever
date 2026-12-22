// @ts-check
// THE RIVAL STEPS. Prince Helseth's Blackmail (S0000002) sends a letter to Lord Castellian, and Princess Elysana's Robe
// (S0000006) kills him. DFU's backbone (S0000999 `_S.38_`, `_S.39_`) lets the two run together, so the robe can leave
// Blackmail waiting on a dead man. Here the backbone offers one rival at a time: a rival's `start quest` waits, unspent,
// while the other runs (actions.js StartQuest asks `startHeld`), holding the `unset` after it so the royal's click is
// kept, and the royal says why. A Blackmail the robe has overtaken (an older save) ends at once with DFU's own
// consolation, the courier's letter and 100 gold (its `_S.15_`), which DFU gives three to seven days after Elysana is
// satisfied. A departure from DFU, the owner's choice.
import { t } from '../textManager.js';
import { isShelved } from './quest.js';
import { globalVarsTable } from './tables.js';

/** Prince Helseth's Blackmail. */
export const BLACKMAIL = 'S0000002';
/** Princess Elysana's Robe. */
export const ELYSANAS_ROBE = 'S0000006';
/** Each rival step, and the step it waits for. */
export const RIVAL_OF = Object.freeze({ [BLACKMAIL]: ELYSANAS_ROBE, [ELYSANAS_ROBE]: BLACKMAIL });
/** Blackmail's consolation task: the courier's pouch, the letter, 100 gold and the quest's end. */
export const BLACKMAIL_CONSOLATION_TASK = 'S.15';
/** The Robe's delivery task: Castellian puts on the robe and is gone. */
export const ROBE_DELIVERED_TASK = 'S.03';
/** The fewest machine ticks between two of a royal's words: one click says them once. */
export const HELD_WORDS_GAP_TICKS = 50;

/** Whether the machine holds a copy of `name` that has not ended (one set aside counts: it can be taken back). */
function standing(machine, name) {
  for (const quest of machine.quests.values()) {
    if (quest?.questName === name && !quest.questComplete && !quest.questTombstoned) return quest;
  }
  return null;
}

/**
 * The rival that `questName` waits for: its name while that rival stands, or null. A step no rival holds is null.
 * @param {{ quests: Map<any, any> }} machine
 * @param {string} questName
 */
export function rivalStanding(machine, questName) {
  const rival = RIVAL_OF[String(questName ?? '').toUpperCase()];
  return rival && standing(machine, rival) ? rival : null;
}

/** The royal's words when their step waits for its rival. @param {string} questName */
export function heldWords(questName) {
  return questName === BLACKMAIL
    ? t('quest.rival.helsethWaits', "Prince Helseth has no work for you while you serve his sister. Finish Princess Elysana's errand first.")
    : t('quest.rival.elysanaWaits', "Princess Elysana has no work for you while you serve her brother. Finish Prince Helseth's errand first.");
}

/** ElysannaSatisfied's id, or -1 where the tables are not loaded. */
function elysanaSatisfiedId() {
  try {
    return parseInt(globalVarsTable().getValue('id', 'ElysannaSatisfied'), 10);
  } catch {
    return -1;
  }
}

/** Whether the robe has done its work: a Robe whose delivery task is set, or Elysana satisfied. */
function robeDelivered(machine) {
  for (const quest of machine.quests.values()) {
    if (quest?.questName !== ELYSANAS_ROBE) continue;
    if (quest.tasks?.get?.(ROBE_DELIVERED_TASK)?.getTriggerValue?.()) return true;
  }
  const id = elysanaSatisfiedId();
  return id >= 0 && machine.globalVars?.get?.(id) === true;
}

/**
 * Ends a Blackmail the robe has overtaken with its own consolation task. Run once a machine tick; cheap where no
 * Blackmail runs. Answers whether it started the consolation.
 * @param {{ quests: Map<any, any>, globalVars?: Map<number, boolean> }} machine
 */
export function settleRivalSteps(machine) {
  const blackmail = standing(machine, BLACKMAIL);
  if (!blackmail || isShelved(blackmail)) return false;
  const consolation = blackmail.tasks?.get?.(BLACKMAIL_CONSOLATION_TASK);
  if (!consolation || consolation.getTriggerValue()) return false;
  if (!robeDelivered(machine)) return false;
  consolation.start();
  return true;
}
