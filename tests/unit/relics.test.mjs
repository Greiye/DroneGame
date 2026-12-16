import { test } from 'node:test';
import assert from 'node:assert/strict';

// relics.js reads the codex from localStorage when it is first imported.
localStorage.clear();
localStorage.setItem('skydrone.codex', JSON.stringify(['ledger']));
const { BOOKS, Relics, hasBook, codex } = await import('../../src/game/relics.js');

const P = (x, z) => ({ x, y: 0, z, clone() { return P(x, z); } });
const seq = (...v) => { let i = 0; return () => v[i++ % v.length]; };
const fakeLoot = () => { const added = []; return { added, add: (id, kind, pos) => { const it = { id, kind, pos }; added.push(it); return it; } }; };

test('books have unique ids and text', () => {
  assert.equal(new Set(BOOKS.map((b) => b.id)).size, BOOKS.length);
  for (const b of BOOKS) assert.ok(b.title && b.text && b.kind, b.id);
});

test('the codex loads from storage', () => {
  assert.equal(hasBook('ledger'), true);
  assert.equal(hasBook('psalter'), false);
});

test('each ward places a book the player lacks, in an interior spot', () => {
  const loot = fakeLoot();
  const world = { interiorSpots: [P(5, 5), P(9, 9)], deepAt: () => false, randomGroundPoint: () => null };
  const r = new Relics({}, world, loot, seq(0.1, 0.5, 0.9, 0.3));
  assert.notEqual(r.book, 'ledger');
  assert.equal(loot.added.length, 1);
  assert.equal(loot.added[0].kind, 'book');
  assert.equal(loot.added[0].book, r.book);
});

test('a book is never placed in deep water; it falls back to a ground point', () => {
  const loot = fakeLoot();
  const world = { interiorSpots: [P(1, 1)], deepAt: (x) => x === 1, randomGroundPoint: () => P(50, 50) };
  new Relics({}, world, loot, Math.random);
  assert.equal(loot.added[0].pos.x, 50);
});

test('the book order is seeded: the same rng gives the same book', () => {
  const world = { interiorSpots: [P(1, 1)], deepAt: () => false };
  const a = new Relics({}, world, fakeLoot(), seq(0.2, 0.7, 0.4)).book;
  const b = new Relics({}, world, fakeLoot(), seq(0.2, 0.7, 0.4)).book;
  assert.equal(a, b);
});

test('recovering a new book adds it to the codex and saves it', () => {
  const g = { money: 0, hud: { poster: () => {} } };
  const world = { interiorSpots: [P(1, 1)], deepAt: () => false };
  const r = new Relics(g, world, fakeLoot(), Math.random);
  const msg = r.recover({ book: 'herbal' });
  assert.match(msg, /copied Herbal \(to the Codex: physick kits heal 25% more\.\)/);
  assert.equal(hasBook('herbal'), true);
  assert.ok(JSON.parse(localStorage.getItem('skydrone.codex')).includes('herbal'));
  assert.equal(g.money, 0);
});

test('a copy of a held book pays 40–79 silver instead', () => {
  const g = { money: 10 };
  const r = new Relics(g, { interiorSpots: [P(1, 1)], deepAt: () => false }, fakeLoot(), Math.random);
  const before = codex.size;
  const msg = r.recover({ book: 'ledger', seed: 45 });
  assert.equal(g.money, 10 + 40 + 5);
  assert.match(msg, /a copy of .* \(the Order pays 45 silver\)/);
  assert.equal(codex.size, before);
});

test('the Almanac gives one spare part, once', () => {
  codex.add('almanac');
  const h = { spareParts: 2 };
  const r = new Relics({ human: h }, { interiorSpots: [P(1, 1)], deepAt: () => false }, fakeLoot(), Math.random);
  r.update(); r.update();
  assert.equal(h.spareParts, 3);
});
