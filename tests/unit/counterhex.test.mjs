import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  SLOTS, SLOT_NAMES, COUNTER_HEXES, counterHex, normalizeCounterHexes, getStanding, addStanding,
  isUnbound, standingName, blackBoxLines,
} from '../../src/game/counterhex.js';

beforeEach(() => localStorage.clear());

test('catalogue: unique ids and UPG codes, every slot is known', () => {
  assert.equal(new Set(COUNTER_HEXES.map((c) => c.id)).size, COUNTER_HEXES.length);
  assert.equal(new Set(COUNTER_HEXES.map((c) => c.upg)).size, COUNTER_HEXES.length);
  for (const c of COUNTER_HEXES) {
    assert.ok(c.slot in SLOTS, `${c.id} slot ${c.slot}`);
    assert.ok(c.name && c.desc && c.catch, `${c.id} text`);
    assert.equal(counterHex(c.id), c);
  }
  assert.deepEqual(Object.keys(SLOT_NAMES).sort(), Object.keys(SLOTS).sort());
  assert.equal(counterHex('nope'), undefined);
});

test('normalize drops unknown ids, duplicates and non-arrays', () => {
  assert.deepEqual(normalizeCounterHexes(null, 10), []);
  assert.deepEqual(normalizeCounterHexes('quiet', 10), []);
  assert.deepEqual(normalizeCounterHexes(['quiet', 'bogus', 'quiet'], 10), ['quiet']);
});

test('normalize enforces slot limits, keeping the first fitted', () => {
  const tethers = COUNTER_HEXES.filter((c) => c.slot === 'tether' && !c.dagger).map((c) => c.id);
  assert.ok(tethers.length > SLOTS.tether);
  assert.deepEqual(normalizeCounterHexes(tethers, 50), tethers.slice(0, SLOTS.tether));
});

test('every slot type is capped at its size', () => {
  const out = normalizeCounterHexes(COUNTER_HEXES.map((c) => c.id), 50);
  for (const [slot, n] of Object.entries(SLOTS)) {
    assert.ok(out.filter((id) => counterHex(id).slot === slot).length <= n, slot);
  }
});

test('† items are refused while standing is 0 or below, unless Unbound', () => {
  const dagger = COUNTER_HEXES.find((c) => c.dagger);
  assert.ok(dagger, 'there is at least one † item');
  assert.deepEqual(normalizeCounterHexes([dagger.id], 1), [dagger.id]);
  assert.deepEqual(normalizeCounterHexes([dagger.id], 0), []);
  assert.deepEqual(normalizeCounterHexes([dagger.id], -39), []);
  assert.deepEqual(normalizeCounterHexes([dagger.id], -40), [dagger.id], 'Unbound pays no † cost');
});

test('standing starts at 10 on a new device', () => {
  assert.equal(getStanding(), 10);
});

test('addStanding accumulates and clamps to ±100', () => {
  assert.equal(addStanding(5), 15);
  assert.equal(getStanding(), 15);
  assert.equal(addStanding(500), 100);
  assert.equal(addStanding(-1000), -100);
  assert.equal(getStanding(), -100);
});

test('junk in storage reads as 0, out-of-range values are clamped', () => {
  localStorage.setItem('skydrone.eyrie', 'banana');
  assert.equal(getStanding(), 0);
  localStorage.setItem('skydrone.eyrie', '999');
  assert.equal(getStanding(), 100);
});

test('Unbound at -40 and below', () => {
  assert.equal(isUnbound(-39), false);
  assert.equal(isUnbound(-40), true);
  assert.equal(isUnbound(-100), true);
});

test('standing names at each threshold', () => {
  assert.match(standingName(60), /Honoured/);
  assert.match(standingName(59), /Trusted/);
  assert.match(standingName(30), /Trusted/);
  assert.match(standingName(29), /good standing/);
  assert.match(standingName(0), /good standing/);
  assert.match(standingName(-1), /Pocket kit only/);
  assert.match(standingName(-39), /Pocket kit only/);
  assert.equal(standingName(-40), 'Unbound');
});

test('Black Box line', () => {
  assert.equal(blackBoxLines(null), '');
  const s = blackBoxLines({ seen: 3, traced: 1, intrusions: 2, hijacks: 1, lost: 0, drops: 4, trace: 41.6 });
  assert.equal(s, 'BLACK BOX · seen 3 · traced 1 · break-ins 2 (1 taken) · birds lost 0 · link dropped 4× · peak Trace 42');
});
