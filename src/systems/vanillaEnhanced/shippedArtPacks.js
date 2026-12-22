// @ts-check

// In a build, each texture archive's shipped pictures travel as one stored zip (scripts/shippedArtPacks.mjs): an
// array's slices are asked together, so one request saves a round trip for each, and the hashed name is kept.

/** A shipped mod's texture files by name, under its pack's root (`base/302_0-0.png`; with no folder, `302_0-0.png`).
 *  @param {{ dir: string, index: { textures: Array<[string, number, number]> } }} mod @returns {Map<string, string>} */
export function shippedTextureFiles(mod) {
  const folder = mod.dir === '.' ? '' : `${mod.dir}/`;
  return new Map(mod.index.textures.map(([name]) => [name, `${folder}${name}.png`]));
}

/**
 * Every picture a pack's mods can ask for, under its root: their texture files and their arrays' slices, sorted.
 * @param {{ Mods: Array<{ dir: string, index: { textures: Array<[string, number, number]> },
 *   slices?: Record<string, string[]> }> }} pack
 * @returns {string[]}
 */
export function shippedPicturePaths(pack) {
  const paths = new Set();
  for (const mod of pack.Mods) {
    for (const path of shippedTextureFiles(mod).values()) paths.add(path);
    for (const slices of Object.values(mod.slices ?? {})) for (const path of slices) paths.add(path);
  }
  return [...paths].sort();
}

/**
 * The pack file a picture travels in: its pack's root, its folder, and its name up to the first `_` or `-`, which is
 * the texture archive (`art/vanilla-enhanced/base/302` for `base/302_0-0.png` and `base/302-TexArray_46.png`).
 * @param {string} packRoot
 * @param {string} path
 * @returns {string}
 */
export function shippedArtPackKey(packRoot, path) {
  const folderEnd = path.lastIndexOf('/') + 1;
  const name = path.slice(folderEnd);
  const archive = /^[^_-]+/.exec(name)?.[0] ?? name;
  return `${packRoot}/${path.slice(0, folderEnd)}${archive}`;
}
