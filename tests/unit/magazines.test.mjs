import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newAmmo, spareBolts, fullestSpare, reloadPlan, swapMagazine, finishLegacy, thumbBolt, packBolt, canPack, pickUpMagazine, fitCapacity, halveAmmo, magFeel, spareSummary, RELOAD_K, THUMB_START, thumbTime } from '../../src/game/magazine.js';
import { HUMAN_WEAPONS } from '../../src/game/weapons.js';

const R = HUMAN_WEAPONS.rifle, P = HUMAN_WEAPONS.pistol, F = HUMAN_WEAPONS.shotgun;

test('every magazine crossbow carries spare magazines; the bolt total is unchanged', () => {
  for (const W of [R, P, F]) {
    assert.ok(W.spares > 0, W.name);
    const a = newAmmo(W);
    assert.equal(a.mag, W.mag);
    assert.equal(a.mags.length, W.spares);
    assert.equal(a.mag + spareBolts(a), W.mag + W.reserve, `${W.name} keeps its total`);
  }
  assert.deepEqual(newAmmo(R), { mag: 30, reserve: 90, mags: [30, 30, 30, 30] });
});

test('weapons without spares keep the old mag + reserve', () => {
  assert.deepEqual(newAmmo(HUMAN_WEAPONS.crossbow), { mag: 1, reserve: 14 });
  assert.equal(reloadPlan({ mag: 0, reserve: 14 }, HUMAN_WEAPONS.crossbow).kind, 'legacy');
  const a = { mag: 0, reserve: 3 };
  assert.equal(finishLegacy(a, 1), 1);
  assert.deepEqual(a, { mag: 1, reserve: 2 });
});

test('a modded capacity issues magazines of that size', () => {
  const a = newAmmo(R, 45);
  assert.equal(a.mag, 45);
  assert.deepEqual(a.mags, [45, 45, 45, 45]);
  assert.equal(a.mag + spareBolts(a), 45 + 210, 'issue fills the larger magazines from the reserve');
});

test('an empty reload takes the base time and stows the empty magazine', () => {
  const a = { mag: 0, reserve: 0, mags: [30, 12, 30] };
  const p = reloadPlan(a, R);
  assert.equal(p.kind, 'empty');
  assert.equal(p.time, R.reload);
  assert.equal(p.pick, 0);
  assert.deepEqual(swapMagazine(a, p.pick, p.kind), { dropped: null });
  assert.deepEqual(a, { mag: 30, reserve: 0, mags: [0, 12, 30] });
});

test('a tactical reload is quicker and keeps the part-used magazine', () => {
  const a = { mag: 7, reserve: 0, mags: [20, 30] };
  const p = reloadPlan(a, R);
  assert.equal(p.kind, 'tactical');
  assert.equal(p.time, R.reload * RELOAD_K.tactical);
  assert.equal(p.pick, 1);
  swapMagazine(a, p.pick, p.kind);
  assert.deepEqual(a.mags, [20, 7]);
  assert.equal(a.mag, 30);
});

test('a fast reload drops the magazine and loses the pouch', () => {
  const a = { mag: 9, reserve: 5, mags: [30, 30] };
  const p = reloadPlan(a, R, R.mag, { fast: true });
  assert.equal(p.kind, 'fast');
  assert.ok(Math.abs(p.time - R.reload * RELOAD_K.tactical * RELOAD_K.drop) < 1e-9);
  assert.deepEqual(swapMagazine(a, p.pick, p.kind), { dropped: 9 });
  assert.deepEqual(a, { mag: 30, reserve: 5, mags: [30] });
  const e = { mag: 0, reserve: 0, mags: [12] };
  assert.ok(Math.abs(reloadPlan(e, P, P.mag, { fast: true }).time - P.reload * RELOAD_K.drop) < 1e-9, 'fast from empty: drop factor on the full time');
});

test('no swap for a magazine that is not fuller than the one in the crossbow', () => {
  const a = { mag: 20, reserve: 0, mags: [12, 0] };
  assert.equal(reloadPlan(a, R), null);
  a.reserve = 4;
  const p = reloadPlan(a, R);
  assert.equal(p.kind, 'thumb', 'with loose bolts it thumbs them in instead');
  assert.equal(p.time, THUMB_START);
});

test('a full magazine and nothing better: no reload', () => {
  assert.equal(reloadPlan({ mag: 30, reserve: 90, mags: [30] }, R), null);
});

test('thumbing loose bolts fills the magazine in the crossbow one at a time', () => {
  const a = { mag: 4, reserve: 3, mags: [0] };
  assert.equal(reloadPlan(a, P).kind, 'thumb');
  let n = 0;
  while (thumbBolt(a, P.mag)) n++;
  assert.equal(n, 3);
  assert.deepEqual(a, { mag: 7, reserve: 0, mags: [0] });
  assert.equal(thumbBolt({ mag: 12, reserve: 5 }, 12), false, 'a full magazine takes no more');
  assert.ok(thumbTime(R) > thumbTime(HUMAN_WEAPONS.pistol), 'a box is slower to thumb than a clip');
});

test('packing finishes the fullest unfinished magazine first', () => {
  const a = { mag: 30, reserve: 5, mags: [0, 28, 30, 10] };
  assert.ok(canPack(a, 30));
  assert.equal(packBolt(a, 30), 1);
  assert.equal(packBolt(a, 30), 1);
  assert.equal(packBolt(a, 30), 3);
  assert.deepEqual(a.mags, [0, 30, 30, 11]);
  assert.equal(a.reserve, 2);
  const full = { mag: 30, reserve: 5, mags: [30] };
  assert.equal(packBolt(full, 30), -1);
  assert.equal(canPack(full, 30), false);
  assert.equal(packBolt({ mag: 0, reserve: 0, mags: [0] }, 30), -1);
});

test('packing and thumbing never create or lose bolts', () => {
  const a = newAmmo(F);
  a.mags = [2, 0, 6, 1]; a.reserve = 17; a.mag = 3;
  const total = a.mag + spareBolts(a);
  while (packBolt(a, F.mag) >= 0);
  while (thumbBolt(a, F.mag));
  assert.equal(a.mag + spareBolts(a), total);
});

test('picking up a dropped magazine', () => {
  const a = { mag: 30, reserve: 0, mags: [30, 30, 30] };
  assert.equal(pickUpMagazine(a, 9, 30, 4), 'pouch');
  assert.deepEqual(a.mags, [30, 30, 30, 9]);
  assert.equal(pickUpMagazine(a, 12, 30, 4), 'bag', 'pouches full: the bolts go in the bag');
  assert.equal(a.reserve, 12);
});

test('a smaller magazine after a refit spills the extra bolts loose', () => {
  const a = { mag: 45, reserve: 0, mags: [45, 20] };
  fitCapacity(a, 30);
  assert.deepEqual(a, { mag: 30, reserve: 30, mags: [30, 20] });
});

test('low ammo halves the loose bolts and the spare magazines', () => {
  const a = newAmmo(R);
  halveAmmo(a);
  assert.equal(a.reserve, 45);
  assert.equal(a.mags.length, 2);
});

test('mag check words and the pouch summary', () => {
  assert.equal(magFeel(0, 30), 'Empty');
  assert.equal(magFeel(30, 30), 'Full');
  assert.equal(magFeel(25, 30), 'Nearly full');
  assert.equal(magFeel(15, 30), 'About half');
  assert.equal(magFeel(6, 30), 'Less than half');
  assert.equal(magFeel(2, 30), 'Almost empty');
  assert.equal(spareSummary({ mag: 0, reserve: 24, mags: [30, 30, 7, 0] }, 30), '2 full · 1 part · 1 empty · 24 loose');
  assert.equal(spareSummary({ mag: 0, reserve: 0, mags: [0] }, 30), '1 empty');
  assert.equal(spareSummary({ mag: 0, reserve: 0, mags: [] }, 30), 'no spare bolts');
  assert.equal(spareSummary({ mag: 1, reserve: 9 }, 1), '9 spare');
});

test('fullestSpare ignores empty magazines', () => {
  assert.equal(fullestSpare({ mags: [0, 0] }), -1);
  assert.equal(fullestSpare({ mags: [3, 8, 8] }), 1);
});
