// Parley & Tongues — live settings & constants.
// Reads prefs dynamically at runtime (never cached at module load).

import { getPref } from '../uiPrefs.js';

export const PARLEY_REACH = 10;
export const PARLEY_TALK_REACH = 6.4;
export const PARLEY_COOLDOWN_MS = 3500;
export const SAFE_PASSAGE_RADIUS = 12;
export const PARLEY_REST_MINUTES = 360; // 6 in-game hours recovery on KO
export const PARLEY_SAVE_VENDOR = 'dff.parley';
export const PARLEY_COMPANION_PREFIX = 'parley:';

export const parleyEnabled = () => getPref('dffParley') !== false;

export const parleyActiveMode = () => String(getPref('dffParleyActive') ?? '3');

export function parleyMaxAttempts() {
  const m = parleyActiveMode();
  if (m === 'off') return 0;
  if (m === '1') return 1;
  return 3;
}

export const parleyBeastsEnabled = () => getPref('dffParleyBeasts') !== false;

export const parleyRecruitingEnabled = () => getPref('dffParleyRecruiting') !== false;

export const parleyTownMonstersMode = () => String(getPref('dffParleyTownMonsters') ?? 'wait');
