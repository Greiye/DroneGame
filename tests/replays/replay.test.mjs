/* Deterministic replays: recorded fights and a sub dive, re-simulated headlessly on a fixed step with a
   fixed seed and compared with stored outcome summaries (damage dealt, time to kill, ammo used, final state).
   A failure means gameplay numbers moved. If the change was intended (a balance pass), refresh the
   snapshots with `npm run replay:update` and commit them with the change. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadScripts, runReplay, readSnapshot, diff, snapshotPath } from './harness.mjs';

const scripts = loadScripts();

test('there are recorded replays', () => { assert.ok(scripts.length >= 3, `found ${scripts.length}`); });

for (const script of scripts) {
  test(`replay ${script.name} matches its snapshot`, () => {
    const got = runReplay(script);
    const want = readSnapshot(script.name);
    assert.ok(want, `no snapshot at ${snapshotPath(script.name)}: run npm run replay:update and commit it`);
    const changes = diff(want, got);
    if (changes.length) {
      const shown = changes.slice(0, 40).map((c) => `  ${c}`).join('\n');
      assert.fail(`replay "${script.name}" changed (${changes.length} value${changes.length > 1 ? 's' : ''}, expected -> actual):\n${shown}${changes.length > 40 ? `\n  … ${changes.length - 40} more` : ''}\nIf this is an intended balance change, run: npm run replay:update`);
    }
  });

  test(`replay ${script.name} is deterministic`, () => {
    assert.deepEqual(runReplay(script), runReplay(script));
  });
}

test('a different seed gives a different fight (the seed is really used)', () => {
  const s = scripts.find((x) => x.kind === 'skirmish');
  assert.notDeepEqual(runReplay(s), runReplay({ ...s, seed: s.seed + 1 }));
});

test('machine-AI replays: the seed drives the squad decisions', () => {
  const s = scripts.find((x) => x.kind === 'ai');
  assert.ok(s, 'no kind "ai" replay script');
  const a = runReplay(s), b = runReplay({ ...s, seed: s.seed + 1 });
  assert.notDeepEqual(a.machines, b.machines);
});

test('machine-AI replays: the AI random stream is handed back after a run', async () => {
  const { rand } = await import('../../src/ai/rng.js');
  runReplay(scripts.find((x) => x.kind === 'ai'));
  const v = rand(); // back on Math.random: no throw, and a fresh value each call
  assert.ok(v >= 0 && v < 1 && rand() !== v);
});

test('the sim refuses to read the clock or Math.random', async () => {
  const { runSkirmish } = await import('../../src/sim/skirmish.js');
  assert.equal(typeof runSkirmish, 'function');
  // runReplay seals Math.random / Date.now / performance.now; a call inside would throw. Prove the seal works.
  const real = Math.random;
  assert.throws(() => runReplay({ kind: 'skirmish', name: 'probe', seed: 1, duration: 0.1, machines: [{ type: 'walker', at: [0, 0] }], get falconer() { Math.random(); return undefined; } }), /not deterministic/);
  assert.equal(Math.random, real);
});
