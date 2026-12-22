// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createLocalProfDoor } from '../../src/systems/professions/localProfDoor.js';
import { withJungleWord } from '../../src/scenes/gatherHost.js';
import { tamrielBiomeAt } from '../../src/world/tamriel/tamrielBiomes.js';

const TEST_PIXELS = [
  { label: 'Black Marsh - Blackwood (Gideon/Xercles)', x: 3151, y: 1538, expectJungle: true },
  { label: 'Black Marsh - Hist Swamps (Helstrom)', x: 3601, y: 1800, expectJungle: false },
  { label: 'Valenwood - Grahtwood (Falinesti)', x: 1351, y: 1838, expectJungle: true },
  { label: 'Cyrodiil - Nibenay Jungle (Cheydinhal)', x: 2888, y: 713, expectJungle: true },
];

test('localProfDoor.pixels reports jungle flag matching gatherHost.withJungleWord across Tamriel biomes', async () => {
  let rec = { tracks: {}, stores: {}, carried: {}, harvestedNodes: { day: 0, keys: [] } };
  const maps = {
    getClimateIndex: (x, y) => tamrielBiomeAt(x, y)?.climate ?? 228,
    getRegionIndexAt: () => 69,
  };
  const door = createLocalProfDoor({}, { getRecord: () => rec, saveRecord: (r) => { rec = r; }, maps, nowMinutes: () => 0 });

  const res = await door.pixels('test-char', TEST_PIXELS.map((p) => [p.x, p.y]), []);
  assert.equal(res.ok, true);
  assert.equal(res.data.pixels.length, TEST_PIXELS.length);

  for (let i = 0; i < TEST_PIXELS.length; i++) {
    const spec = TEST_PIXELS[i];
    const fact = res.data.pixels[i];
    const info = withJungleWord({ climate: fact.climate, region: fact.region }, spec.x, spec.y);
    assert.equal(fact.jungle === true, spec.expectJungle, `${spec.label} fact.jungle`);
    assert.equal(
      fact.jungle === true,
      info.jungle === true,
      `${spec.label}: localProfDoor jungle must match gatherHost.withJungleWord so nodes are not wiped`,
    );
  }
});
