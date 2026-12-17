import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Transport, randomRoomCode } from '../../src/net/transport.js';

test('room codes: 5 characters, no look-alikes (0/O, 1/I)', () => {
  for (let i = 0; i < 500; i++) assert.match(randomRoomCode(), /^[A-HJ-NP-Z2-9]{5}$/);
});

test('room codes vary', () => {
  assert.ok(new Set(Array.from({ length: 100 }, randomRoomCode)).size > 95);
});

test('events reach every handler in order, with their arguments', () => {
  const t = new Transport(), got = [];
  t.on('message', (from, msg) => got.push(['a', from, msg])).on('message', (from) => got.push(['b', from]));
  t.emit('message', 'p1', { k: 1 });
  assert.deepEqual(got, [['a', 'p1', { k: 1 }], ['b', 'p1']]);
  t.emit('peer-join', 'nobody listens'); // no throw
});

test('the base class must be implemented by a backend', async () => {
  const t = new Transport();
  await assert.rejects(t.host('ABCDE'), /not implemented/);
  await assert.rejects(t.join('ABCDE'), /not implemented/);
  assert.throws(() => t.broadcast({}), /not implemented/);
  assert.throws(() => t.sendTo('x', {}), /not implemented/);
  assert.deepEqual(t.peers, []);
});
