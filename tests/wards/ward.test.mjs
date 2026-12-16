/* Seeded grid wards against stored snapshots (see harness.mjs). If a change to the generator is
   intended, run `npm run ward:update` and commit the snapshot files with it. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CASES, nameOf, summarise, readSnapshot, diff, snapshotPath } from './harness.mjs';

for (const c of CASES) {
  test(`ward ${nameOf(c)} matches its snapshot`, () => {
    const got = summarise(c), want = readSnapshot(nameOf(c));
    assert.ok(want, `no snapshot at ${snapshotPath(nameOf(c))}: run npm run ward:update and commit it`);
    const changes = diff(want, got);
    if (changes.length) assert.fail(`ward ${nameOf(c)} changed:\n${changes.slice(0, 40).map((x) => `  ${x}`).join('\n')}\nIf intended, run: npm run ward:update`);
  });
}
test('ward generation is deterministic', () => { assert.deepEqual(summarise(CASES[1]), summarise(CASES[1])); });
