import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Blackboard } from '../../src/ai/blackboard.js';

test('put/get without ttl never expires', () => {
  const b = new Blackboard();
  b.put('k', 1);
  b.advance(1e6);
  assert.equal(b.get('k'), 1);
});

test('get returns the default for a missing key', () => {
  assert.equal(new Blackboard().get('nope', 'd'), 'd');
  assert.equal(new Blackboard().get('nope'), null);
});

test('entries expire after their ttl, and only after', () => {
  const b = new Blackboard();
  b.put('seen', { x: 1 }, 2);
  b.advance(2);
  assert.deepEqual(b.get('seen'), { x: 1 }, 'still valid at exactly ttl');
  b.advance(0.01);
  assert.equal(b.get('seen', 'gone'), 'gone');
  assert.equal(b.data.has('seen'), false, 'expired entries are dropped on read');
});

test('ttl is measured from the time of put', () => {
  const b = new Blackboard();
  b.advance(10);
  b.put('k', 'v', 1);
  b.advance(0.5);
  assert.equal(b.get('k'), 'v');
});

test('non-positive ttl means no expiry', () => {
  const b = new Blackboard();
  b.put('a', 1, 0); b.put('b', 2, -5);
  b.advance(1e9);
  assert.equal(b.get('a'), 1);
  assert.equal(b.get('b'), 2);
});

test('take reads and removes', () => {
  const b = new Blackboard();
  b.put('flank', 'e3');
  assert.equal(b.take('flank'), 'e3');
  assert.equal(b.get('flank'), null);
  assert.equal(b.take('flank', 'none'), 'none');
});

test('falsy values are kept, not replaced by the default', () => {
  const b = new Blackboard();
  b.put('zero', 0); b.put('f', false); b.put('s', '');
  assert.equal(b.get('zero', 9), 0);
  assert.equal(b.get('f', true), false);
  assert.equal(b.get('s', 'x'), '');
});

test('sweep drops only expired entries', () => {
  const b = new Blackboard();
  b.put('short', 1, 1); b.put('long', 2, 10); b.put('forever', 3);
  b.advance(5);
  b.sweep();
  assert.deepEqual([...b.data.keys()].sort(), ['forever', 'long']);
});

test('delete removes a key', () => {
  const b = new Blackboard();
  b.put('k', 1); b.delete('k');
  assert.equal(b.get('k'), null);
});
