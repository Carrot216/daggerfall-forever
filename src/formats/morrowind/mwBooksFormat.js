// @ts-check
// Stage 4: Morrowind ESM BOOK index extractor, cp1251/cp1252 auto-decoder,
// and HTML tag + <IMG SRC> bookart parser.

import { walkEsm, subrecords, latin1 } from './mwFirstPerson.js';

export const MW_BOOKS_INDEX_VERSION = 1;

const dec1251 = typeof TextDecoder !== 'undefined' ? new TextDecoder('windows-1251') : null;
const dec1252 = typeof TextDecoder !== 'undefined' ? new TextDecoder('windows-1252') : null;

/**
 * Decode Morrowind ESM string bytes, auto-detecting Cyrillic (windows-1251) vs Western (windows-1252).
 * @param {Uint8Array | null | undefined} bytes
 * @returns {string}
 */
export function decodeMwText(bytes) {
  if (!bytes || !bytes.length) return '';
  let end = bytes.length;
  while (end > 0 && bytes[end - 1] === 0) end--;
  if (end === 0) return '';
  const slice = end === bytes.length ? bytes : bytes.subarray(0, end);

  let high = 0;
  let cyr = 0;
  let run = 0;
  let maxRun = 0;
  let nonSpace = 0;
  for (let i = 0; i < slice.length; i++) {
    const b = slice[i];
    if (b > 0x20) nonSpace++;
    if (b >= 0x80) high++;
    if (b >= 0xc0) {
      cyr++;
      run++;
      if (run > maxRun) maxRun = run;
    } else {
      run = 0;
    }
  }
  if (high === 0) return latin1(slice);
  const isCyrillic = maxRun >= 3 || (nonSpace >= 8 && cyr / nonSpace >= 0.25);
  const dec = isCyrillic ? dec1251 : dec1252;
  return dec ? dec.decode(slice) : latin1(slice);
}

function hasImgTag(bytes, start, len) {
  const end = start + len - 4;
  for (let i = start; i <= end; i++) {
    if (
      bytes[i] === 0x3c && // '<'
      (bytes[i + 1] === 0x49 || bytes[i + 1] === 0x69) && // I/i
      (bytes[i + 2] === 0x4d || bytes[i + 2] === 0x6d) && // M/m
      (bytes[i + 3] === 0x47 || bytes[i + 3] === 0x67) // G/g
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Extract lightweight metadata + byte-offset index of readable non-scroll BOOK records
 * from a Morrowind/Tribunal/Bloodmoon ESM/ESP buffer (never retains book body in index).
 * @param {Uint8Array} bytes
 * @param {string} [fileName]
 */
export function extractBookIndex(bytes, fileName = '') {
  const out = [];
  for (const rec of walkEsm(bytes)) {
    if (rec.type !== 'BOOK') continue;
    let id = '';
    let title = '';
    let model = '';
    let icon = '';
    let value = 0;
    let scroll = false;
    let skill = -1;
    let textStart = -1;
    let textLen = 0;

    for (const sub of subrecords(bytes, rec)) {
      if (sub.name === 'NAME') id = decodeMwText(bytes.subarray(sub.start, sub.start + sub.len)).toLowerCase();
      else if (sub.name === 'FNAM') title = decodeMwText(bytes.subarray(sub.start, sub.start + sub.len)).trim();
      else if (sub.name === 'MODL') model = latin1(bytes.subarray(sub.start, sub.start + sub.len)).replace(/\\/g, '/').toLowerCase().replace(/\0+$/, '');
      else if (sub.name === 'ITEX') icon = latin1(bytes.subarray(sub.start, sub.start + sub.len)).replace(/\\/g, '/').toLowerCase().replace(/\0+$/, '');
      else if (sub.name === 'TEXT') {
        textStart = sub.start;
        textLen = sub.len;
      } else if (sub.name === 'BKDT' && sub.len >= 20) {
        const dv = new DataView(bytes.buffer, bytes.byteOffset + sub.start, 20);
        value = dv.getInt32(4, true);
        scroll = dv.getInt32(8, true) !== 0;
        skill = dv.getInt32(12, true);
      }
    }

    if (scroll || !id || !title || textStart < 0 || textLen < 40) continue;
    const entry = {
      id,
      title,
      model,
      icon,
      value: value | 0,
      skill: skill | 0,
      file: fileName,
      offset: textStart,
      len: textLen,
    };
    if (hasImgTag(bytes, textStart, textLen)) entry.hasImg = true;
    out.push(entry);
  }
  return out;
}

function decodeHtmlEntities(str) {
  return str
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#0?39;/gi, "'")
    .replace(/&#(\d+);/g, (_, n) => {
      const code = Number.parseInt(n, 10);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => {
      const code = Number.parseInt(h, 16);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : '';
    });
}

function parseHexColor(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return null;
  const raw = m[1];
  return [
    parseInt(raw.slice(0, 2), 16) / 255,
    parseInt(raw.slice(2, 4), 16) / 255,
    parseInt(raw.slice(4, 6), 16) / 255,
    1,
  ];
}

function scaleForFontSize(sizeAttr) {
  const n = Number.parseInt(String(sizeAttr || ''), 10);
  if (!Number.isFinite(n)) return null;
  if (n <= 2) return 0.9;
  if (n === 3) return 1;
  if (n === 4) return 1.15;
  return 1.3;
}

function parseAttr(attrs, name) {
  const re = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const m = re.exec(attrs);
  return m ? (m[1] ?? m[2] ?? m[3] ?? '') : '';
}

/**
 * Parse Morrowind BOOK TEXT HTML markup into BookReaderWindow / enhancedBook lines
 * plus a deduplicated list of referenced `bookart/` image paths.
 * @param {string} html
 * @param {{ title?: string }} [opts]
 */
export function parseMwBookHtml(html, { title = '' } = {}) {
  const lines = [];
  const images = [];
  const seenImages = new Set();

  let center = false;
  let color = null;
  let scale = 1;
  let rowColor = null;
  let rowScale = 1;
  let cur = '';
  const stateStack = [];

  const flushLine = () => {
    const clean = decodeHtmlEntities(cur.replace(/[ \t\r\n]+/g, ' ')).trim();
    cur = '';
    const useColor = rowColor ?? color;
    const useScale = rowScale !== 1 ? rowScale : scale;
    rowColor = color;
    rowScale = scale;
    if (!clean) {
      if (lines.length && lines[lines.length - 1].text !== '') {
        lines.push({ text: '', center: false, font: 0 });
      }
      return;
    }
    const row = { text: clean, center, font: 0 };
    if (useColor) row.color = useColor;
    if (useScale !== 1) row.scale = useScale;
    lines.push(row);
  };

  const src = String(html || '');
  const re = /<(\/?)([a-zA-Z0-9]+)([^>]*)>/g;
  let last = 0;
  let m;
  while ((m = re.exec(src)) !== null) {
    if (m.index > last) cur += src.slice(last, m.index);
    last = re.lastIndex;

    const closing = m[1] === '/';
    const tag = m[2].toUpperCase();
    const attrs = m[3] || '';

    if (tag === 'BR') {
      flushLine();
    } else if (tag === 'P') {
      if (closing) {
        flushLine();
      } else {
        flushLine();
        if (lines.length && lines[lines.length - 1].text !== '') {
          lines.push({ text: '', center: false, font: 0 });
        }
        const align = parseAttr(attrs, 'ALIGN').toUpperCase();
        if (align === 'CENTER') center = true;
        else if (align === 'LEFT' || align === 'RIGHT') center = false;
      }
    } else if (tag === 'DIV') {
      flushLine();
      if (closing) {
        center = false;
      } else {
        const align = parseAttr(attrs, 'ALIGN').toUpperCase();
        center = align === 'CENTER';
      }
    } else if (tag === 'FONT') {
      if (closing) {
        const prev = stateStack.pop();
        if (prev) {
          color = prev.color;
          scale = prev.scale;
        } else {
          color = null;
          scale = 1;
        }
      } else {
        stateStack.push({ color, scale });
        const c = parseHexColor(parseAttr(attrs, 'COLOR'));
        if (c) {
          color = c;
          rowColor = c;
        }
        const sc = scaleForFontSize(parseAttr(attrs, 'SIZE'));
        if (sc != null) {
          scale = sc;
          rowScale = sc;
        }
      }
    } else if (tag === 'IMG' && !closing) {
      flushLine();
      const rawSrc = parseAttr(attrs, 'SRC').replace(/\\/g, '/').trim();
      if (rawSrc) {
        const width = Number.parseInt(parseAttr(attrs, 'WIDTH'), 10) || 0;
        const height = Number.parseInt(parseAttr(attrs, 'HEIGHT'), 10) || 0;
        if (!seenImages.has(rawSrc)) {
          seenImages.add(rawSrc);
          images.push(rawSrc);
        }
        lines.push({
          text: '',
          center: true,
          font: 0,
          image: { src: rawSrc, width, height },
        });
      }
    }
  }
  if (last < src.length) cur += src.slice(last);
  flushLine();

  while (lines.length && lines[lines.length - 1].text === '' && !lines[lines.length - 1].image) {
    lines.pop();
  }

  const cleanTitle = String(title || '').trim();
  const firstText = lines.find((l) => l.text)?.text ?? '';
  if (cleanTitle && firstText.toLowerCase() !== cleanTitle.toLowerCase()) {
    lines.unshift({ text: '', center: false, font: 0 });
    lines.unshift({ text: cleanTitle, center: true, font: 5 });
  }

  return { title: cleanTitle, author: '', lines, images };
}
