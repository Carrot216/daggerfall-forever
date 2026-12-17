// @ts-check
// Stage 2: Opt-in Morrowind magic effect spell icons (`icons/s/b_tx_s_*.dds` / `icons/s/tx_s_*.dds`).
// Never overrides classic spell icons automatically — exposes the deduplicated Morrowind icon roster
// for the user's Spell Icon Picker and decodes only explicitly chosen `mwIcon` paths.

import { fpArm, loadFromArchives } from '../../combat/fpArm.js';
import { correctIconPath, decodeTextureImage } from '../../formats/morrowind/mwTexture.js';

const iconUrls = new Map(); // `${gen}:${iconPath}` -> string | null
const iconWaiting = new Map(); // `${gen}:${iconPath}` -> Set<Function>
let rosterCache = null; // { gen: any, list: Array<{ icon: string, id: number, label: string }> }
let lastGen = null;

export function _resetMwSpellIconsForTests() {
  iconUrls.clear();
  iconWaiting.clear();
  rosterCache = null;
  lastGen = null;
}

function syncGen(gen) {
  if (lastGen !== null && lastGen !== gen) {
    iconUrls.clear();
    iconWaiting.clear();
    rosterCache = null;
  }
  lastGen = gen;
}

function rgbaToDataUrl(rgba, width, height) {
  if (!rgba || !(width > 0) || !(height > 0) || typeof document === 'undefined') return null;
  const cv = document.createElement('canvas');
  cv.width = width;
  cv.height = height;
  const ctx = cv.getContext('2d');
  if (!ctx) return null;
  const clamped = rgba instanceof Uint8ClampedArray
    ? rgba
    : new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.byteLength);
  ctx.putImageData(new ImageData(clamped, width, height), 0, 0);
  return cv.toDataURL('image/png');
}

function iconLabelFromPath(iconPath) {
  const base = String(iconPath || '').split('/').pop() || '';
  return base
    .replace(/^b_/i, '')
    .replace(/^tx_s_/i, '')
    .replace(/\.(tga|dds|bmp)$/i, '')
    .replace(/_/g, ' ')
    .trim() || 'Morrowind Icon';
}

/**
 * Deduplicated roster of available Morrowind magic effect icons from the attached archives.
 * Returns `[]` when no Morrowind data is attached.
 * @param {{ catalog?: any }} [opts]
 * @returns {Array<{ icon: string, id: number, label: string }>}
 */
export function mwSpellIconRoster({ catalog = null } = {}) {
  const cat = catalog ?? fpArm.mwMagicCatalog?.() ?? null;
  const effects = cat?.magic?.effects ?? cat?.effects;
  if (!effects?.size || !cat?.archives?.length) return [];

  syncGen(cat.gen);
  if (!catalog && rosterCache && rosterCache.gen === cat.gen) {
    return rosterCache.list;
  }

  const has = (p) => cat.archives.some((a) => a.has(p));
  const seen = new Set();
  const list = [];
  const sorted = [...effects.values()].sort((a, b) => (a?.index ?? 0) - (b?.index ?? 0));
  for (const mgef of sorted) {
    const raw = typeof mgef?.icon === 'string' ? mgef.icon.trim() : '';
    if (!raw || seen.has(raw)) continue;
    const resolved = correctIconPath(raw, has, { big: true });
    if (!resolved) continue;
    seen.add(raw);
    list.push({ icon: raw, id: mgef.index | 0, label: iconLabelFromPath(raw) });
  }
  if (!catalog) rosterCache = { gen: cat.gen, list };
  return list;
}

/**
 * Decode an explicitly selected Morrowind spell icon path (`spell.mwIcon`) into a PNG data URL,
 * or `null` when unavailable or still decoding asynchronously (`onReady` fires when decoded).
 * @param {string|null|undefined} iconPath
 * @param {{ onReady?: (() => void) | null, catalog?: any }} [opts]
 * @returns {string|null}
 */
export function mwSpellIconByPath(iconPath, { onReady = null, catalog = null } = {}) {
  if (typeof iconPath !== 'string' || !iconPath) return null;

  const cat = catalog ?? fpArm.mwMagicCatalog?.() ?? null;
  if (!cat?.archives?.length) return null;

  syncGen(cat.gen);
  const key = `${cat.gen}:${iconPath}`;
  if (iconUrls.has(key)) {
    const cached = iconUrls.get(key);
    if (cached === null && typeof onReady === 'function') {
      const wait = iconWaiting.get(key);
      if (wait && wait.size < 16) wait.add(onReady);
    }
    return cached;
  }

  const has = (p) => cat.archives.some((a) => a.has(p));
  const path = correctIconPath(iconPath, has, { big: true });
  if (!path) {
    iconUrls.set(key, null);
    return null;
  }

  iconUrls.set(key, null);
  const wake = new Set(typeof onReady === 'function' ? [onReady] : []);
  iconWaiting.set(key, wake);

  (async () => {
    try {
      await loadFromArchives(cat.archives, [path]);
      const arc = cat.archives.find((a) => a.has(path));
      if (!arc) return;
      const bytes = arc.get(path);
      if (!bytes) return;
      const decoded = decodeTextureImage(path, bytes.slice(), { levels: 1 });
      const mip = decoded?.mips?.[0];
      const url = mip ? rgbaToDataUrl(mip.rgba, mip.width, mip.height) : null;
      if (url && lastGen === cat.gen) {
        iconUrls.set(key, url);
      }
    } catch {
      /* classic spell icon remains as fallback */
    } finally {
      const waiters = iconWaiting.get(key);
      iconWaiting.delete(key);
      if (waiters && iconUrls.get(key)) {
        for (const fn of waiters) {
          try {
            fn();
          } catch {
            /* ignore stale UI listener */
          }
        }
      }
    }
  })();

  return null;
}

/**
 * Fitted picture descriptor `{ src, w, h, smooth }` for an explicitly chosen `mwIcon`.
 * @param {string|null|undefined} iconPath
 * @param {{ box: number, onReady?: (() => void) | null, catalog?: any }} opts
 */
export function mwSpellIconPictureByPath(iconPath, { box, onReady = null, catalog = null } = /** @type {any} */ ({})) {
  const src = mwSpellIconByPath(iconPath, { onReady, catalog });
  if (!src) return null;
  return { src, w: box, h: box, smooth: true };
}
