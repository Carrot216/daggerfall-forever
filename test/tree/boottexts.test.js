// Texts the world reads whole ship as one file each: every quest source and table inside the quest loader's chunk,
// and every World of Daggerfall prefab inside a module of its own that the mod's loader asks for once. A file a text
// costs a round trip each, hundreds of them before the world's first frame.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

/** The option object of every `import.meta.glob` call in a source, as written. */
const globOptions = (source) => [...source.matchAll(/import\.meta\.glob\('[^']+', (\{[^}]*\})\)/g)].map((match) => match[1]);

test('the quest pack is one file: every glob of its sources and tables is eager (mutant: the quests one file a quest)', () => {
  const options = globOptions(read('src/scenes/quest/questData.js'));
  assert.equal(options.length, 8, "DFU's tables and quests, and the six folders beside them (including Apotheosis)");
  for (const option of options) assert.match(option, /\beager: true\b/, option);
});

test("World of Daggerfall's prefabs are one file, asked for once when the mod's world opens (mutant: the prefabs one file a prefab)", async () => {
  const [option] = globOptions(read('src/world/worldOfDaggerfall/wodPrefabTexts.js'));
  assert.match(option, /\beager: true\b/);
  const loader = read('src/world/worldOfDaggerfall/worldOfDaggerfall.js');
  assert.doesNotMatch(loader, /import\.meta\.glob\('[^']*\/LocationPrefab\//, 'the loader carries no prefab glob of its own');
  assert.match(loader, /await import\('\.\/wodPrefabTexts\.js'\)/, 'it asks for the texts when it opens');
  assert.doesNotMatch(loader, /from '\.\/wodPrefabTexts\.js'/, 'never with the code every scene loads');
  const { browserWodSources } = await import('../../src/world/worldOfDaggerfall/worldOfDaggerfall.js');
  assert.deepEqual(await browserWodSources.prefabs(), new Map(), 'outside a browser build the table is empty');
});
