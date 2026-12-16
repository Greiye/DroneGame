import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wardFor } from '../../src/world/grid/ward.js';
import { loadPool } from '../../src/world/grid/pool.node.js';
import { DeckGraph, deckStep } from '../../src/ai/decks.js';

const W = wardFor(1337, 'medium', { prefabs: loadPool() });
const G = new DeckGraph(W);
const tops = W.structures.filter((S) => S.deck).map((S) => ({ S, p: { x: (S.deck.x0 + S.deck.x1) / 2, y: S.deck.y, z: (S.deck.z0 + S.deck.z1) / 2 } }));
const foot = (S) => ({ x: S.x0 - 6, y: S.base, z: S.z0 - 6 });

// Kinematic walker: 0.2 m a step toward whatever deckStep says; on a flight its height follows the slope.
function walk(from, goal, steps = 3000) {
  const agent = { position: { ...from } }, p = agent.position;
  for (let n = 0; n < steps; n++) {
    if (G.layerAt(p) === G.layerAt(goal) && Math.hypot(goal.x - p.x, goal.z - p.z) < 1) return { ok: true, n };
    const ds = deckStep(G, agent, goal, 0.05, { n: 1 });
    const t = ds ? ds.goal : goal, d = Math.hypot(t.x - p.x, t.z - p.z), st = agent._deck;
    const k = Math.min(1, 0.2 / Math.max(d, 1e-6));
    p.x += (t.x - p.x) * k; p.z += (t.z - p.z) * k;
    const w = st?.route?.[st.i], pw = st?.route?.[st.i - 1];
    if (w?.climb && pw) { const L = Math.hypot(w.x - pw.x, w.z - pw.z); p.y = pw.y + (w.y - pw.y) * Math.min(1, 1 - Math.hypot(w.x - p.x, w.z - p.z) / L); }
    else { const u = G.surfaceOf(p.x, p.z, p.y, 0.6); if (u >= 0) p.y = G.surfaces[u].y; else if (d < 0.2) p.y = t.y; }
  }
  return { ok: false };
}

test('decks: towers, galleries, scaffolds and outside stairs become surfaces joined by flights', () => {
  assert.ok(tops.length > 20, `${tops.length} top decks`);
  assert.ok(G.surfaces.length > 100 && G.nodes.length > 200, `${G.surfaces.length} surfaces, ${G.nodes.length} portals`);
  for (const n of G.nodes) assert.ok(n.mate >= 0 && G.nodes[n.mate].mate === n.i);
  assert.ok(G.surfaces.some((s) => s.rects.some((r) => r.roof)), 'outside stairs lead onto roofs');
  for (const { p } of tops) assert.ok(G.layerAt(p) >= 0);
});

test('decks: every top deck and stair-served roof can be reached from the ground and left again', () => {
  for (const { S, p } of tops) {
    const up = G.route(foot(S), p, -1);
    assert.ok(up && up.some((w) => w.climb), `${S.kind} ${S.id}: no way up`);
    assert.equal(up.at(-1).layer, G.layerAt(p));
    const down = G.route(p, foot(S), G.layerAt(p), -1);
    assert.ok(down && down.at(-1).layer === -1, `${S.kind} ${S.id}: no way down`);
  }
  for (const S of W.structures.filter((s) => s.kind === 'outstair')) {
    const b = W.buildings.find((x) => x.id === S.building);
    assert.ok(G.route(foot(S), { x: b.cx, y: S.top, z: b.cz }, -1), `roof of building ${b.id}`);
  }
});

test('decks: ground to ground is left to the 2D grid; one deck is a straight walk', () => {
  assert.equal(G.route({ x: 0, y: 0, z: 0 }, { x: 10, y: 0, z: 10 }, -1, -1), null);
  const { p } = tops[0], L = G.layerAt(p);
  assert.deepEqual(G.route(p, p, L, L).map((w) => w.climb), [false]);
  assert.equal(deckStep(G, { position: { x: 0, y: -50, z: 0 } }, { x: 5, y: -50, z: 5 }, 0.05), null);
});

test('decks: a walker steered by deckStep climbs to the top deck of towers and back down', () => {
  for (const { S, p } of tops) {
    const up = walk(foot(S), p);
    assert.ok(up.ok, `${S.kind} ${S.id}: walker never reached the top`);
    const down = walk({ ...p }, foot(S));
    assert.ok(down.ok, `${S.kind} ${S.id}: walker never got back down`);
  }
});

test('decks: route search stays cheap and respects the per-frame budget', () => {
  const t = performance.now();
  for (const { S, p } of tops) G.route(foot(S), p, -1);
  assert.ok((performance.now() - t) / tops.length < 5, 'route under 5 ms');
  const agent = { position: foot(tops[0].S) }, b = { n: 0 };
  assert.equal(deckStep(G, agent, tops[0].p, 0.05, b), null, 'no budget: no plan this frame, the grid keeps steering');
  assert.equal(b.n, 0);
});
