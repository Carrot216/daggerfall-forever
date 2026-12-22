// @ts-check
// A save that a main-quest fault left doubled or stalled is mended as it loads: one backbone, one curse and one opener;
// one copy of each running story step; and a court step that never began is asked again on the royal's next click:
// its start made unspent, and the royal's click that the backbone's `unset` dropped taken back. An extra copy is dropped
// quietly - its journal files nothing and its home is told nothing - because the player never chose it. Not a DFU
// member: DFU's saves never hold these.
import { SPINE, SPINE_CURSE } from './mainSpine.js';
import { SINGLE_QUESTS, isMainStoryQuest } from './machine.js';
import { isStartQuestName } from '../starts/starts.js';

/** The court steps the backbone starts: S0000001 to S0000007 (its `start quest 1 1` to `start quest 7 7`). */
export const COURT_STEP_LAST_INDEX = 7;
/** How far apart, in seconds of the quest clock, a curse and the start handed beside it began: the same moment. */
const BORN_TOGETHER_SECONDS = 1;

const upper = (name) => String(name ?? '').toUpperCase();
const byOldest = (first, second) => first.uid - second.uid;

/** The copies of `name` that have not been tombstoned, oldest first. */
function standingCopies(machine, name) {
  return [...machine.quests.values()].filter((quest) => !quest.questTombstoned && upper(quest.questName) === name).sort(byOldest);
}

/** How far a copy has gone: the tasks it has set. */
function tasksSet(quest) {
  return [...quest.tasks.values()].filter((task) => task.getTriggerValue()).length;
}

/** Takes `quest` off the machine as if it had never run: no tombstone, no journal entry, no home told. */
function dropCopy(machine, quest) {
  for (const resource of quest.resources.values()) resource.dispose();
  for (const task of quest.tasks.values()) task.disposeActions();
  machine.siteLinks = machine.siteLinks.filter((link) => link.questUID !== quest.uid);
  machine.quests.delete(quest.uid);
  machine.deps.removeProgressRumors?.(quest.uid);
}

/** Marks spent on `kept` every once-only action `copy` has spent, task by task: a letter given or a step started by
 *  either copy is not given or started again by the one that stays. */
function keepWhatCopySpent(kept, copy) {
  for (const copyTask of copy.tasks.values()) {
    const keptTask = kept.tasks.get(copyTask.symbol?.name);
    if (!keptTask) continue;
    copyTask.actions.forEach((copyAction, index) => {
      const keptAction = keptTask.actions[index];
      if (!copyAction.isComplete || copyAction.allowRearm !== false || keptAction?.isComplete) return;
      if (keptAction?.constructor === copyAction.constructor) keptAction.setComplete();
    });
  }
}

/** One backbone, one curse, one opener: the oldest stays. Answers the curses dropped, for the starts born with them. */
function keepOneOfEachSingle(machine, mended) {
  const droppedCurses = [];
  for (const name of SINGLE_QUESTS) {
    const [kept, ...extra] = standingCopies(machine, name);
    for (const copy of extra) {
      if (name === SPINE) keepWhatCopySpent(kept, copy);
      if (name === SPINE_CURSE) droppedCurses.push(copy);
      dropCopy(machine, copy);
      mended.singles++;
    }
    if (kept) machine.questsToInvoke = machine.questsToInvoke.filter((quest) => upper(quest.questName) !== name);
  }
  return droppedCurses;
}

/** A start quest handed out beside an extra curse to a game whose story had begun: its commission would start the
 *  opener again. One already used has ended, and is left to its tombstone. */
function dropStartsBornWith(machine, droppedCurses, mended) {
  for (const quest of [...machine.quests.values()]) {
    if (quest.questTombstoned || !isStartQuestName(quest.questName)) continue;
    const bornWithDroppedCurse = droppedCurses.some(
      (curse) => Math.abs((curse.questStartTime ?? 0) - (quest.questStartTime ?? 0)) <= BORN_TOGETHER_SECONDS,
    );
    if (!bornWithDroppedCurse) continue;
    dropCopy(machine, quest);
    mended.starts++;
  }
}

/** One copy of each running story step: the one that has gone furthest, the oldest of equals. */
function keepOneOfEachStep(machine, mended) {
  const names = new Set(
    [...machine.quests.values()].filter((quest) => !quest.questTombstoned && isMainStoryQuest(quest.questName)).map((quest) => upper(quest.questName)),
  );
  for (const name of names) {
    const copies = standingCopies(machine, name);
    if (copies.length < 2) continue;
    const kept = copies.reduce((best, quest) => (tasksSet(quest) > tasksSet(best) ? quest : best));
    for (const copy of copies) {
      if (copy === kept) continue;
      dropCopy(machine, copy);
      mended.steps++;
    }
  }
}

/** The tasks that `task`'s own `unset` lines name, as `quest` holds them: a court step's royal click and their words. */
function tasksUnsetBy(quest, task) {
  return task.actions
    .filter((action) => action.constructor?.typeName === 'UnsetTask')
    .flatMap((action) => action.taskSymbols)
    .map((symbol) => quest.getTask(symbol))
    .filter(Boolean);
}

/** Takes back a task an `unset` dropped, untriggered, so it is set again by its own condition. Answers whether it was
 *  dropped. DFU's `unset` is for ever; only a court step asked again needs its click back. */
function takeBackDropped(task) {
  if (!task.dropped) return false;
  task.dropped = false;
  task.clear();
  return true;
}

/** A court step that never began, does not run or wait, and that the story did not go on past is asked again on the
 *  royal's next click: its spent start made unspent, and the royal's click the backbone's `unset` dropped taken back.
 *  The click is taken back where the start is already unspent too: an earlier repair left the click dropped. */
function rearmLostCourtSteps(machine, mended) {
  const [backbone] = standingCopies(machine, SPINE);
  if (!backbone) return;
  const owed = new Set(machine.startsOwed.map((start) => upper(start.name)));
  for (const task of backbone.tasks.values()) {
    for (const action of task.actions) {
      if (action.constructor?.typeName !== 'StartQuest') continue;
      const stepIndex = action.questIndex1;
      if (!(stepIndex >= 1 && stepIndex <= COURT_STEP_LAST_INDEX)) continue;
      const stepName = `S${String(stepIndex).padStart(7, '0')}`;
      if (machine.storyStarted.has(stepName) || machine.storyStepStands(stepName) || owed.has(stepName)) continue;
      if (machine.storyMovedPast(stepName) !== null) continue;
      const wasSpent = action.isComplete;
      action.isComplete = false;
      const clicksTakenBack = tasksUnsetBy(backbone, task).filter(takeBackDropped).length;
      if (wasSpent || clicksTakenBack > 0) mended.rearmed.push(stepName);
    }
  }
}

/**
 * Mends the loaded machine's main story in place. Answers what it mended: copies of the backbone, curse or opener
 * dropped (`singles`), start quests dropped (`starts`), duplicate story steps dropped (`steps`) and the court steps
 * asked again (`rearmed`).
 * @param {import('./machine.js').QuestMachine} machine
 * @returns {{ singles: number, starts: number, steps: number, rearmed: string[] }}
 */
export function repairMainStory(machine) {
  const mended = { singles: 0, starts: 0, steps: 0, rearmed: [] };
  const droppedCurses = keepOneOfEachSingle(machine, mended);
  dropStartsBornWith(machine, droppedCurses, mended);
  keepOneOfEachStep(machine, mended);
  rearmLostCourtSteps(machine, mended);
  return mended;
}

/** Whether a repair changed anything. @param {{ singles: number, starts: number, steps: number, rearmed: string[] }} mended */
export const mendedAnything = (mended) => mended.singles + mended.starts + mended.steps + mended.rearmed.length > 0;
