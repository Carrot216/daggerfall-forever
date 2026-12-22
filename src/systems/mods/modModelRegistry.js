// @ts-check
// DFF MOD 3D MODEL REGISTRY (Mod API v2.3 — Pass 4)
//
// Pure-leaf module (zero circular imports with audio/music/items/scenes):
// 1. Static .nif flat-to-3D prop sources and mappings (consumed by src/scenes/mwProps3d.js).
// 2. Custom ARCH3D mesh & texture-remap alias wrappers (isolated mod layer in src/world/customModels.js).
// 3. Strict anti-NaN, vertex/index budget, and skinned-NIF rejection guards.

import { parseNif } from '../../formats/morrowind/mwNifFile.js';
import { flattenNif } from '../../formats/morrowind/mwNifMesh.js';
import { measureNifPassBounds } from '../../formats/morrowind/mwPropsMap.js';
import { decodeTextureImage, normalizeVfsPath } from '../../formats/morrowind/mwTexture.js';
import {
  registerModCustomModel,
  unregisterModCustomModel,
  registerModModelAlias,
  unregisterModModelAlias,
  clearModCustomModelsForMod,
  clearDataModCustomModels,
  emptyModel,
} from '../../world/customModels.js';
import { decodePng } from '../textureReplacement.js';

export const MAX_MOD_NIF_VERTICES = 65535;
export const MAX_MOD_NIF_INDICES = 196608;

/** @type {Map<string, any>} */
const _propSources = new Map(); // `${origin}:${modId}:${sourceId}` -> source record
/** @type {Map<string, any>} */
const _propMappings = new Map(); // `${origin}:${modId}:${archive}_${record}` -> mapping record
/** @type {Set<string>} */
const _removedTemplateKeys = new Set();

let _propVersion = 0;
let _batchDepth = 0;
let _batchDirty = false;

function bumpPropVersion() {
  if (_batchDepth > 0) {
    _batchDirty = true;
    return;
  }
  _propVersion++;
}

/**
 * Begin a reload batch: defers `_propVersion` bump until `endModModelBatch()`.
 */
export function beginModModelBatch() {
  _batchDepth++;
}

/**
 * End a reload batch and bump `_propVersion` once if anything changed.
 */
export function endModModelBatch() {
  if (_batchDepth > 0) _batchDepth--;
  if (_batchDepth === 0 && _batchDirty) {
    _batchDirty = false;
    _propVersion++;
  }
}

/**
 * Parse and validate raw static `.nif` bytes for flat-to-3D prop replacement.
 * Rejects skinned NIFs, corrupt archives, NaN geometry, and oversize meshes.
 * @param {Uint8Array|ArrayBuffer|ArrayBufferView} bytes
 * @param {string} [name='custom.nif']
 */
export function parseStaticNifBytes(bytes, name = 'custom.nif') {
  try {
    let u8 = null;
    if (bytes instanceof Uint8Array) {
      u8 = bytes;
    } else if (bytes instanceof ArrayBuffer) {
      u8 = new Uint8Array(bytes);
    } else if (ArrayBuffer.isView(bytes)) {
      const view = /** @type {ArrayBufferView} */ (bytes);
      u8 = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
    }
    if (!u8 || u8.byteLength === 0) {
      return { ok: false, error: 'NIF bytes must be a non-empty Uint8Array or ArrayBuffer.' };
    }

    const nif = parseNif(u8);
    if (!nif || !Array.isArray(nif.records) || nif.records.length === 0) {
      return { ok: false, error: 'Invalid or empty NIF archive.' };
    }

    const batches = flattenNif(nif);
    if (!Array.isArray(batches) || batches.length === 0) {
      return { ok: false, error: 'NIF contains no drawable mesh batches.' };
    }
    if (batches.some((b) => b && b.skinned)) {
      return {
        ok: false,
        skinned: true,
        error: 'Skinned NIFs are not supported for static props; use an unskinned mesh.',
      };
    }

    const pieces = [];
    let vertexCount = 0;
    let indexCount = 0;
    const texSet = new Set();

    for (const b of batches) {
      if (!b?.positions || !b?.indices || b.indices.length === 0) continue;
      if (b.positions.length % 3 !== 0) {
        return { ok: false, error: 'NIF position buffer length is not divisible by 3.' };
      }
      for (let i = 0; i < b.positions.length; i++) {
        if (!Number.isFinite(b.positions[i])) {
          return { ok: false, error: 'NIF contains non-finite vertex coordinates.' };
        }
      }
      vertexCount += b.positions.length / 3;
      indexCount += b.indices.length;
      if (vertexCount > MAX_MOD_NIF_VERTICES) {
        return { ok: false, error: `NIF exceeds vertex limit (${vertexCount} > ${MAX_MOD_NIF_VERTICES}).` };
      }
      if (indexCount > MAX_MOD_NIF_INDICES) {
        return { ok: false, error: `NIF exceeds index limit (${indexCount} > ${MAX_MOD_NIF_INDICES}).` };
      }
      const texFile = b.textureFile || b.material?.texture || null;
      if (typeof texFile === 'string' && texFile.trim()) {
        texSet.add(normalizeVfsPath(texFile));
      }
      pieces.push({ ...b, slot: 'prop', mirrored: false });
    }

    if (pieces.length === 0) {
      return { ok: false, error: 'NIF contains no geometry pieces.' };
    }
    const bounds = measureNifPassBounds(pieces);
    if (!bounds) {
      return { ok: false, error: 'NIF produced invalid or degenerate bounds.' };
    }

    return {
      ok: true,
      name: String(name || 'custom.nif'),
      pieces,
      bounds,
      textureFiles: Array.from(texSet),
      vertexCount,
      indexCount,
      skinned: false,
    };
  } catch (err) {
    return { ok: false, error: err?.message ?? String(err) };
  }
}

/**
 * Strictly validate custom ARCH3D mesh data before exposing it to WebGL2 buffers.
 * @param {Record<string, any>} mesh
 */
export function validateCustomMeshData(mesh) {
  if (!mesh || typeof mesh !== 'object') {
    return { ok: false, error: 'Custom mesh must be an object.' };
  }
  const posRaw = mesh.positions;
  const normRaw = mesh.normals;
  const uvRaw = mesh.uvs;
  const idxRaw = mesh.indices;
  const subRaw = mesh.subMeshes;

  if (!posRaw || typeof posRaw.length !== 'number' || posRaw.length < 3 || posRaw.length % 3 !== 0) {
    return { ok: false, error: 'positions must be a non-empty array with length divisible by 3.' };
  }
  const vertCount = posRaw.length / 3;
  if (vertCount > MAX_MOD_NIF_VERTICES) {
    return { ok: false, error: `Mesh exceeds vertex limit (${vertCount} > ${MAX_MOD_NIF_VERTICES}).` };
  }
  if (!normRaw || normRaw.length !== posRaw.length) {
    return { ok: false, error: 'normals must match positions length.' };
  }
  if (!uvRaw || uvRaw.length !== vertCount * 2) {
    return { ok: false, error: 'uvs must have length equal to vertexCount * 2.' };
  }
  if (!idxRaw || typeof idxRaw.length !== 'number' || idxRaw.length === 0) {
    return { ok: false, error: 'indices must be a non-empty array.' };
  }
  if (idxRaw.length > MAX_MOD_NIF_INDICES) {
    return { ok: false, error: `Mesh exceeds index limit (${idxRaw.length} > ${MAX_MOD_NIF_INDICES}).` };
  }
  if (!Array.isArray(subRaw) || subRaw.length === 0) {
    return { ok: false, error: 'subMeshes must be a non-empty array.' };
  }

  const positions = posRaw instanceof Float32Array ? posRaw : new Float32Array(posRaw);
  const normals = normRaw instanceof Float32Array ? normRaw : new Float32Array(normRaw);
  const uvs = uvRaw instanceof Float32Array ? uvRaw : new Float32Array(uvRaw);
  const indices = idxRaw instanceof Uint32Array || idxRaw instanceof Uint16Array ? idxRaw : new Uint32Array(idxRaw);

  for (let i = 0; i < positions.length; i++) {
    if (!Number.isFinite(positions[i])) return { ok: false, error: 'positions contains non-finite value.' };
  }
  for (let i = 0; i < normals.length; i++) {
    if (!Number.isFinite(normals[i])) return { ok: false, error: 'normals contains non-finite value.' };
  }
  for (let i = 0; i < uvs.length; i++) {
    if (!Number.isFinite(uvs[i])) return { ok: false, error: 'uvs contains non-finite value.' };
  }
  for (let i = 0; i < indices.length; i++) {
    const v = indices[i];
    if (!Number.isInteger(v) || v < 0 || v >= vertCount) {
      return { ok: false, error: `indices[${i}]=${v} is out of bounds [0, ${vertCount - 1}].` };
    }
  }

  const subMeshes = [];
  for (let i = 0; i < subRaw.length; i++) {
    const sm = subRaw[i];
    if (!sm || typeof sm !== 'object') {
      return { ok: false, error: `subMeshes[${i}] must be an object.` };
    }
    const arc = Number(sm.textureArchive);
    const rec = Number(sm.textureRecord);
    const start = Number(sm.start ?? 0);
    const count = Number(sm.count ?? 0);
    if (!Number.isInteger(arc) || arc < 0 || !Number.isInteger(rec) || rec < 0) {
      return { ok: false, error: `subMeshes[${i}] requires non-negative integer textureArchive and textureRecord.` };
    }
    if (!Number.isInteger(start) || start < 0 || !Number.isInteger(count) || count <= 0 || start + count > indices.length) {
      return { ok: false, error: `subMeshes[${i}] start/count out of range for indices length ${indices.length}.` };
    }
    subMeshes.push({ ...sm, textureArchive: arc, textureRecord: rec, start, count });
  }

  const doors = [];
  if (Array.isArray(mesh.doors)) {
    for (let i = 0; i < mesh.doors.length; i++) {
      const d = mesh.doors[i];
      if (!d || typeof d !== 'object') continue;
      if (d.position && (!Number.isFinite(d.position[0]) || !Number.isFinite(d.position[1]) || !Number.isFinite(d.position[2]))) {
        return { ok: false, error: `doors[${i}] has non-finite position.` };
      }
      doors.push(d);
    }
  }

  return {
    ok: true,
    mesh: { positions, normals, uvs, indices, subMeshes, doors },
  };
}

/**
 * Decode a mod-provided prop texture (`.png`, `.webp`, `.dds`, `.tga`, `.bmp`) into
 * the `{ width, height, mips: [{ width, height, rgba }] }` format expected by `mwProps3d.js`.
 * Never throws; returns `null` on failure.
 * @param {string} texPath
 * @param {Uint8Array|ArrayBuffer} bytes
 * @param {{ decodePngFn?: Function }} [opts]
 */
export async function decodeModPropTexture(texPath, bytes, { decodePngFn = decodePng } = {}) {
  try {
    const u8 = bytes instanceof Uint8Array ? bytes : (bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : null);
    if (!u8 || u8.byteLength === 0) return null;
    const lower = String(texPath || '').toLowerCase();
    if (lower.endsWith('.png') || lower.endsWith('.webp')) {
      const img = await decodePngFn(u8);
      if (!img || !(img.width > 0) || !(img.height > 0) || !img.data) return null;
      const rgba = img.data instanceof Uint8Array ? img.data : new Uint8Array(img.data);
      return { width: img.width, height: img.height, mips: [{ width: img.width, height: img.height, rgba }] };
    }
    return decodeTextureImage(texPath, u8);
  } catch {
    return null;
  }
}

/**
 * Register a static `.nif` prop source owned by a mod.
 * @param {string} modId
 * @param {string} sourceId
 * @param {Uint8Array|ArrayBuffer|Record<string, any>} bytesOrParsed
 * @param {{ textureResolver?: Function|null, priority?: number, origin?: 'plugin'|'data' }} [opts]
 */
export function registerModPropNif(modId, sourceId, bytesOrParsed, opts = {}) {
  if (!modId || typeof sourceId !== 'string' || !sourceId.trim()) {
    return { ok: false, error: 'Valid modId and sourceId are required.' };
  }
  const cleanId = sourceId.trim();
  const origin = opts.origin === 'data' ? 'data' : 'plugin';
  const priority = Number.isFinite(Number(opts.priority)) ? Number(opts.priority) : 100;

  let parsed = null;
  if (bytesOrParsed instanceof Uint8Array || bytesOrParsed instanceof ArrayBuffer || ArrayBuffer.isView(bytesOrParsed)) {
    parsed = parseStaticNifBytes(bytesOrParsed, `${modId}:${cleanId}`);
    if (!parsed.ok) return parsed;
  } else if (
    bytesOrParsed &&
    typeof bytesOrParsed === 'object' &&
    Array.isArray(bytesOrParsed.pieces) &&
    bytesOrParsed.pieces.length > 0 &&
    bytesOrParsed.bounds
  ) {
    const b = bytesOrParsed.bounds;
    if (!(b.h > 0) || !Number.isFinite(b.w) || !Number.isFinite(b.d)) {
      return { ok: false, error: 'Parsed NIF source has invalid bounds.' };
    }
    parsed = {
      ok: true,
      name: String(bytesOrParsed.name || `${modId}:${cleanId}`),
      pieces: bytesOrParsed.pieces,
      bounds: b,
      textureFiles: Array.isArray(bytesOrParsed.textureFiles) ? bytesOrParsed.textureFiles : [],
    };
  } else {
    return { ok: false, error: 'Expected Uint8Array, ArrayBuffer, or parsed static NIF object.' };
  }

  const key = `${origin}:${modId}:${cleanId}`;
  const fullId = `${modId}:${cleanId}`;
  _propSources.set(key, {
    key,
    modId,
    sourceId: cleanId,
    fullId,
    origin,
    priority,
    pieces: parsed.pieces,
    bounds: parsed.bounds,
    textureFiles: parsed.textureFiles,
    textureResolver: typeof opts.textureResolver === 'function' ? opts.textureResolver : null,
  });
  _removedTemplateKeys.delete(`mod:${key}`);
  bumpPropVersion();
  return { ok: true, id: cleanId, fullId, textureFiles: [...parsed.textureFiles] };
}

/**
 * Unregister a mod static `.nif` prop source.
 */
export function unregisterModPropNif(modId, sourceId, { origin = 'plugin' } = {}) {
  if (!modId || !sourceId) return false;
  const orig = origin === 'data' ? 'data' : 'plugin';
  const key = `${orig}:${modId}:${String(sourceId).trim()}`;
  const deleted = _propSources.delete(key);
  if (deleted) {
    _removedTemplateKeys.add(`mod:${key}`);
    bumpPropVersion();
  }
  return deleted;
}

function getModPropSource(modId, sourceId) {
  if (!sourceId || typeof sourceId !== 'string') return null;
  const clean = sourceId.trim();
  if (!clean) return null;
  if (modId) {
    const p = _propSources.get(`plugin:${modId}:${clean}`);
    if (p) return p;
    const d = _propSources.get(`data:${modId}:${clean}`);
    if (d) return d;
  }
  if (clean.includes(':')) {
    for (const src of _propSources.values()) {
      if (src.fullId === clean) return src;
    }
  }
  return null;
}

/**
 * Map a Daggerfall flat (`archive`, `record`) to a registered mod static `.nif` prop source.
 * @param {string} modId
 * @param {{ archive: number, record: number, sourceId: string, scaleBias?: number, gridYaw?: boolean, label?: string, priority?: number, origin?: 'plugin'|'data' }} opts
 */
export function setModPropMapping(modId, opts) {
  if (!modId || !opts || typeof opts !== 'object') {
    return { ok: false, error: 'Invalid prop mapping options.' };
  }
  const archive = Number(opts.archive);
  const record = Number(opts.record);
  const sourceId = typeof opts.sourceId === 'string' ? opts.sourceId.trim() : '';
  if (!Number.isInteger(archive) || archive < 0 || !Number.isInteger(record) || record < 0 || !sourceId) {
    return { ok: false, error: 'archive, record (non-negative integers), and sourceId are required.' };
  }
  const origin = opts.origin === 'data' ? 'data' : 'plugin';
  const priority = Number.isFinite(Number(opts.priority)) ? Number(opts.priority) : 100;
  const scaleBias = Number.isFinite(Number(opts.scaleBias)) && Number(opts.scaleBias) > 0 ? Number(opts.scaleBias) : 1.0;
  const key = `${origin}:${modId}:${archive}_${record}`;
  _propMappings.set(key, {
    key,
    modId,
    origin,
    archive,
    record,
    sourceId,
    scaleBias,
    gridYaw: Boolean(opts.gridYaw),
    label: typeof opts.label === 'string' && opts.label.trim() ? opts.label.trim() : sourceId,
    priority,
  });
  bumpPropVersion();
  return { ok: true };
}

export function clearModPropMapping(modId, archive, record, { origin = 'plugin' } = {}) {
  if (!modId) return false;
  const orig = origin === 'data' ? 'data' : 'plugin';
  const key = `${orig}:${modId}:${Number(archive)}_${Number(record)}`;
  const deleted = _propMappings.delete(key);
  if (deleted) bumpPropVersion();
  return deleted;
}

export function listModPropMappings(modId = null) {
  const out = [];
  for (const m of _propMappings.values()) {
    if (modId && m.modId !== modId) continue;
    out.push({
      modId: m.modId,
      archive: m.archive,
      record: m.record,
      sourceId: m.sourceId,
      scaleBias: m.scaleBias,
      gridYaw: m.gridYaw,
      label: m.label,
      priority: m.priority,
      origin: m.origin,
    });
  }
  return out;
}

export const hasModPropSpecs = () => _propMappings.size > 0 && _propSources.size > 0;
export const getModPropVersion = () => _propVersion;

export function drainRemovedModPropTemplateKeys() {
  if (_removedTemplateKeys.size === 0) return [];
  const out = Array.from(_removedTemplateKeys);
  _removedTemplateKeys.clear();
  return out;
}

/**
 * Resolve highest-priority mod static prop spec for `(archive, record)`, or `null`.
 */
export function resolveModPropSpec(archive, record) {
  if (_propMappings.size === 0 || _propSources.size === 0) return null;
  const a = Number(archive);
  const r = Number(record);
  let best = null;
  let bestSrc = null;
  for (const m of _propMappings.values()) {
    if (m.archive !== a || m.record !== r) continue;
    const src = getModPropSource(m.modId, m.sourceId);
    if (!src) continue;
    if (!best || m.priority >= best.priority) {
      best = m;
      bestSrc = src;
    }
  }
  if (!best || !bestSrc) return null;
  return {
    isMod: true,
    modId: best.modId,
    sourceId: best.sourceId,
    nif: `mod:${bestSrc.key}`,
    label: best.label,
    gridYaw: best.gridYaw,
    scaleBias: best.scaleBias,
    source: bestSrc,
  };
}

/**
 * Register a validated custom ARCH3D mesh in the isolated mod layer.
 */
export function registerModMesh(modId, modelId, meshOrBuilder, { climateFree = false, priority = 100, origin = 'plugin' } = {}) {
  const numId = Number(modelId);
  if (!modId || !Number.isFinite(numId) || numId < 0) {
    return { ok: false, error: 'Valid modId and non-negative modelId are required.' };
  }
  let buildFn = null;
  if (typeof meshOrBuilder === 'function') {
    buildFn = (ctx) => {
      try {
        const res = meshOrBuilder(ctx);
        const check = validateCustomMeshData(res);
        if (!check.ok) {
          console.warn(`[ModModels] Invalid mesh returned by '${modId}' for model ${numId}: ${check.error}`);
          return emptyModel();
        }
        return check.mesh;
      } catch (err) {
        console.warn(`[ModModels] Mesh builder error in '${modId}' for model ${numId}:`, err?.message ?? err);
        return emptyModel();
      }
    };
  } else {
    const check = validateCustomMeshData(meshOrBuilder);
    if (!check.ok) return check;
    const validated = check.mesh;
    buildFn = () => validated;
  }

  const ok = registerModCustomModel(modId, numId, buildFn, { climateFree, priority, origin });
  return ok ? { ok: true, modelId: numId } : { ok: false, error: 'Failed to register custom model.' };
}

export function unregisterModMesh(modId, modelId, { origin = 'plugin' } = {}) {
  return unregisterModCustomModel(modId, modelId, { origin });
}

export function registerModAlias(modId, modelId, spec, { priority = 100, origin = 'plugin' } = {}) {
  if (!modId || !spec || typeof spec !== 'object' || !Number.isFinite(Number(spec.model))) {
    return { ok: false, error: 'Valid modId, modelId, and spec.model are required.' };
  }
  const ok = registerModModelAlias(modId, modelId, {
    model: Number(spec.model),
    remap: spec.remap && typeof spec.remap === 'object' ? spec.remap : {},
    turn: Number(spec.turn) || 0,
  }, { priority, origin });
  return ok ? { ok: true, modelId: Number(modelId) } : { ok: false, error: 'Failed to register model alias.' };
}

export function unregisterModAlias(modId, modelId, { origin = 'plugin' } = {}) {
  return unregisterModModelAlias(modId, modelId, { origin });
}

export function clearModModelsForMod(modId, { origin = 'plugin' } = {}) {
  const orig = origin === 'all' ? 'all' : (origin === 'data' ? 'data' : 'plugin');
  let changed = false;
  for (const [key, src] of [..._propSources.entries()]) {
    if (src.modId === modId && (orig === 'all' || src.origin === orig)) {
      _propSources.delete(key);
      _removedTemplateKeys.add(`mod:${key}`);
      changed = true;
    }
  }
  for (const [key, m] of [..._propMappings.entries()]) {
    if (m.modId === modId && (orig === 'all' || m.origin === orig)) {
      _propMappings.delete(key);
      changed = true;
    }
  }
  clearModCustomModelsForMod(modId, { origin: orig });
  if (changed) bumpPropVersion();
}

export function clearDataModModels() {
  let changed = false;
  for (const [key, src] of [..._propSources.entries()]) {
    if (src.origin === 'data') {
      _propSources.delete(key);
      _removedTemplateKeys.add(`mod:${key}`);
      changed = true;
    }
  }
  for (const [key, m] of [..._propMappings.entries()]) {
    if (m.origin === 'data') {
      _propMappings.delete(key);
      changed = true;
    }
  }
  clearDataModCustomModels();
  if (changed) bumpPropVersion();
}

export function _resetModModelRegistry() {
  for (const key of _propSources.keys()) {
    _removedTemplateKeys.add(`mod:${key}`);
  }
  _propSources.clear();
  _propMappings.clear();
  _batchDepth = 0;
  _batchDirty = false;
  _propVersion++;
}
