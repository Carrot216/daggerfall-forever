// @ts-check

// The build's shipped-art packs: each texture archive's pictures as one stored zip under assets/, named by its content's
// hash, and the module that names them (src/systems/vanillaEnhanced/shippedArtPackFiles.js). The loose pictures a pack
// carries leave the build, as only the pack client reads them. The dev server keeps the loose pictures.
import { createHash } from 'node:crypto';
import { readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { zipStore } from '../src/formats/zipStore.js';
import { shippedPicturePaths, shippedArtPackKey } from '../src/systems/vanillaEnhanced/shippedArtPacks.js';

/** The shipped packs' indexes, each naming its root under the served art and its mods' pictures. */
export const SHIPPED_PACK_INDEXES = Object.freeze([
  'vendor/vanilla-enhanced/vanilla-enhanced.index.json',
  'vendor/sands-of-the-alikr/sands-of-the-alikr.index.json',
  'vendor/snowfall/snowfall.index.json',
]);

/** The module a build replaces with the packs' names. */
export const PACK_FILES_MODULE = 'src/systems/vanillaEnhanced/shippedArtPackFiles.js';

/** How many hex digits of the content's sha256 a pack's name carries. */
const PACK_NAME_HASH_DIGITS = 12;

/**
 * Every pack, read from the repository at `root`: its key, its file name under the build, its bytes, and the served
 * paths of the pictures it carries (`art/vanilla-enhanced/base/302_0-0.png`).
 * @param {string} root
 * @returns {Array<{ key: string, fileName: string, bytes: Uint8Array, pictures: string[] }>}
 */
export function buildShippedArtPacks(root) {
  /** @type {Map<string, { packRoot: string, paths: string[] }>} */
  const groups = new Map();
  for (const indexPath of SHIPPED_PACK_INDEXES) {
    const pack = JSON.parse(readFileSync(join(root, indexPath), 'utf8'));
    for (const path of shippedPicturePaths(pack)) {
      const key = shippedArtPackKey(pack.Root, path);
      if (!groups.has(key)) groups.set(key, { packRoot: pack.Root, paths: [] });
      groups.get(key)?.paths.push(path);
    }
  }
  return [...groups].map(([key, { packRoot, paths }]) => {
    const bytes = zipStore(paths.map((path) => ({ name: path, data: readFileSync(join(root, 'public', packRoot, path)) })));
    const hash = createHash('sha256').update(bytes).digest('hex').slice(0, PACK_NAME_HASH_DIGITS);
    return {
      key,
      fileName: `assets/${key.split('/').join('-')}-${hash}.zip`,
      bytes,
      pictures: paths.map((path) => `${packRoot}/${path}`),
    };
  });
}

/**
 * The text of the module that names the packs.
 * @param {Record<string, string>} packFiles each pack's file name by its key
 */
export const packFilesSource = (packFiles) =>
  `// Written by scripts/shippedArtPacks.mjs for this build: each shipped-art pack's file by its key.\n` +
  `export const SHIPPED_ART_PACK_FILES = Object.freeze(${JSON.stringify(packFiles)});\n`;

/** The Vite plugin: the packs emitted, their names given to the client, and the loose pictures they carry left out. */
export function shippedArtPacksPlugin() {
  let root = process.cwd();
  let outDir = resolve(root, 'dist');
  /** @type {Record<string, string>} */
  let packFiles = {};
  /** @type {string[]} */
  let packedPictures = [];
  const normalise = (/** @type {string} */ path) => resolve(path).split('\\').join('/').toLowerCase();
  const isPackFilesModule = (/** @type {string} */ id) => normalise(id.split('?')[0]) === normalise(join(root, PACK_FILES_MODULE));
  return {
    name: 'shipped-art-packs',
    apply: /** @type {const} */ ('build'),
    configResolved(/** @type {{ root: string, build: { outDir: string } }} */ config) {
      root = config.root;
      outDir = resolve(root, config.build.outDir);
    },
    buildStart() {
      const packs = buildShippedArtPacks(root);
      packFiles = Object.fromEntries(packs.map((pack) => [pack.key, pack.fileName]));
      packedPictures = packs.flatMap((pack) => pack.pictures);
      for (const pack of packs) this.emitFile({ type: 'asset', fileName: pack.fileName, source: pack.bytes });
    },
    load(/** @type {string} */ id) {
      return isPackFilesModule(id) ? packFilesSource(packFiles) : null;
    },
    writeBundle() {
      for (const picture of packedPictures) rmSync(join(outDir, picture), { force: true });
    },
  };
}
