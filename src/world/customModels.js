// DS1 (2026-09-25): MODELS NO ARCH3D CARRIES - the port's door for them.
//
// DFU asks MeshReplacement.ImportCustomGameobject before it reads a
// model out of ARCH3D.BSA, which is how a mod stands a model Daggerfall
// never had. The port's mill machinery (41601) was the first such model
// and was answered by a special case in the pipeline; the town mods name
// many more (the pieces they borrow from Daggerfall Expanded Textures,
// which the port stands in itself - world/detStandIns.js), so the door is
// a registry now: a model id, a builder that answers the dfMeshToModel
// shape (metres, Unity's frame, UVs over the named classic textures), and
// the switch it stands behind.
//
// A model id no ARCH3D record and no registration answers is DFU's
// GetModelData returning false: nothing is drawn and no door is taken
// from it (RDBLayout.cs:634-638) - never a thrown scene
// (`emptyModel`).

const _models = new Map(); // id -> { build, isOn, cached, climateFree, needs, buildSliced }
// Mod API v2.3: isolated mod override layers queried before built-ins so disabling a mod always restores DFF originals.
const _modModels = new Map(); // id -> Array<{ modId, origin, priority, build, cached, climateFree, needs, buildSliced }>
const _modAliases = new Map(); // id -> Array<{ modId, origin, priority, model, remap, turn }>

function sortLayerEntries(arr) {
  arr.sort((a, b) => b.priority - a.priority);
}

function modModelForId(id) {
  if (_modModels.size === 0) return null;
  const arr = _modModels.get(Number(id));
  return arr && arr.length > 0 ? arr[0] : null;
}

function modAliasForId(id) {
  if (_modAliases.size === 0) return null;
  const arr = _modAliases.get(Number(id));
  return arr && arr.length > 0 ? arr[0] : null;
}

export function registerModCustomModel(
  modId,
  id,
  build,
  { origin = 'plugin', priority = 100, climateFree = false, needs = [], buildSliced = null } = {},
) {
  const numId = Number(id);
  if (!modId || !Number.isFinite(numId) || typeof build !== 'function') return false;
  const orig = origin === 'data' ? 'data' : 'plugin';
  const prio = Number.isFinite(Number(priority)) ? Number(priority) : 100;
  let arr = _modModels.get(numId);
  if (!arr) {
    arr = [];
    _modModels.set(numId, arr);
  }
  const existingIdx = arr.findIndex((e) => e.modId === modId && e.origin === orig);
  if (existingIdx >= 0) arr.splice(existingIdx, 1);
  // Push before sort so equal-priority later registration wins
  arr.unshift({
    modId,
    origin: orig,
    priority: prio,
    build,
    cached: null,
    climateFree: Boolean(climateFree),
    needs: Object.freeze([...needs].map(Number)),
    buildSliced: typeof buildSliced === 'function' ? buildSliced : null,
  });
  sortLayerEntries(arr);
  return true;
}

export function unregisterModCustomModel(modId, id, { origin = 'plugin' } = {}) {
  const numId = Number(id);
  const arr = _modModels.get(numId);
  if (!arr) return false;
  const orig = origin === 'data' ? 'data' : 'plugin';
  const idx = arr.findIndex((e) => e.modId === modId && e.origin === orig);
  if (idx < 0) return false;
  arr.splice(idx, 1);
  if (arr.length === 0) _modModels.delete(numId);
  return true;
}

export function registerModModelAlias(
  modId,
  id,
  { model, remap = {}, turn = 0 },
  { origin = 'plugin', priority = 100 } = {},
) {
  const numId = Number(id);
  const targetModel = Number(model);
  if (!modId || !Number.isFinite(numId) || !Number.isFinite(targetModel)) return false;
  const orig = origin === 'data' ? 'data' : 'plugin';
  const prio = Number.isFinite(Number(priority)) ? Number(priority) : 100;
  let arr = _modAliases.get(numId);
  if (!arr) {
    arr = [];
    _modAliases.set(numId, arr);
  }
  const existingIdx = arr.findIndex((e) => e.modId === modId && e.origin === orig);
  if (existingIdx >= 0) arr.splice(existingIdx, 1);
  arr.unshift({
    modId,
    origin: orig,
    priority: prio,
    model: targetModel,
    remap: Object.freeze({ ...remap }),
    turn: Number(turn) || 0,
  });
  sortLayerEntries(arr);
  return true;
}

export function unregisterModModelAlias(modId, id, { origin = 'plugin' } = {}) {
  const numId = Number(id);
  const arr = _modAliases.get(numId);
  if (!arr) return false;
  const orig = origin === 'data' ? 'data' : 'plugin';
  const idx = arr.findIndex((e) => e.modId === modId && e.origin === orig);
  if (idx < 0) return false;
  arr.splice(idx, 1);
  if (arr.length === 0) _modAliases.delete(numId);
  return true;
}

export function clearModCustomModelsForMod(modId, { origin = 'plugin' } = {}) {
  const orig = origin === 'all' ? 'all' : (origin === 'data' ? 'data' : 'plugin');
  for (const [id, arr] of [..._modModels.entries()]) {
    const next = arr.filter((e) => !(e.modId === modId && (orig === 'all' || e.origin === orig)));
    if (next.length === 0) _modModels.delete(id);
    else if (next.length !== arr.length) _modModels.set(id, next);
  }
  for (const [id, arr] of [..._modAliases.entries()]) {
    const next = arr.filter((e) => !(e.modId === modId && (orig === 'all' || e.origin === orig)));
    if (next.length === 0) _modAliases.delete(id);
    else if (next.length !== arr.length) _modAliases.set(id, next);
  }
}

export function clearDataModCustomModels() {
  for (const [id, arr] of [..._modModels.entries()]) {
    const next = arr.filter((e) => e.origin !== 'data');
    if (next.length === 0) _modModels.delete(id);
    else if (next.length !== arr.length) _modModels.set(id, next);
  }
  for (const [id, arr] of [..._modAliases.entries()]) {
    const next = arr.filter((e) => e.origin !== 'data');
    if (next.length === 0) _modAliases.delete(id);
    else if (next.length !== arr.length) _modAliases.set(id, next);
  }
}

export const modCustomModelCount = () => _modModels.size + _modAliases.size;
/** IC-GRAND (bible/03-World/Arena-Provinces.md IC-GRAND): MODEL FAMILIES - a run of ids answered by one law, built when first
 *  asked and kept a bounded number at a time (an LRU, `keep`), so a city of forty thousand cells registers no model up
 *  front and holds only the ones near it: `{ owns(id), build(id, ctx), keep, climateFree, solid }`. A family is asked
 *  after the ids registered one by one. `solid: false` - a model no collider files (scenes/pixelBuild.js isSolidModel: a
 *  far view's skyline, which nothing walks). */
const _families = [];
/** @param {{ owns: (id: number) => boolean, build: (id: number, ctx?: any) => any, keep?: number, climateFree?: boolean, solid?: boolean }} f */
export function registerCustomModelFamily(f) {
  if (!f || typeof f.owns !== 'function' || typeof f.build !== 'function') return false;
  _families.push({
    owns: f.owns,
    build: f.build,
    keep: Math.max(1, f.keep ?? 256),
    climateFree: !!f.climateFree,
    solid: f.solid !== false,
    cache: new Map(),
  });
  return true;
}
const familyOf = (id) => _families.find((f) => f.owns(id)) ?? null;
/** A family's model for `id`, built once and kept while it is among the family's `keep` latest asked. */
function familyModel(f, id, ctx) {
  if (f.cache.has(id)) {
    const m = f.cache.get(id);
    f.cache.delete(id);
    f.cache.set(id, m);
    return m;
  }
  const m = f.build(id, ctx) ?? null;
  f.cache.set(id, m);
  if (f.cache.size > f.keep) f.cache.delete(f.cache.keys().next().value);
  return m;
}
/** IC-GRAND: whether a placed model is solid - every model is, but a family's that says otherwise. */
export const isSolidModel = (id) => !(_models.has(Number(id)) ? false : familyOf(Number(id))?.solid === false);

/** Register a model for `id`: `build(ctx)` answers { positions, normals, uvs, indices, subMeshes, doors }.
 *  ARENA1: `climateFree` - DFU's RuntimeMaterials with ApplyClimate off: the hosts never swap its pictures for the
 *  climate or the season (scenes/world.js, scenes/exterior.js); `needs` - the classic models its build reads out of
 *  the player's ARCH3D (`ctx.classicModel(id)`, dfMeshToModel's shape), whose textures the pipeline loads first. */
export function registerCustomModel(
  id,
  build,
  isOn = () => true,
  { climateFree = false, needs = [], buildSliced = null } = {},
) {
  _models.set(Number(id), {
    build,
    isOn: typeof isOn === 'function' ? isOn : () => true,
    cached: null,
    climateFree: !!climateFree,
    needs: Object.freeze([...needs].map(Number)),
    buildSliced: typeof buildSliced === 'function' ? buildSliced : null,
  });
}
/** AUDIT PRE-MERGE 1003 W6: the model registered for `id` (customModelFor's), built a breath at a time where its
 *  registration can (`buildSliced(ctx, breathe)` - the colosseum's seal, world/arena/arenaCity.js) and the caller breathes
 *  (scenes/dataPipeline.js getGpuMesh, handed a streamed pixel's breather by scenes/world.js); else customModelFor's own
 *  build. Built once either way. */
export async function customModelBuilt(id, ctx = null, breathe = null) {
  const mm = modModelForId(id);
  if (mm) {
    if (mm.cached || !breathe || !mm.buildSliced) return (mm.cached ??= mm.build(ctx));
    const built = await mm.buildSliced(ctx, breathe);
    return (mm.cached ??= built);
  }
  const m = _models.get(Number(id));
  if (!m) {
    const f = familyOf(Number(id));
    return f ? familyModel(f, Number(id), ctx) : null;
  } // IC-GRAND: a family's
  if (!m.isOn()) return null;
  if (m.cached || !breathe || !m.buildSliced) return customModelFor(id, ctx);
  const built = await m.buildSliced(ctx, breathe);
  return (m.cached ??= built);
}
/** ARENA1: whether a registered model wears its pictures whatever the climate (RuntimeMaterials, ApplyClimate 0). */
export const isClimateFreeModel = (id) => {
  const mm = modModelForId(id);
  if (mm) return !!mm.climateFree;
  return !!(_models.get(Number(id))?.climateFree ?? familyOf(Number(id))?.climateFree);
};
/** ARENA1: the texture table a climate-free model is drawn and merged by - empty, so no swap a host made for the
 *  models around it reaches it. Never written. */
export const NO_CLIMATE_REMAP = new Map();
/** ARENA1: the classic models a registered model's build reads, or none. */
export const customModelNeeds = (id) => modModelForId(id)?.needs ?? _models.get(Number(id))?.needs ?? [];
export function unregisterCustomModel(id) {
  _models.delete(Number(id));
  _aliases.delete(Number(id));
}

// WD3 (2026-10-01): A MODEL THAT IS A CLASSIC ONE WITH OTHER PICTURES ON IT. Beautiful Villages' and Beautiful Cities'
// eighteen beds (42069-42086) are Daggerfall's own three beds (41000-41002) under blankets of six colours; the bundle's
// meshes are copies of the ARCH3D records, which the port never carries. An ALIAS names the classic model to read out
// of the player's ARCH3D and the textures to swap on it - `remap`, `"<archive>_<record>"` -> [archive, record] - so the
// geometry is the player's own and only the swap is the port's (world/townStandIns.js).
const _aliases = new Map(); // id -> { model, remap, turn, isOn }
/** Register `id` as classic `model` with its textures swapped (`remap`). BED-TURN: `turn`, in a record's YRotation units
 *  (2048 a whole turn), is how far the mods' own mesh faces from the classic one - a room's placement of `id` is turned
 *  by it back onto the classic mesh (world/interior/interiorLayout.js). */
export function registerModelAlias(id, { model, remap = {}, turn = 0 }, isOn = () => true) {
  _aliases.set(Number(id), {
    model: Number(model),
    remap: Object.freeze({ ...remap }),
    turn: Number(turn) || 0,
    isOn: typeof isOn === 'function' ? isOn : () => true,
  });
}
/** BED-TURN: the YRotation a room's record of `id` is turned by (its alias's `turn` while it is on), else 0. */
export const aliasTurnOf = (id) => customAliasFor(id)?.turn ?? 0;
/** The alias registered for `id` while its switch is on - { model, remap } - else null. */
export function customAliasFor(id) {
  const ma = modAliasForId(id);
  if (ma) return ma;
  const a = _aliases.get(Number(id));
  return a && a.isOn() ? a : null;
}
/** The swap an alias makes on a classic model's sub-meshes (dfMeshToModel's shape): a copy, the classic one untouched. */
export function aliasSubMeshes(subMeshes, remap) {
  return subMeshes.map((sm) => {
    const to = remap?.[`${sm.textureArchive}_${sm.textureRecord}`];
    return to ? { ...sm, textureArchive: to[0], textureRecord: to[1] } : sm;
  });
}
/** The ARCH3D record a model id is measured by - its own, or an alias's classic model (a size, a radius, an icon). */
export const classicModelIdOf = (id) => customAliasFor(id)?.model ?? Number(id);

/** The model registered for `id` while its switch is on, built once; else null. */
export function customModelFor(id, ctx = null) {
  const mm = modModelForId(id);
  if (mm) return (mm.cached ??= mm.build(ctx));
  const m = _models.get(Number(id));
  if (!m) {
    const f = familyOf(Number(id));
    return f ? familyModel(f, Number(id), ctx) : null;
  } // IC-GRAND: a family's
  if (!m.isOn()) return null;
  return (m.cached ??= m.build(ctx));
}
export const hasCustomModel = (id) =>
  modModelForId(id) != null || (_models.has(Number(id)) ? !!_models.get(Number(id))?.isOn() : !!familyOf(Number(id)));
/** IC-STUTTER (bible/03-World/Arena-Provinces.md IC-STUTTER): whether customModelFor(id) answers without building - a
 *  registered model built once (or off), a family's kept. @param {number} id */
export function customModelReady(id) {
  const mm = modModelForId(id);
  if (mm) return mm.cached != null;
  const m = _models.get(Number(id));
  if (m) return m.cached != null || !m.isOn();
  return !!familyOf(Number(id))?.cache.has(Number(id));
}

/** GetModelData's `false`: a model with nothing in it - no geometry, no doors. */
export function emptyModel() {
  return {
    positions: new Float32Array(0),
    normals: new Float32Array(0),
    uvs: new Float32Array(0),
    indices: new Uint32Array(0),
    subMeshes: [],
    doors: [],
  };
}
/** Test seam. */
export function _resetCustomModels() {
  _models.clear();
  _modModels.clear();
  _aliases.clear();
  _modAliases.clear();
  _families.length = 0;
}
