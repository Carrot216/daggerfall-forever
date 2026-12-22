// The grass's ground as the pins read it: the world host whole, then the module that gathers the near ring a frame
// at a time and hands the grass worker its jobs (scenes/grassGroundHost.js), then the ground law (render/grassGround.js).
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hostText } from './hostText.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const GRASS_GROUND_MODULES = ['src/scenes/grassGroundHost.js', 'src/render/grassGround.js'];

/** The text a pin of the grass's ground reads: the world host's, then the grass ground's own modules. */
export function grassGroundText() {
  return [hostText('src/scenes/world.js'), ...GRASS_GROUND_MODULES.map((path) => readFileSync(join(ROOT, path), 'utf8'))].join('\n');
}
