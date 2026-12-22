// @ts-check
// Stage 0: Procedural Mini-Locations JSON Blueprint v1 schema, validator,
// climate-safe texture restyle resolver, subterranean interior builder,
// and curated ARCH3D catalog + sample presets.

import { getWorldClimateSettings } from '../../formats/mapsFile.js';
import { applyClimate } from '../climateSwaps.js';
import { GLOBAL_SCALE } from '../meshReader.js';
import { FLOOR_MODEL_TYPE, PROP_MODEL_TYPE } from '../interior/interiorLayout.js';
import {
  KIT_CELL,
  KIT_INSET,
  KIT_MEASURE,
  KIT_PIECE,
  KIT_SET_ARCHIVES,
  KIT_SHIFT,
  KIT_STOREY,
  kitModel,
} from '../interior/fabricInteriorKit.js';

const EDITOR_FLATS_ARCHIVE = 199;
const ENTER_MARKER_RECORD = 8;
const SHELL_MODEL_TYPE = 13;
const FABRIC_SIDES = Object.freeze([
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
]);
const FABRIC_SIDE_TURN = Object.freeze([1536, 0, 512, 1024]);
const FABRIC_DOOR_CELL_X = -KIT_MEASURE.exitDoorMid;
const FABRIC_WALL_SCALE = 130 / 126;
const POST_OUT = KIT_INSET + KIT_MEASURE.postFace;

const mod = (a, n) => ((a % n) + n) % n;
const cellX = (i) => i * KIT_CELL + FABRIC_DOOR_CELL_X;
const cellZ = (j) => j * KIT_CELL + KIT_CELL / 2;
const fabricCellMiddle = (i, j) => [cellX(i), cellZ(j)];

function fabricTurned(turn, x, z) {
  switch (mod(Math.round(turn / 512), 4)) {
    case 1:
      return [-z, x];
    case 2:
      return [-x, -z];
    case 3:
      return [z, -x];
    default:
      return [x, z];
  }
}

function kitPiece(piece, set, objectType, x, up, z, turn, sy = 1, sx = 1, sz = 1) {
  const id = kitModel(piece, set);
  const [hx, hy, hz] = KIT_SHIFT[id] ?? [0, 0, 0];
  const [ox, oz] = fabricTurned(turn, hx * sx, hz * sz);
  const scale = sx === 1 && sy === 1 && sz === 1
    ? null
    : {
        ...(sx === 1 ? {} : { xScale: sx }),
        ...(sy === 1 ? {} : { yScale: sy }),
        ...(sz === 1 ? {} : { zScale: sz }),
      };
  return {
    modelId: String(id),
    modelIdNum: id,
    objectType,
    xPos: Math.round((x - ox) * 2) / 2,
    yPos: Math.round(-(up - hy * sy) * 2) / 2,
    zPos: Math.round((z - oz) * 2) / 2,
    xRotation: 0,
    yRotation: mod(Math.round(turn), 2048),
    zRotation: 0,
    ...(scale ?? {}),
  };
}

export const MINI_DUNGEON_SCHEMA_VERSION = 1;

export const MINI_DUNGEON_KINDS = Object.freeze(['overworld', 'underground', 'sea_island']);
export const PLACEMENT_MODES = Object.freeze(['flat', 'slope', 'sea']);

export const CLIMATE_BASES = Object.freeze({
  Desert: 0,
  Mountain: 100,
  Temperate: 300,
  Swamp: 400,
});

const VALID_CLIMATE_BASES = new Set([0, 100, 300, 400]);

export const UNDERGROUND_TEXTURE_SETS = Object.freeze({
  CryptA: 19,
  CryptB: 20,
  DungeonsA: 22,
  DungeonsB: 23,
  DungeonsC: 24,
  DungeonsNEWCs: 25,
  FarmInt: 28,
  Mines: 45,
  Caves: 47,
  TempleInt: 63,
  Sewer: 68,
});

const KIT_SET_ARCHIVES_SET = new Set(KIT_SET_ARCHIVES);
const INTERIOR_REMAP_SKIP_SETS = new Set([74, 75, 76, 77, 79, 80, 82, 83]);
export const BANNED_EXTERIOR_MODELS = Object.freeze(new Set([42560, 74083]));
export const OVERSIZED_INTERIOR_ROCKS = Object.freeze(new Set([41713, 41714, 41715, 41716, 41717, 41719]));

/**
 * Sanitizes climateBase into {0, 100, 300, 400} via getWorldClimateSettings.
 * Prevents sprite-archive texture shifts (such as 267/293/304).
 * @param {number} value @returns {number}
 */
export function sanitizeClimateBase(value) {
  const n = Number(value);
  if (VALID_CLIMATE_BASES.has(n)) return n;
  if (Number.isInteger(n) && n >= 223 && n <= 232) {
    const settings = getWorldClimateSettings(n);
    if (VALID_CLIMATE_BASES.has(settings?.climateType)) return settings.climateType;
  }
  return CLIMATE_BASES.Temperate;
}

/**
 * Resolves a submesh texture archive with climate and optional restyleSet.
 * @param {number} archive @param {number} record @param {number} climateBase
 * @param {number} season @param {number | null} [restyleSet] @returns {number}
 */
export function resolveRemappedArchive(archive, record, climateBase, season, restyleSet = null) {
  const safeClimate = sanitizeClimateBase(climateBase);
  const arch = Number(archive) || 0;
  const setMod = arch < 500 ? arch % 100 : -1;
  if (
    restyleSet != null &&
    Number.isInteger(restyleSet) &&
    restyleSet >= 0 &&
    restyleSet < 100 &&
    !INTERIOR_REMAP_SKIP_SETS.has(setMod) &&
    (KIT_SET_ARCHIVES_SET.has(arch) || setMod === 16 || setMod === 28 || setMod === 37 || setMod === 40 || setMod === 44 || setMod === 60 || setMod === 63 || setMod === 66 || setMod === 71)
  ) {
    return safeClimate + restyleSet;
  }
  return applyClimate(arch, record, safeClimate, season);
}

/**
 * Validates a Mini-Dungeon JSON Blueprint v1 object.
 * @param {any} bp
 * @returns {{ ok: boolean, errors: string[], warnings: string[] }}
 */
export function validateMiniDungeonBlueprint(bp) {
  const errors = [];
  const warnings = [];
  if (!bp || typeof bp !== 'object' || Array.isArray(bp)) {
    return { ok: false, errors: ['Blueprint must be a JSON object.'], warnings };
  }
  if (bp.schemaVersion !== MINI_DUNGEON_SCHEMA_VERSION) {
    errors.push(`schemaVersion must be ${MINI_DUNGEON_SCHEMA_VERSION}.`);
  }
  if (typeof bp.id !== 'string' || !/^[a-z0-9_-]+$/i.test(bp.id)) {
    errors.push('id must be a non-empty alphanumeric/dash/underscore string.');
  }
  if (!MINI_DUNGEON_KINDS.includes(bp.kind)) {
    errors.push(`kind must be one of: ${MINI_DUNGEON_KINDS.join(', ')}.`);
  }
  const mode = bp.placement?.mode;
  if (!PLACEMENT_MODES.includes(mode)) {
    errors.push(`placement.mode must be one of: ${PLACEMENT_MODES.join(', ')}.`);
  }
  if (!Array.isArray(bp.containers) || bp.containers.length === 0) {
    errors.push('containers must be a non-empty array.');
  } else {
    let hasMain = false;
    for (let i = 0; i < bp.containers.length; i++) {
      const c = bp.containers[i];
      if (!c || typeof c !== 'object') {
        errors.push(`containers[${i}] must be an object.`);
        continue;
      }
      const isPile = c.visual === 'pile' || bp.natural === true;
      if (bp.natural === true && c.visual !== 'pile' && Number.isFinite(Number(c.modelId))) {
        errors.push(`containers[${i}] in a natural location must use visual: 'pile' instead of a chest/crate model.`);
      }
      if (!isPile && !Number.isFinite(Number(c.modelId))) {
        errors.push(`containers[${i}].modelId must be a finite number.`);
      }
      if (isPile && c.archive != null && !Number.isFinite(Number(c.archive))) {
        errors.push(`containers[${i}].archive must be a finite number.`);
      }
      if (!Number.isFinite(Number(c.dx)) || !Number.isFinite(Number(c.dz))) {
        errors.push(`containers[${i}] must have finite dx and dz.`);
      }
      if (c.role === 'main') hasMain = true;
    }
    if (!hasMain) {
      errors.push("containers must include at least one entry with role === 'main'.");
    }
  }

  if (bp.exterior && typeof bp.exterior === 'object') {
    if (Array.isArray(bp.exterior.models)) {
      for (let i = 0; i < bp.exterior.models.length; i++) {
        const m = bp.exterior.models[i];
        if (!Number.isFinite(Number(m?.modelId)) || !Number.isFinite(Number(m?.dx)) || !Number.isFinite(Number(m?.dz))) {
          errors.push(`exterior.models[${i}] requires finite modelId, dx, dz.`);
        } else if (BANNED_EXTERIOR_MODELS.has(Number(m.modelId))) {
          errors.push(`exterior.models[${i}] uses banned interior/wall-tapestry model ${m.modelId}.`);
        }
      }
    }
    if (Array.isArray(bp.exterior.flats)) {
      for (let i = 0; i < bp.exterior.flats.length; i++) {
        const f = bp.exterior.flats[i];
        if (!Number.isFinite(Number(f?.archive)) || !Number.isFinite(Number(f?.record)) || !Number.isFinite(Number(f?.dx)) || !Number.isFinite(Number(f?.dz))) {
          errors.push(`exterior.flats[${i}] requires finite archive, record, dx, dz.`);
        } else if (Number(f.archive) === 210 && Number(f.record) === 22) {
          warnings.push(`exterior.flats[${i}] uses hanging chandelier 210/22 outdoors.`);
        }
      }
    }
  }

  if (bp.kind === 'underground') {
    if (!bp.interior || !Array.isArray(bp.interior.cells) || bp.interior.cells.length === 0) {
      errors.push('underground blueprints require interior.cells with at least one [i, j] cell.');
    } else {
      for (let i = 0; i < bp.interior.cells.length; i++) {
        const cell = bp.interior.cells[i];
        if (!Array.isArray(cell) || cell.length < 2 || !Number.isInteger(cell[0]) || !Number.isInteger(cell[1])) {
          errors.push(`interior.cells[${i}] must be an [int, int] pair.`);
        }
      }
    }
    for (let i = 0; i < (bp.interior?.props?.length ?? 0); i++) {
      const p = bp.interior.props[i];
      if (OVERSIZED_INTERIOR_ROCKS.has(Number(p?.modelId))) {
        errors.push(`interior.props[${i}] uses oversized outdoor rock ${p.modelId} inside a 3.2m cell.`);
      }
    }
  }

  if (!bp.overworldIcon || !Number.isFinite(Number(bp.overworldIcon.modelId))) {
    warnings.push('overworldIcon.modelId is missing; Overworld map will fall back to default marker.');
  }
  const hasFlatPool = Array.isArray(bp.encounters?.pool) && bp.encounters.pool.length > 0;
  const groupsArr = Array.isArray(bp.encounters?.groups) ? bp.encounters.groups : [];
  const hasGroupPool = groupsArr.some((g) => Array.isArray(g?.pool) && g.pool.length > 0);
  for (let i = 0; i < groupsArr.length; i++) {
    const g = groupsArr[i];
    if (!g || typeof g.id !== 'string' || !g.id.trim()) {
      errors.push(`encounters.groups[${i}].id must be a non-empty string.`);
    }
    if (!Array.isArray(g?.pool) || g.pool.length === 0) {
      errors.push(`encounters.groups[${i}].pool must be a non-empty array.`);
    }
  }
  if (!bp.encounters || (!hasFlatPool && !hasGroupPool)) {
    warnings.push('encounters.pool is empty; this location will always spawn empty of foes.');
  }

  return { ok: errors.length === 0, errors, warnings };
}

function toClassicCoords(entry, { propY = false } = {}) {
  const yVal = Math.round((propY ? (Number(entry.dy) || 0) : -(Number(entry.dy) || 0)) / GLOBAL_SCALE);
  if (Array.isArray(entry.cell) && entry.cell.length >= 2) {
    const [mx, mz] = fabricCellMiddle(entry.cell[0], entry.cell[1]);
    return {
      x: Math.round(mx + (Number(entry.dx) || 0) / GLOBAL_SCALE),
      y: yVal,
      z: Math.round(mz + (Number(entry.dz) || 0) / GLOBAL_SCALE),
    };
  }
  const [ox, oz] = fabricCellMiddle(0, 0);
  return {
    x: Math.round(ox + (Number(entry.dx) || 0) / GLOBAL_SCALE),
    y: yVal,
    z: Math.round(oz + (Number(entry.dz) || 0) / GLOBAL_SCALE),
  };
}

/**
 * Builds a windowless subterranean RMB-shaped interior record from a Mini-Dungeon blueprint.
 * @param {any} bp
 * @param {number} [seed]
 */
export function buildMiniDungeonInteriorRecord(bp, seed = 0) {
  const spec = bp?.interior ?? {};
  const cells = Array.isArray(spec.cells) && spec.cells.length ? spec.cells.map(([i, j]) => [i, j]) : [[0, 0]];
  const storeys = Math.max(1, Math.min(2, Math.trunc(Number(spec.storeys) || 1)));
  const set = Number.isInteger(spec.wallSet) && spec.wallSet >= 0 && spec.wallSet < KIT_SET_ARCHIVES.length
    ? spec.wallSet
    : 6;
  const cellSet = new Set(cells.map(([i, j]) => `${i},${j}`));
  const hasCell = (i, j) => cellSet.has(`${i},${j}`);

  const objs = [];
  const wallHalf = KIT_MEASURE.wallHalf;
  for (let k = 0; k < storeys; k++) {
    const y0 = k * KIT_STOREY;
    const wy = y0 + KIT_CELL / 2;
    for (const [i, j] of cells) {
      const x = cellX(i);
      const z = cellZ(j);
      if (k === 0) objs.push(kitPiece(KIT_PIECE.floor, set, FLOOR_MODEL_TYPE, x, y0, z, 0));
      if (k === storeys - 1) objs.push(kitPiece(KIT_PIECE.ceiling, set, SHELL_MODEL_TYPE, x, y0 + KIT_CELL, z, 0));
      for (let s = 0; s < 4; s++) {
        const [dx, dz] = FABRIC_SIDES[s];
        if (hasCell(i + dx, j + dz)) continue;
        const isExit = k === 0 && i === 0 && j === 0 && s === 0;
        const piece = isExit ? KIT_PIECE.exit : KIT_PIECE.wall;
        objs.push(kitPiece(piece, set, SHELL_MODEL_TYPE, x + dx * wallHalf, wy, z + dz * wallHalf, FABRIC_SIDE_TURN[s], FABRIC_WALL_SCALE));
      }
    }
    const corners = new Set();
    for (const [i, j] of cells) {
      for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        corners.add(`${i + a},${j + b}`);
      }
    }
    for (const key of corners) {
      const [ci, cj] = key.split(',').map(Number);
      const vx = cellX(ci) - KIT_CELL / 2;
      const vz = cellZ(cj) - KIT_CELL / 2;
      const spokes = /** @type {Array<[number, [number, number], [number, number]]>} */ ([
        [0, [ci - 1, cj - 1], [ci, cj - 1]],
        [1, [ci, cj - 1], [ci, cj]],
        [2, [ci - 1, cj], [ci, cj]],
        [3, [ci - 1, cj - 1], [ci - 1, cj]],
      ]);
      const hasAnyWall = spokes.some(([, a, b]) => hasCell(a[0], a[1]) !== hasCell(b[0], b[1]));
      if (!hasAnyWall) continue;
      for (const [s, a, b] of spokes) {
        if (!hasCell(a[0], a[1]) || !hasCell(b[0], b[1])) continue;
        const d = FABRIC_SIDES[s];
        const turn = FABRIC_SIDE_TURN[s] - FABRIC_SIDE_TURN[0];
        objs.push(kitPiece(KIT_PIECE.post, set, SHELL_MODEL_TYPE, vx + d[0] * POST_OUT, wy, vz + d[1] * POST_OUT, turn, FABRIC_WALL_SCALE));
      }
    }
  }

  for (const prop of spec.props ?? []) {
    const c = toClassicCoords(prop);
    const yawDeg = Number(prop.yawDeg) || 0;
    const yRotation = (((Math.round((yawDeg / 360) * 2048) % 2048) + 2048) % 2048);
    objs.push({
      modelId: String(prop.modelId),
      modelIdNum: Number(prop.modelId),
      objectType: PROP_MODEL_TYPE,
      xPos: c.x,
      yPos: -c.y,
      zPos: c.z,
      xRotation: 0,
      yRotation,
      zRotation: 0,
      ...(Number.isFinite(prop.scale) && prop.scale !== 1 ? { xScale: prop.scale, yScale: prop.scale, zScale: prop.scale } : {}),
    });
  }

  const containersMeta = [];
  for (const cont of bp?.containers ?? []) {
    if (cont.where !== 'interior') continue;
    const c = toClassicCoords(cont);
    const isPile = cont.visual === 'pile' || bp?.natural === true;
    if (isPile) {
      containersMeta.push({
        id: cont.id,
        role: cont.role || 'side',
        visual: 'pile',
        archive: Number(cont.archive) || 216,
        record: Number.isInteger(cont.record) ? cont.record : (cont.role === 'main' ? 0 : 26),
        modelIdNum: 0,
        lootBias: Number(cont.lootBias) || 1,
        x: c.x * GLOBAL_SCALE,
        y: 0,
        z: c.z * GLOBAL_SCALE,
      });
      continue;
    }
    const yawDeg = Number(cont.yawDeg) || 0;
    const yRotation = (((Math.round((yawDeg / 360) * 2048) % 2048) + 2048) % 2048);
    objs.push({
      modelId: String(cont.modelId),
      modelIdNum: Number(cont.modelId),
      objectType: PROP_MODEL_TYPE,
      xPos: c.x,
      yPos: -c.y,
      zPos: c.z,
      xRotation: 0,
      yRotation,
      zRotation: 0,
    });
    containersMeta.push({
      id: cont.id,
      role: cont.role || 'side',
      visual: 'mesh',
      modelIdNum: Number(cont.modelId),
      lootBias: Number(cont.lootBias) || 1,
      x: c.x * GLOBAL_SCALE,
      y: -c.y * GLOBAL_SCALE,
      z: c.z * GLOBAL_SCALE,
    });
  }

  const flats = [];
  const [ex, ez] = fabricCellMiddle(0, 0);
  flats.push({
    xPos: Math.round(ex),
    yPos: 0,
    zPos: Math.round(ez),
    textureArchive: EDITOR_FLATS_ARCHIVE,
    textureRecord: ENTER_MARKER_RECORD,
    textureBitfield: (EDITOR_FLATS_ARCHIVE << 7) | ENTER_MARKER_RECORD,
    factionID: 0,
    flags: 0,
  });
  for (const fl of spec.flats ?? []) {
    const c = toClassicCoords(fl);
    const arch = Number(fl.archive) || 210;
    const rec = Number(fl.record) || 0;
    flats.push({
      xPos: c.x,
      yPos: c.y,
      zPos: c.z,
      textureArchive: arch,
      textureRecord: rec,
      textureBitfield: (arch << 7) | rec,
      factionID: 0,
      flags: 0,
    });
  }

  const spawns = [];
  const spawnPointsMeta = [];
  for (const sp of spec.spawnPoints ?? []) {
    const c = toClassicCoords(sp);
    spawns.push({ xPos: c.x, yPos: c.y, zPos: c.z, unknown1: 0, unknown2: 10, unknown3: 0 });
    spawnPointsMeta.push({ x: c.x * GLOBAL_SCALE, y: -c.y * GLOBAL_SCALE, z: c.z * GLOBAL_SCALE });
  }
  if (spawns.length === 0) {
    const farCell = cells[cells.length - 1];
    const [sx, sz] = fabricCellMiddle(farCell[0], farCell[1]);
    spawns.push({ xPos: Math.round(sx), yPos: 0, zPos: Math.round(sz), unknown1: 0, unknown2: 10, unknown3: 0 });
    spawnPointsMeta.push({ x: sx * GLOBAL_SCALE, y: 0, z: sz * GLOBAL_SCALE });
  }

  const finalInterior = {
    header: {
      num3dObjectRecords: objs.length,
      numFlatObjectRecords: flats.length,
      numSection3Records: spawns.length,
    },
    block3dObjectRecords: objs,
    blockFlatObjectRecords: flats,
    blockSection3Records: spawns,
    blockPeopleRecords: [],
    blockDoorRecords: [],
  };

  return {
    plan: { key: Number(seed) >>> 0, set, cells, storeys },
    interior: finalInterior,
    restyleSet: Number.isInteger(spec.restyleSet) ? spec.restyleSet : null,
    wallSet: set,
    containersMeta,
    spawnPointsMeta,
    dfBlock: {
      name: `MINIDUN_${String(bp?.id ?? 'LOC').toUpperCase().slice(0, 8)}.RMB`,
      index: -1,
      isMiniDungeon: true,
      rmbBlock: {
        subRecords: [{ interior: finalInterior }],
      },
    },
  };
}

/** Curated ARCH3D model IDs verified in the codebase for the Model Inspector. */
export const CURATED_ARCH3D_CATALOG = Object.freeze({
  entrances: Object.freeze([
    { id: 43600, label: 'Underground Hatch / Stair Slab A' },
    { id: 43603, label: 'Underground Hatch / Stair Slab B' },
    { id: 43502, label: 'Ruined Wall Arch' },
    { id: 43506, label: 'Ruined Wall Segment' },
    { id: 43508, label: 'Ruined Corner Wall' },
    { id: 43509, label: 'Ruined Watchtower' },
    { id: 43512, label: 'Ruined Foundation Block A' },
    { id: 43513, label: 'Ruined Foundation Block B' },
    { id: 43514, label: 'Ruined Vault / Portal' },
    { id: 43601, label: 'Hillside Cave Mound (43601)' },
    { id: 43602, label: 'Natural Cave Mouth (43602)' },
    { id: 62317, label: 'Marble Monument Arch' },
  ]),
  campsAndProps: Object.freeze([
    { id: 41606, label: 'Wilderness Camp Tent' },
    { id: 41607, label: 'Command Pavilion Tent' },
    { id: 41610, label: 'Open Merchant Canopy' },
    { id: 41214, label: 'Supply Wagon' },
    { id: 42560, label: 'Military Banner' },
    { id: 41731, label: 'Broken Pillar A' },
    { id: 41732, label: 'Broken Pillar B' },
    { id: 62323, label: 'Sovereign Statue' },
    { id: 62328, label: 'Dark Stone Obelisk' },
    { id: 74069, label: 'Stone Sarcophagus' },
    { id: 74071, label: 'Open Coffin' },
    { id: 74082, label: 'Shrine Pedestal' },
    { id: 74086, label: 'Stone Wellhead' },
    { id: 74091, label: 'Grand Altar' },
    { id: 74229, label: 'Iron Cage' },
  ]),
  rocks: Object.freeze([
    { id: 41706, label: 'Flat Rock Outcrop A (41706)' },
    { id: 41707, label: 'Rock Outcrop B (41707)' },
    { id: 41713, label: 'Boulder A (41713)' },
    { id: 41716, label: 'Boulder B (41716)' },
    { id: 41717, label: 'Boulder C (41717)' },
    { id: 41719, label: 'Rock Outcrop (41719)' },
    { id: 60610, label: 'WOD Shrub / Boulder (60610)' },
    { id: 60711, label: 'Rock Pebble A (60711)' },
    { id: 60712, label: 'Rock Pebble B (60712)' },
    { id: 60715, label: 'Rock Pebble C (60715)' },
  ]),
  containersAndFurniture: Object.freeze([
    { id: 41811, label: 'Strongbox Chest A (41811)' },
    { id: 41812, label: 'Strongbox Chest B (41812)' },
    { id: 41813, label: 'Small Chest (41813)' },
    { id: 41818, label: 'Small Crate (41818)' },
    { id: 41822, label: 'Medium Crate (41822)' },
    { id: 41832, label: 'Provision Boxes (41832)' },
    { id: 41834, label: 'Supply Crate Stack (41834)' },
    { id: 41000, label: 'Simple Bed (41000)' },
    { id: 41003, label: 'Wardrobe (41003)' },
    { id: 41020, label: 'Pedestal (41020)' },
    { id: 41108, label: 'Wooden Table (41108)' },
    { id: 41116, label: 'Hearth / Fireplace (41116)' },
    { id: 41409, label: 'Ladder (41409)' },
  ]),
});

/** Three Stage 0 sample JSON Blueprint v1 presets for 3D previewing. */
export const MINI_DUNGEON_SAMPLE_BLUEPRINTS = Object.freeze([
  Object.freeze({
    schemaVersion: 1,
    id: 'ruined_watchtower',
    kind: 'overworld',
    natural: false,
    nameKey: 'miniLoc.ruined_watchtower.name',
    name: 'Ruined Watchtower',
    weight: 10,
    climates: ['Temperate', 'Mountain', 'Desert', 'Swamp'],
    placement: { mode: 'flat', radius: 10, maxSlope: 1.6 },
    overworldIcon: { modelId: 43509, heightM: 15 },
    exterior: {
      models: [
        { modelId: 43509, dx: 0, dy: 0, dz: 0, yawDeg: 0, sinkM: 0.25 },
        { modelId: 43506, dx: 7.5, dy: 0, dz: -2.0, yawDeg: 90, sinkM: 0.2 },
        { modelId: 43508, dx: -8.2, dy: 0, dz: 4.5, yawDeg: 180, sinkM: 0.2 },
        { modelId: 41731, dx: 4.6, dy: 0, dz: 4.8, yawDeg: 25, sinkM: 0.05 },
      ],
      flats: [
        { archive: 210, record: 1, dx: -5.4, dy: 0, dz: 1.8, light: { range: 12, color: [1.0, 0.72, 0.38] } },
        { archive: 205, record: 24, dx: 5.2, dy: 0, dz: -1.4 },
      ],
    },
    interior: null,
    containers: [
      { id: 'main_chest', role: 'main', where: 'exterior', modelId: 41811, dx: 4.6, dy: 0, dz: 1.2, yawDeg: 90, lootBias: 1.2 },
      { id: 'crates_1', role: 'side', where: 'exterior', modelId: 41834, dx: -5.2, dy: 0, dz: -1.8, yawDeg: 15, lootBias: 0.75 },
    ],
    encounters: {
      count: [2, 4],
      spawnPoints: [
        { where: 'exterior', dx: -3.0, dz: 3.2 },
        { where: 'exterior', dx: 3.6, dz: -3.0 },
        { where: 'exterior', dx: 0.5, dz: 4.5 },
      ],
      groups: [
        {
          id: 'bandits',
          weight: 5,
          leader: { mobile: 'Knight', minLevel: 7, chance: 0.45 },
          pool: [
            { mobile: 'Thief', weight: 3, maxLevel: 5 },
            { mobile: 'Burglar', weight: 3, maxLevel: 5 },
            { mobile: 'Rogue', weight: 4, maxLevel: 8 },
            { mobile: 'Archer', weight: 3, maxLevel: 12 },
            { mobile: 'Barbarian', weight: 2, minLevel: 3, maxLevel: 12 },
            { mobile: 'Warrior', weight: 3, minLevel: 4 },
            { mobile: 'Nightblade', weight: 2, minLevel: 5 },
            { mobile: 'Spellsword', weight: 2, minLevel: 6 },
            { mobile: 'Assassin', weight: 2, minLevel: 7 },
            { mobile: 'Battlemage', weight: 1, minLevel: 9 },
            { mobile: 'Knight', weight: 1, minLevel: 9 },
          ],
        },
        {
          id: 'orc_warband',
          weight: 3,
          minLevel: 2,
          climates: ['Temperate', 'Mountain', 'Swamp'],
          leader: { mobile: 'OrcWarlord', minLevel: 7, chance: 0.5 },
          pool: [
            { mobile: 'Orc', weight: 5, minLevel: 2, maxLevel: 8 },
            { mobile: 'OrcSergeant', weight: 3, minLevel: 5 },
            { mobile: 'OrcShaman', weight: 2, minLevel: 7 },
            { mobile: 'OrcWarlord', weight: 1, minLevel: 10 },
          ],
        },
        {
          id: 'undead_garrison',
          weight: 2,
          pool: [
            { mobile: 'SkeletalWarrior', weight: 4, maxLevel: 7 },
            { mobile: 'Zombie', weight: 3, minLevel: 2, maxLevel: 7 },
            { mobile: 'Ghost', weight: 2, minLevel: 5 },
            { mobile: 'Wraith', weight: 1, minLevel: 8 },
          ],
        },
      ],
    },
  }),
  Object.freeze({
    schemaVersion: 1,
    id: 'ruined_cellar',
    kind: 'underground',
    natural: false,
    nameKey: 'miniLoc.ruined_cellar.name',
    name: 'Ruined Cellar',
    weight: 10,
    climates: ['Temperate', 'Mountain', 'Swamp'],
    placement: { mode: 'flat', radius: 8, maxSlope: 1.5 },
    overworldIcon: { modelId: 43513, heightM: 14 },
    exterior: {
      entrance: { modelId: 43600, dx: 0, dy: 0, dz: 0, yawDeg: 0, sinkM: 0.02 },
      models: [
        { modelId: 43513, dx: -3.2, dy: 0, dz: 2.4, yawDeg: 20, sinkM: 0.25 },
        { modelId: 43506, dx: 3.4, dy: 0, dz: 2.2, yawDeg: -85, sinkM: 0.25 },
        { modelId: 41832, dx: 2.1, dy: 0, dz: -1.6, yawDeg: 15, sinkM: 0.02 },
      ],
      flats: [],
    },
    interior: {
      fabricPool: 'house1',
      wallSet: 6,
      restyleSet: 22,
      storeys: 1,
      keepRandomFurniture: false,
      cells: [
        [0, 0],
        [0, 1], [-1, 1], [1, 1],
        [0, 2], [-1, 2], [1, 2],
        [0, 3], [1, 3], [2, 3], [2, 4],
        [-1, 3], [-2, 3], [-2, 4],
        [0, 4],
      ],
      props: [
        { modelId: 41834, cell: [-1, 1], dx: -0.9, dz: 0.4, yawDeg: 0 },
        { modelId: 41822, cell: [-2, 4], dx: -0.8, dz: 0.7, yawDeg: 20 },
        { modelId: 41108, cell: [1, 1], dx: 0.5, dz: 0.0, yawDeg: 90 },
        { modelId: 41003, cell: [2, 3], dx: 0.7, dz: -0.4, yawDeg: 180 },
        { modelId: 41116, cell: [-2, 3], dx: -0.8, dz: 0.0, yawDeg: 90 },
      ],
      flats: [
        { archive: 210, record: 13, cell: [0, 1], dx: 0.0, dy: 1.5, dz: 0.0 },
        { archive: 210, record: 13, cell: [0, 3], dx: 0.0, dy: 1.5, dz: 0.0 },
        { archive: 210, record: 13, cell: [2, 4], dx: 0.0, dy: 1.5, dz: 0.0 },
        { archive: 205, record: 24, cell: [1, 2], dx: 0.9, dy: 0.0, dz: 0.7 },
      ],
      spawnPoints: [
        { cell: [0, 1], dx: 0.0, dz: 0.4 },
        { cell: [-2, 3], dx: 0.3, dz: 0.0 },
        { cell: [2, 3], dx: -0.2, dz: 0.2 },
        { cell: [0, 4], dx: 0.0, dz: -0.3 },
      ],
    },
    containers: [
      { id: 'main_chest', role: 'main', where: 'interior', cell: [0, 4], modelId: 41811, dx: 0.0, dy: 0, dz: 0.9, yawDeg: 180, lootBias: 1.25 },
      { id: 'cellar_crate', role: 'side', where: 'interior', cell: [-2, 4], modelId: 41818, dx: 0.5, dy: 0, dz: 0.8, yawDeg: 40, lootBias: 0.7 },
    ],
    encounters: {
      count: [2, 4],
      groups: [
        {
          id: 'vermin',
          weight: 4,
          pool: [
            { mobile: 'Rat', weight: 4, maxLevel: 4 },
            { mobile: 'GiantBat', weight: 3, maxLevel: 5 },
            { mobile: 'Spider', weight: 3, minLevel: 2, maxLevel: 8 },
            { mobile: 'Imp', weight: 2, minLevel: 3, maxLevel: 9 },
            { mobile: 'GiantScorpion', weight: 2, minLevel: 4 },
          ],
        },
        {
          id: 'smugglers',
          weight: 4,
          pool: [
            { mobile: 'Burglar', weight: 3, maxLevel: 5 },
            { mobile: 'Thief', weight: 3, maxLevel: 6 },
            { mobile: 'Rogue', weight: 4, minLevel: 2, maxLevel: 9 },
            { mobile: 'Nightblade', weight: 2, minLevel: 5 },
            { mobile: 'Mage', weight: 2, minLevel: 6 },
            { mobile: 'Sorcerer', weight: 1, minLevel: 7 },
          ],
        },
        {
          id: 'undead_cellar',
          weight: 2,
          minLevel: 2,
          pool: [
            { mobile: 'SkeletalWarrior', weight: 4, minLevel: 2, maxLevel: 8 },
            { mobile: 'Zombie', weight: 3, minLevel: 2, maxLevel: 7 },
            { mobile: 'Ghost', weight: 2, minLevel: 5 },
            { mobile: 'Mummy', weight: 2, minLevel: 7 },
            { mobile: 'Vampire', weight: 1, minLevel: 10 },
          ],
        },
      ],
    },
  }),
  Object.freeze({
    schemaVersion: 1,
    id: 'hillside_beast_cave',
    kind: 'underground',
    natural: true,
    nameKey: 'miniLoc.hillside_beast_cave.name',
    name: 'Hillside Beast Cave',
    weight: 10,
    climates: ['Temperate', 'Mountain', 'Desert'],
    placement: { mode: 'slope', radius: 8, minSlope: 8, maxSlope: 50, sinkBackM: 1.4 },
    overworldIcon: { modelId: 43602, heightM: 15 },
    exterior: {
      entrance: { modelId: 43602, dx: 0, dy: 0, dz: 0, yawDeg: 0, sinkM: 0.25 },
      models: [
        { modelId: 41706, dx: -3.6, dy: 0, dz: -1.4, yawDeg: 35, sinkM: 0.2 },
        { modelId: 41707, dx: 4.2, dy: 0, dz: -1.6, yawDeg: -50, sinkM: 0.3 },
      ],
      flats: [
        { archive: 401, record: 1, dx: 1.6, dy: 0, dz: 3.4 },
        { archive: 306, record: 1, dx: -1.8, dy: 0, dz: 3.6 },
      ],
    },
    interior: {
      fabricPool: 'temple',
      wallSet: 6,
      restyleSet: 47,
      storeys: 1,
      keepRandomFurniture: false,
      cells: [
        [0, 0], [0, 1], [1, 1], [1, 2],
        [0, 2], [-1, 2], [-2, 2], [-2, 3],
        [0, 3], [0, 4], [1, 4], [2, 4], [2, 5],
        [-1, 4], [-1, 5],
        [0, 5], [0, 6], [1, 6], [-1, 6],
      ],
      props: [
        { modelId: 60715, cell: [1, 1], dx: 0.7, dz: 0.6, yawDeg: 35 },
        { modelId: 60711, cell: [-2, 3], dx: -0.7, dz: -0.6, yawDeg: 110 },
        { modelId: 60712, cell: [2, 5], dx: 0.7, dz: 0.7, yawDeg: 210 },
        { modelId: 41712, cell: [0, 6], dx: -0.8, dz: 0.5, yawDeg: 45 },
        { modelId: 41704, cell: [-1, 5], dx: -0.6, dz: 0.4, yawDeg: 15 },
      ],
      flats: [
        { archive: 401, record: 1, cell: [0, 1], dx: 0.6, dy: 0.0, dz: 0.3 },
        { archive: 401, record: 1, cell: [0, 4], dx: -0.6, dy: 0.0, dz: 0.3 },
        { archive: 306, record: 1, cell: [0, 6], dx: 0.6, dy: 0.0, dz: 0.5 },
      ],
      spawnPoints: [
        { cell: [0, 1], dx: 0.0, dz: 0.5 },
        { cell: [-2, 2], dx: 0.2, dz: 0.2 },
        { cell: [2, 4], dx: -0.2, dz: 0.2 },
        { cell: [0, 6], dx: 0.0, dz: -0.4 },
      ],
    },
    containers: [
      { id: 'main_pile', role: 'main', where: 'interior', visual: 'pile', archive: 216, record: 0, cell: [0, 6], dx: 0.1, dy: 0, dz: 0.75, lootBias: 1.3 },
      { id: 'cave_pile', role: 'side', where: 'interior', visual: 'pile', archive: 216, record: 26, cell: [-2, 3], dx: -0.4, dy: 0, dz: 0.65, lootBias: 0.75 },
    ],
    encounters: {
      count: [1, 3],
      groups: [
        {
          id: 'beasts',
          weight: 6,
          leader: { mobile: 'Werewolf', minLevel: 6, chance: 0.45 },
          pool: [
            { mobile: 'GiantBat', weight: 4, maxLevel: 3 },
            { mobile: 'Rat', weight: 3, maxLevel: 3 },
            { mobile: 'Spider', weight: 4, maxLevel: 6 },
            { mobile: 'Imp', weight: 2, minLevel: 2, maxLevel: 5 },
            { mobile: 'GrizzlyBear', weight: 4, minLevel: 3, maxLevel: 9, climates: ['Temperate', 'Mountain'] },
            { mobile: 'SabertoothTiger', weight: 3, minLevel: 3, maxLevel: 10 },
            { mobile: 'GiantScorpion', weight: 3, minLevel: 3, preferredClimates: ['Desert', 'Mountain'] },
            { mobile: 'Harpy', weight: 2, minLevel: 5, climates: ['Mountain', 'Desert'] },
            { mobile: 'Werewolf', weight: 2, minLevel: 7 },
            { mobile: 'Wereboar', weight: 2, minLevel: 7 },
            { mobile: 'Gargoyle', weight: 1, minLevel: 8 },
          ],
        },
        {
          id: 'wild_spirits',
          weight: 2,
          minLevel: 4,
          climates: ['Temperate', 'Mountain'],
          pool: [
            { mobile: 'Spriggan', weight: 4, minLevel: 4, maxLevel: 10 },
            { mobile: 'GrizzlyBear', weight: 3, minLevel: 4, maxLevel: 9 },
            { mobile: 'Nymph', weight: 2, minLevel: 6 },
            { mobile: 'Gargoyle', weight: 2, minLevel: 8 },
          ],
        },
      ],
    },
  }),
  Object.freeze({
    schemaVersion: 1,
    id: 'bandit_camp',
    kind: 'overworld',
    natural: false,
    nameKey: 'miniLoc.bandit_camp.name',
    name: 'Bandit Outpost',
    weight: 10,
    climates: ['Temperate', 'Mountain', 'Swamp'],
    placement: { mode: 'flat', radius: 10, maxSlope: 1.6 },
    overworldIcon: { modelId: 41227, heightM: 15 },
    exterior: {
      models: [
        { modelId: 41227, dx: -5.2, dy: 0, dz: -4.0, yawDeg: 15, sinkM: 0.15 },
        { modelId: 41607, dx: 4.5, dy: 0, dz: -3.2, yawDeg: -35, sinkM: 0.15 },
        { modelId: 41606, dx: -4.8, dy: 0, dz: 3.4, yawDeg: 55, sinkM: 0.1 },
        { modelId: 41241, dx: 5.2, dy: 0, dz: 3.0, yawDeg: 115, sinkM: 0.05 },
        { modelId: 21103, dx: -6.4, dy: 0, dz: -0.4, yawDeg: 90, sinkM: 0.1 },
        { modelId: 21103, dx: 6.4, dy: 0, dz: -0.4, yawDeg: 90, sinkM: 0.1 },
        { modelId: 41832, dx: -1.8, dy: 0, dz: -4.2, yawDeg: 15, sinkM: 0.02 },
      ],
      flats: [
        { archive: 210, record: 1, dx: 0.0, dy: 0, dz: 0.5, light: { range: 13, color: [1.0, 0.72, 0.38] } },
        { archive: 205, record: 24, dx: 3.0, dy: 0, dz: 1.5 },
        { archive: 205, record: 0, dx: -2.6, dy: 0, dz: 2.2 },
      ],
    },
    interior: null,
    containers: [
      { id: 'main_chest', role: 'main', where: 'exterior', modelId: 41811, dx: -4.8, dy: 0, dz: 1.6, yawDeg: 90, lootBias: 1.25 },
      { id: 'camp_crates', role: 'side', where: 'exterior', modelId: 41834, dx: 2.4, dy: 0, dz: -4.2, yawDeg: 20, lootBias: 0.8 },
    ],
    encounters: {
      count: [2, 4],
      spawnPoints: [
        { where: 'exterior', dx: -1.6, dz: 1.8 },
        { where: 'exterior', dx: 2.2, dz: -1.0 },
        { where: 'exterior', dx: 0.8, dz: 3.8 },
      ],
      groups: [
        {
          id: 'bandits',
          weight: 6,
          pool: [
            { mobile: 'Thief', weight: 3, maxLevel: 5 },
            { mobile: 'Burglar', weight: 3, maxLevel: 5 },
            { mobile: 'Rogue', weight: 4, maxLevel: 8 },
            { mobile: 'Archer', weight: 3, maxLevel: 12 },
            { mobile: 'Barbarian', weight: 2, minLevel: 3, maxLevel: 12 },
            { mobile: 'Warrior', weight: 3, minLevel: 4 },
            { mobile: 'Nightblade', weight: 2, minLevel: 5 },
            { mobile: 'Assassin', weight: 2, minLevel: 7 },
          ],
        },
        {
          id: 'orc_warband',
          weight: 4,
          minLevel: 2,
          pool: [
            { mobile: 'Orc', weight: 5, minLevel: 2, maxLevel: 8 },
            { mobile: 'OrcSergeant', weight: 3, minLevel: 5 },
            { mobile: 'OrcShaman', weight: 2, minLevel: 7 },
            { mobile: 'OrcWarlord', weight: 1, minLevel: 10 },
          ],
        },
      ],
    },
  }),
  Object.freeze({
    schemaVersion: 1,
    id: 'ruined_shrine',
    kind: 'overworld',
    natural: false,
    nameKey: 'miniLoc.ruined_shrine.name',
    name: 'Ruined Chapel',
    weight: 9,
    climates: ['Temperate', 'Mountain', 'Swamp', 'Desert'],
    placement: { mode: 'flat', radius: 9, maxSlope: 1.6 },
    overworldIcon: { modelId: 43137, heightM: 15 },
    exterior: {
      models: [
        { modelId: 43137, dx: 0, dy: 0, dz: -3.8, yawDeg: 0, sinkM: 0.2 },
        { modelId: 62326, dx: 0, dy: 0, dz: -5.4, yawDeg: 0, sinkM: 0.1 },
        { modelId: 74091, dx: 0, dy: 0, dz: 0.4, yawDeg: 0, sinkM: 0.05 },
        { modelId: 62316, dx: -4.8, dy: 0, dz: 1.5, yawDeg: 0, sinkM: 0.1 },
        { modelId: 62316, dx: 4.8, dy: 0, dz: 1.5, yawDeg: 0, sinkM: 0.1 },
        { modelId: 41731, dx: -4.2, dy: 0, dz: 3.2, yawDeg: 20, sinkM: 0.05 },
        { modelId: 41732, dx: 4.2, dy: 0, dz: 3.2, yawDeg: -30, sinkM: 0.05 },
      ],
      flats: [
        { archive: 210, record: 20, dx: -2.4, dy: 0, dz: -1.6, light: { range: 12, color: [1.0, 0.68, 0.32] } },
        { archive: 210, record: 20, dx: 2.4, dy: 0, dz: -1.6, light: { range: 12, color: [1.0, 0.68, 0.32] } },
      ],
    },
    interior: null,
    containers: [
      { id: 'main_chest', role: 'main', where: 'exterior', modelId: 41812, dx: 0, dy: 0, dz: 2.2, yawDeg: 180, lootBias: 1.3 },
      { id: 'offering_chest', role: 'side', where: 'exterior', modelId: 41813, dx: -3.0, dy: 0, dz: 1.2, yawDeg: 45, lootBias: 0.8 },
    ],
    encounters: {
      count: [2, 4],
      spawnPoints: [
        { where: 'exterior', dx: -2.2, dz: 2.8 },
        { where: 'exterior', dx: 2.4, dz: 2.6 },
        { where: 'exterior', dx: 0.0, dz: 4.4 },
      ],
      groups: [
        {
          id: 'undead_chapel',
          weight: 5,
          pool: [
            { mobile: 'SkeletalWarrior', weight: 4, maxLevel: 7 },
            { mobile: 'Zombie', weight: 3, minLevel: 2, maxLevel: 7 },
            { mobile: 'Ghost', weight: 3, minLevel: 5 },
            { mobile: 'Wraith', weight: 2, minLevel: 8 },
            { mobile: 'Lich', weight: 1, minLevel: 12 },
          ],
        },
        {
          id: 'rogue_cult',
          weight: 4,
          minLevel: 2,
          pool: [
            { mobile: 'Mage', weight: 4, minLevel: 2, maxLevel: 9 },
            { mobile: 'Healer', weight: 2, minLevel: 2, maxLevel: 8 },
            { mobile: 'Spellsword', weight: 3, minLevel: 4 },
            { mobile: 'Sorcerer', weight: 2, minLevel: 6 },
            { mobile: 'Battlemage', weight: 2, minLevel: 8 },
            { mobile: 'Daedroth', weight: 1, minLevel: 9 },
          ],
        },
      ],
    },
  }),
  Object.freeze({
    schemaVersion: 1,
    id: 'desert_caravan_ruin',
    kind: 'overworld',
    natural: false,
    nameKey: 'miniLoc.desert_caravan_ruin.name',
    name: 'Abandoned Oasis Camp',
    weight: 12,
    climates: ['Desert'],
    placement: { mode: 'flat', radius: 10, maxSlope: 1.6 },
    overworldIcon: { modelId: 43508, heightM: 15 },
    exterior: {
      models: [
        { modelId: 43508, dx: -3.6, dy: 0, dz: -3.6, yawDeg: 15, sinkM: 0.2 },
        { modelId: 43206, dx: 4.6, dy: 0, dz: -4.0, yawDeg: -25, sinkM: 0.15 },
        { modelId: 41241, dx: 5.2, dy: 0, dz: 1.8, yawDeg: -75, sinkM: 0.05 },
        { modelId: 41606, dx: -4.8, dy: 0, dz: 3.0, yawDeg: 35, sinkM: 0.12 },
        { modelId: 74086, dx: 0.5, dy: 0, dz: 4.8, yawDeg: 0, sinkM: 0.1 },
        { modelId: 41832, dx: 3.5, dy: 0, dz: -1.4, yawDeg: 35, sinkM: 0.02 },
      ],
      flats: [
        { archive: 210, record: 1, dx: 0.2, dy: 0, dz: 0.2, light: { range: 12, color: [1.0, 0.72, 0.38] } },
        { archive: 205, record: 17, dx: -1.8, dy: 0, dz: 2.4 },
        { archive: 205, record: 24, dx: 2.2, dy: 0, dz: -1.8 },
      ],
    },
    interior: null,
    containers: [
      { id: 'main_chest', role: 'main', where: 'exterior', modelId: 41811, dx: -3.5, dy: 0, dz: 1.4, yawDeg: 90, lootBias: 1.3 },
      { id: 'caravan_crate', role: 'side', where: 'exterior', modelId: 41834, dx: 5.2, dy: 0, dz: -2.4, yawDeg: 15, lootBias: 0.85 },
    ],
    encounters: {
      count: [2, 4],
      spawnPoints: [
        { where: 'exterior', dx: -1.0, dz: 2.8 },
        { where: 'exterior', dx: 2.4, dz: -0.5 },
        { where: 'exterior', dx: 1.2, dz: 3.2 },
      ],
      groups: [
        {
          id: 'desert_raiders',
          weight: 5,
          pool: [
            { mobile: 'Rogue', weight: 4, maxLevel: 7 },
            { mobile: 'Archer', weight: 3, maxLevel: 10 },
            { mobile: 'Ranger', weight: 3, minLevel: 3 },
            { mobile: 'Barbarian', weight: 3, minLevel: 3 },
            { mobile: 'Spellsword', weight: 2, minLevel: 6 },
            { mobile: 'Assassin', weight: 2, minLevel: 7 },
          ],
        },
        {
          id: 'desert_beasts',
          weight: 3,
          pool: [
            { mobile: 'GiantScorpion', weight: 5, minLevel: 2 },
            { mobile: 'Imp', weight: 2, minLevel: 2, maxLevel: 6 },
            { mobile: 'SabertoothTiger', weight: 3, minLevel: 3, maxLevel: 9 },
            { mobile: 'Harpy', weight: 2, minLevel: 5 },
            { mobile: 'FireAtronach', weight: 1, minLevel: 8 },
          ],
        },
        {
          id: 'desert_undead',
          weight: 2,
          minLevel: 3,
          pool: [
            { mobile: 'SkeletalWarrior', weight: 3, minLevel: 3, maxLevel: 8 },
            { mobile: 'Mummy', weight: 4, minLevel: 4 },
            { mobile: 'Ghost', weight: 2, minLevel: 6 },
            { mobile: 'Wraith', weight: 1, minLevel: 8 },
          ],
        },
      ],
    },
  }),
  Object.freeze({
    schemaVersion: 1,
    id: 'swamp_witch_circle',
    kind: 'overworld',
    natural: true,
    nameKey: 'miniLoc.swamp_witch_circle.name',
    name: 'Swamp Coven Glade',
    weight: 12,
    climates: ['Swamp'],
    placement: { mode: 'flat', radius: 9, maxSlope: 1.6 },
    overworldIcon: { modelId: 74046, heightM: 15 },
    exterior: {
      models: [
        { modelId: 74046, dx: 0, dy: 0, dz: -4.4, yawDeg: 0, sinkM: 0.25 },
        { modelId: 62312, dx: -4.8, dy: 0, dz: 1.4, yawDeg: 45, sinkM: 0.15 },
        { modelId: 74229, dx: 4.6, dy: 0, dz: 1.8, yawDeg: -30, sinkM: 0.05 },
        { modelId: 41708, dx: 5.0, dy: 0, dz: -3.0, yawDeg: -20, sinkM: 0.25 },
        { modelId: 41712, dx: -3.8, dy: 0, dz: -3.5, yawDeg: 45, sinkM: 0.05 },
      ],
      flats: [
        { archive: 210, record: 1, dx: 0.0, dy: 0, dz: 1.5, light: { range: 12, color: [0.62, 0.95, 0.45] } },
        { archive: 218, record: 0, dx: 1.3, dy: 0, dz: 1.2 },
        { archive: 306, record: 1, dx: -2.2, dy: 0, dz: 2.8 },
      ],
    },
    interior: null,
    containers: [
      { id: 'main_pile', role: 'main', where: 'exterior', visual: 'pile', archive: 216, record: 0, dx: 0.0, dy: 0, dz: -0.6, lootBias: 1.3 },
      { id: 'coven_pile', role: 'side', where: 'exterior', visual: 'pile', archive: 216, record: 26, dx: 3.4, dy: 0, dz: 2.2, lootBias: 0.8 },
    ],
    encounters: {
      count: [2, 4],
      spawnPoints: [
        { where: 'exterior', dx: -2.0, dz: 2.5 },
        { where: 'exterior', dx: 2.5, dz: 2.0 },
        { where: 'exterior', dx: 0.0, dz: 4.0 },
      ],
      groups: [
        {
          id: 'swamp_coven',
          weight: 5,
          pool: [
            { mobile: 'Imp', weight: 3, maxLevel: 5 },
            { mobile: 'Spriggan', weight: 3, minLevel: 3, maxLevel: 9 },
            { mobile: 'Mage', weight: 4, minLevel: 3, maxLevel: 9 },
            { mobile: 'Healer', weight: 2, minLevel: 3, maxLevel: 8 },
            { mobile: 'Sorcerer', weight: 3, minLevel: 6 },
            { mobile: 'Nightblade', weight: 2, minLevel: 6 },
            { mobile: 'FleshAtronach', weight: 2, minLevel: 8 },
          ],
        },
        {
          id: 'swamp_horrors',
          weight: 4,
          pool: [
            { mobile: 'Spider', weight: 4, maxLevel: 6 },
            { mobile: 'GiantBat', weight: 3, maxLevel: 5 },
            { mobile: 'Zombie', weight: 3, minLevel: 2, maxLevel: 7 },
            { mobile: 'Lamia', weight: 3, minLevel: 5 },
            { mobile: 'Dreugh', weight: 2, minLevel: 6 },
            { mobile: 'Wereboar', weight: 2, minLevel: 7 },
          ],
        },
      ],
    },
  }),
  Object.freeze({
    schemaVersion: 1,
    id: 'ancient_crypt',
    kind: 'underground',
    natural: false,
    nameKey: 'miniLoc.ancient_crypt.name',
    name: 'Ancient Crypt',
    weight: 9,
    climates: ['Temperate', 'Mountain', 'Desert', 'Swamp'],
    placement: { mode: 'flat', radius: 9, maxSlope: 1.5 },
    overworldIcon: { modelId: 43603, heightM: 14 },
    exterior: {
      entrance: { modelId: 43603, dx: 0, dy: 0, dz: 0, yawDeg: 0, sinkM: 0.15 },
      models: [
        { modelId: 62312, dx: 0.0, dy: 0, dz: -5.2, yawDeg: 0, sinkM: 0.1 },
        { modelId: 41731, dx: -4.8, dy: 0, dz: 3.6, yawDeg: 15, sinkM: 0.05 },
        { modelId: 41732, dx: 4.8, dy: 0, dz: 3.6, yawDeg: -25, sinkM: 0.05 },
        { modelId: 43513, dx: -5.2, dy: 0, dz: -2.4, yawDeg: 20, sinkM: 0.2 },
      ],
      flats: [],
    },
    interior: {
      fabricPool: 'temple',
      wallSet: 6,
      restyleSet: 19,
      storeys: 1,
      keepRandomFurniture: false,
      cells: [
        [0, 0], [0, 1], [-1, 1], [1, 1],
        [0, 2], [-1, 2], [1, 2], [-2, 2], [-3, 2], [-3, 3], [2, 2], [3, 2], [3, 3],
        [0, 3], [0, 4], [-1, 4], [1, 4], [-2, 4], [2, 4],
        [0, 5], [-1, 5], [1, 5],
        [0, 6], [-1, 6], [1, 6], [0, 7],
      ],
      props: [
        { modelId: 74069, cell: [-3, 2], dx: 0.0, dz: 1.0, yawDeg: 0 },
        { modelId: 74071, cell: [3, 2], dx: 0.0, dz: 1.0, yawDeg: 180 },
        { modelId: 74069, cell: [-2, 4], dx: -0.6, dz: 0.6, yawDeg: 90 },
        { modelId: 74071, cell: [2, 4], dx: 0.6, dz: 0.6, yawDeg: -90 },
        { modelId: 74091, cell: [0, 7], dx: 0.0, dz: 0.4, yawDeg: 180 },
      ],
      flats: [
        { archive: 210, record: 13, cell: [0, 1], dx: 0.0, dy: 1.5, dz: 0.0 },
        { archive: 210, record: 13, cell: [0, 4], dx: 0.0, dy: 1.5, dz: 0.0 },
        { archive: 210, record: 13, cell: [0, 7], dx: 0.0, dy: 1.5, dz: -0.4 },
        { archive: 306, record: 1, cell: [-1, 1], dx: -0.6, dy: 0.0, dz: 0.4 },
      ],
      spawnPoints: [
        { cell: [0, 1], dx: 0.0, dz: 0.4 },
        { cell: [-2, 2], dx: 0.0, dz: 0.2 },
        { cell: [2, 2], dx: 0.0, dz: 0.2 },
        { cell: [0, 4], dx: 0.0, dz: 0.0 },
        { cell: [0, 6], dx: 0.0, dz: -0.2 },
      ],
    },
    containers: [
      { id: 'main_chest', role: 'main', where: 'interior', cell: [0, 7], modelId: 41811, dx: 0.0, dy: 0, dz: -0.75, yawDeg: 180, lootBias: 1.35 },
      { id: 'crypt_chest', role: 'side', where: 'interior', cell: [-3, 3], modelId: 41813, dx: -0.6, dy: 0, dz: 0.6, yawDeg: 45, lootBias: 0.8 },
      { id: 'crypt_reliquary', role: 'side', where: 'interior', cell: [3, 3], modelId: 41818, dx: 0.6, dy: 0, dz: 0.6, yawDeg: -45, lootBias: 0.85 },
    ],
    encounters: {
      count: [2, 4],
      groups: [
        {
          id: 'crypt_undead',
          weight: 6,
          leader: { mobile: 'Lich', minLevel: 9, chance: 0.45 },
          pool: [
            { mobile: 'SkeletalWarrior', weight: 4, maxLevel: 7 },
            { mobile: 'Zombie', weight: 3, minLevel: 2, maxLevel: 7 },
            { mobile: 'Ghost', weight: 3, minLevel: 5 },
            { mobile: 'Mummy', weight: 2, minLevel: 6 },
            { mobile: 'Wraith', weight: 2, minLevel: 8 },
            { mobile: 'Lich', weight: 1, minLevel: 11 },
          ],
        },
        {
          id: 'vampire_lair',
          weight: 3,
          minLevel: 7,
          leader: { mobile: 'VampireAncient', minLevel: 10, chance: 0.5 },
          pool: [
            { mobile: 'GiantBat', weight: 2, minLevel: 7, maxLevel: 10 },
            { mobile: 'Nightblade', weight: 2, minLevel: 7, maxLevel: 11 },
            { mobile: 'Vampire', weight: 4, minLevel: 7 },
            { mobile: 'VampireAncient', weight: 1, minLevel: 12 },
          ],
        },
      ],
    },
  }),
  Object.freeze({
    schemaVersion: 1,
    id: 'abandoned_mine',
    kind: 'underground',
    natural: false,
    nameKey: 'miniLoc.abandoned_mine.name',
    name: 'Abandoned Mine Shaft',
    weight: 9,
    climates: ['Mountain', 'Temperate', 'Desert'],
    placement: { mode: 'slope', radius: 8, minSlope: 8, maxSlope: 50, sinkBackM: 1.4 },
    overworldIcon: { modelId: 43601, heightM: 15 },
    exterior: {
      entrance: { modelId: 43601, dx: 0, dy: 0, dz: 0, yawDeg: 0, sinkM: 0.25 },
      models: [
        { modelId: 41706, dx: -5.4, dy: 0, dz: -1.8, yawDeg: 25, sinkM: 0.2 },
        { modelId: 41834, dx: 4.8, dy: 0, dz: 3.4, yawDeg: -20, sinkM: 0.02 },
        { modelId: 41832, dx: -4.4, dy: 0, dz: 4.0, yawDeg: 15, sinkM: 0.02 },
      ],
      flats: [],
    },
    interior: {
      fabricPool: 'house1',
      wallSet: 6,
      restyleSet: 45,
      storeys: 1,
      keepRandomFurniture: false,
      cells: [
        [0, 0], [0, 1], [0, 2],
        [1, 2], [2, 2], [2, 3], [3, 3],
        [0, 3], [0, 4],
        [-1, 4], [-2, 4], [-2, 5], [-3, 5],
        [0, 5], [0, 6],
        [1, 6], [2, 6], [2, 7],
        [0, 7], [0, 8], [-1, 8], [-2, 8], [1, 8],
        [0, 9], [-1, 9], [1, 9], [0, 10],
      ],
      props: [
        { modelId: 60715, cell: [2, 2], dx: 0.7, dz: -0.5, yawDeg: 35 },
        { modelId: 60711, cell: [-2, 4], dx: -0.8, dz: -0.5, yawDeg: 110 },
        { modelId: 41108, cell: [0, 4], dx: 0.5, dz: 0.0, yawDeg: 90 },
        { modelId: 41822, cell: [-3, 5], dx: -0.8, dz: 0.5, yawDeg: 20 },
        { modelId: 60712, cell: [2, 7], dx: 0.8, dz: 0.6, yawDeg: 180 },
        { modelId: 60715, cell: [0, 10], dx: 0.8, dz: 0.6, yawDeg: 150 },
      ],
      flats: [
        { archive: 210, record: 13, cell: [0, 1], dx: 0.0, dy: 1.5, dz: 0.0 },
        { archive: 210, record: 13, cell: [0, 4], dx: 0.0, dy: 1.5, dz: 0.0 },
        { archive: 210, record: 13, cell: [0, 8], dx: 0.0, dy: 1.5, dz: 0.0 },
        { archive: 205, record: 24, cell: [3, 3], dx: 0.8, dy: 0.0, dz: -0.5 },
      ],
      spawnPoints: [
        { cell: [0, 2], dx: 0.0, dz: 0.4 },
        { cell: [2, 3], dx: -0.2, dz: 0.2 },
        { cell: [-2, 5], dx: 0.2, dz: 0.2 },
        { cell: [0, 8], dx: 0.0, dz: -0.3 },
        { cell: [0, 9], dx: 0.0, dz: 0.0 },
      ],
    },
    containers: [
      { id: 'main_chest', role: 'main', where: 'interior', cell: [0, 10], modelId: 41811, dx: -0.2, dy: 0, dz: 0.85, yawDeg: 180, lootBias: 1.3 },
      { id: 'ore_crate', role: 'side', where: 'interior', cell: [3, 3], modelId: 41818, dx: 0.7, dy: 0, dz: 0.7, yawDeg: 30, lootBias: 0.85 },
      { id: 'mine_stash', role: 'side', where: 'interior', cell: [-3, 5], modelId: 41813, dx: -0.6, dy: 0, dz: 0.6, yawDeg: -20, lootBias: 0.85 },
    ],
    encounters: {
      count: [2, 4],
      groups: [
        {
          id: 'mine_orcs',
          weight: 4,
          minLevel: 2,
          pool: [
            { mobile: 'Orc', weight: 5, minLevel: 2, maxLevel: 8 },
            { mobile: 'OrcSergeant', weight: 3, minLevel: 5 },
            { mobile: 'OrcShaman', weight: 2, minLevel: 7 },
            { mobile: 'OrcWarlord', weight: 1, minLevel: 10 },
          ],
        },
        {
          id: 'mine_vermin',
          weight: 4,
          pool: [
            { mobile: 'Rat', weight: 3, maxLevel: 4 },
            { mobile: 'GiantBat', weight: 3, maxLevel: 5 },
            { mobile: 'Spider', weight: 4, maxLevel: 7 },
            { mobile: 'Imp', weight: 2, minLevel: 3, maxLevel: 8 },
            { mobile: 'GiantScorpion', weight: 3, minLevel: 3, preferredClimates: ['Desert', 'Mountain'] },
            { mobile: 'Gargoyle', weight: 2, minLevel: 8 },
          ],
        },
        {
          id: 'mine_constructs',
          weight: 2,
          minLevel: 5,
          pool: [
            { mobile: 'SkeletalWarrior', weight: 3, minLevel: 5, maxLevel: 9 },
            { mobile: 'Ghost', weight: 3, minLevel: 5, maxLevel: 10 },
            { mobile: 'IronAtronach', weight: 3, minLevel: 6 },
            { mobile: 'FireAtronach', weight: 2, minLevel: 7 },
            { mobile: 'IceAtronach', weight: 2, minLevel: 7 },
          ],
        },
      ],
    },
  }),
  Object.freeze({
    schemaVersion: 1,
    id: 'smugglers_stash',
    kind: 'underground',
    natural: false,
    nameKey: 'miniLoc.smugglers_stash.name',
    name: "Smugglers' Hideout",
    weight: 9,
    climates: ['Temperate', 'Swamp', 'Desert'],
    placement: { mode: 'flat', radius: 8, maxSlope: 1.5 },
    overworldIcon: { modelId: 43600, heightM: 12 },
    exterior: {
      entrance: { modelId: 43600, dx: 0, dy: 0, dz: 0, yawDeg: 0, sinkM: 0.02 },
      models: [
        { modelId: 43512, dx: -2.8, dy: 0, dz: 1.8, yawDeg: 25, sinkM: 0.2 },
        { modelId: 41834, dx: 3.0, dy: 0, dz: 1.6, yawDeg: -15, sinkM: 0.02 },
        { modelId: 41712, dx: -2.4, dy: 0, dz: -2.2, yawDeg: 40, sinkM: 0.05 },
      ],
      flats: [],
    },
    interior: {
      fabricPool: 'house1',
      wallSet: 6,
      restyleSet: 68,
      storeys: 1,
      keepRandomFurniture: false,
      cells: [
        [0, 0], [0, 1], [-1, 1], [-1, 2], [0, 2], [1, 2],
        [2, 2], [2, 3], [2, 4], [1, 4], [0, 4], [0, 3],
        [-1, 4], [-2, 4], [-2, 5], [-1, 5], [0, 5],
        [0, 6], [1, 6], [-1, 6],
      ],
      props: [
        { modelId: 41000, cell: [2, 3], dx: 0.3, dz: 0.5, yawDeg: 90 },
        { modelId: 41108, cell: [0, 2], dx: 0.5, dz: 0.2, yawDeg: 0 },
        { modelId: 41834, cell: [-1, 1], dx: -0.2, dz: 0.5, yawDeg: 0 },
        { modelId: 41822, cell: [-2, 5], dx: -0.7, dz: 0.6, yawDeg: 15 },
        { modelId: 41003, cell: [1, 6], dx: 0.7, dz: 0.4, yawDeg: 180 },
      ],
      flats: [
        { archive: 210, record: 13, cell: [0, 1], dx: 0.0, dy: 1.5, dz: 0.0 },
        { archive: 210, record: 13, cell: [2, 4], dx: 0.0, dy: 1.5, dz: 0.0 },
        { archive: 210, record: 13, cell: [0, 5], dx: 0.0, dy: 1.5, dz: 0.0 },
        { archive: 205, record: 24, cell: [1, 2], dx: -0.7, dy: 0.0, dz: -0.5 },
        { archive: 205, record: 0, cell: [-1, 5], dx: -0.6, dy: 0.0, dz: -0.5 },
      ],
      spawnPoints: [
        { cell: [0, 1], dx: -0.2, dz: 0.4 },
        { cell: [2, 3], dx: -0.2, dz: 0.2 },
        { cell: [-2, 4], dx: 0.2, dz: 0.0 },
        { cell: [0, 6], dx: 0.0, dz: -0.3 },
      ],
    },
    containers: [
      { id: 'main_chest', role: 'main', where: 'interior', cell: [0, 6], modelId: 41812, dx: 0.5, dy: 0, dz: 0.85, yawDeg: 180, lootBias: 1.35 },
      { id: 'contraband_crate', role: 'side', where: 'interior', cell: [-2, 5], modelId: 41818, dx: 0.7, dy: 0, dz: 0.8, yawDeg: -25, lootBias: 0.85 },
    ],
    encounters: {
      count: [2, 4],
      groups: [
        {
          id: 'smugglers',
          weight: 6,
          pool: [
            { mobile: 'Burglar', weight: 3, maxLevel: 5 },
            { mobile: 'Thief', weight: 3, maxLevel: 6 },
            { mobile: 'Rogue', weight: 4, maxLevel: 9 },
            { mobile: 'Acrobat', weight: 2, minLevel: 3, maxLevel: 9 },
            { mobile: 'Nightblade', weight: 3, minLevel: 5 },
            { mobile: 'Assassin', weight: 2, minLevel: 7 },
          ],
        },
        {
          id: 'sewer_beasts',
          weight: 3,
          pool: [
            { mobile: 'Rat', weight: 4, maxLevel: 4 },
            { mobile: 'GiantBat', weight: 3, maxLevel: 5 },
            { mobile: 'Spider', weight: 3, minLevel: 2, maxLevel: 7 },
            { mobile: 'Imp', weight: 2, minLevel: 3, maxLevel: 8 },
            { mobile: 'GiantScorpion', weight: 2, minLevel: 4 },
            { mobile: 'Lamia', weight: 2, minLevel: 5 },
            { mobile: 'Dreugh', weight: 2, minLevel: 6 },
          ],
        },
      ],
    },
  }),
  Object.freeze({
    schemaVersion: 1,
    id: 'hidden_sanctum',
    kind: 'underground',
    natural: false,
    nameKey: 'miniLoc.hidden_sanctum.name',
    name: 'Forgotten Shrine',
    weight: 8,
    climates: ['Temperate', 'Mountain', 'Desert', 'Swamp'],
    placement: { mode: 'flat', radius: 9, maxSlope: 1.5 },
    overworldIcon: { modelId: 43604, heightM: 14 },
    exterior: {
      entrance: { modelId: 43604, dx: 0, dy: 0, dz: 0, yawDeg: 0, sinkM: 0.15 },
      models: [
        { modelId: 62317, dx: 0.0, dy: 0, dz: -3.2, yawDeg: 0, sinkM: 0.15 },
        { modelId: 41731, dx: -3.6, dy: 0, dz: 2.2, yawDeg: 15, sinkM: 0.05 },
        { modelId: 41732, dx: 3.6, dy: 0, dz: 2.2, yawDeg: -15, sinkM: 0.05 },
      ],
      flats: [],
    },
    interior: {
      fabricPool: 'temple',
      wallSet: 6,
      restyleSet: 63,
      storeys: 1,
      keepRandomFurniture: false,
      cells: [
        [0, 0], [0, 1], [-1, 1], [1, 1],
        [0, 2], [-1, 2], [1, 2], [-2, 2], [-2, 3], [2, 2], [2, 3],
        [0, 3], [0, 4], [-1, 4], [1, 4],
        [0, 5], [-1, 5], [1, 5], [-2, 5], [2, 5],
        [0, 6], [-1, 6], [1, 6],
      ],
      props: [
        { modelId: 74091, cell: [0, 6], dx: 0.0, dz: 0.5, yawDeg: 180 },
        { modelId: 41020, cell: [-2, 3], dx: -0.8, dz: 0.4, yawDeg: 0 },
        { modelId: 41020, cell: [2, 3], dx: 0.8, dz: 0.4, yawDeg: 0 },
        { modelId: 41731, cell: [-1, 1], dx: -0.9, dz: 0.2, yawDeg: 20 },
        { modelId: 41732, cell: [1, 1], dx: 0.9, dz: 0.2, yawDeg: -20 },
        { modelId: 62326, cell: [0, 4], dx: 0.0, dz: 0.6, yawDeg: 180 },
      ],
      flats: [
        { archive: 210, record: 20, cell: [0, 1], dx: 0.0, dy: 0.0, dz: 0.5 },
        { archive: 210, record: 20, cell: [0, 4], dx: 0.0, dy: 0.0, dz: 0.5 },
        { archive: 210, record: 5, cell: [0, 6], dx: 0.8, dy: 0.0, dz: 0.6 },
      ],
      spawnPoints: [
        { cell: [0, 1], dx: 0.0, dz: 0.4 },
        { cell: [-2, 2], dx: 0.2, dz: 0.0 },
        { cell: [2, 2], dx: -0.2, dz: 0.0 },
        { cell: [0, 4], dx: 0.0, dz: 0.0 },
        { cell: [0, 5], dx: 0.0, dz: 0.0 },
      ],
    },
    containers: [
      { id: 'main_chest', role: 'main', where: 'interior', cell: [0, 6], modelId: 41811, dx: 0.0, dy: 0, dz: -0.7, yawDeg: 180, lootBias: 1.4 },
      { id: 'reliquary_chest', role: 'side', where: 'interior', cell: [-2, 5], modelId: 41813, dx: 0.4, dy: 0, dz: 0.8, yawDeg: 45, lootBias: 0.85 },
      { id: 'east_offering', role: 'side', where: 'interior', cell: [2, 5], modelId: 41818, dx: -0.4, dy: 0, dz: 0.8, yawDeg: -45, lootBias: 0.85 },
    ],
    encounters: {
      count: [2, 4],
      groups: [
        {
          id: 'cultists',
          weight: 5,
          leader: { mobile: 'Battlemage', minLevel: 7, chance: 0.45 },
          pool: [
            { mobile: 'Mage', weight: 4, maxLevel: 8 },
            { mobile: 'Healer', weight: 2, maxLevel: 7 },
            { mobile: 'Monk', weight: 3, minLevel: 2, maxLevel: 8 },
            { mobile: 'Spellsword', weight: 3, minLevel: 4 },
            { mobile: 'Sorcerer', weight: 3, minLevel: 6 },
            { mobile: 'Battlemage', weight: 2, minLevel: 8 },
          ],
        },
        {
          id: 'daedric_wards',
          weight: 3,
          minLevel: 6,
          leader: { mobile: 'DaedraLord', minLevel: 11, chance: 0.45 },
          pool: [
            { mobile: 'Imp', weight: 2, minLevel: 6, maxLevel: 8 },
            { mobile: 'Gargoyle', weight: 3, minLevel: 6, maxLevel: 10 },
            { mobile: 'FrostDaedra', weight: 3, minLevel: 7 },
            { mobile: 'FireDaedra', weight: 3, minLevel: 7 },
            { mobile: 'Daedroth', weight: 3, minLevel: 8 },
            { mobile: 'DaedraSeducer', weight: 2, minLevel: 10 },
            { mobile: 'DaedraLord', weight: 1, minLevel: 14 },
          ],
        },
        {
          id: 'undead_priests',
          weight: 2,
          leader: { mobile: 'Lich', minLevel: 9, chance: 0.45 },
          pool: [
            { mobile: 'SkeletalWarrior', weight: 3, minLevel: 2, maxLevel: 7 },
            { mobile: 'Ghost', weight: 3, minLevel: 5 },
            { mobile: 'Mummy', weight: 2, minLevel: 6 },
            { mobile: 'Wraith', weight: 2, minLevel: 8 },
            { mobile: 'Lich', weight: 1, minLevel: 11 },
          ],
        },
      ],
    },
  }),
  Object.freeze({
    schemaVersion: 1,
    id: 'standing_stones',
    kind: 'overworld',
    natural: true,
    nameKey: 'miniLoc.standing_stones.name',
    name: 'Ancient Megaliths',
    weight: 9,
    climates: ['Temperate', 'Mountain'],
    placement: { mode: 'flat', radius: 9, maxSlope: 1.6 },
    overworldIcon: { modelId: 62320, heightM: 16 },
    exterior: {
      models: [
        { modelId: 62312, dx: 0.0, dy: 0, dz: -5.6, yawDeg: 0, sinkM: 0.15 },
        { modelId: 62320, dx: -4.4, dy: 0, dz: 0.0, yawDeg: 0, sinkM: 0.25 },
        { modelId: 62320, dx: 4.4, dy: 0, dz: 0.0, yawDeg: 90, sinkM: 0.25 },
        { modelId: 62320, dx: 0.0, dy: 0, dz: -4.4, yawDeg: 45, sinkM: 0.25 },
        { modelId: 62320, dx: 0.0, dy: 0, dz: 4.4, yawDeg: 135, sinkM: 0.25 },
        { modelId: 62316, dx: -3.6, dy: 0, dz: 3.6, yawDeg: 15, sinkM: 0.15 },
        { modelId: 62316, dx: 3.6, dy: 0, dz: -3.6, yawDeg: -15, sinkM: 0.15 },
        { modelId: 41720, dx: 0.0, dy: 0, dz: -1.6, yawDeg: 20, sinkM: 0.1 },
      ],
      flats: [
        { archive: 306, record: 1, dx: -1.6, dy: 0, dz: 1.8 },
        { archive: 306, record: 1, dx: 1.8, dy: 0, dz: -1.2 },
      ],
    },
    interior: null,
    containers: [
      { id: 'main_pile', role: 'main', where: 'exterior', visual: 'pile', archive: 216, record: 0, dx: 0.0, dy: 0, dz: 0.8, lootBias: 1.3 },
      { id: 'stone_pile', role: 'side', where: 'exterior', visual: 'pile', archive: 216, record: 26, dx: 2.6, dy: 0, dz: 1.8, lootBias: 0.8 },
    ],
    encounters: {
      count: [2, 4],
      spawnPoints: [
        { where: 'exterior', dx: -2.2, dz: -2.0 },
        { where: 'exterior', dx: 2.2, dz: -1.8 },
        { where: 'exterior', dx: 0.0, dz: 2.4 },
      ],
      groups: [
        {
          id: 'wild_spirits',
          weight: 5,
          minLevel: 3,
          leader: { mobile: 'Gargoyle', minLevel: 6, chance: 0.45 },
          pool: [
            { mobile: 'Spriggan', weight: 4, minLevel: 3, maxLevel: 9 },
            { mobile: 'GrizzlyBear', weight: 3, minLevel: 3, maxLevel: 9 },
            { mobile: 'Nymph', weight: 2, minLevel: 5 },
            { mobile: 'Gargoyle', weight: 2, minLevel: 7 },
          ],
        },
        {
          id: 'coven_ritual',
          weight: 4,
          leader: { mobile: 'Sorcerer', minLevel: 6, chance: 0.45 },
          pool: [
            { mobile: 'Imp', weight: 3, maxLevel: 5 },
            { mobile: 'Mage', weight: 4, minLevel: 2, maxLevel: 8 },
            { mobile: 'Healer', weight: 2, minLevel: 2, maxLevel: 7 },
            { mobile: 'Nightblade', weight: 2, minLevel: 5 },
            { mobile: 'Sorcerer', weight: 2, minLevel: 6 },
          ],
        },
        {
          id: 'ancient_dead',
          weight: 3,
          leader: { mobile: 'Wraith', minLevel: 7, chance: 0.45 },
          pool: [
            { mobile: 'SkeletalWarrior', weight: 4, maxLevel: 7 },
            { mobile: 'Zombie', weight: 3, minLevel: 2, maxLevel: 7 },
            { mobile: 'Ghost', weight: 3, minLevel: 5 },
            { mobile: 'Wraith', weight: 2, minLevel: 8 },
          ],
        },
      ],
    },
  }),
  Object.freeze({
    schemaVersion: 1,
    id: 'orc_stronghold',
    kind: 'overworld',
    natural: false,
    nameKey: 'miniLoc.orc_stronghold.name',
    name: 'Orcish Watchcamp',
    weight: 9,
    climates: ['Mountain', 'Temperate'],
    placement: { mode: 'flat', radius: 10, maxSlope: 1.6 },
    overworldIcon: { modelId: 852, heightM: 16 },
    exterior: {
      models: [
        { modelId: 852, dx: 0.0, dy: 0, dz: -4.5, yawDeg: 0, sinkM: 0.2 },
        { modelId: 21103, dx: -6.5, dy: 0, dz: 2.0, yawDeg: 90, sinkM: 0.1 },
        { modelId: 21103, dx: 6.5, dy: 0, dz: 2.0, yawDeg: 90, sinkM: 0.1 },
        { modelId: 41607, dx: 5.2, dy: 0, dz: -1.8, yawDeg: -30, sinkM: 0.15 },
        { modelId: 74229, dx: -4.8, dy: 0, dz: 3.4, yawDeg: 40, sinkM: 0.05 },
        { modelId: 43511, dx: 4.8, dy: 0, dz: 4.0, yawDeg: 80, sinkM: 0.2 },
      ],
      flats: [
        { archive: 210, record: 1, dx: 0.2, dy: 0, dz: 0.8, light: { range: 13, color: [1.0, 0.72, 0.38] } },
        { archive: 205, record: 24, dx: 2.4, dy: 0, dz: 2.2 },
      ],
    },
    interior: null,
    containers: [
      { id: 'main_chest', role: 'main', where: 'exterior', modelId: 41811, dx: 0.2, dy: 0, dz: -2.4, yawDeg: 180, lootBias: 1.35 },
      { id: 'warband_crates', role: 'side', where: 'exterior', modelId: 41834, dx: 3.2, dy: 0, dz: 1.4, yawDeg: -20, lootBias: 0.85 },
    ],
    encounters: {
      count: [2, 4],
      spawnPoints: [
        { where: 'exterior', dx: -1.5, dz: 1.6 },
        { where: 'exterior', dx: 2.0, dz: 0.0 },
        { where: 'exterior', dx: 0.0, dz: 3.4 },
      ],
      groups: [
        {
          id: 'orc_warband',
          weight: 6,
          leader: { mobile: 'OrcWarlord', minLevel: 7, chance: 0.5 },
          pool: [
            { mobile: 'Orc', weight: 5, maxLevel: 8 },
            { mobile: 'OrcSergeant', weight: 3, minLevel: 4 },
            { mobile: 'OrcShaman', weight: 2, minLevel: 6 },
            { mobile: 'OrcWarlord', weight: 1, minLevel: 9 },
          ],
        },
        {
          id: 'mountain_raiders',
          weight: 3,
          leader: { mobile: 'Knight', minLevel: 7, chance: 0.45 },
          pool: [
            { mobile: 'Barbarian', weight: 4, maxLevel: 9 },
            { mobile: 'Archer', weight: 3, maxLevel: 10 },
            { mobile: 'Warrior', weight: 3, minLevel: 3 },
            { mobile: 'Ranger', weight: 2, minLevel: 4 },
          ],
        },
        {
          id: 'mountain_giants',
          weight: 2,
          minLevel: 6,
          leader: { mobile: 'Giant', minLevel: 7, chance: 0.5 },
          pool: [
            { mobile: 'Giant', weight: 3, minLevel: 6 },
            { mobile: 'Harpy', weight: 3, minLevel: 5 },
            { mobile: 'Gargoyle', weight: 2, minLevel: 7 },
            { mobile: 'GrizzlyBear', weight: 2, minLevel: 5, maxLevel: 10 },
          ],
        },
      ],
    },
  }),
  Object.freeze({
    schemaVersion: 1,
    id: 'sunken_barrow',
    kind: 'overworld',
    natural: false,
    nameKey: 'miniLoc.sunken_barrow.name',
    name: 'Overgrown Barrow',
    weight: 9,
    climates: ['Swamp', 'Temperate'],
    placement: { mode: 'flat', radius: 10, maxSlope: 1.6 },
    overworldIcon: { modelId: 74043, heightM: 15 },
    exterior: {
      models: [
        { modelId: 74043, dx: 0.0, dy: 0, dz: -4.0, yawDeg: 0, sinkM: 0.55 },
        { modelId: 43005, dx: 0.0, dy: 0, dz: 2.8, yawDeg: 0, sinkM: 0.35 },
        { modelId: 41708, dx: -5.5, dy: 0, dz: -1.5, yawDeg: 25, sinkM: 0.25 },
        { modelId: 74069, dx: -3.5, dy: 0, dz: 2.0, yawDeg: 20, sinkM: 0.05 },
        { modelId: 41723, dx: 4.2, dy: 0, dz: 1.8, yawDeg: -15, sinkM: 0.05 },
      ],
      flats: [
        { archive: 210, record: 20, dx: -2.6, dy: 0, dz: 0.4, light: { range: 12, color: [0.72, 0.92, 0.55] } },
        { archive: 210, record: 20, dx: 2.6, dy: 0, dz: 0.4, light: { range: 12, color: [0.72, 0.92, 0.55] } },
        { archive: 306, record: 1, dx: -1.6, dy: 0, dz: 3.0 },
      ],
    },
    interior: null,
    containers: [
      { id: 'main_chest', role: 'main', where: 'exterior', modelId: 41812, dx: 0.0, dy: 0, dz: 1.2, yawDeg: 180, lootBias: 1.35 },
      { id: 'barrow_chest', role: 'side', where: 'exterior', modelId: 41813, dx: 2.8, dy: 0, dz: 3.0, yawDeg: -45, lootBias: 0.8 },
    ],
    encounters: {
      count: [2, 4],
      spawnPoints: [
        { where: 'exterior', dx: -1.8, dz: 0.8 },
        { where: 'exterior', dx: 1.8, dz: 0.8 },
        { where: 'exterior', dx: 0.0, dz: 3.4 },
      ],
      groups: [
        {
          id: 'barrow_undead',
          weight: 6,
          leader: { mobile: 'Lich', minLevel: 9, chance: 0.45 },
          pool: [
            { mobile: 'SkeletalWarrior', weight: 4, maxLevel: 7 },
            { mobile: 'Zombie', weight: 3, minLevel: 2, maxLevel: 7 },
            { mobile: 'Ghost', weight: 3, minLevel: 5 },
            { mobile: 'Wraith', weight: 2, minLevel: 8 },
            { mobile: 'Lich', weight: 1, minLevel: 11 },
          ],
        },
        {
          id: 'swamp_stalkers',
          weight: 4,
          leader: { mobile: 'FleshAtronach', minLevel: 7, chance: 0.45 },
          pool: [
            { mobile: 'Spider', weight: 4, maxLevel: 6 },
            { mobile: 'Zombie', weight: 3, minLevel: 2, maxLevel: 7 },
            { mobile: 'Lamia', weight: 3, minLevel: 5 },
            { mobile: 'Dreugh', weight: 2, minLevel: 6 },
            { mobile: 'Wereboar', weight: 2, minLevel: 7 },
          ],
        },
      ],
    },
  }),
  Object.freeze({
    schemaVersion: 1,
    id: 'desert_tomb',
    kind: 'underground',
    natural: false,
    nameKey: 'miniLoc.desert_tomb.name',
    name: 'Sand-Buried Tomb',
    weight: 11,
    climates: ['Desert'],
    placement: { mode: 'flat', radius: 9, maxSlope: 1.5 },
    overworldIcon: { modelId: 62324, heightM: 15 },
    exterior: {
      entrance: { modelId: 43603, dx: 0, dy: 0, dz: 0, yawDeg: 0, sinkM: 0.15 },
      models: [
        { modelId: 62324, dx: -5.0, dy: 0, dz: 3.4, yawDeg: 0, sinkM: 0.15 },
        { modelId: 62324, dx: 5.0, dy: 0, dz: 3.4, yawDeg: 0, sinkM: 0.15 },
        { modelId: 62327, dx: 0.0, dy: 0, dz: -4.4, yawDeg: 0, sinkM: 0.1 },
      ],
      flats: [],
    },
    interior: {
      fabricPool: 'temple',
      wallSet: 6,
      restyleSet: 20,
      storeys: 1,
      keepRandomFurniture: false,
      cells: [
        [0, 0], [0, 1], [0, 2],
        [-1, 2], [-2, 2], [-2, 3], [-2, 4],
        [1, 2], [2, 2], [2, 3], [2, 4],
        [0, 3], [0, 4], [-1, 4], [1, 4],
        [0, 5], [-1, 5], [1, 5],
        [0, 6], [-1, 6], [1, 6],
        [0, 7], [-1, 7], [1, 7],
      ],
      props: [
        { modelId: 74072, cell: [-2, 3], dx: 0.0, dz: 1.0, yawDeg: 0 },
        { modelId: 74072, cell: [2, 3], dx: 0.0, dz: 1.0, yawDeg: 180 },
        { modelId: 74072, cell: [-1, 6], dx: 0.0, dz: 1.0, yawDeg: 0 },
        { modelId: 74072, cell: [1, 6], dx: 0.0, dz: 1.0, yawDeg: 180 },
        { modelId: 74091, cell: [0, 7], dx: 0.0, dz: 0.4, yawDeg: 180 },
      ],
      flats: [
        { archive: 210, record: 20, cell: [0, 1], dx: 0.0, dy: 0.0, dz: 0.4 },
        { archive: 210, record: 20, cell: [0, 4], dx: 0.0, dy: 0.0, dz: 0.4 },
        { archive: 210, record: 20, cell: [0, 7], dx: 0.0, dy: 0.0, dz: -0.4 },
        { archive: 306, record: 1, cell: [-1, 2], dx: -0.6, dy: 0.0, dz: 0.4 },
      ],
      spawnPoints: [
        { cell: [0, 1], dx: 0.0, dz: 0.4 },
        { cell: [-2, 3], dx: 0.2, dz: 0.0 },
        { cell: [2, 3], dx: -0.2, dz: 0.0 },
        { cell: [0, 5], dx: 0.0, dz: 0.2 },
        { cell: [0, 6], dx: 0.0, dz: 0.0 },
      ],
    },
    containers: [
      { id: 'main_chest', role: 'main', where: 'interior', cell: [0, 7], modelId: 41811, dx: 0.0, dy: 0, dz: -0.75, yawDeg: 180, lootBias: 1.4 },
      { id: 'tomb_chest', role: 'side', where: 'interior', cell: [-2, 4], modelId: 41813, dx: -0.6, dy: 0, dz: 0.6, yawDeg: 45, lootBias: 0.85 },
      { id: 'east_urns', role: 'side', where: 'interior', cell: [2, 4], modelId: 41818, dx: 0.6, dy: 0, dz: 0.6, yawDeg: -45, lootBias: 0.85 },
    ],
    encounters: {
      count: [2, 4],
      groups: [
        {
          id: 'desert_mummies',
          weight: 6,
          leader: { mobile: 'Lich', minLevel: 9, chance: 0.45 },
          pool: [
            { mobile: 'SkeletalWarrior', weight: 4, maxLevel: 7 },
            { mobile: 'Mummy', weight: 4, minLevel: 3 },
            { mobile: 'Ghost', weight: 2, minLevel: 5 },
            { mobile: 'Wraith', weight: 2, minLevel: 8 },
            { mobile: 'Lich', weight: 1, minLevel: 11 },
          ],
        },
        {
          id: 'tomb_scorpions',
          weight: 3,
          leader: { mobile: 'FireAtronach', minLevel: 7, chance: 0.45 },
          pool: [
            { mobile: 'GiantScorpion', weight: 5, minLevel: 2 },
            { mobile: 'Spider', weight: 3, maxLevel: 6 },
            { mobile: 'Imp', weight: 2, minLevel: 2, maxLevel: 7 },
            { mobile: 'FireAtronach', weight: 2, minLevel: 7 },
          ],
        },
        {
          id: 'tomb_raiders',
          weight: 3,
          leader: { mobile: 'Assassin', minLevel: 6, chance: 0.45 },
          pool: [
            { mobile: 'Thief', weight: 3, maxLevel: 6 },
            { mobile: 'Rogue', weight: 4, maxLevel: 8 },
            { mobile: 'Nightblade', weight: 3, minLevel: 5 },
            { mobile: 'Spellsword', weight: 2, minLevel: 6 },
            { mobile: 'Assassin', weight: 2, minLevel: 7 },
          ],
        },
      ],
    },
  }),
  Object.freeze({
    schemaVersion: 1,
    id: 'arcane_vault',
    kind: 'underground',
    natural: false,
    nameKey: 'miniLoc.arcane_vault.name',
    name: 'Ruined Mage Vault',
    weight: 8,
    climates: ['Temperate', 'Mountain', 'Desert', 'Swamp'],
    placement: { mode: 'flat', radius: 9, maxSlope: 1.5 },
    overworldIcon: { modelId: 43604, heightM: 14 },
    exterior: {
      entrance: { modelId: 43604, dx: 0, dy: 0, dz: 0, yawDeg: 0, sinkM: 0.1 },
      models: [
        { modelId: 43514, dx: 0.0, dy: 0, dz: -3.2, yawDeg: 90, sinkM: 0.2 },
        { modelId: 41731, dx: -3.6, dy: 0, dz: 2.2, yawDeg: 15, sinkM: 0.05 },
        { modelId: 41732, dx: 3.6, dy: 0, dz: 2.2, yawDeg: -15, sinkM: 0.05 },
      ],
      flats: [],
    },
    interior: {
      fabricPool: 'temple',
      wallSet: 6,
      restyleSet: 23,
      storeys: 1,
      keepRandomFurniture: false,
      cells: [
        [0, 0], [0, 1], [-1, 1], [1, 1],
        [0, 2], [-1, 2], [1, 2], [-2, 2], [-2, 3], [-3, 3], [2, 2], [2, 3], [3, 3],
        [0, 3], [0, 4], [-1, 4], [1, 4],
        [0, 5], [-1, 5], [1, 5], [-2, 5], [2, 5],
        [0, 6], [-1, 6], [1, 6],
      ],
      props: [
        { modelId: 41017, cell: [-1, 2], dx: 0.0, dz: 1.15, yawDeg: 0 },
        { modelId: 41017, cell: [1, 2], dx: 0.0, dz: 1.15, yawDeg: 0 },
        { modelId: 41016, cell: [1, 1], dx: 1.1, dz: 0.0, yawDeg: 90 },
        { modelId: 41108, cell: [0, 2], dx: 0.0, dz: 0.0, yawDeg: 0 },
        { modelId: 41020, cell: [0, 6], dx: 0.0, dz: 0.6, yawDeg: 0 },
        { modelId: 41017, cell: [-3, 3], dx: -0.9, dz: 0.0, yawDeg: 90 },
        { modelId: 41016, cell: [3, 3], dx: 0.9, dz: 0.0, yawDeg: -90 },
      ],
      flats: [
        { archive: 210, record: 5, cell: [0, 1], dx: -0.7, dy: 0.0, dz: 0.5 },
        { archive: 210, record: 5, cell: [0, 4], dx: 0.7, dy: 0.0, dz: 0.5 },
        { archive: 210, record: 5, cell: [0, 6], dx: -0.7, dy: 0.0, dz: 0.5 },
      ],
      spawnPoints: [
        { cell: [0, 1], dx: 0.0, dz: 0.4 },
        { cell: [-2, 3], dx: 0.2, dz: 0.0 },
        { cell: [2, 3], dx: -0.2, dz: 0.0 },
        { cell: [0, 4], dx: 0.0, dz: 0.0 },
        { cell: [0, 6], dx: 0.0, dz: -0.3 },
      ],
    },
    containers: [
      { id: 'main_chest', role: 'main', where: 'interior', cell: [0, 6], modelId: 41812, dx: 0.0, dy: 0, dz: -0.65, yawDeg: 180, lootBias: 1.4 },
      { id: 'vault_chest', role: 'side', where: 'interior', cell: [-3, 3], modelId: 41813, dx: -0.5, dy: 0, dz: 0.5, yawDeg: 45, lootBias: 0.9 },
      { id: 'arcane_coffer', role: 'side', where: 'interior', cell: [3, 3], modelId: 41818, dx: 0.5, dy: 0, dz: 0.5, yawDeg: -45, lootBias: 0.9 },
    ],
    encounters: {
      count: [2, 4],
      groups: [
        {
          id: 'rogue_mages',
          weight: 5,
          leader: { mobile: 'Battlemage', minLevel: 7, chance: 0.45 },
          pool: [
            { mobile: 'Mage', weight: 4, maxLevel: 8 },
            { mobile: 'Spellsword', weight: 3, minLevel: 3 },
            { mobile: 'Sorcerer', weight: 3, minLevel: 5 },
            { mobile: 'Battlemage', weight: 2, minLevel: 8 },
          ],
        },
        {
          id: 'bound_atronachs',
          weight: 3,
          minLevel: 5,
          leader: { mobile: 'IronAtronach', minLevel: 6, chance: 0.5 },
          pool: [
            { mobile: 'Imp', weight: 2, minLevel: 5, maxLevel: 8 },
            { mobile: 'IronAtronach', weight: 3, minLevel: 5 },
            { mobile: 'FireAtronach', weight: 3, minLevel: 6 },
            { mobile: 'IceAtronach', weight: 3, minLevel: 6 },
            { mobile: 'FleshAtronach', weight: 2, minLevel: 7 },
          ],
        },
        {
          id: 'daedric_servants',
          weight: 2,
          minLevel: 7,
          leader: { mobile: 'DaedraLord', minLevel: 11, chance: 0.45 },
          pool: [
            { mobile: 'Gargoyle', weight: 3, minLevel: 7, maxLevel: 10 },
            { mobile: 'FrostDaedra', weight: 3, minLevel: 7 },
            { mobile: 'FireDaedra', weight: 3, minLevel: 7 },
            { mobile: 'Daedroth', weight: 3, minLevel: 8 },
            { mobile: 'DaedraSeducer', weight: 2, minLevel: 10 },
          ],
        },
      ],
    },
  }),
  Object.freeze({
    schemaVersion: 1,
    id: 'farmstead_cellar',
    kind: 'underground',
    natural: false,
    nameKey: 'miniLoc.farmstead_cellar.name',
    name: 'Abandoned Root Cellar',
    weight: 9,
    climates: ['Temperate', 'Swamp'],
    placement: { mode: 'flat', radius: 9, maxSlope: 1.5 },
    overworldIcon: { modelId: 41214, heightM: 12 },
    exterior: {
      entrance: { modelId: 43600, dx: 0, dy: 0, dz: 0, yawDeg: 0, sinkM: 0.02 },
      models: [
        { modelId: 41214, dx: 3.8, dy: 0, dz: 1.8, yawDeg: -35, sinkM: 0.05 },
        { modelId: 74086, dx: -3.6, dy: 0, dz: 2.2, yawDeg: 0, sinkM: 0.1 },
        { modelId: 43510, dx: -2.6, dy: 0, dz: -2.4, yawDeg: 75, sinkM: 0.15 },
      ],
      flats: [],
    },
    interior: {
      fabricPool: 'house1',
      wallSet: 6,
      restyleSet: 28,
      storeys: 1,
      keepRandomFurniture: false,
      cells: [
        [0, 0], [0, 1], [-1, 1], [1, 1],
        [0, 2], [-1, 2], [1, 2], [2, 2], [2, 3],
        [-1, 3], [-2, 3], [-2, 4],
        [0, 3], [0, 4], [1, 4], [-1, 4],
      ],
      props: [
        { modelId: 41116, cell: [1, 1], dx: 0.9, dz: 0.0, yawDeg: 90 },
        { modelId: 41105, cell: [0, 1], dx: -0.5, dz: 0.6, yawDeg: 0 },
        { modelId: 41108, cell: [-1, 1], dx: -0.4, dz: -0.2, yawDeg: 0 },
        { modelId: 41000, cell: [-2, 4], dx: -0.3, dz: 0.5, yawDeg: 90 },
        { modelId: 41834, cell: [2, 3], dx: 0.6, dz: 0.4, yawDeg: 15 },
      ],
      flats: [
        { archive: 210, record: 13, cell: [0, 1], dx: 0.0, dy: 1.5, dz: 0.0 },
        { archive: 210, record: 13, cell: [0, 3], dx: 0.0, dy: 1.5, dz: 0.0 },
        { archive: 210, record: 13, cell: [-2, 3], dx: 0.0, dy: 1.5, dz: 0.0 },
        { archive: 205, record: 24, cell: [1, 1], dx: -0.5, dy: 0.0, dz: 0.7 },
        { archive: 205, record: 0, cell: [-1, 1], dx: 0.6, dy: 0.0, dz: 0.6 },
      ],
      spawnPoints: [
        { cell: [0, 1], dx: 0.0, dz: 0.3 },
        { cell: [2, 2], dx: -0.2, dz: 0.0 },
        { cell: [-2, 3], dx: 0.3, dz: 0.2 },
        { cell: [0, 4], dx: 0.0, dz: -0.2 },
      ],
    },
    containers: [
      { id: 'main_chest', role: 'main', where: 'interior', cell: [0, 4], modelId: 41811, dx: 0.0, dy: 0, dz: 0.85, yawDeg: 180, lootBias: 1.2 },
      { id: 'pantry_crate', role: 'side', where: 'interior', cell: [-2, 4], modelId: 41818, dx: 0.7, dy: 0, dz: 0.75, yawDeg: -30, lootBias: 0.75 },
    ],
    encounters: {
      count: [2, 4],
      groups: [
        {
          id: 'squatters',
          weight: 5,
          leader: { mobile: 'Warrior', minLevel: 5, chance: 0.45 },
          pool: [
            { mobile: 'Burglar', weight: 3, maxLevel: 5 },
            { mobile: 'Thief', weight: 3, maxLevel: 6 },
            { mobile: 'Rogue', weight: 4, maxLevel: 8 },
            { mobile: 'Archer', weight: 2, maxLevel: 10 },
            { mobile: 'Barbarian', weight: 2, minLevel: 3 },
            { mobile: 'Warrior', weight: 2, minLevel: 4 },
          ],
        },
        {
          id: 'cellar_vermin',
          weight: 4,
          leader: { mobile: 'Wereboar', minLevel: 7, chance: 0.45 },
          pool: [
            { mobile: 'Rat', weight: 4, maxLevel: 4 },
            { mobile: 'GiantBat', weight: 3, maxLevel: 5 },
            { mobile: 'Spider', weight: 3, minLevel: 2, maxLevel: 8 },
            { mobile: 'Imp', weight: 2, minLevel: 3, maxLevel: 9 },
            { mobile: 'Wereboar', weight: 2, minLevel: 7 },
          ],
        },
        {
          id: 'haunted_cellar',
          weight: 2,
          minLevel: 3,
          leader: { mobile: 'Vampire', minLevel: 9, chance: 0.45 },
          pool: [
            { mobile: 'Zombie', weight: 4, minLevel: 3, maxLevel: 8 },
            { mobile: 'SkeletalWarrior', weight: 3, minLevel: 3, maxLevel: 8 },
            { mobile: 'Ghost', weight: 3, minLevel: 5 },
            { mobile: 'Vampire', weight: 1, minLevel: 10 },
          ],
        },
      ],
    },
  }),
  Object.freeze({
    schemaVersion: 1,
    id: 'smuggler_reef',
    kind: 'sea_island',
    natural: false,
    nameKey: 'miniLoc.smuggler_reef.name',
    name: "Smuggler's Reef",
    weight: 10,
    climates: ['Temperate', 'Mountain', 'Desert', 'Swamp'],
    placement: {
      mode: 'sea',
      radius: 11,
      island: { plateauRadius: 10.5, skirtRadius: 18.5, deckY: 1.5, baseY: -4.5, segments: 24, archive: 7, record: 3 },
    },
    overworldIcon: { modelId: 41227, heightM: 16 },
    exterior: {
      models: [
        { modelId: 41504, dx: -1.2, dy: 0.0, dz: 7.4, yawDeg: 25, sinkM: 0.02 },
        { modelId: 41227, dx: -3.2, dy: 0, dz: -3.6, yawDeg: 25, sinkM: 0.1 },
        { modelId: 43510, dx: 3.6, dy: 0, dz: -2.2, yawDeg: -35, sinkM: 0.1 },
        { modelId: 41704, dx: -5.8, dy: 0, dz: 2.2, yawDeg: 40, sinkM: 0.1 },
        { modelId: 41705, dx: 5.5, dy: 0, dz: 3.0, yawDeg: -20, sinkM: 0.1 },
        { modelId: 41822, dx: 2.2, dy: 0, dz: 3.2, yawDeg: 15, sinkM: 0.02 },
      ],
      flats: [
        { archive: 210, record: 1, dx: 0.0, dy: 0, dz: 0.5, light: { range: 14, color: [1.0, 0.72, 0.38] } },
        { archive: 205, record: 24, dx: 2.4, dy: 0, dz: -0.6 },
      ],
    },
    interior: null,
    containers: [
      { id: 'main_chest', role: 'main', where: 'exterior', modelId: 41811, lockChance: 0.65, dx: -0.8, dy: 0, dz: -2.6, yawDeg: 180, lootBias: 1.45 },
      { id: 'reef_crates', role: 'side', where: 'exterior', modelId: 41834, dx: 3.2, dy: 0, dz: 1.4, yawDeg: -20, lootBias: 0.9 },
    ],
    encounters: {
      count: [2, 4],
      spawnPoints: [
        { where: 'exterior', dx: -2.4, dz: 3.2 },
        { where: 'exterior', dx: 2.6, dz: 2.4 },
        { where: 'exterior', dx: 0.0, dz: 5.2 },
        { where: 'exterior', dx: 0.8, dz: 1.4 },
      ],
      groups: [
        {
          id: 'sea_pirates',
          weight: 5,
          leader: { mobile: 'Assassin', minLevel: 6, chance: 0.5 },
          pool: [
            { mobile: 'Rogue', weight: 4, maxLevel: 8 },
            { mobile: 'Archer', weight: 3, maxLevel: 10 },
            { mobile: 'Barbarian', weight: 3, minLevel: 2 },
            { mobile: 'Warrior', weight: 3, minLevel: 4 },
            { mobile: 'Nightblade', weight: 2, minLevel: 5 },
          ],
        },
        {
          id: 'reef_undead',
          weight: 3,
          leader: { mobile: 'Wraith', minLevel: 7, chance: 0.45 },
          pool: [
            { mobile: 'SkeletalWarrior', weight: 4, maxLevel: 7 },
            { mobile: 'Zombie', weight: 3, minLevel: 2, maxLevel: 7 },
            { mobile: 'Ghost', weight: 3, minLevel: 5 },
            { mobile: 'Wraith', weight: 2, minLevel: 8 },
          ],
        },
        {
          id: 'sea_monsters',
          weight: 3,
          leader: { mobile: 'Gargoyle', minLevel: 6, chance: 0.5 },
          pool: [
            { mobile: 'GiantBat', weight: 3, maxLevel: 5 },
            { mobile: 'Imp', weight: 3, maxLevel: 7 },
            { mobile: 'Harpy', weight: 4, minLevel: 4 },
            { mobile: 'Gargoyle', weight: 3, minLevel: 6 },
          ],
        },
      ],
    },
  }),
  Object.freeze({
    schemaVersion: 1,
    id: 'sunken_atoll_shrine',
    kind: 'sea_island',
    natural: true,
    nameKey: 'miniLoc.sunken_atoll_shrine.name',
    name: 'Drowned Obelisk Atoll',
    weight: 9,
    climates: ['Temperate', 'Mountain', 'Desert', 'Swamp'],
    placement: {
      mode: 'sea',
      radius: 11,
      island: { plateauRadius: 9.5, skirtRadius: 17.5, deckY: 1.4, baseY: -4.5, segments: 24, archive: 7, record: 3 },
    },
    overworldIcon: { modelId: 62326, heightM: 16 },
    exterior: {
      models: [
        { modelId: 62326, dx: 0.0, dy: 0, dz: -3.6, yawDeg: 0, sinkM: 0.1 },
        { modelId: 43005, dx: 0.0, dy: 0, dz: 4.0, yawDeg: 0, sinkM: 0.1 },
        { modelId: 62316, dx: -4.2, dy: 0, dz: -1.4, yawDeg: 15, sinkM: 0.1 },
        { modelId: 62316, dx: 4.2, dy: 0, dz: -1.4, yawDeg: -15, sinkM: 0.1 },
        { modelId: 74091, dx: 0.0, dy: 0, dz: -1.2, yawDeg: 0, sinkM: 0.05 },
        { modelId: 41720, dx: -4.8, dy: 0, dz: 2.6, yawDeg: 35, sinkM: 0.15 },
      ],
      flats: [
        { archive: 210, record: 20, dx: -2.2, dy: 0, dz: 0.4, light: { range: 14, color: [0.55, 0.92, 0.72] } },
        { archive: 210, record: 20, dx: 2.2, dy: 0, dz: 0.4, light: { range: 14, color: [0.55, 0.92, 0.72] } },
        { archive: 306, record: 1, dx: 1.8, dy: 0, dz: 2.4 },
      ],
    },
    interior: null,
    containers: [
      { id: 'main_pile', role: 'main', where: 'exterior', visual: 'pile', archive: 216, record: 0, dx: 0.0, dy: 0, dz: 0.4, lootBias: 1.4 },
      { id: 'atoll_pile', role: 'side', where: 'exterior', visual: 'pile', archive: 216, record: 26, dx: 2.4, dy: 0, dz: 1.2, lootBias: 0.85 },
    ],
    encounters: {
      count: [2, 3],
      spawnPoints: [
        { where: 'exterior', dx: -2.0, dz: 1.8 },
        { where: 'exterior', dx: 2.0, dz: 1.8 },
        { where: 'exterior', dx: 0.0, dz: 2.8 },
      ],
      groups: [
        {
          id: 'sea_monsters',
          weight: 5,
          leader: { mobile: 'Gargoyle', minLevel: 6, chance: 0.5 },
          pool: [
            { mobile: 'Imp', weight: 3, maxLevel: 6 },
            { mobile: 'Harpy', weight: 4, minLevel: 4 },
            { mobile: 'Spriggan', weight: 3, minLevel: 4 },
            { mobile: 'Gargoyle', weight: 3, minLevel: 6 },
            { mobile: 'IceAtronach', weight: 2, minLevel: 7 },
          ],
        },
        {
          id: 'drowned_dead',
          weight: 4,
          leader: { mobile: 'Wraith', minLevel: 7, chance: 0.45 },
          pool: [
            { mobile: 'SkeletalWarrior', weight: 4, maxLevel: 7 },
            { mobile: 'Zombie', weight: 3, minLevel: 2, maxLevel: 7 },
            { mobile: 'Ghost', weight: 3, minLevel: 5 },
            { mobile: 'Wraith', weight: 2, minLevel: 8 },
            { mobile: 'Lich', weight: 1, minLevel: 11 },
          ],
        },
      ],
    },
  }),
  Object.freeze({
    schemaVersion: 1,
    id: 'abandoned_watch_fort',
    kind: 'overworld',
    natural: false,
    nameKey: 'miniLoc.abandoned_watch_fort.name',
    name: 'Crumbling Border Keep',
    weight: 9,
    climates: ['Temperate', 'Mountain', 'Desert'],
    placement: { mode: 'flat', radius: 10, maxSlope: 1.6 },
    overworldIcon: { modelId: 853, heightM: 16 },
    exterior: {
      models: [
        { modelId: 853, dx: 0.0, dy: 0, dz: -4.5, yawDeg: 0, sinkM: 0.2 },
        { modelId: 43506, dx: -6.8, dy: 0, dz: 1.5, yawDeg: 85, sinkM: 0.25 },
        { modelId: 43508, dx: 6.8, dy: 0, dz: 1.5, yawDeg: -85, sinkM: 0.25 },
        { modelId: 43503, dx: -5.8, dy: 0, dz: -3.5, yawDeg: 20, sinkM: 0.25 },
        { modelId: 41227, dx: 6.0, dy: 0, dz: -3.5, yawDeg: -20, sinkM: 0.15 },
      ],
      flats: [
        { archive: 210, record: 1, dx: 0.0, dy: 0, dz: 1.2, light: { range: 13, color: [1.0, 0.72, 0.38] } },
        { archive: 207, record: 14, dx: -2.6, dy: 0, dz: -1.2 },
        { archive: 205, record: 24, dx: 2.4, dy: 0, dz: 1.4 },
      ],
    },
    interior: null,
    containers: [
      { id: 'main_chest', role: 'main', where: 'exterior', modelId: 41811, lockChance: 0.65, dx: 0.0, dy: 0, dz: -0.6, yawDeg: 180, lootBias: 1.35 },
      { id: 'armory_crate', role: 'side', where: 'exterior', modelId: 41834, dx: -3.4, dy: 0, dz: 0.4, yawDeg: 25, lootBias: 0.9 },
    ],
    encounters: {
      count: [2, 4],
      spawnPoints: [
        { where: 'exterior', dx: -1.6, dz: 1.8 },
        { where: 'exterior', dx: 1.8, dz: 0.4 },
        { where: 'exterior', dx: 0.0, dz: 3.6 },
      ],
      groups: [
        {
          id: 'deserters',
          weight: 5,
          leader: { mobile: 'Knight', minLevel: 6, chance: 0.45 },
          pool: [
            { mobile: 'Archer', weight: 4, maxLevel: 9 },
            { mobile: 'Warrior', weight: 4, minLevel: 2 },
            { mobile: 'Spellsword', weight: 3, minLevel: 4 },
            { mobile: 'Knight', weight: 2, minLevel: 6 },
            { mobile: 'Battlemage', weight: 1, minLevel: 9 },
          ],
        },
        {
          id: 'orc_raiders',
          weight: 3,
          leader: { mobile: 'OrcWarlord', minLevel: 7, chance: 0.5 },
          pool: [
            { mobile: 'Orc', weight: 5, maxLevel: 8 },
            { mobile: 'OrcSergeant', weight: 3, minLevel: 4 },
            { mobile: 'OrcShaman', weight: 2, minLevel: 6 },
          ],
        },
        {
          id: 'garrison_ghosts',
          weight: 2,
          leader: { mobile: 'Wraith', minLevel: 8, chance: 0.45 },
          pool: [
            { mobile: 'SkeletalWarrior', weight: 4, maxLevel: 7 },
            { mobile: 'Ghost', weight: 3, minLevel: 4 },
            { mobile: 'Wraith', weight: 2, minLevel: 8 },
          ],
        },
      ],
    },
  }),
  Object.freeze({
    schemaVersion: 1,
    id: 'flooded_catacomb',
    kind: 'underground',
    natural: false,
    nameKey: 'miniLoc.flooded_catacomb.name',
    name: 'Damp Ossuary',
    weight: 9,
    climates: ['Swamp', 'Temperate'],
    placement: { mode: 'flat', radius: 9, maxSlope: 1.5 },
    overworldIcon: { modelId: 43603, heightM: 14 },
    exterior: {
      entrance: { modelId: 43603, dx: 0, dy: 0, dz: 0, yawDeg: 0, sinkM: 0.15 },
      models: [
        { modelId: 41731, dx: -4.6, dy: 0, dz: 3.2, yawDeg: 15, sinkM: 0.05 },
        { modelId: 41732, dx: 4.6, dy: 0, dz: 3.2, yawDeg: -15, sinkM: 0.05 },
        { modelId: 41706, dx: 4.8, dy: 0, dz: -2.4, yawDeg: 25, sinkM: 0.2 },
      ],
      flats: [],
    },
    interior: {
      fabricPool: 'temple',
      wallSet: 6,
      restyleSet: 24,
      storeys: 1,
      keepRandomFurniture: false,
      cells: [
        [0, 0], [0, 1], [-1, 1], [1, 1],
        [-1, 2], [1, 2], [-2, 2], [2, 2],
        [-1, 3], [1, 3], [-2, 3], [2, 3],
        [-1, 4], [1, 4], [0, 4],
        [0, 5], [-1, 5], [1, 5], [-2, 5], [2, 5],
        [0, 6], [-1, 6], [1, 6], [0, 7],
      ],
      props: [
        { modelId: 74229, cell: [-2, 2], dx: -0.5, dz: 0.4, yawDeg: 0 },
        { modelId: 74229, cell: [2, 2], dx: 0.5, dz: 0.4, yawDeg: 180 },
        { modelId: 74091, cell: [0, 7], dx: 0.0, dz: 0.5, yawDeg: 180 },
        { modelId: 41020, cell: [1, 3], dx: 0.7, dz: 0.4, yawDeg: 0 },
        { modelId: 41020, cell: [-1, 3], dx: -0.7, dz: 0.4, yawDeg: 0 },
      ],
      flats: [
        { archive: 210, record: 13, cell: [0, 1], dx: 0.0, dy: 1.5, dz: 0.0 },
        { archive: 210, record: 13, cell: [-1, 3], dx: 0.0, dy: 1.5, dz: 0.0 },
        { archive: 210, record: 13, cell: [1, 3], dx: 0.0, dy: 1.5, dz: 0.0 },
        { archive: 210, record: 13, cell: [0, 5], dx: 0.0, dy: 1.5, dz: 0.0 },
        { archive: 306, record: 1, cell: [-1, 1], dx: -0.6, dy: 0.0, dz: 0.4 },
      ],
      spawnPoints: [
        { cell: [0, 1], dx: 0.0, dz: 0.4 },
        { cell: [-2, 3], dx: 0.2, dz: 0.0 },
        { cell: [2, 3], dx: -0.2, dz: 0.0 },
        { cell: [0, 5], dx: 0.0, dz: 0.2 },
        { cell: [0, 6], dx: 0.0, dz: 0.0 },
      ],
    },
    containers: [
      { id: 'main_chest', role: 'main', where: 'interior', cell: [0, 7], modelId: 41812, lockChance: 0.7, dx: 0.0, dy: 0, dz: -0.7, yawDeg: 180, lootBias: 1.4 },
      { id: 'ossuary_chest', role: 'side', where: 'interior', cell: [-2, 5], modelId: 41813, dx: -0.6, dy: 0, dz: 0.6, yawDeg: 45, lootBias: 0.85 },
      { id: 'east_reliquary', role: 'side', where: 'interior', cell: [2, 5], modelId: 41818, dx: 0.6, dy: 0, dz: 0.6, yawDeg: -45, lootBias: 0.85 },
    ],
    encounters: {
      count: [2, 4],
      groups: [
        {
          id: 'ossuary_undead',
          weight: 5,
          leader: { mobile: 'Lich', minLevel: 9, chance: 0.45 },
          pool: [
            { mobile: 'SkeletalWarrior', weight: 4, maxLevel: 7 },
            { mobile: 'Zombie', weight: 3, minLevel: 2, maxLevel: 7 },
            { mobile: 'Ghost', weight: 3, minLevel: 5 },
            { mobile: 'Wraith', weight: 2, minLevel: 8 },
            { mobile: 'Lich', weight: 1, minLevel: 11 },
          ],
        },
        {
          id: 'swamp_necromancers',
          weight: 4,
          leader: { mobile: 'Sorcerer', minLevel: 7, chance: 0.45 },
          pool: [
            { mobile: 'Mage', weight: 4, maxLevel: 8 },
            { mobile: 'Sorcerer', weight: 3, minLevel: 5 },
            { mobile: 'Nightblade', weight: 2, minLevel: 5 },
            { mobile: 'FleshAtronach', weight: 2, minLevel: 7 },
            { mobile: 'Vampire', weight: 1, minLevel: 10 },
          ],
        },
      ],
    },
  }),
]);
