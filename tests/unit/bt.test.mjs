import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SUCCESS, FAILURE, RUNNING, sel, seq, cond, act } from '../../src/ai/bt.js';

const leaf = (r, log, name) => ({ tick: () => { log.push(name); return r; } });

test('status codes are distinct', () => {
  assert.equal(new Set([SUCCESS, FAILURE, RUNNING]).size, 3);
});

test('selector returns the first child that does not fail, and stops there', () => {
  const log = [];
  const s = sel('s', [leaf(FAILURE, log, 'a'), leaf(RUNNING, log, 'b'), leaf(SUCCESS, log, 'c')]);
  assert.equal(s.tick({}), RUNNING);
  assert.deepEqual(log, ['a', 'b']);
});

test('selector fails only when every child fails', () => {
  const log = [];
  assert.equal(sel('s', [leaf(FAILURE, log, 'a'), leaf(FAILURE, log, 'b')]).tick({}), FAILURE);
  assert.deepEqual(log, ['a', 'b']);
  assert.equal(sel('empty', []).tick({}), FAILURE);
});

test('sequence returns the first child that does not succeed, and stops there', () => {
  const log = [];
  const s = seq('q', [leaf(SUCCESS, log, 'a'), leaf(FAILURE, log, 'b'), leaf(SUCCESS, log, 'c')]);
  assert.equal(s.tick({}), FAILURE);
  assert.deepEqual(log, ['a', 'b']);
});

test('sequence succeeds only when every child succeeds', () => {
  assert.equal(seq('q', [cond(() => true), cond(() => true)]).tick({}), SUCCESS);
  assert.equal(seq('empty', []).tick({}), SUCCESS);
});

test('sequence passes RUNNING up', () => {
  assert.equal(seq('q', [cond(() => true), act('wait', () => RUNNING)]).tick({}), RUNNING);
});

test('cond maps truthiness of its predicate', () => {
  const ctx = { hp: 10 };
  assert.equal(cond((c) => c.hp > 5).tick(ctx), SUCCESS);
  assert.equal(cond((c) => c.hp > 50).tick(ctx), FAILURE);
});

test('act writes its name to ctx.action so the debug label can show it', () => {
  const ctx = {};
  const tree = sel('root', [
    seq('flee', [cond((c) => c.hp < 20), act('flee', () => RUNNING)]),
    act('patrol', () => SUCCESS),
  ]);
  ctx.hp = 100;
  assert.equal(tree.tick(ctx), SUCCESS);
  assert.equal(ctx.action, 'patrol');
  ctx.hp = 5;
  assert.equal(tree.tick(ctx), RUNNING);
  assert.equal(ctx.action, 'flee');
});
