import { PNG } from 'pngjs';

export const DEFAULT_SMOKE_SHOTS_DIR = 'tmp/smoke-latest';

/** Ordered list of all canonical Gameplay Smoke stages. */
export const SMOKE_STAGES = Object.freeze([
  Object.freeze({ id: 'dungeon', title: 'Dungeon entry & exit', group: 'dungeon' }),
  Object.freeze({ id: 'weapons', title: '2D/3D x 1P/3P weapon visibility', group: 'dungeon' }),
  Object.freeze({ id: 'combat', title: '1v1 real melee combat, hit, kill & corpse', group: 'dungeon' }),
  Object.freeze({ id: 'loot', title: 'Corpse looting & equipSlot hygiene', group: 'dungeon' }),
  Object.freeze({ id: 'inventory', title: 'Inventory open, preview & close', group: 'dungeon' }),
  Object.freeze({ id: 'pause-log', title: 'Pause menu tabs & Combat Log', group: 'dungeon' }),
  Object.freeze({ id: 'quicksave', title: 'QuickSave -> QuickLoad round-trip', group: 'dungeon' }),
  Object.freeze({ id: 'spellcast', title: 'Spell cast, Magicka spend & bolt lights', group: 'wilderness' }),
  Object.freeze({ id: 'campfire', title: 'Wilderness dusk campfire & non-black character', group: 'wilderness' }),
  Object.freeze({ id: 'rest-camp', title: 'Campfire Rest, worldMinutes & vitals regen', group: 'wilderness' }),
  Object.freeze({ id: 'town', title: 'Town entry & townsfolk', group: 'town' }),
  Object.freeze({ id: 'tavern', title: 'Tavern entry, innkeeper & exit', group: 'town' }),
  Object.freeze({ id: 'shop-trade', title: 'Shop entry & item purchase', group: 'town' }),
  Object.freeze({ id: 'maps-and-talk', title: 'Town NPC Talk + AutoMap & TravelMap', group: 'town' }),
]);

const VALID_STAGE_IDS = new Set(SMOKE_STAGES.map((s) => s.id));

/** Parse CLI arguments for smokeGameplayProbe.mjs. */
export function parseSmokeArgs(argv = []) {
  const out = {
    help: false,
    only: null,
    shotsDir: DEFAULT_SMOKE_SHOTS_DIR,
    mwPath: null,
    noMw: false,
    headed: false,
    withShaders: false,
    persist: true,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = String(argv[i] ?? '').trim();
    if (!arg) continue;
    if (arg === '--help' || arg === '-h') {
      out.help = true;
    } else if (arg === '--headed') {
      out.headed = true;
    } else if (arg === '--no-mw') {
      out.noMw = true;
    } else if (arg === '--with-shaders') {
      out.withShaders = true;
    } else if (arg === '--no-persist') {
      out.persist = false;
    } else if (arg.startsWith('--only=')) {
      const raw = arg.slice('--only='.length);
      const ids = raw.split(',').map((s) => s.trim()).filter(Boolean);
      if (ids.length === 0) throw new Error('--only= requires at least one stage id.');
      for (const id of ids) {
        if (!VALID_STAGE_IDS.has(id)) {
          throw new Error(`Unknown smoke stage "${id}". Valid stages: ${[...VALID_STAGE_IDS].join(', ')}`);
        }
      }
      out.only = new Set(ids);
    } else if (arg.startsWith('--shots=')) {
      out.shotsDir = arg.slice('--shots='.length).trim() || DEFAULT_SMOKE_SHOTS_DIR;
    } else if (arg === '--shots' && i + 1 < argv.length) {
      out.shotsDir = String(argv[++i] ?? '').trim() || DEFAULT_SMOKE_SHOTS_DIR;
    } else if (arg.startsWith('--mw-path=')) {
      out.mwPath = arg.slice('--mw-path='.length).trim() || null;
    } else if (arg === '--mw-path' && i + 1 < argv.length) {
      out.mwPath = String(argv[++i] ?? '').trim() || null;
    } else {
      throw new Error(`Unknown argument "${arg}". Run with --help for usage.`);
    }
  }
  return out;
}

/** Clamp a ROI rectangle `{ x, y, w, h }` to PNG bounds. */
function clampRoi(width, height, roi = null) {
  if (!roi) return { x0: 0, y0: 0, x1: width, y1: height };
  const x0 = Math.max(0, Math.min(width - 1, Math.floor(roi.x ?? 0)));
  const y0 = Math.max(0, Math.min(height - 1, Math.floor(roi.y ?? 0)));
  const x1 = Math.max(x0 + 1, Math.min(width, Math.ceil((roi.x ?? 0) + (roi.w ?? width))));
  const y1 = Math.max(y0 + 1, Math.min(height, Math.ceil((roi.y ?? 0) + (roi.h ?? height))));
  return { x0, y0, x1, y1 };
}

/** Compute luminance, near-black fraction, and RGB variance inside a PNG ROI. */
export function analyzePngRoi(pngBuffer, roi = null) {
  const png = PNG.sync.read(pngBuffer);
  const { x0, y0, x1, y1 } = clampRoi(png.width, png.height, roi);
  const lumas = [];
  let sumLuma = 0;
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let sumR2 = 0;
  let sumG2 = 0;
  let sumB2 = 0;
  let nearBlack = 0;

  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const idx = (y * png.width + x) << 2;
      const r = png.data[idx];
      const g = png.data[idx + 1];
      const b = png.data[idx + 2];
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      lumas.push(luma);
      sumLuma += luma;
      sumR += r;
      sumG += g;
      sumB += b;
      sumR2 += r * r;
      sumG2 += g * g;
      sumB2 += b * b;
      if (r < 8 && g < 8 && b < 8) nearBlack += 1;
    }
  }

  const pixels = lumas.length;
  lumas.sort((a, b) => a - b);
  const quantile = (q) => lumas[Math.min(pixels - 1, Math.max(0, Math.floor(q * (pixels - 1))))] ?? 0;
  const meanR = sumR / pixels;
  const meanG = sumG / pixels;
  const meanB = sumB / pixels;
  const stdR = Math.sqrt(Math.max(0, sumR2 / pixels - meanR * meanR));
  const stdG = Math.sqrt(Math.max(0, sumG2 / pixels - meanG * meanG));
  const stdB = Math.sqrt(Math.max(0, sumB2 / pixels - meanB * meanB));

  return {
    pixels,
    meanLuma: +(sumLuma / pixels).toFixed(2),
    medianLuma: +quantile(0.5).toFixed(2),
    p75Luma: +quantile(0.75).toFixed(2),
    p90Luma: +quantile(0.9).toFixed(2),
    meanR: +meanR.toFixed(2),
    meanG: +meanG.toFixed(2),
    meanB: +meanB.toFixed(2),
    nearBlackFrac: +(nearBlack / pixels).toFixed(4),
    rgbStdDev: +((stdR + stdG + stdB) / 3).toFixed(2),
  };
}

/** Compare two same-dimension PNG buffers inside a ROI and return pixel delta metrics. */
export function diffPngRoi(bufA, bufB, roi = null, { threshold = 10 } = {}) {
  const pngA = PNG.sync.read(bufA);
  const pngB = PNG.sync.read(bufB);
  if (pngA.width !== pngB.width || pngA.height !== pngB.height) {
    throw new Error(`PNG dimensions mismatch: ${pngA.width}x${pngA.height} vs ${pngB.width}x${pngB.height}`);
  }
  const { x0, y0, x1, y1 } = clampRoi(pngA.width, pngA.height, roi);
  let pixels = 0;
  let changedPixels = 0;
  let sumAbsDiff = 0;

  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const idx = (y * pngA.width + x) << 2;
      const dr = Math.abs(pngA.data[idx] - pngB.data[idx]);
      const dg = Math.abs(pngA.data[idx + 1] - pngB.data[idx + 1]);
      const db = Math.abs(pngA.data[idx + 2] - pngB.data[idx + 2]);
      const avgDiff = (dr + dg + db) / 3;
      pixels += 1;
      sumAbsDiff += avgDiff;
      if (avgDiff >= threshold) changedPixels += 1;
    }
  }

  return {
    pixels,
    changedPixels,
    changedFrac: pixels > 0 ? +(changedPixels / pixels).toFixed(4) : 0,
    meanAbsDiff: pixels > 0 ? +(sumAbsDiff / pixels).toFixed(2) : 0,
  };
}

/** Validate that a character ROI is lit, textured, and not collapsed into a black silhouette. */
export function evaluateNotBlackCharacter(roiMetrics, beforeMetrics = null) {
  const reasons = [];
  if (roiMetrics.p75Luma < 20) {
    reasons.push(`p75Luma=${roiMetrics.p75Luma} < 20`);
  }
  if (roiMetrics.nearBlackFrac >= 0.72) {
    reasons.push(`nearBlackFrac=${roiMetrics.nearBlackFrac} >= 0.72`);
  }
  if (roiMetrics.rgbStdDev < 4) {
    reasons.push(`rgbStdDev=${roiMetrics.rgbStdDev} < 4`);
  }
  const brightened = beforeMetrics ? roiMetrics.meanLuma > beforeMetrics.meanLuma + 0.5 : null;
  return {
    ok: reasons.length === 0,
    reasons,
    brightened,
  };
}

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Render a self-contained HTML summary report with check results and screenshot gallery. */
export function renderSmokeHtmlReport({ meta = {}, results = [], skipped = [], shots = [], invariants = [] } = {}) {
  const passedCount = results.filter((r) => r.ok).length;
  const failedCount = results.filter((r) => !r.ok).length;
  const skippedCount = skipped.length;
  const statusBadge = failedCount === 0 ? 'PASS' : 'FAIL';

  const rowHtml = [
    ...results.map((r) => `<tr>
      <td><span class="badge ${r.ok ? 'ok' : 'fail'}">${r.ok ? 'OK' : 'FAIL'}</span></td>
      <td>${escapeHtml(r.stage ?? '-')}</td>
      <td>${escapeHtml(r.label)}</td>
      <td>${escapeHtml(r.detail ?? '')}</td>
    </tr>`),
    ...skipped.map((s) => `<tr>
      <td><span class="badge skip">SKIP</span></td>
      <td>${escapeHtml(s.stage ?? '-')}</td>
      <td>${escapeHtml(s.label)}</td>
      <td>${escapeHtml(s.reason ?? '')}</td>
    </tr>`),
  ].join('\n');

  const invHtml = invariants.map((inv) => `<tr>
    <td><span class="badge ${inv.ok ? 'ok' : 'fail'}">${inv.ok ? 'OK' : 'FAIL'}</span></td>
    <td>${escapeHtml(inv.label)}</td>
    <td>${escapeHtml(inv.detail ?? '')}</td>
  </tr>`).join('\n');

  const galleryHtml = shots.map((sh) => `<figure>
    <a href="${escapeHtml(sh.file)}" target="_blank"><img src="${escapeHtml(sh.file)}" alt="${escapeHtml(sh.label ?? sh.file)}"></a>
    <figcaption>${escapeHtml(sh.label ?? sh.file)}</figcaption>
  </figure>`).join('\n');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Daggerfall Forever — Gameplay Smoke Report</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; background: #14161a; color: #e6e8ec; margin: 24px; }
  h1, h2 { margin: 0 0 12px; }
  .meta { color: #9aa3b2; font-size: 13px; margin-bottom: 18px; }
  .cards { display: flex; gap: 12px; margin-bottom: 20px; flex-wrap: wrap; }
  .card { background: #1d2128; border: 1px solid #2d3340; border-radius: 8px; padding: 12px 16px; min-width: 110px; }
  .card strong { display: block; font-size: 22px; margin-top: 4px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 24px; background: #1a1e24; }
  th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid #2a303b; font-size: 13px; }
  th { color: #9aa3b2; font-weight: 600; }
  .badge { display: inline-block; padding: 2px 8px; border-radius: 4px; font-weight: 700; font-size: 11px; }
  .badge.ok { background: #1b4332; color: #74c69d; }
  .badge.fail { background: #5c191d; color: #ff8fa3; }
  .badge.skip { background: #3b3522; color: #f6d55c; }
  .gallery { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 14px; }
  figure { margin: 0; background: #1d2128; border: 1px solid #2d3340; border-radius: 8px; overflow: hidden; }
  figure img { display: block; width: 100%; height: auto; }
  figcaption { padding: 8px 10px; font-size: 12px; color: #c7cdd8; }
</style>
</head>
<body>
  <h1>Daggerfall Forever — Gameplay Smoke (${escapeHtml(statusBadge)})</h1>
  <div class="meta">
    Duration: ${escapeHtml(meta.durationSec ?? '?')}s |
    ARENA2: ${escapeHtml(meta.arena2Path ?? 'n/a')} |
    Morrowind: ${escapeHtml(meta.morrowindPath ?? 'none (3D skipped)')}
  </div>
  <div class="cards">
    <div class="card"><span>Passed</span><strong>${passedCount}</strong></div>
    <div class="card"><span>Failed</span><strong>${failedCount}</strong></div>
    <div class="card"><span>Skipped</span><strong>${skippedCount}</strong></div>
    <div class="card"><span>Shots</span><strong>${shots.length}</strong></div>
  </div>
  <h2>Invariants</h2>
  <table>
    <thead><tr><th>Status</th><th>Invariant</th><th>Detail</th></tr></thead>
    <tbody>${invHtml}</tbody>
  </table>
  <h2>Stage Checks</h2>
  <table>
    <thead><tr><th>Status</th><th>Stage</th><th>Check</th><th>Detail</th></tr></thead>
    <tbody>${rowHtml}</tbody>
  </table>
  <h2>Screenshots</h2>
  <div class="gallery">${galleryHtml}</div>
</body>
</html>`;
}
