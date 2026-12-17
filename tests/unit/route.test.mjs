import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeRoute, here, reachable, nextCol, take, roadOf, isValidRoute } from '../../src/game/route.js';

const SEEDS = Array.from({ length: 200 }, (_, i) => i * 7919 + 1);

test('five wards: the postern, three chalked columns of three, two roads to the Margrave', () => {
  const r = makeRoute(42);
  assert.deepEqual(r.cols.map((c) => c.length), [1, 3, 3, 3, 2]);
  assert.equal(r.cols[0][0].road, null);
  assert.deepEqual(r.path, [0]);
  assert.ok(isValidRoute(r));
});

test('same seed, same route (host, save and resume agree)', () => {
  assert.deepEqual(makeRoute(1234, { standing: 5 }), makeRoute(1234, { standing: 5 }));
  assert.notDeepEqual(makeRoute(1).cols, makeRoute(2).cols);
});

test('every node leads on and every node can be reached', () => {
  for (const s of SEEDS) {
    const { cols } = makeRoute(s);
    for (let c = 0; c < cols.length - 1; c++) {
      for (const n of cols[c]) {
        assert.ok(n.next.length >= 1, `seed ${s} col ${c}: dead end`);
        for (const j of n.next) assert.ok(j >= 0 && j < cols[c + 1].length, `seed ${s}: edge out of range`);
      }
      cols[c + 1].forEach((_, j) => assert.ok(cols[c].some((n) => n.next.includes(j)), `seed ${s} col ${c + 1} node ${j} unreachable`));
    }
    assert.ok(cols.at(-1).every((n) => n.next.length === 0));
  }
});

test("the Eyrie's road is in every column; the Margrave never waits in the Long Dark", () => {
  for (const s of SEEDS) {
    const { cols } = makeRoute(s);
    for (const col of cols.slice(1)) assert.ok(col.some((n) => n.road === 'eyrie'), `seed ${s}`);
    for (const n of cols.at(-1)) assert.notEqual(n.size, 'huge');
    const hard = cols.at(-1).find((n) => n.road !== 'eyrie');
    assert.ok(roadOf(hard).mods.length > 0, `seed ${s}: the second road to the Margrave carries trials`);
    for (const col of cols.slice(1, -1)) assert.equal(new Set(col.map((n) => n.road)).size, col.length, `seed ${s}: a column repeats a road`);
  }
});

test('the Unbound path is only chalked for those the Eyrie already doubts', () => {
  const has = (st) => SEEDS.some((s) => makeRoute(s, { standing: st }).cols.flat().some((n) => n.road === 'unbound'));
  assert.ok(has(0));
  assert.ok(!has(20));
});

test('walking the route: only joined nodes are offered, and the path records the way', () => {
  const r = makeRoute(99, { startSize: 'large' });
  assert.equal(here(r).size, 'large');
  assert.deepEqual(reachable(r), [0, 1, 2]); // from the postern every road is open
  for (let w = 1; w < r.cols.length; w++) {
    const opts = reachable(r);
    assert.ok(opts.length >= 1);
    const node = take(r, opts.at(-1));
    assert.equal(node, r.cols[w][opts.at(-1)]);
    assert.equal(here(r), node);
  }
  assert.equal(r.path.length, 5);
  assert.equal(nextCol(r), null); // nothing past the Margrave
  assert.deepEqual(reachable(r), []);
});

test('a saved route survives JSON', () => {
  const r = makeRoute(7); take(r, reachable(r)[1]);
  const back = JSON.parse(JSON.stringify(r));
  assert.ok(isValidRoute(back));
  assert.deepEqual(back, r);
  assert.ok(!isValidRoute(null));
  assert.ok(!isValidRoute({ v: 1 }));
});
