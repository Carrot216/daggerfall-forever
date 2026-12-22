// Stage 8: Static 3D Morrowind Props (`feat:mw-props-3d`).
// Render-only swap over existing floor-standing billboard placements:
// - Zero new physics colliders, navmesh changes, or loot hitbox changes.
// - Hides the classic billboard solely via `batch.castOnly = true` when the 3D prop is drawn.
// - Shares 1 GPU VBO + texture handles per unique NIF across the renderer, sorted by NIF at draw time.

import { getPref } from '../systems/uiPrefs.js';
import { isEnhanced } from '../systems/uiSkin.js';
import {
  loadMorrowindArchives,
  morrowindDataCount,
  morrowindDataGeneration,
} from './dataSource.js';
import { parseNif } from '../formats/morrowind/mwNifFile.js';
import { flattenNif } from '../formats/morrowind/mwNifMesh.js';
import { wrapModes, warningImage } from '../formats/morrowind/mwTexture.js';
import {
  hasModPropSpecs,
  getModPropVersion,
  resolveModPropSpec,
  decodeModPropTexture,
  drainRemovedModPropTemplateKeys,
} from '../systems/mods/modModelRegistry.js';
import {
  packFpArm,
  preloadArmTextures,
  collectArmTextures,
  acquireCharacterTexture,
  releaseCharacterTexture,
  nifBytes,
} from '../combat/fpArm.js';
import {
  MW_PROPS_BUDGET,
  MW_PROPS_RADIUS,
  mwPropSpecOf,
  measureNifPassBounds,
  computePropModelMatrix,
} from '../formats/morrowind/mwPropsMap.js';

const MAX_BUILDS_PER_FRAME = 2;
const MOVE_RESELECT_DIST_SQ = 1.5 * 1.5;

const PREVIEW_LIGHTS = Object.freeze([
  [210, 11, 0.55, 0.75], // Table Lantern
  [210, 27, 0.55, 0.75], // Lantern
]);

const PREVIEW_CLUTTER = Object.freeze([
  [205, 24, 0.85, 0.95], // Barrel
  [205, 25, 0.95, 1.1],  // Keg Barrel
  [205, 0, 0.7, 0.8],    // Sack
  [205, 22, 0.7, 0.7],   // Basket
  [205, 12, 0.35, 0.45], // Bottle
  [218, 0, 0.75, 1.0],   // Large Urn
  [218, 3, 0.5, 0.6],    // Blue Pot
  [200, 1, 0.35, 0.4],   // Metal Goblet
  [200, 18, 0.45, 0.55], // Pitcher
  [100, 17, 0.65, 0.55], // Skull Pile
]);

export function mwProps3dMode() {
  if (!isEnhanced()) return 'off';
  const raw = getPref('mwProps3d');
  if (raw === 'off' || raw === 'near' || raw === 'full') return raw;
  return 'near';
}

export function mwProps3dBudget() {
  return MW_PROPS_BUDGET[mwProps3dMode()] ?? 0;
}

export function mwProps3dRadius() {
  return MW_PROPS_RADIUS[mwProps3dMode()] ?? 0;
}

const _rendererCaches = new WeakMap(); // renderer -> { gen, templates: Map<nifPath, Entry>, version: number, archivesPromise: Promise|null, frameBuildStamp: number, frameBuilds: number }
let _globalFrameStamp = 0;
let _lastActiveLayer = null;

function releaseTemplateGpu(renderer, entry) {
  if (!entry?.mesh || !renderer) return;
  const m = entry.mesh;
  if (renderer.gl) {
    try { if (m.vao) renderer.gl.deleteVertexArray(m.vao); } catch { /* ignore */ }
    for (const b of m.buffers || []) {
      try { renderer.gl.deleteBuffer(b); } catch { /* ignore */ }
    }
  }
  for (const r of m.ranges || []) {
    if (r.tex) {
      try { releaseCharacterTexture(renderer, r.tex); } catch { /* ignore */ }
      r.tex = null;
    }
  }
  entry.mesh = null;
}

function cacheFor(renderer) {
  let c = _rendererCaches.get(renderer);
  const gen = morrowindDataGeneration();
  const curModVer = getModPropVersion();
  if (!c) {
    c = {
      gen,
      modVer: curModVer,
      templates: new Map(),
      version: 0,
      archivesPromise: null,
      archives: null,
      frameBuildStamp: -1,
      frameBuilds: 0,
    };
    _rendererCaches.set(renderer, c);
  } else {
    if (c.gen !== gen) {
      for (const entry of c.templates.values()) releaseTemplateGpu(renderer, entry);
      c.templates.clear();
      c.gen = gen;
      c.version++;
      c.archivesPromise = null;
      c.archives = null;
    }
    if (c.modVer !== curModVer) {
      const removed = drainRemovedModPropTemplateKeys();
      for (const key of removed) {
        const entry = c.templates.get(key);
        if (entry) {
          releaseTemplateGpu(renderer, entry);
          c.templates.delete(key);
        }
      }
      c.modVer = curModVer;
      c.version++;
    }
  }
  return c;
}

async function buildTemplate(renderer, cache, nifPath, genAtStart, spec = null) {
  const entry = cache.templates.get(nifPath);
  if (!entry) return;
  const fail = (reason) => {
    entry.status = 'failed';
    entry.error = reason || 'failed';
    cache.version++;
  };
  let mesh = null;
  try {
    // Mod API v2.3: static mod .nif prop (works with or without Morrowind Data Files)
    if (spec?.isMod && spec.source) {
      const pieces = spec.source.pieces;
      const bounds = spec.source.bounds;
      if (!pieces?.length || !bounds) {
        fail('invalid mod prop source');
        return;
      }
      const packed = packFpArm(pieces);
      mesh = renderer.createCharacterMesh(packed.packed, { uv: true, bounds: false });
      if (!mesh) {
        fail('createCharacterMesh returned null');
        return;
      }
      mesh.ranges = packed.ranges;
      let mwTextures = null;
      let mwArchivesTried = false;
      const decodedModTex = new Map();
      for (const r of mesh.ranges || []) {
        if (!r.textureFile) continue;
        let texEntry = decodedModTex.get(r.textureFile);
        if (texEntry === undefined) {
          texEntry = null;
          if (typeof spec.source.textureResolver === 'function') {
            try {
              const resolved = await spec.source.textureResolver(r.textureFile);
              if (resolved) {
                const path = typeof resolved === 'object' && resolved.path ? resolved.path : r.textureFile;
                const bytes = resolved instanceof Uint8Array || resolved instanceof ArrayBuffer ? resolved : resolved.bytes;
                if (bytes) {
                  const img = await decodeModPropTexture(path, bytes);
                  if (img?.mips) texEntry = { image: img };
                }
              }
            } catch {
              texEntry = null;
            }
          }
          if (!texEntry && morrowindDataCount() > 0) {
            if (!mwArchivesTried) {
              mwArchivesTried = true;
              try {
                if (!cache.archives) {
                  cache.archivesPromise ??= loadMorrowindArchives().catch(() => null);
                  cache.archives = await cache.archivesPromise;
                }
                if (cache.archives?.length) {
                  await preloadArmTextures(pieces, cache.archives, genAtStart);
                  mwTextures = collectArmTextures(pieces, cache.archives, genAtStart);
                }
              } catch {
                mwTextures = null;
              }
            }
            texEntry = mwTextures?.get(r.textureFile) ?? null;
          }
          if (!texEntry) {
            texEntry = { image: warningImage() };
          }
          decodedModTex.set(r.textureFile, texEntry);
        }
        if (texEntry?.image?.mips) {
          const m = r.piece?.material;
          r.tex = acquireCharacterTexture(renderer, texEntry.image.mips, wrapModes(m ? m.clampMode : 3));
          r.alphaCut = m && m.alphaTest ? (m.alphaThreshold || 0) / 255 : 0;
        }
      }
      if (cache.templates.get(nifPath) !== entry) {
        releaseTemplateGpu(renderer, { mesh });
        return;
      }
      entry.mesh = mesh;
      entry.bounds = bounds;
      entry.status = 'ready';
      entry.error = null;
      cache.version++;
      return;
    }

    if (!cache.archives) {
      cache.archivesPromise ??= loadMorrowindArchives().catch(() => null);
      cache.archives = await cache.archivesPromise;
    }
    if (cache.gen !== genAtStart || morrowindDataGeneration() !== genAtStart) return;
    const archives = cache.archives;
    if (!archives || !archives.length) {
      fail('no Morrowind archives');
      return;
    }
    const arc = archives.find((a) => a.has(nifPath));
    if (!arc) {
      fail('nif not found in archives');
      return;
    }
    if (typeof arc.load === 'function') {
      await arc.load(nifPath);
      if (cache.gen !== genAtStart || morrowindDataGeneration() !== genAtStart) return;
    }
    const bytes = nifBytes(arc, nifPath);
    if (!bytes) {
      fail('empty nif bytes');
      return;
    }
    const batches = flattenNif(parseNif(bytes));
    if (!batches || !batches.length) {
      fail('empty nif batches');
      return;
    }
    if (batches.some((b) => b.skinned)) {
      fail('skinned nif unsupported');
      return;
    }
    const pieces = batches
      .filter((b) => b.positions && b.indices && b.indices.length > 0)
      .map((b) => ({ ...b, slot: 'prop', mirrored: false }));
    if (!pieces.length) {
      fail('no geometry pieces');
      return;
    }
    const bounds = measureNifPassBounds(pieces);
    if (!bounds) {
      fail('invalid prop bounds');
      return;
    }
    await preloadArmTextures(pieces, archives, genAtStart);
    if (cache.gen !== genAtStart || morrowindDataGeneration() !== genAtStart) return;
    const textures = collectArmTextures(pieces, archives, genAtStart);
    const packed = packFpArm(pieces);
    mesh = renderer.createCharacterMesh(packed.packed, { uv: true, bounds: false });
    if (!mesh) {
      fail('createCharacterMesh returned null');
      return;
    }
    mesh.ranges = packed.ranges;
    for (const r of mesh.ranges || []) {
      if (!r.textureFile) continue;
      const texEntry = textures.get(r.textureFile);
      if (!texEntry?.image?.mips) continue;
      const m = r.piece?.material;
      r.tex = acquireCharacterTexture(renderer, texEntry.image.mips, wrapModes(m ? m.clampMode : 3));
      r.alphaCut = m && m.alphaTest ? (m.alphaThreshold || 0) / 255 : 0;
    }
    if (cache.gen !== genAtStart || morrowindDataGeneration() !== genAtStart) {
      releaseTemplateGpu(renderer, { mesh });
      return;
    }
    entry.mesh = mesh;
    entry.bounds = bounds;
    entry.status = 'ready';
    entry.error = null;
    cache.version++;
  } catch (err) {
    if (mesh) releaseTemplateGpu(renderer, { mesh });
    fail(String(err?.message || err));
  }
}

function requestTemplate(renderer, cache, nifPath, spec = null) {
  let entry = cache.templates.get(nifPath);
  if (entry) return entry;
  if (cache.frameBuildStamp !== _globalFrameStamp) {
    cache.frameBuildStamp = _globalFrameStamp;
    cache.frameBuilds = 0;
  }
  if (cache.frameBuilds >= MAX_BUILDS_PER_FRAME) return null;
  cache.frameBuilds++;
  entry = { status: 'loading', mesh: null, bounds: null, error: null };
  cache.templates.set(nifPath, entry);
  void buildTemplate(renderer, cache, nifPath, cache.gen, spec);
  return entry;
}

/**
 * Create a per-scene static 3D prop layer.
 * Zero-GC draw loop; amortized distance & budget re-selection.
 */
export function createMwPropsLayer(renderer, { getCache = cacheFor, getBudget = mwProps3dBudget, getRadius = mwProps3dRadius, hasData = () => morrowindDataCount() > 0 } = {}) {
  /** @type {Array<{ spec: any, batch: any, base: number[], size: { w: number, h: number }, modelMatrix: Float32Array, matrixBounds: any, distSq: number, active: boolean, isHidden: (() => boolean)|null, wasHidden: boolean, preview: boolean }>} */
  const placements = [];
  const _candidates = [];
  const _activeDraw = [];
  let _hasDynamicHide = false;
  let _selValid = false;
  let _lastBudget = -1;
  let _lastRadius = -1;
  let _lastTplVer = -1;
  let _lastEyeX = NaN;
  let _lastEyeY = NaN;
  let _lastEyeZ = NaN;
  let _destroyed = false;

  const layer = {
    add(archive, record, batch, base, size, opts = null) {
      if (_destroyed || !batch || !base || typeof base.length !== 'number' || base.length < 3) return false;
      if (!Number.isFinite(base[0]) || !Number.isFinite(base[1]) || !Number.isFinite(base[2])) return false;
      const spec = resolveModPropSpec(archive, record) ?? mwPropSpecOf(archive, record);
      if (!spec) return false;
      const isHidden = typeof opts?.isHidden === 'function' ? opts.isHidden : null;
      const wasHidden = isHidden ? Boolean(isHidden()) : false;
      if (isHidden) _hasDynamicHide = true;
      placements.push({
        spec,
        isMod: Boolean(spec.isMod),
        batch,
        base: [base[0], base[1], base[2]],
        size: { w: Number(size?.w) || 1, h: Number(size?.h) || 1 },
        modelMatrix: new Float32Array(16),
        matrixBounds: null,
        distSq: 0,
        active: false,
        isHidden,
        wasHidden,
        preview: Boolean(opts?.preview),
      });
      _selValid = false;
      return true;
    },

    clearPreview() {
      let removed = 0;
      for (let i = placements.length - 1; i >= 0; i--) {
        if (!placements[i].preview) continue;
        const p = placements[i];
        p.active = false;
        if (p.batch) p.batch.castOnly = false;
        placements.splice(i, 1);
        removed++;
      }
      if (removed > 0) _selValid = false;
      return removed;
    },

    spawnPreview(pos, yaw = 0, group = 'lights') {
      if (_destroyed) return { ok: false, error: 'Prop layer destroyed.' };
      if (!pos || typeof pos.length !== 'number' || pos.length < 3 || !Number.isFinite(pos[0]) || !Number.isFinite(pos[1]) || !Number.isFinite(pos[2])) {
        return { ok: false, error: 'Player position unavailable.' };
      }
      layer.clearPreview();
      const y = Number.isFinite(yaw) ? yaw : 0;
      const fwdX = Math.sin(y), fwdZ = Math.cos(y);
      const rightX = Math.cos(y), rightZ = -Math.sin(y);
      const mode = String(group || 'lights').toLowerCase();
      const rows = mode === 'all'
        ? [{ list: PREVIEW_LIGHTS, dist: 2.6 }, { list: PREVIEW_CLUTTER, dist: 4.2 }]
        : [{ list: mode === 'clutter' ? PREVIEW_CLUTTER : PREVIEW_LIGHTS, dist: 2.6 }];
      const labels = [];
      for (const row of rows) {
        const half = (row.list.length - 1) * 0.5;
        for (let i = 0; i < row.list.length; i++) {
          const [arc, rec, w, h] = row.list[i];
          const off = (i - half) * 0.95;
          const bx = pos[0] + fwdX * row.dist + rightX * off;
          const by = pos[1];
          const bz = pos[2] + fwdZ * row.dist + rightZ * off;
          const spec = mwPropSpecOf(arc, rec);
          if (!spec) continue;
          const dummyBatch = { castOnly: false, _dead: false };
          if (layer.add(arc, rec, dummyBatch, [bx, by, bz], { w, h }, { preview: true })) {
            labels.push(`${arc}_${rec} (${spec.label})`);
          }
        }
      }
      return { ok: true, count: labels.length, labels };
    },

    offsetAll(dx, dy, dz) {
      if (!placements.length) return;
      for (let i = 0; i < placements.length; i++) {
        const p = placements[i];
        p.base[0] += dx;
        p.base[1] += dy;
        p.base[2] += dz;
        if (p.matrixBounds) {
          p.modelMatrix[12] += dx;
          p.modelMatrix[13] += dy;
          p.modelMatrix[14] += dz;
        }
      }
      _selValid = false;
    },

    draw(eye) {
      if (_destroyed || !renderer || !placements.length) return 0;
      const modOn = hasModPropSpecs();
      const rawBudget = getBudget();
      const mwOn = hasData() && rawBudget > 0;
      if (!mwOn && !modOn) {
        if (_activeDraw.length > 0) {
          for (let i = 0; i < _activeDraw.length; i++) {
            const p = _activeDraw[i];
            p.active = false;
            if (p.batch) p.batch.castOnly = false;
          }
          _activeDraw.length = 0;
        }
        const existingCache = _rendererCaches.get(renderer);
        if (existingCache && existingCache.modVer !== getModPropVersion()) {
          getCache(renderer);
        }
        _lastBudget = 0;
        _selValid = !hasData();
        return 0;
      }
      _globalFrameStamp++;
      _lastActiveLayer = layer;
      const budget = mwOn ? rawBudget : MW_PROPS_BUDGET.near;
      if (!(budget > 0)) return 0;

      if (!eye || typeof eye.length !== 'number' || eye.length < 3 || !Number.isFinite(eye[0]) || !Number.isFinite(eye[1]) || !Number.isFinite(eye[2])) {
        return 0;
      }

      const cache = getCache(renderer);
      const radius = Math.max(0, Number(mwOn ? getRadius() : MW_PROPS_RADIUS.near) || 0);
      const maxRadiusSq = radius * radius;
      const ex = eye[0], ey = eye[1], ez = eye[2];
      const movedSq = Number.isFinite(_lastEyeX)
        ? (ex - _lastEyeX) * (ex - _lastEyeX) + (ey - _lastEyeY) * (ey - _lastEyeY) + (ez - _lastEyeZ) * (ez - _lastEyeZ)
        : Infinity;

      if (_hasDynamicHide) {
        for (let i = 0; i < placements.length; i++) {
          const p = placements[i];
          if (!p.isHidden) continue;
          const h = Boolean(p.isHidden());
          if (h !== p.wasHidden) {
            p.wasHidden = h;
            _selValid = false;
          }
        }
      }

      if (!_selValid || budget !== _lastBudget || radius !== _lastRadius || cache.version !== _lastTplVer || movedSq > MOVE_RESELECT_DIST_SQ) {
        _lastBudget = budget;
        _lastRadius = radius;
        _lastTplVer = cache.version;
        _lastEyeX = ex;
        _lastEyeY = ey;
        _lastEyeZ = ez;
        _selValid = true;

        _candidates.length = 0;
        for (let i = 0; i < placements.length; i++) {
          const p = placements[i];
          if ((!p.isMod && !mwOn) || p.batch?._dead || p.isHidden?.()) {
            if (p.active) {
              p.active = false;
              if (p.batch) p.batch.castOnly = false;
            }
            continue;
          }
          const dx = p.base[0] - ex;
          const dy = p.base[1] - ey;
          const dz = p.base[2] - ez;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 <= maxRadiusSq) {
            p.distSq = d2;
            _candidates.push(p);
          } else if (p.active) {
            p.active = false;
            if (p.batch) p.batch.castOnly = false;
          }
        }

        if (_candidates.length > 1) {
          _candidates.sort((a, b) => a.distSq - b.distSq);
        }

        _activeDraw.length = 0;
        const limit = Math.min(budget, _candidates.length);
        for (let i = 0; i < _candidates.length; i++) {
          const p = _candidates[i];
          if (i < limit) {
            const tpl = requestTemplate(renderer, cache, p.spec.nif, p.spec);
            if (tpl && tpl.status === 'ready' && tpl.mesh && tpl.bounds) {
              if (p.matrixBounds !== tpl.bounds) {
                const ok = computePropModelMatrix(p.base, p.size, tpl.bounds, p.spec, p.modelMatrix);
                p.matrixBounds = ok ? tpl.bounds : null;
              }
              if (p.matrixBounds) {
                p.active = true;
                if (p.batch) p.batch.castOnly = true;
                _activeDraw.push(p);
                continue;
              }
            } else if (!tpl) {
              // Throttled by MAX_BUILDS_PER_FRAME -> re-evaluate on next frame
              _selValid = false;
            }
          }
          if (p.active) {
            p.active = false;
            if (p.batch) p.batch.castOnly = false;
          }
        }

        if (_activeDraw.length > 1) {
          _activeDraw.sort((a, b) => (a.spec.nif < b.spec.nif ? -1 : a.spec.nif > b.spec.nif ? 1 : 0));
        }
      }

      let drawn = 0;
      for (let i = 0; i < _activeDraw.length; i++) {
        const p = _activeDraw[i];
        if (!p.active || p.batch?._dead || p.isHidden?.()) continue;
        const tpl = cache.templates.get(p.spec.nif);
        if (!tpl || tpl.status !== 'ready' || !tpl.mesh) continue;
        renderer.drawCharacter(tpl.mesh, p.modelMatrix, { shadow: false });
        drawn++;
      }
      return drawn;
    },

    status() {
      const cache = renderer ? _rendererCaches.get(renderer) : null;
      let ready = 0, loading = 0, failed = 0;
      const errors = [];
      if (cache) {
        for (const [nif, e] of cache.templates.entries()) {
          if (e.status === 'ready') ready++;
          else if (e.status === 'loading') loading++;
          else if (e.status === 'failed') {
            failed++;
            if (errors.length < 3) errors.push(`${nif}: ${e.error || 'failed'}`);
          }
        }
      }
      return {
        mode: mwProps3dMode(),
        budget: getBudget(),
        radius: getRadius(),
        total: placements.length,
        active: _activeDraw.length,
        templatesReady: ready,
        templatesLoading: loading,
        templatesFailed: failed,
        errors,
      };
    },

    destroy() {
      _destroyed = true;
      for (let i = 0; i < placements.length; i++) {
        const p = placements[i];
        p.active = false;
        if (p.batch) p.batch.castOnly = false;
      }
      placements.length = 0;
      _candidates.length = 0;
      _activeDraw.length = 0;
      if (_lastActiveLayer === layer) _lastActiveLayer = null;
    },
  };

  _lastActiveLayer = layer;
  return layer;
}

export function mwPropsStatus() {
  if (_lastActiveLayer) return _lastActiveLayer.status();
  return {
    mode: mwProps3dMode(),
    budget: mwProps3dBudget(),
    radius: mwProps3dRadius(),
    total: 0,
    active: 0,
    templatesReady: 0,
    templatesLoading: 0,
    templatesFailed: 0,
    errors: [],
  };
}

export function spawnMwPropsPreview(pos, yaw = 0, group = 'lights') {
  if (!_lastActiveLayer) return { ok: false, error: 'No active prop layer (enter an interior, tavern, or dungeon first).' };
  return _lastActiveLayer.spawnPreview(pos, yaw, group);
}

export function clearMwPropsPreview() {
  if (!_lastActiveLayer) return 0;
  return _lastActiveLayer.clearPreview();
}
