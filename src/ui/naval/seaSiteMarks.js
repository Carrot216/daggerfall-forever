// @ts-check
import { readBountyMarksIn, bountyMarksKey } from '../bounty/bountyMapMark.js';
import { t } from '../../systems/textManager.js';

export const SEA_CACHE_CSS = '#1ad1b8';
export const SEA_CACHE_GOLD_CSS = '#f4c430';
export const SEA_CACHE_FILL_CSS = 'rgba(26, 209, 184, 0.18)';
export const SEA_CACHE_DOT_RGB = Object.freeze([26, 209, 184]);
export const SEA_SITE_RING_R = 2.0;
export const SEA_SITE_MARKS_MAX = 16;

export const seaSiteLegendText = () => t('naval.map.legendCache', 'Treasure / Sea Site');

/**
 * Converts active harbourOffice / naval sea sites into map marks.
 * @param {ReadonlyArray<any>|null|undefined} sites
 */
export function seaSitesToMapMarks(sites) {
  if (!Array.isArray(sites) || !sites.length) return [];
  const out = [];
  for (const s of sites) {
    if (!s || !Number.isFinite(s.px) || !Number.isFinite(s.py)) continue;
    const label =
      s.kind === 'cache'
        ? (s.near ? t('naval.site.cacheNear', 'Treasure ({near})', { near: s.near }) : t('naval.site.cacheTag', 'Treasure Cache'))
        : (s.title || s.name || t('naval.site.salvageTag', 'Sea Site'));
    out.push({
      id: s.id,
      kind: s.kind || 'cache',
      px: s.px,
      py: s.py,
      cx: s.px + 0.5,
      cy: s.py + 0.5,
      r: SEA_SITE_RING_R,
      label,
    });
    if (out.length >= SEA_SITE_MARKS_MAX) break;
  }
  return out;
}

/**
 * Reads sea site marks within a map frame (supports both Iliac Bay and Tamriel-wide coordinates),
 * preserving `id`, `kind`, `px`, `py` alongside `cx`, `cy`, `r`, `label`.
 * @param {(() => any) | undefined} fn
 * @param {{ x0: number, y0: number, w: number, h: number }} box
 */
export function readSeaSiteMarksIn(fn, box) {
  let raw = null;
  try {
    raw = typeof fn === 'function' ? fn() : null;
  } catch {
    return [];
  }
  if (!Array.isArray(raw) || !raw.length) return [];
  const parsed = readBountyMarksIn(() => raw, box, seaSiteLegendText(), SEA_SITE_MARKS_MAX);
  return parsed.map((m, i) => {
    const src = raw.find((x) => x && Math.abs((x.cx ?? 0) - m.cx) < 0.01 && Math.abs((x.cy ?? 0) - m.cy) < 0.01) ?? raw[i];
    return {
      ...m,
      id: src?.id ?? `site:${i}`,
      kind: src?.kind ?? 'cache',
      px: src?.px ?? Math.floor(m.cx),
      py: src?.py ?? Math.floor(m.cy),
    };
  });
}

export const seaSiteMarksKey = (marks) =>
  bountyMarksKey(marks) + '|' + (marks ?? []).map((m) => m.kind ?? '').join(',');
