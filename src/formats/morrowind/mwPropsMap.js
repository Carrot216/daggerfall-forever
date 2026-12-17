// Pure leaf module for Stage 8: Static 3D Morrowind Props (`feat:mw-props-3d`).
// Whitelists only floor-standing props (no wall torches, paintings, or ceiling fixtures),
// computes exact NIF pass-space AABBs, and builds floor-snapped column-major model matrices.

export const MW_PROPS_MODES = Object.freeze(['off', 'near', 'full']);
export const MW_PROPS_BUDGET = Object.freeze({ off: 0, near: 32, full: 64 });
export const MW_PROPS_RADIUS = Object.freeze({ off: 0, near: 24, full: 40 });
export const MW_PROPS_MAX_RADIUS = 24;
export const MW_UNITS_PER_METER = 64;

/**
 * Curated whitelist of floor/table/symmetric Daggerfall flat records ("archive_record")
 * mapped to verified static (unskinned) retail Morrowind.bsa NIF meshes.
 */
export const MW_PROP_SPECS = Object.freeze({
  // Tableware, Cups & Bowls (TEXTURE.200 — hanging utensils 200_7..10 excluded)
  '200_0': Object.freeze({ nif: 'meshes/m/misc_com_wood_cup_01.nif', label: 'Wooden Cup', gridYaw: false, scaleBias: 1.0 }),
  '200_1': Object.freeze({ nif: 'meshes/m/misc_com_metal_goblet_01.nif', label: 'Metal Goblet', gridYaw: false, scaleBias: 1.0 }),
  '200_2': Object.freeze({ nif: 'meshes/m/misc_com_wood_cup_01.nif', label: 'Wooden Cup', gridYaw: false, scaleBias: 1.0 }),
  '200_3': Object.freeze({ nif: 'meshes/m/misc_com_metal_goblet_01.nif', label: 'Metal Goblet', gridYaw: false, scaleBias: 1.0 }),
  '200_4': Object.freeze({ nif: 'meshes/m/misc_com_wood_cup_01.nif', label: 'Wooden Cup', gridYaw: false, scaleBias: 1.0 }),
  '200_5': Object.freeze({ nif: 'meshes/m/misc_com_metal_goblet_01.nif', label: 'Metal Goblet', gridYaw: false, scaleBias: 1.0 }),
  '200_6': Object.freeze({ nif: 'meshes/m/misc_com_wood_cup_02.nif', label: 'Small Cup', gridYaw: false, scaleBias: 1.0 }),
  '200_11': Object.freeze({ nif: 'meshes/m/misc_com_wood_bowl_01.nif', label: 'Wooden Bowl', gridYaw: false, scaleBias: 1.0 }),
  '200_12': Object.freeze({ nif: 'meshes/m/misc_com_wood_bowl_01.nif', label: 'Wooden Bowl', gridYaw: false, scaleBias: 1.0 }),
  '200_13': Object.freeze({ nif: 'meshes/m/misc_de_bowl_01.nif', label: 'Serving Bowl', gridYaw: false, scaleBias: 1.0 }),
  '200_18': Object.freeze({ nif: 'meshes/m/misc_com_pitcher_metal_01.nif', label: 'Pitcher', gridYaw: false, scaleBias: 1.0 }),

  // Containers, Jars & Bottles (TEXTURE.205)
  '205_0': Object.freeze({ nif: 'meshes/o/contain_com_sack_02.nif', label: 'Sack', gridYaw: false, scaleBias: 1.0 }),
  '205_1': Object.freeze({ nif: 'meshes/o/contain_pot_01.nif', label: 'Jar', gridYaw: false, scaleBias: 1.0 }),
  '205_2': Object.freeze({ nif: 'meshes/o/contain_pot_redware_01.nif', label: 'Clay Jar', gridYaw: false, scaleBias: 1.0 }),
  '205_3': Object.freeze({ nif: 'meshes/o/contain_pot_01.nif', label: 'Jar', gridYaw: false, scaleBias: 1.0 }),
  '205_4': Object.freeze({ nif: 'meshes/o/contain_pot_redware_01.nif', label: 'Clay Jar', gridYaw: false, scaleBias: 1.0 }),
  '205_5': Object.freeze({ nif: 'meshes/o/contain_pot_01.nif', label: 'Jar', gridYaw: false, scaleBias: 1.0 }),
  '205_7': Object.freeze({ nif: 'meshes/o/contain_pot_redware_01.nif', label: 'Clay Jar', gridYaw: false, scaleBias: 1.0 }),
  '205_11': Object.freeze({ nif: 'meshes/m/misc_com_bottle_01.nif', label: 'Bottle', gridYaw: false, scaleBias: 1.0 }),
  '205_12': Object.freeze({ nif: 'meshes/m/misc_com_bottle_02.nif', label: 'Bottle', gridYaw: false, scaleBias: 1.0 }),
  '205_13': Object.freeze({ nif: 'meshes/m/misc_com_bottle_06.nif', label: 'Bottle', gridYaw: false, scaleBias: 1.0 }),
  '205_14': Object.freeze({ nif: 'meshes/m/misc_com_bottle_01.nif', label: 'Bottle', gridYaw: false, scaleBias: 1.0 }),
  '205_15': Object.freeze({ nif: 'meshes/m/misc_com_bottle_02.nif', label: 'Bottle', gridYaw: false, scaleBias: 1.0 }),
  '205_16': Object.freeze({ nif: 'meshes/m/misc_com_bottle_06.nif', label: 'Bottle', gridYaw: false, scaleBias: 1.0 }),
  '205_17': Object.freeze({ nif: 'meshes/o/contain_com_sack_02.nif', label: 'Grain Sack', gridYaw: false, scaleBias: 1.05 }),
  '205_18': Object.freeze({ nif: 'meshes/o/contain_com_sack_03.nif', label: 'Small Sack', gridYaw: false, scaleBias: 0.95 }),
  '205_22': Object.freeze({ nif: 'meshes/o/contain_com_basket_01.nif', label: 'Basket', gridYaw: false, scaleBias: 1.0 }),
  '205_24': Object.freeze({ nif: 'meshes/o/contain_barrel_01.nif', label: 'Barrel', gridYaw: false, scaleBias: 1.0 }),
  '205_25': Object.freeze({ nif: 'meshes/o/contain_barrel10.nif', label: 'Keg Barrel', gridYaw: false, scaleBias: 1.0 }),
  '205_30': Object.freeze({ nif: 'meshes/o/contain_pot_redware_01.nif', label: 'Pot', gridYaw: false, scaleBias: 1.0 }),

  // Emissive Paper Lanterns (TEXTURE.210 — burning flames/candles/braziers and wall torches stay classic animated 2D)
  '210_11': Object.freeze({ nif: 'meshes/l/light_de_lantern_01.nif', label: 'Table Lantern', gridYaw: false, scaleBias: 1.0 }),
  '210_27': Object.freeze({ nif: 'meshes/l/light_de_lantern_01.nif', label: 'Lantern', gridYaw: false, scaleBias: 1.0 }),

  // Floor Pots & Urns (TEXTURE.218)
  '218_0': Object.freeze({ nif: 'meshes/o/contain_urn_01.nif', label: 'Large Urn', gridYaw: false, scaleBias: 1.0 }),
  '218_1': Object.freeze({ nif: 'meshes/o/contain_urn_02.nif', label: 'Tall Urn', gridYaw: false, scaleBias: 1.0 }),
  '218_2': Object.freeze({ nif: 'meshes/o/contain_pot_mottled_01.nif', label: 'Mottled Pot', gridYaw: false, scaleBias: 1.0 }),
  '218_3': Object.freeze({ nif: 'meshes/o/contain_pot_blue_01.nif', label: 'Blue Pot', gridYaw: false, scaleBias: 1.0 }),
  '218_4': Object.freeze({ nif: 'meshes/o/contain_urn_04.nif', label: 'Clay Urn', gridYaw: false, scaleBias: 1.0 }),
  '218_5': Object.freeze({ nif: 'meshes/o/contain_urn_05.nif', label: 'Vase Urn', gridYaw: false, scaleBias: 1.0 }),
  '218_6': Object.freeze({ nif: 'meshes/o/contain_pot_blue_02.nif', label: 'Wide Pot', gridYaw: false, scaleBias: 1.0 }),

  // Floor Skulls & Bones (TEXTURE.100 — verified remains)
  '100_9': Object.freeze({ nif: 'meshes/m/misc_skull00.nif', label: 'Skull', gridYaw: false, scaleBias: 1.0 }),
  '100_10': Object.freeze({ nif: 'meshes/f/furn_bone_01.nif', label: 'Bones', gridYaw: false, scaleBias: 1.0 }),
  '100_11': Object.freeze({ nif: 'meshes/f/furn_bone_rib_01.nif', label: 'Rib Bones', gridYaw: false, scaleBias: 1.0 }),
  '100_12': Object.freeze({ nif: 'meshes/f/furn_bone_01.nif', label: 'Bone', gridYaw: false, scaleBias: 1.0 }),
  '100_17': Object.freeze({ nif: 'meshes/f/furn_bone_skull_01.nif', label: 'Skull Pile', gridYaw: false, scaleBias: 1.05 }),
  '100_18': Object.freeze({ nif: 'meshes/f/furn_bone_skull_01.nif', label: 'Skull & Bones', gridYaw: false, scaleBias: 1.0 }),
  '100_23': Object.freeze({ nif: 'meshes/m/misc_skull10.nif', label: 'White Skull', gridYaw: false, scaleBias: 1.0 }),
  '100_24': Object.freeze({ nif: 'meshes/m/misc_skull00.nif', label: 'Skull', gridYaw: false, scaleBias: 1.0 }),
  '100_25': Object.freeze({ nif: 'meshes/f/furn_bone_rib_01.nif', label: 'Bones', gridYaw: false, scaleBias: 1.0 }),
});

/** Look up the curated static 3D prop spec for a Daggerfall archive/record pair, or null. */
export function mwPropSpecOf(archive, record) {
  return MW_PROP_SPECS[`${archive}_${record}`] ?? null;
}

/** Deterministic yaw in radians from world/local placement coordinates. */
export function propYawFor(x, y, z, gridYaw = false) {
  const ix = Math.round((Number.isFinite(x) ? x : 0) * 100);
  const iy = Math.round((Number.isFinite(y) ? y : 0) * 100);
  const iz = Math.round((Number.isFinite(z) ? z : 0) * 100);
  let h = (ix * 73856093) ^ (iy * 19349663) ^ (iz * 83492791);
  h = ((h >>> 16) ^ h) * 0x45d9f3b;
  h = ((h >>> 16) ^ h) >>> 0;
  if (gridYaw) return (h & 3) * (Math.PI * 0.5);
  return ((h & 0xffff) / 0x10000) * (Math.PI * 2);
}

/**
 * Measure exact local AABB of flattened NIF batches in DFF Y-up pass space (metres).
 * NIF_TO_PASS (Rx(-90)) maps raw NIF (x, y, z) -> (x * u, z * u, -y * u).
 */
export function measureNifPassBounds(batches, unitsPerMeter = MW_UNITS_PER_METER) {
  const u = 1 / (unitsPerMeter > 0 ? unitsPerMeter : MW_UNITS_PER_METER);
  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  let count = 0;

  for (const b of batches ?? []) {
    const pos = b?.positions;
    if (!pos) continue;
    for (let i = 0; i + 2 < pos.length; i += 3) {
      const px = pos[i] * u;
      const py = pos[i + 2] * u;
      const pz = -pos[i + 1] * u;
      if (!Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(pz)) continue;
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
      if (pz < minZ) minZ = pz;
      if (pz > maxZ) maxZ = pz;
      count++;
    }
  }
  if (count === 0) return null;
  const w = maxX - minX;
  const h = maxY - minY;
  const d = maxZ - minZ;
  if (!(h > 1e-4) || !Number.isFinite(w) || !Number.isFinite(d)) return null;
  return {
    minX, maxX,
    minY, maxY,
    minZ, maxZ,
    w, h, d,
    cx: (minX + maxX) * 0.5,
    cz: (minZ + maxZ) * 0.5,
  };
}

/**
 * Compute uniform scale constrained by both flat height and horizontal footprint
 * so low/wide meshes never balloon into walls or doorways.
 */
export function computePropScale(flatSize, bounds, scaleBias = 1) {
  const fw = Number(flatSize?.w);
  const fh = Number(flatSize?.h);
  if (!(fw > 0) || !(fh > 0) || !(bounds?.h > 0)) return 1;
  const horiz = Math.max(bounds.w, bounds.d, 1e-4);
  const scaleH = fh / bounds.h;
  const scaleW = (fw * 1.15) / horiz;
  const raw = Math.min(scaleH, scaleW) * (Number.isFinite(scaleBias) ? scaleBias : 1);
  return Math.max(0.45, Math.min(1.45, raw));
}

/**
 * Build column-major Float32Array(16) model matrix:
 * M = T(base) * Ry(yaw) * S(scale) * T(-cx, -minY, -cz) * S(1/u) * Rx(-90)
 * Maps raw NIF coordinates directly to world space, centered horizontally on `base`
 * with the mesh's lowest vertex sitting strictly on `base[1]`.
 */
export function computePropModelMatrix(base, flatSize, bounds, spec = null, out = new Float32Array(16)) {
  if (!base || typeof base.length !== 'number' || base.length < 3) return null;
  const bx = Number(base[0]), by = Number(base[1]), bz = Number(base[2]);
  if (!Number.isFinite(bx) || !Number.isFinite(by) || !Number.isFinite(bz)) return null;
  if (!bounds || !(bounds.h > 0)) return null;

  const scale = computePropScale(flatSize, bounds, spec?.scaleBias ?? 1);
  const s = scale / MW_UNITS_PER_METER;
  const yaw = propYawFor(bx, by, bz, Boolean(spec?.gridYaw));
  const c = Math.cos(yaw);
  const sn = Math.sin(yaw);

  // T(-cx, -minY, -cz) in scaled pass space:
  const ox = -bounds.cx * scale;
  const oy = -bounds.minY * scale;
  const oz = -bounds.cz * scale;

  // R_y(yaw) * (s * [x, z, -y] + [ox, oy, oz]) + [bx, by, bz]:
  // Column 0 (x_nif -> [c*s, 0, -sn*s, 0])
  out[0] = c * s;
  out[1] = 0;
  out[2] = -sn * s;
  out[3] = 0;
  // Column 1 (y_nif -> [0, 0, -1] * s -> Ry: [-sn*s, 0, -c*s, 0])
  out[4] = -sn * s;
  out[5] = 0;
  out[6] = -c * s;
  out[7] = 0;
  // Column 2 (z_nif -> [0, 1, 0] * s -> Ry: [0, s, 0, 0])
  out[8] = 0;
  out[9] = s;
  out[10] = 0;
  out[11] = 0;
  // Column 3 (translation = [bx, by, bz] + Ry * [ox, oy, oz])
  out[12] = bx + c * ox + sn * oz;
  out[13] = by + oy;
  out[14] = bz - sn * ox + c * oz;
  out[15] = 1;

  for (let i = 0; i < 16; i++) {
    if (!Number.isFinite(out[i])) return null;
  }
  return out;
}
