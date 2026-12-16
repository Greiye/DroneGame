import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wardFor } from '../../src/world/grid/ward.js';
import { T, TILE, DIR, isRoad, MAX_LEVEL } from '../../src/world/grid/constants.js';
import { STOREY, structureFloorAt } from '../../src/world/grid/structures.js';
import { TUNNEL } from '../../src/world/grid/gridgen.js';
import { PROP_RULES, SOCKET_TYPES } from '../../src/world/grid/snaprules.js';
import { snapTo, socketsNear, pieceFits, toBuildWorldPoints, KIND_NAME } from '../../src/world/grid/snap.js';

const SEEDS = [1337, 1, 42, 2026];
const wards = new Map(SEEDS.map((s) => [s, wardFor(s, 'medium')]));
const H = 800 / 2 - 55;
const GATE_RES = [[-H + 16, 0], [-4, -H + 16], [-4, H - 16]];
const reserved = (x, z, p = 0) => GATE_RES.some(([a, b]) => Math.hypot(x - a, z - b) < 22 + p);

// Two tiles join when their surfaces meet along the whole shared edge (no retaining wall between).
function joined(w, t, u, dir) {
  const i = t % w.nx, j = (t - i) / w.nx, [di, dj] = DIR[dir];
  const X = w.gx0 + i * TILE, Z = w.gz0 + j * TILE;
  const pts = di ? [[X + (di > 0 ? TILE : 0), Z], [X + (di > 0 ? TILE : 0), Z + TILE]] : [[X, Z + (dj > 0 ? TILE : 0)], [X + TILE, Z + (dj > 0 ? TILE : 0)]];
  return pts.every(([x, z]) => Math.abs(w.surf(t, x, z) - w.surf(u, x, z)) < 1e-6);
}
// Flood over walkable tiles (not under a building, not closed by a rubble wall).
function flood(w, from, ok, { stairs = true } = {}) {
  const seen = new Uint8Array(w.tiles.kind.length), stack = [from];
  const link = new Map();
  if (stairs) for (const [a, b] of w.links || []) { (link.get(a) || link.set(a, []).get(a)).push(b); (link.get(b) || link.set(b, []).get(b)).push(a); }
  seen[from] = 1;
  while (stack.length) {
    const t = stack.pop(), i = t % w.nx, j = (t - i) / w.nx;
    for (let d = 1; d <= 4; d++) {
      const u = w.id(i + DIR[d][0], j + DIR[d][1]);
      if (u < 0 || seen[u] || !ok(u) || !joined(w, t, u, d)) continue;
      seen[u] = 1; stack.push(u);
    }
    for (const u of link.get(t) || []) if (!seen[u] && ok(u)) { seen[u] = 1; stack.push(u); }
  }
  return seen;
}
const rubbleTiles = (w) => new Set(w.props.filter((p) => p.kind === 'rubble').map((p) => w.tileOf(p.x, p.z)));

test('same seed gives the same ward, another seed a different one', () => {
  const a = wardFor(1337, 'medium'), b = wards.get(1337), c = wards.get(42);
  assert.deepEqual([...a.tiles.kind], [...b.tiles.kind]);
  assert.deepEqual([...a.tiles.level], [...b.tiles.level]);
  assert.deepEqual(a.props.map((p) => [p.kind, p.x, p.z, p.yaw]), b.props.map((p) => [p.kind, p.x, p.z, p.yaw]));
  assert.notDeepEqual([...a.tiles.kind], [...c.tiles.kind]);
});

test('every tile sits on the 4 m grid and every level is a whole 1 m step', () => {
  for (const w of wards.values()) {
    assert.equal(Math.abs(w.gx0 % TILE), 0); assert.equal(Math.abs(w.gz0 % TILE), 0);
    w.tiles.level.forEach((l, t) => assert.ok(l >= (w.tiles.tun[t] ? -TUNNEL.depth : 0) && l <= MAX_LEVEL + 3)); // tunnel floors sit below level 0
    for (const wl of w.walls) for (const k of [0, 1]) {
      const drop = wl.top[k] - wl.bot[k];
      assert.ok(Math.abs(drop - Math.round(drop)) < 1e-6 || Math.abs(wl.top[0] - wl.top[1]) > 1e-6 || Math.abs(wl.bot[0] - wl.bot[1]) > 1e-6, 'flat walls drop whole levels');
    }
  }
});

test('ramps join the levels below and above them, one level per tile', () => {
  for (const w of wards.values()) {
    const { ramp, level } = w.tiles;
    for (let t = 0; t < ramp.length; t++) {
      if (!ramp[t]) continue;
      const i = t % w.nx, j = (t - i) / w.nx, [di, dj] = DIR[ramp[t]];
      const up = w.id(i + di, j + dj), down = w.id(i - di, j - dj);
      assert.ok(up >= 0 && down >= 0, 'ramp inside the grid');
      const upDir = ramp[t], downDir = upDir === 1 ? 2 : upDir === 2 ? 1 : upDir === 3 ? 4 : 3;
      assert.ok(joined(w, t, up, upDir), `ramp ${i},${j} meets its top`);
      assert.ok(joined(w, t, down, downDir), `ramp ${i},${j} meets its foot`);
      assert.ok(level[up] === level[t] + 1 || (ramp[up] && level[up] === level[t] + 1));
    }
  }
});

test('retaining walls are at most five levels high, and tall ones get stairs', () => {
  for (const w of wards.values()) {
    let tall = 0;
    for (const wl of w.walls) {
      const h = Math.max(wl.top[0] - wl.bot[0], wl.top[1] - wl.bot[1]);
      assert.ok(h <= 5 + 1e-6, `wall ${h} m`);
      if (h >= 2 - 1e-6) tall++;
    }
    const stairs = w.structures.filter((s) => s.kind === 'stair').length;
    assert.ok(tall > 50 && stairs > 0.08 * tall, `${stairs} stairs for ${tall} walls of 2 m or more`);
  }
});

test('the road network is connected, dead ends included', () => {
  for (const w of wards.values()) {
    const { kind } = w.tiles, rub = rubbleTiles(w);
    const roads = []; for (let t = 0; t < kind.length; t++) if (isRoad(kind[t]) && !rub.has(t)) roads.push(t);
    const seen = flood(w, roads[0], (u) => isRoad(kind[u]) && !rub.has(u));
    const missed = roads.filter((t) => !seen[t]);
    assert.equal(missed.length, 0, `${missed.length} road tiles cut off`);
  }
});

test('every block can be walked into from a road', () => {
  for (const w of wards.values()) {
    const { kind, bld, block } = w.tiles, rub = rubbleTiles(w);
    let start = 0; while (!isRoad(kind[start])) start++;
    const seen = flood(w, start, (u) => bld[u] < 0 && !rub.has(u) && kind[u] !== T.VERGE);
    const reach = new Set(); for (let t = 0; t < kind.length; t++) if (seen[t] && block[t] >= 0) reach.add(block[t]);
    const shut = w.blocks.filter((b) => !reach.has(b.id));
    assert.equal(shut.length, 0, `blocks with no way in: ${shut.map((b) => b.id).join(', ')}`);
  }
});

test('buildings stand on lots, never on roads, ramps or each other', () => {
  for (const w of wards.values()) {
    const owner = new Map();
    for (const b of w.buildings) {
      const [i0, i1, j0, j1] = b.tiles;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const t = w.id(i, j);
        assert.equal(w.tiles.kind[t], T.LOT); assert.equal(w.tiles.ramp[t], 0);
        assert.ok(!owner.has(t), 'tiles shared by two buildings'); owner.set(t, b.id);
      }
      assert.ok(!w.isStreet(b.cx, b.cz));
      assert.ok(Math.abs(Math.cos(b.yaw)) < 1e-9 || Math.abs(Math.sin(b.yaw)) < 1e-9, 'buildings are axis aligned');
      assert.ok(!reserved(b.cx, b.cz), 'gate approach kept clear');
    }
  }
});

test('the citygen API answers the same questions', () => {
  const w = wards.get(1337);
  for (const k of ['isStreet', 'roadKind', 'roadDir', 'occupied', 'density']) assert.equal(typeof w[k], 'function');
  assert.ok(w.arterials.length >= 5 && w.arterials.every((a) => a.pts.length > 10 && a.pts.every((p) => w.roadKind(p.x, p.z) === 2)));
  assert.equal(w.centres[0].kind, 'downtown');
  assert.ok(w.buildings.every((b) => b.style && b.district && b.h > 0));
});

test('every prop sits on a socket its rule allows, in its district', () => {
  for (const w of wards.values()) {
    for (const p of w.props) {
      const rule = PROP_RULES[p.kind];
      assert.ok(rule, p.kind);
      assert.ok(SOCKET_TYPES.includes(p.socket));
      assert.ok(rule.sockets.includes(p.socket), `${p.kind} on ${p.socket}`);
      if (rule.districts) assert.ok(rule.districts.includes(p.district), `${p.kind} in ${p.district}`);
      if (!rule.onRoad) assert.ok(!w.isStreet(p.x, p.z), `${p.kind} on a road`);
      assert.ok(!reserved(p.x, p.z), `${p.kind} in a gate approach`);
    }
    assert.ok(w.props.filter((p) => p.kind === 'lamp').every((p) => p.socket === 'road.side'), 'lamps only on road sides');
  }
});

test('props keep the centre lane of every road clear (except rubble dead ends)', () => {
  for (const w of wards.values()) {
    const lanes = w.segments.map((s) => ({ s, c: (s.axis === 'h' ? w.gz0 : w.gx0) + (s.c0 + s.c1 + 1) * TILE / 2 }));
    for (const p of w.props) {
      if (p.kind === 'rubble' || !p.blocksNav) continue;
      const pts = [];
      for (const u of [-0.49, 0, 0.49]) for (const v of [-0.49, 0, 0.49]) pts.push([p.x + u * p.w * Math.cos(p.yaw) + v * p.d * Math.sin(p.yaw), p.z - u * p.w * Math.sin(p.yaw) + v * p.d * Math.cos(p.yaw)]);
      for (const [x, z] of pts) {
        if (!w.isStreet(x, z)) continue;
        for (const { s, c } of lanes) {
          const a = s.axis === 'h' ? (x - w.gx0) / TILE : (z - w.gz0) / TILE;
          if (a < s.a0 || a >= s.a1 + 1) continue;
          const off = Math.abs((s.axis === 'h' ? z : x) - c);
          if (off < (s.w * TILE) / 2) assert.ok(off >= 1.2, `${p.kind} at ${p.x},${p.z} covers a lane`);
        }
      }
    }
  }
});

test('each gate mouth gets a checkpoint, and nests are the only weapon posts', () => {
  for (const w of wards.values()) {
    const ends = w.sockets.byType.get('road.end') || [];
    const gates = new Set(ends.map((s) => s.gate));
    assert.equal(gates.size, 4, 'all four gates have a road mouth');
    for (const g of gates) {
      const mouth = ends.filter((s) => s.gate === g);
      const near = w.props.filter((p) => ['barricade', 'sandbags', 'hedgehog'].includes(p.kind) && mouth.some((s) => Math.hypot(s.x - p.x, s.z - p.z) < 8));
      assert.ok(near.length >= 1, `gate ${g} has a checkpoint`);
    }
    assert.ok(!Object.keys(PROP_RULES).some((k) => /gun|mg|turret/i.test(k)));
  }
});

test('cover props come in pairs across the road at least some of the time', () => {
  const w = wards.get(1337);
  const side = w.props.filter((p) => p.cover && p.socket === 'road.side');
  const paired = side.filter((p) => side.some((q) => q !== p && q.kind === p.kind && Math.abs(Math.abs(q.yaw - p.yaw) - Math.PI) < 0.01 && Math.hypot(q.x - p.x, q.z - p.z) < 20));
  assert.ok(paired.length / side.length > 0.2, `${paired.length} of ${side.length} paired`);
});

test('snapTo finds the nearest allowed socket and refuses the wrong ones', () => {
  const w = wardFor(7, 'small');
  const h = 600 / 2 - 55, res = [[-h + 16, 0], [-4, -h + 16], [-4, h - 16]];
  const s = w.sockets.byType.get('road.side').find((q) => !res.some(([a, b]) => Math.hypot(q.x - a, q.z - b) < 30) && !w.props.some((p) => Math.hypot(p.x - q.x, p.z - q.z) < (p.kind === 'lamp' ? 17 : 6)));
  const got = snapTo(w, 'lamp', s.x + 0.4, s.z - 0.3);
  assert.ok(got, 'lamp snaps');
  assert.equal(got.socket, 'road.side');
  assert.ok(Math.hypot(got.x - s.x, got.z - s.z) < 1.2);
  // A container is industrial and needs a tile centre: no road side will take it.
  assert.equal(snapTo(w, 'container', s.x, s.z, { radius: 0.5 }), null);
  // tile.edge and tile.corner sockets come from socketsNear on demand.
  const near = socketsNear(w, s.x, s.z, 3, ['tile.edge', 'tile.corner']);
  assert.ok(near.some((q) => q.t === 'tile.edge') && near.some((q) => q.t === 'tile.corner'));
  // BuildingModule snap format: plain [x, y, z] points.
  const pts = toBuildWorldPoints(w.sockets.list, ['road.side']);
  assert.ok(pts.length > 100 && pts.every((p) => p.length === 3 && p.every(Number.isFinite)));
});

test('piece rules: retaining walls and ramps only between adjacent levels', () => {
  const w = wards.get(1337);
  let steps = 0;
  for (let t = 0; t < w.tiles.kind.length; t++) {
    const i = t % w.nx, j = (t - i) / w.nx;
    for (let d = 1; d <= 4; d++) {
      const u = w.id(i + DIR[d][0], j + DIR[d][1]); if (u < 0) continue;
      const dl = Math.abs(w.tiles.level[t] - w.tiles.level[u]);
      assert.equal(pieceFits(w, 'ramp', i, j, d), dl === 1);
      assert.equal(pieceFits(w, 'wall', i, j, d), dl === 0);
      if (dl === 1) steps++;
    }
  }
  assert.ok(steps > 100);
});

test('tile kinds have names for the rules', () => {
  assert.deepEqual(KIND_NAME.map((n) => T[n.toUpperCase()]), [0, 1, 2, 3, 4, 5, 6]);
});

test('every map size generates', () => {
  for (const size of ['small', 'large', 'huge']) {
    const w = wardFor(3, size);
    assert.ok(w.buildings.length > 50 && w.props.length > 100, size);
  }
});

// ---------- vertical structures ----------
const flights = (S) => S.parts.filter((p) => p.t === 'flight');
const slabs = (S) => S.parts.filter((p) => p.t === 'slab');
const pitch = (f) => Math.atan2(Math.abs(f.y1 - f.y0), Math.hypot(f.x1 - f.x0, f.z1 - f.z0)) * 180 / Math.PI;
const onSlab = (S, x, z, y) => slabs(S).some((p) => Math.abs(p.y - y) < 1e-6 && x >= p.x0 - 0.05 && x <= p.x1 + 0.05 && z >= p.z0 - 0.05 && z <= p.z1 + 0.05);

test('every ward has towers, galleries or gantries three and four floors up', () => {
  for (const w of wards.values()) {
    const standing = w.structures.filter((s) => s.deck);
    assert.ok(standing.filter((s) => s.floors >= 3).length >= 10, 'ten or more 3-4 floor structures');
    assert.ok(standing.some((s) => s.floors === 4));
    for (const S of standing) {
      assert.ok(S.floors >= 2 && S.floors <= 4);
      assert.equal(S.top, S.base + S.floors * STOREY);
      assert.equal(S.base, w.heightAt((S.x0 + S.x1) / 2, (S.z0 + S.z1) / 2), 'stands on its own flat ground');
    }
  }
});

test('stair flights are walkable and land on a slab at their top', () => {
  for (const w of wards.values()) for (const S of w.structures) for (const f of flights(S)) {
    assert.ok(pitch(f) <= 38 + 1e-6, `${S.kind} flight at ${pitch(f).toFixed(1)} deg`);
    const top = f.y1 > f.y0 ? [f.x1, f.z1, f.y1] : [f.x0, f.z0, f.y0];
    // The top meets a landing or deck of the same structure, or (terrain stairs) the solid landing.
    const dx = Math.sign(f.x1 - f.x0) * (f.y1 > f.y0 ? 1 : -1) * 0.1, dz = Math.sign(f.z1 - f.z0) * (f.y1 > f.y0 ? 1 : -1) * 0.1;
    assert.ok(onSlab(S, top[0] + dx, top[1] + dz, top[2]), `${S.kind} ${S.id} flight top meets a slab`);
  }
});

test('every floor of a standing structure is reached by a flight from the ground', () => {
  for (const w of wards.values()) for (const S of w.structures.filter((s) => s.deck || s.kind === 'outstair')) {
    const fl = flights(S);
    for (let k = 0; k < S.floors; k++) assert.ok(fl.some((f) => Math.abs(Math.min(f.y0, f.y1) - (S.base + k * STOREY)) < 1e-6), `${S.kind} ${S.id} storey ${k}`);
    if (S.deck) assert.equal(structureFloorAt([S], (S.deck.x0 + S.deck.x1) / 2, (S.deck.z0 + S.deck.z1) / 2, S.top + 0.1), S.top);
  }
});

test('terrain stairs join the two sides of their retaining wall', () => {
  for (const w of wards.values()) for (const S of w.structures.filter((s) => s.kind === 'stair')) {
    const [f] = flights(S), [lo, up] = S.link, { level } = w.tiles;
    assert.ok(Math.abs(Math.min(f.y0, f.y1) - S.wall.bot[0]) < 1e-6 && Math.abs(Math.max(f.y0, f.y1) - S.wall.top[0]) < 1e-6);
    assert.ok(level[up] > level[lo]);
    const i = lo % w.nx, j = (lo - i) / w.nx, k = up % w.nx, l = (up - k) / w.nx;
    assert.equal(Math.abs(i - k) + Math.abs(j - l), 1, 'neighbouring tiles');
  }
});

test('outside stairs climb to the roof of their building', () => {
  for (const w of wards.values()) for (const S of w.structures.filter((s) => s.kind === 'outstair')) {
    const b = w.buildings.find((q) => q.id === S.building);
    assert.equal(b.h, S.floors * STOREY);
    assert.ok(Math.max(...flights(S).map((f) => Math.max(f.y0, f.y1))) === S.base + b.h);
  }
});

test('ground props and buildings keep off structures; deck props stay on their deck', () => {
  for (const w of wards.values()) {
    for (const p of w.props) {
      if (p.socket === 'deck.edge') {
        assert.ok(['nest', 'sandbags'].includes(p.kind));
        const S = w.structures.find((s) => s.deck && p.x >= s.deck.x0 && p.x <= s.deck.x1 && p.z >= s.deck.z0 && p.z <= s.deck.z1);
        assert.ok(S && p.y === S.top, `${p.kind} up on a deck`);
      } else assert.ok(!w.inStruct(p.x, p.z), `${p.kind} at ${p.x},${p.z} inside a structure`);
    }
    for (const b of w.buildings) assert.ok(!w.inStruct(b.cx, b.cz));
    assert.ok(w.props.some((p) => p.kind === 'nest' && p.socket === 'deck.edge'), 'crossbow nests on some decks');
  }
});
