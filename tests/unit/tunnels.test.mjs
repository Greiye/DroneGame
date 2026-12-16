import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wardFor } from '../../src/world/grid/ward.js';
import { loadPool } from '../../src/world/grid/pool.node.js';
import { TUNNEL } from '../../src/world/grid/gridgen.js';
import { navLines, structureBoxes } from '../../src/world/gridward.js';

const POOL = loadPool();
const W = wardFor(1337, 'medium', { prefabs: POOL });
const inside = (U, x, z, pad = 0) => x > U.x0 - pad && x < U.x1 + pad && z > U.z0 - pad && z < U.z1 + pad;
const along = (U) => { const h = U.axis === 'h', mid = h ? (U.z0 + U.z1) / 2 : (U.x0 + U.x1) / 2; return (a) => (h ? [a, mid] : [mid, a]); };

test('tunnels: every ward size gets underpasses at crossroads, kept apart', () => {
  for (const [seed, size] of [[1337, 'medium'], [42, 'small'], [2026, 'large']]) {
    const w = seed === 1337 ? W : wardFor(seed, size, { prefabs: POOL });
    assert.ok(w.tunnels.length >= 1, `${size}: no tunnel`);
    for (const U of w.tunnels) for (const V of w.tunnels) if (U !== V) assert.ok(Math.hypot(U.cx - V.cx, U.cz - V.cz) >= TUNNEL.spacing);
  }
});

test('tunnels: the lane ramps down to the floor and back, the street stays level beside it, the deck carries it over', () => {
  for (const U of W.tunnels) {
    const P = along(U), h = U.axis === 'h', A0 = h ? U.x0 : U.z0, A1 = h ? U.x1 : U.z1, D0 = h ? U.deck.x0 : U.deck.z0, D1 = h ? U.deck.x1 : U.deck.z1;
    assert.equal(U.y - U.floor, TUNNEL.depth * W.LEVEL);
    assert.ok(Math.abs(W.heightAt(...P(A0 + 0.01)) - U.y) < 0.01, 'flush at the first mouth');
    assert.ok(Math.abs(W.heightAt(...P(A1 - 0.01)) - U.y) < 0.01, 'flush at the second mouth');
    let prev = Infinity;
    for (let a = A0 + 0.5; a < D0; a += 1) { const y = W.heightAt(...P(a)); assert.ok(y < prev && y >= U.floor); prev = y; }
    for (let a = D0 + 0.5; a < D1; a += 1) { assert.equal(W.heightAt(...P(a)), U.floor); assert.equal(W.deckAt(...P(a)), U.y); }
    // A side lane beside the cut stays at street level the whole way.
    const side = (a) => (h ? [a, U.z1 + 2] : [U.x1 + 2, a]);
    for (let a = A0 + 0.5; a < A1; a += 2) if (W.tiles.kind[W.tileOf(...side(a))] !== 0) assert.equal(W.heightAt(...side(a)), U.y);
    assert.equal(W.deckAt(...P(A0 + 1)), null);
  }
});

test('tunnels: a deck structure with rails round the cut, and nothing else inside it', () => {
  const { colliders } = structureBoxes(W);
  for (const U of W.tunnels) {
    const S = W.structures.find((q) => q.kind === 'tunnel' && q.tunnel === U.id);
    assert.ok(S, 'deck structure');
    const deck = S.parts.find((p) => p.t === 'slab' && p.th < 0.5);
    assert.equal(deck.y, U.y);
    assert.ok(U.y - deck.th - U.floor >= 3.5, 'headroom under the deck');
    assert.equal(S.parts.filter((p) => p.t === 'rail').length, 6);
    assert.ok(colliders.some((b) => Math.abs(b.y + b.h / 2 - U.y) < 1e-6 && Math.abs(b.x - (deck.x0 + deck.x1) / 2) < 1e-6), 'deck collider');
    for (const q of W.structures) if (q !== S) assert.ok(!(q.x1 > U.x0 && q.x0 < U.x1 && q.z1 > U.z0 && q.z0 < U.z1), `${q.kind} ${q.id} in the cut`);
    for (const p of W.props) assert.ok(!inside(U, p.x, p.z), `${p.kind} in the cut`);
  }
});

test('tunnels: nav walks over the deck but not off its ends or into the open ramps', () => {
  const { block } = navLines(W);
  const crosses = (L, x0, z0, x1, z1) => { // segment L meets segment (x0,z0)-(x1,z1)
    const [a, b, c, d] = L, o = (px, pz, qx, qz, rx, rz) => Math.sign((qx - px) * (rz - pz) - (qz - pz) * (rx - px));
    return o(a, b, c, d, x0, z0) !== o(a, b, c, d, x1, z1) && o(x0, z0, x1, z1, a, b) !== o(x0, z0, x1, z1, c, d);
  };
  for (const U of W.tunnels) {
    const D = U.deck, h = U.axis === 'h', mx = (D.x0 + D.x1) / 2, mz = (D.z0 + D.z1) / 2;
    // From the side lane onto the deck: open.
    const [sx, sz] = h ? [mx, U.z1 + 2] : [U.x1 + 2, mz];
    assert.ok(!block.some((L) => crosses(L, sx, sz, mx, mz)), 'side lane to deck');
    // Off the deck's end into the ramp: blocked.
    const [ex, ez] = h ? [D.x1 + 1, mz] : [mx, D.z1 + 1];
    assert.ok(block.some((L) => crosses(L, mx, mz, ex, ez)), 'deck end');
    // From the side lane into an open ramp: blocked (its retaining wall).
    const [rx, rz] = h ? [D.x1 + 6, U.z1 + 2] : [U.x1 + 2, D.z1 + 6], [qx, qz] = h ? [D.x1 + 6, mz] : [mx, D.z1 + 6];
    assert.ok(block.some((L) => crosses(L, rx, rz, qx, qz)), 'side lane to ramp');
  }
});
