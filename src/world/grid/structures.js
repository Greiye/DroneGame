/* Vertical structures for a grid ward (pure data, world metres; arena.js builds meshes and colliders).

   - Terrain stairs: flights along retaining walls, on the low side, so terraces two to four metres
     high can be climbed without a ramp.
   - Towers, galleries, gantries and scaffolds: open decks two to four floors up (3 m storeys) on
     plazas, yards and courtyards, climbed by a switchback stair bay along one long side. Their roofs
     carry deck.edge sockets, so crossbow nests and sandbags snap up there through the same rules.
   - Outside stairs: a switchback bay against the back wall of a low building, up to its roof.
   - Bridges: a walkway between two structures whose top decks are level and face each other.
   - Tunnel decks: the street over the covered middle of each underpass, with rails round the cut.

   Parts (every structure has { id, kind, district, x0, z0, x1, z1, base, top, floors, mat, parts }):
     post   { x, z, y0, y1, s }            square post of side s
     slab   { x0, z0, x1, z1, y, th }      deck or landing, top surface at y, th thick
     rail   { x0, z0, x1, z1, y, h }       railing standing on a slab edge (a line, 0.1 m thick)
     flight { x0, z0, y0, x1, z1, y1, w }  stair flight: centreline from bottom to top, width w */
import { TILE, LEVEL, T, DIR, DISTRICTS, isRoad } from './constants.js';

export const STOREY = 3;
export const STAIR_W = 1.3;
const LAND = 1.3;
const MAX_PITCH = Math.tan((38 * Math.PI) / 180);
const RAIL_H = 1.0;

// One standing structure per qualifying block, by district. size in tiles (long side first).
export const STRUCT_RECIPES = {
  downtown: { kind: 'tower', share: 0.6, size: [2, 2], floors: [3, 4], mat: 'concrete' },
  residential: { kind: 'tower', share: 0.35, size: [2, 2], floors: [3, 4], mat: 'concrete' },
  market: { kind: 'gallery', share: 0.55, size: [2, 2], floors: [2, 3], mat: 'wood' },
  industrial: { kind: 'gantry', share: 0.7, size: [3, 2], floors: [2, 4], mat: 'metal' },
  ruined: { kind: 'scaffold', share: 0.5, size: [2, 2], floors: [2, 3], mat: 'wood' },
};
export const OUTSTAIR_SHARE = { downtown: 0.12, residential: 0.4, market: 0.35, industrial: 0.45, ruined: 0.3 };
export const TERRAIN_STAIR = { chance: [0, 0.35, 0.9, 0.95, 0.95], spacing: 14, rampClear: 8 }; // chance by drop in metres
export const BRIDGE = { maxGap: 16, minOverlap: 3, width: 2 };

export function buildStructures(w, { r, reserved = () => false }) {
  const { nx, nz, gx0, gz0, tiles } = w, { kind, level, ramp, dist, bld, roadW } = tiles;
  const tx = (i) => gx0 + i * TILE, tz = (j) => gz0 + j * TILE;
  const list = [], links = [], occ = new Map();
  const rint = (a) => a[0] + Math.floor(r() * (a[1] - a[0] + 1));

  // Occupancy: axis-aligned rects (ground footprints of flights, posts, bays), bucketed by tile.
  const rects = [];
  function claim(x0, z0, x1, z1, sid) {
    const rc = { x0: Math.min(x0, x1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), z1: Math.max(z0, z1), sid };
    rects.push(rc);
    for (let j = Math.floor((rc.z0 - gz0) / TILE); j <= Math.floor((rc.z1 - 1e-6 - gz0) / TILE); j++)
      for (let i = Math.floor((rc.x0 - gx0) / TILE); i <= Math.floor((rc.x1 - 1e-6 - gx0) / TILE); i++) {
        const t = w.id(i, j); if (t < 0) continue;
        if (!occ.has(t)) occ.set(t, []); occ.get(t).push(rc);
      }
  }
  const inStruct = (x, z, pad = 0) => {
    const t = w.tileOf(x, z); if (t < 0) return false;
    for (const rc of occ.get(t) || []) if (x >= rc.x0 - pad && x <= rc.x1 + pad && z >= rc.z0 - pad && z <= rc.z1 + pad) return true;
    return false;
  };
  const tileBusy = (t) => occ.has(t);
  const add = (s) => { s.id = list.length; list.push(s); return s; };

  // ---------- tunnel decks ----------
  // The street over each underpass (src/world/grid/gridgen.js cuts the trench): a deck flush with the
  // side lanes, a beam under each end at the mouths, rails along the open ramps and across the deck
  // ends. Claimed first, so no stair, stand or prop lands in the cut.
  for (const U of w.tunnels || []) {
    const S = add({ kind: 'tunnel', district: U.district, base: U.floor, top: U.y, floors: 0, mat: 'concrete', parts: [], tunnel: U.id, x0: U.x0, z0: U.z0, x1: U.x1, z1: U.z1 });
    const D = U.deck, h = U.axis === 'h', y = U.y;
    S.parts.push({ t: 'slab', x0: D.x0, z0: D.z0, x1: D.x1, z1: D.z1, y, th: 0.35, solid: true });
    for (const e of [0, 1]) { // mouth beams and the rails across the deck ends
      if (h) { const x = e ? D.x1 : D.x0, xi = e ? x - 0.5 : x; S.parts.push({ t: 'slab', x0: xi, z0: D.z0, x1: xi + 0.5, z1: D.z1, y, th: 1.1, solid: true }, { t: 'rail', x0: x, z0: D.z0, x1: x, z1: D.z1, y, h: RAIL_H }); }
      else { const z = e ? D.z1 : D.z0, zi = e ? z - 0.5 : z; S.parts.push({ t: 'slab', x0: D.x0, z0: zi, x1: D.x1, z1: zi + 0.5, y, th: 1.1, solid: true }, { t: 'rail', x0: D.x0, z0: z, x1: D.x1, z1: z, y, h: RAIL_H }); }
    }
    for (const side of [0, 1]) for (const [a0, a1] of h ? [[U.x0, D.x0], [D.x1, U.x1]] : [[U.z0, D.z0], [D.z1, U.z1]]) { // rails along the open ramps
      if (h) { const z = side ? U.z1 : U.z0; S.parts.push({ t: 'rail', x0: a0, z0: z, x1: a1, z1: z, y, h: RAIL_H }); }
      else { const x = side ? U.x1 : U.x0; S.parts.push({ t: 'rail', x0: x, z0: a0, x1: x, z1: a1, y, h: RAIL_H }); }
    }
    claim(U.x0, U.z0, U.x1, U.z1, S.id);
  }

  /* Switchback bay. Runs along axis ax ('x' or 'z') from a0 to a1; lanes across c0..c0+2*STAIR_W,
     lane A at c0 (outer), lane B beside it (inner, next to whatever it climbs). Flight k climbs one
     storey: even k in lane A toward a1, odd k in lane B back toward a0. Landings span both lanes. */
  function switchback(S, ax, a0, a1, c0, outerSign, base, floors, storey = STOREY) {
    const P = (a, c) => (ax === 'x' ? [a, c] : [c, a]);
    const laneA = c0 + outerSign * (STAIR_W / 2), laneB = c0 + outerSign * (STAIR_W * 1.5);
    const cIn = c0 + outerSign * 2 * STAIR_W;
    for (let k = 0; k < floors; k++) {
      const up = k % 2 === 0, lane = up ? laneA : laneB;
      const s0 = up ? a0 + LAND : a1 - LAND, s1 = up ? a1 - LAND : a0 + LAND;
      const yb = base + k * storey, yt = base + (k + 1) * storey;
      const [fx0, fz0] = P(s0, lane), [fx1, fz1] = P(s1, lane);
      S.parts.push({ t: 'flight', x0: fx0, z0: fz0, y0: yb, x1: fx1, z1: fz1, y1: yt, w: STAIR_W });
      const la0 = up ? a1 - LAND : a0, la1 = up ? a1 : a0 + LAND;
      const [lx0, lz0] = P(la0, c0), [lx1, lz1] = P(la1, cIn);
      S.parts.push({ t: 'slab', x0: Math.min(lx0, lx1), z0: Math.min(lz0, lz1), x1: Math.max(lx0, lx1), z1: Math.max(lz0, lz1), y: yt, th: 0.25 });
      // Outer rail along lane A's flights and every landing's outer edge.
      if (up) { const [rx0, rz0] = P(s0, c0), [rx1, rz1] = P(s1, c0); S.parts.push({ t: 'rail', x0: rx0, z0: rz0, x1: rx1, z1: rz1, y: (yb + yt) / 2, h: RAIL_H, slope: [yb, yt] }); }
      const [ox0, oz0] = P(la0, c0), [ox1, oz1] = P(la1, c0);
      S.parts.push({ t: 'rail', x0: ox0, z0: oz0, x1: ox1, z1: oz1, y: yt, h: RAIL_H });
    }
    const [bx0, bz0] = P(a0, c0), [bx1, bz1] = P(a1, cIn);
    return { x0: Math.min(bx0, bx1), z0: Math.min(bz0, bz1), x1: Math.max(bx0, bx1), z1: Math.max(bz0, bz1) };
  }
  const run = (a0, a1) => a1 - a0 - 2 * LAND;

  // ---------- standing structures ----------
  const free = (t, L) => t >= 0 && (kind[t] === T.LOT || kind[t] === T.PLAZA) && bld[t] < 0 && !ramp[t] && level[t] === L && !tileBusy(t);
  for (const b of w.blocks) {
    const rec = STRUCT_RECIPES[b.district]; if (!rec) continue;
    const big = (b.i1 - b.i0 + 1) * (b.j1 - b.j0 + 1) >= 100;
    for (let n = 0, want = big ? 2 : 1; n < want; n++) {
      if (r() >= rec.share) continue;
      const wins = [];
      for (const [sw, sd] of rec.size[0] === rec.size[1] ? [rec.size] : [rec.size, [rec.size[1], rec.size[0]]])
        for (let j = b.j0; j + sd - 1 <= b.j1; j++) for (let i = b.i0; i + sw - 1 <= b.i1; i++) {
          let ok = true;
          for (let jj = j; ok && jj < j + sd; jj++) for (let ii = i; ok && ii < i + sw; ii++) ok = free(w.id(ii, jj), b.level);
          const x = (tx(i) + tx(i + sw)) / 2, z = (tz(j) + tz(j + sd)) / 2;
          if (ok && !reserved(x, z, 14)) wins.push([i, j, sw, sd]);
        }
      if (!wins.length) continue;
      const [i, j, sw, sd] = wins[Math.floor(r() * wins.length)];
      const X0 = tx(i) + 0.5, X1 = tx(i + sw) - 0.5, Z0 = tz(j) + 0.5, Z1 = tz(j + sd) - 0.5;
      const floors = rint(rec.floors), base = b.level * LEVEL, top = base + floors * STOREY;
      const S = add({ kind: rec.kind, district: b.district, x0: X0, z0: Z0, x1: X1, z1: Z1, base, top, floors, mat: rec.mat, parts: [], tiles: [i, i + sw - 1, j, j + sd - 1] });
      // Bay along the long side; the outer lane on the side picked by the seed.
      const ax = X1 - X0 >= Z1 - Z0 ? 'x' : 'z', sideLo = r() < 0.5;
      const a0 = ax === 'x' ? X0 : Z0, a1 = ax === 'x' ? X1 : Z1;
      const c0 = ax === 'x' ? (sideLo ? Z0 : Z1) : sideLo ? X0 : X1, sgn = sideLo ? 1 : -1;
      if (run(a0, a1) * MAX_PITCH < STOREY) { list.pop(); continue; }
      switchback(S, ax, a0, a1, c0, sgn, base, floors);
      // Deck: the rest of the footprint, a slab every floor.
      const d0 = c0 + sgn * 2 * STAIR_W, d1 = ax === 'x' ? (sideLo ? Z1 : Z0) : sideLo ? X1 : X0;
      const deck = ax === 'x' ? { x0: X0, z0: Math.min(d0, d1), x1: X1, z1: Math.max(d0, d1) } : { x0: Math.min(d0, d1), z0: Z0, x1: Math.max(d0, d1), z1: Z1 };
      S.deck = { ...deck, y: top };
      const ruined = rec.kind === 'scaffold';
      for (let f = 1; f <= floors; f++) {
        const y = base + f * STOREY;
        S.parts.push({ t: 'slab', ...deck, y, th: f === floors ? 0.35 : 0.25 });
        // Rails on the three sides away from the bay (the scaffold has gaps).
        const far = ax === 'x' ? [[deck.x0, d1, deck.x1, d1], [deck.x0, deck.z0, deck.x0, deck.z1], [deck.x1, deck.z0, deck.x1, deck.z1]]
          : [[d1, deck.z0, d1, deck.z1], [deck.x0, deck.z0, deck.x1, deck.z0], [deck.x0, deck.z1, deck.x1, deck.z1]];
        for (const [ax0, az0, ax1, az1] of far) if (!ruined || r() < 0.6) S.parts.push({ t: 'rail', x0: ax0, z0: az0, x1: ax1, z1: az1, y, h: f === floors ? 1.1 : RAIL_H });
      }
      // Posts: the footprint's corners and every <= 4.2 m along its edges, up through the top rail.
      const ps = rec.kind === 'gantry' ? 0.35 : 0.3;
      const along = (p0, p1) => { const n = Math.max(1, Math.ceil((p1 - p0) / 4.2)); return Array.from({ length: n + 1 }, (_, k) => p0 + ((p1 - p0) * k) / n); };
      const pin = ps / 2;
      for (const x of along(X0 + pin, X1 - pin)) for (const z of [Z0 + pin, Z1 - pin]) S.parts.push({ t: 'post', x, z, y0: base, y1: top + 1.1, s: ps });
      for (const z of along(Z0 + pin, Z1 - pin).slice(1, -1)) for (const x of [X0 + pin, X1 - pin]) S.parts.push({ t: 'post', x, z, y0: base, y1: top + 1.1, s: ps });
      // Ground footprint: posts are small, but the bay is solid, and the deck is kept clear of props.
      claim(X0, Z0, X1, Z1, S.id);
    }
  }

  // ---------- outside stairs on low buildings (switchback against the back wall) ----------
  for (const b of w.buildings) {
    if (b.style === 'tower' || b.prefab || b.h > 13.5) continue;
    if (r() >= (OUTSTAIR_SHARE[b.district] ?? 0)) continue;
    const [i0, i1, j0, j1] = b.tiles, L = level[w.id(i0, j0)];
    const fx = -Math.sin(b.yaw), fz = -Math.cos(b.yaw); // front direction
    const bx = -Math.round(fx), bz = -Math.round(fz); // back
    // The row of tiles just behind the back wall.
    const row = [];
    if (bx) { const i = bx > 0 ? i1 + 1 : i0 - 1; for (let j = j0; j <= j1; j++) row.push(w.id(i, j)); }
    else { const j = bz > 0 ? j1 + 1 : j0 - 1; for (let i = i0; i <= i1; i++) row.push(w.id(i, j)); }
    if (!row.every((t) => t >= 0 && (kind[t] === T.LOT || kind[t] === T.WALK || kind[t] === T.PLAZA) && bld[t] < 0 && !ramp[t] && level[t] === L && !tileBusy(t))) continue;
    const X0 = tx(i0) + 0.5, X1 = tx(i1 + 1) - 0.5, Z0 = tz(j0) + 0.5, Z1 = tz(j1 + 1) - 0.5;
    const ax = bx ? 'z' : 'x', a0 = ax === 'x' ? X0 : Z0, a1 = ax === 'x' ? X1 : Z1;
    const floors = Math.max(2, Math.min(4, Math.round(b.h / STOREY)));
    if (run(a0, a1) * MAX_PITCH < STOREY) continue;
    const wallC = bx ? (bx > 0 ? X1 : X0) : bz > 0 ? Z1 : Z0, sgn = bx || bz;
    const c0 = wallC + sgn * 2 * STAIR_W; // lane A outside, lane B against the wall
    const cx = (bx ? [wallC, c0] : [a0, a1]), cz = (bx ? [a0, a1] : [wallC, c0]);
    if ([0, 1].some((k) => reserved(cx[k], cz[k], 2))) continue;
    b.h = floors * STOREY; // the last landing is the roof
    const base = L * LEVEL;
    const S = add({ kind: 'outstair', district: b.district, building: b.id, base, top: base + b.h, floors, mat: b.district === 'industrial' ? 'metal' : 'wood', parts: [] });
    const bay = switchback(S, ax, a0, a1, c0, -sgn, base, floors);
    Object.assign(S, bay);
    for (const [x, z] of [[bay.x0 + 0.15, bay.z0 + 0.15], [bay.x1 - 0.15, bay.z0 + 0.15], [bay.x0 + 0.15, bay.z1 - 0.15], [bay.x1 - 0.15, bay.z1 - 0.15]])
      if (Math.abs((bx ? x : z) - wallC) > 0.5) S.parts.push({ t: 'post', x, z, y0: base, y1: base + b.h + 1, s: 0.25 });
    b.outstair = S.id;
    claim(bay.x0, bay.z0, bay.x1, bay.z1, S.id);
  }

  // ---------- terrain stairs on retaining walls ----------
  // Straight runs of flat walls with the same two levels, on the same line.
  const runs = new Map();
  for (const wl of w.walls) {
    if (Math.abs(wl.top[0] - wl.top[1]) > 1e-6 || Math.abs(wl.bot[0] - wl.bot[1]) > 1e-6) continue;
    const drop = Math.round(wl.top[0] - wl.bot[0]); if (drop < 1) continue;
    const line = wl.axis === 'x' ? wl.x0 : wl.z0, upSide = wl.axis === 'x' ? Math.sign((wl.up % nx) - (wl.low % nx)) : Math.sign(Math.floor(wl.up / nx) - Math.floor(wl.low / nx));
    const key = `${wl.axis}|${line}|${wl.top[0]}|${wl.bot[0]}|${upSide}`;
    if (!runs.has(key)) runs.set(key, []);
    runs.get(key).push(wl);
  }
  const lowOK = (t, u) => t >= 0 && !ramp[t] && bld[t] < 0 && !tileBusy(t) && !ramp[u] && bld[u] < 0 && (!isRoad(kind[t]) || (roadW[t] || 1) >= 2) && kind[t] !== T.VERGE;
  const rampNear = (x, z, R) => {
    for (let j = Math.floor((z - R - gz0) / TILE); j <= Math.floor((z + R - gz0) / TILE); j++)
      for (let i = Math.floor((x - R - gx0) / TILE); i <= Math.floor((x + R - gx0) / TILE); i++) { const t = w.id(i, j); if (t >= 0 && ramp[t]) return true; }
    return false;
  };
  const stretchesOf = (ws) => {
    const out = []; let cur = null;
    for (const wl of ws) {
      const a = wl.axis === 'x' ? wl.z0 : wl.x0, ok = lowOK(wl.low, wl.up) && !reserved((wl.x0 + wl.x1) / 2, (wl.z0 + wl.z1) / 2, 6);
      if (ok && cur && Math.abs(cur.a1 - a) < 1e-6) { cur.a1 = a + TILE; cur.walls.push(wl); }
      else if (ok) { cur = { a0: a, a1: a + TILE, walls: [wl] }; out.push(cur); }
      else cur = null;
    }
    return out;
  };
  // A flight along stretch st starting at along-coordinate a (flight plus a top landing). null if blocked.
  function stairAt(st, a, need, forced) {
    const wl = st.walls[Math.min(st.walls.length - 1, Math.floor((a + need / 2 - st.a0) / TILE))];
    const drop = Math.round(wl.top[0] - wl.bot[0]);
    const line = wl.axis === 'x' ? wl.x0 : wl.z0, lowSgn = wl.axis === 'x' ? Math.sign((wl.low % nx) - (wl.up % nx)) : Math.sign(Math.floor(wl.low / nx) - Math.floor(wl.up / nx));
    const c = line + lowSgn * (STAIR_W / 2 + 0.05), flip = r() < 0.5, out = line + lowSgn * (STAIR_W + 0.05);
    const s0 = flip ? a + need : a, s1 = flip ? a + 1.0 : a + need - 1.0, l0 = flip ? a : a + need - 1.0, l1 = flip ? a + 1.0 : a + need;
    const P = (p, q) => (wl.axis === 'x' ? [q, p] : [p, q]); // an x-axis wall is the line x = const, running along z
    const mid = P((s0 + s1) / 2, c);
    if (!forced && rampNear(mid[0], mid[1], drop < 2 ? TERRAIN_STAIR.rampClear : 3)) return null;
    const [e0x, e0z] = P(a, c), [e1x, e1z] = P(a + need, c);
    if (inStruct(mid[0], mid[1], 1) || inStruct(e0x, e0z, 0.5) || inStruct(e1x, e1z, 0.5)) return null;
    const [x0, z0] = P(s0, c), [x1, z1] = P(s1, c), y0 = wl.bot[0], y1 = wl.top[0];
    const S = add({ kind: 'stair', district: DISTRICTS[dist[wl.low]], base: y0, top: y1, floors: 0, mat: 'concrete', parts: [] });
    S.parts.push({ t: 'flight', x0, z0, y0, x1, z1, y1, w: STAIR_W });
    const [lx0, lz0] = P(l0, line), [lx1, lz1] = P(l1, out);
    S.parts.push({ t: 'slab', x0: Math.min(lx0, lx1), z0: Math.min(lz0, lz1), x1: Math.max(lx0, lx1), z1: Math.max(lz0, lz1), y: y1, th: Math.max(0.25, y1 - y0), solid: true });
    if (drop >= 2) { const [rx0, rz0] = P(a, out), [rx1, rz1] = P(a + need, out); S.parts.push({ t: 'rail', x0: rx0, z0: rz0, x1: rx1, z1: rz1, y: (y0 + y1) / 2, h: RAIL_H, slope: flip ? [y1, y0] : [y0, y1] }); }
    const [bx0, bz0] = P(a, line), [bx1, bz1] = P(a + need, out);
    Object.assign(S, { x0: Math.min(bx0, bx1), z0: Math.min(bz0, bz1), x1: Math.max(bx0, bx1), z1: Math.max(bz0, bz1) });
    claim(S.x0, S.z0, S.x1, S.z1, S.id);
    S.wall = wl; S.link = [wl.low, wl.up];
    links.push([wl.low, wl.up]);
    return S;
  }
  const needOf = (drop) => Math.max(1.2, drop / MAX_PITCH) + 1.0;
  const keys = [...runs.keys()].sort();
  const all = keys.map((key) => { const ws = runs.get(key).sort((p, q) => (p.axis === 'x' ? p.z0 - q.z0 : p.x0 - q.x0)); return { ws, st: stretchesOf(ws) }; });
  // First: a stair into every block that has no level or ramp entry (its plinth is 2+ m off the roads).
  for (const b of w.blocks) {
    if (b.entries) continue;
    let done = false;
    for (const { ws, st } of all) {
      if (done) break;
      const wl0 = ws[0], mine = (wl) => tiles.block[wl.up] === b.id || tiles.block[wl.low] === b.id;
      if (!ws.some(mine)) continue;
      const need = needOf(Math.round(wl0.top[0] - wl0.bot[0]));
      // Only the part of a stretch that runs along this block: a run can cross the whole ward on one
      // line, and a stair far down it is no way into this block.
      const near = [];
      for (const s0 of st) {
        let cur = null;
        for (const wl of s0.walls) {
          const a = wl.axis === 'x' ? wl.z0 : wl.x0;
          if (!mine(wl)) { cur = null; continue; }
          if (cur) { cur.a1 = a + TILE; cur.walls.push(wl); } else { cur = { a0: a, a1: a + TILE, walls: [wl] }; near.push(cur); }
        }
      }
      for (const s of near) {
        const mid = (s.a0 + s.a1 - need) / 2;
        for (const a of [mid, s.a0 + 0.3, s.a1 - 0.3 - need]) if (a >= s.a0 + 0.3 && a + need <= s.a1 - 0.3 && stairAt(s, a, need, true)) { done = true; b.entries = 1; b.stairEntry = true; break; }
        if (done) break;
      }
    }
  }
  // Then: stairs along walls at random, more often the taller the wall.
  for (const { ws, st } of all) {
    const wl0 = ws[0], drop = Math.round(wl0.top[0] - wl0.bot[0]), chance = TERRAIN_STAIR.chance[Math.min(4, drop)], need = needOf(drop);
    let lastA = -1e9;
    for (const s of st) for (let a = s.a0 + 0.3; a + need <= s.a1 - 0.3; a += TERRAIN_STAIR.spacing) {
      if (a - lastA < TERRAIN_STAIR.spacing || r() >= chance) continue;
      if (stairAt(s, a, need, false)) lastA = a;
    }
  }

  // ---------- bridges between level top decks ----------
  const decks = list.filter((s) => s.deck);
  const bridged = new Set();
  for (let p = 0; p < decks.length; p++) for (let q = p + 1; q < decks.length; q++) {
    const A = decks[p], B = decks[q];
    if (bridged.has(A.id) || bridged.has(B.id) || Math.abs(A.top - B.top) > 1e-6) continue;
    for (const ax of ['x', 'z']) {
      // Facing along ax, overlapping across it.
      const [a0, a1, b0, b1] = ax === 'x' ? [A.deck.x0, A.deck.x1, B.deck.x0, B.deck.x1] : [A.deck.z0, A.deck.z1, B.deck.z0, B.deck.z1];
      const [c0, c1, d0, d1] = ax === 'x' ? [A.deck.z0, A.deck.z1, B.deck.z0, B.deck.z1] : [A.deck.x0, A.deck.x1, B.deck.x0, B.deck.x1];
      const lo = Math.max(c0, d0), hi = Math.min(c1, d1);
      if (hi - lo < BRIDGE.minOverlap) continue;
      const [g0, g1] = a1 <= b0 ? [a1, b0] : b1 <= a0 ? [b1, a0] : [null, null];
      if (g0 === null || g1 - g0 < 1 || g1 - g0 > BRIDGE.maxGap) continue;
      const c = (lo + hi) / 2, hw = BRIDGE.width / 2;
      // Nothing in the gap may stand taller than the bridge's underside.
      let clear = true;
      for (let a = g0 + 0.5; clear && a < g1; a += 1) for (const cc of [c - hw, c + hw]) {
        const [x, z] = ax === 'x' ? [a, cc] : [cc, a], t = w.tileOf(x, z);
        if (t < 0 || inStruct(x, z)) { clear = false; break; }
        if (bld[t] >= 0) { const bb = w.buildings[bld[t]]; if (level[t] * LEVEL + bb.h > A.top - 2.6) { clear = false; break; } }
      }
      if (!clear) continue;
      const S = add({ kind: 'bridge', district: A.district, base: A.top, top: A.top, floors: 0, mat: A.mat === 'concrete' ? 'concrete' : 'wood', parts: [], ends: [A.id, B.id] });
      const box = ax === 'x' ? { x0: g0, z0: c - hw, x1: g1, z1: c + hw } : { x0: c - hw, z0: g0, x1: c + hw, z1: g1 };
      Object.assign(S, box);
      S.parts.push({ t: 'slab', ...box, y: A.top, th: 0.3 });
      if (ax === 'x') { S.parts.push({ t: 'rail', x0: g0, z0: c - hw, x1: g1, z1: c - hw, y: A.top, h: RAIL_H }, { t: 'rail', x0: g0, z0: c + hw, x1: g1, z1: c + hw, y: A.top, h: RAIL_H }); }
      else { S.parts.push({ t: 'rail', x0: c - hw, z0: g0, x1: c - hw, z1: g1, y: A.top, h: RAIL_H }, { t: 'rail', x0: c + hw, z0: g0, x1: c + hw, z1: g1, y: A.top, h: RAIL_H }); }
      bridged.add(A.id); bridged.add(B.id);
      break;
    }
  }

  return { list, links, rects, inStruct };
}

/* Highest walkable structure surface at (x, z) at or below y + reach (for tools and spawning). */
export function structureFloorAt(structures, x, z, y, reach = 0.6) {
  let best = -Infinity;
  for (const S of structures) {
    if (x < S.x0 - 0.05 || x > S.x1 + 0.05 || z < S.z0 - 0.05 || z > S.z1 + 0.05) continue;
    for (const p of S.parts) {
      let h = -Infinity;
      if (p.t === 'slab' && x >= p.x0 && x <= p.x1 && z >= p.z0 && z <= p.z1) h = p.y;
      else if (p.t === 'flight') {
        const dx = p.x1 - p.x0, dz = p.z1 - p.z0, L2 = dx * dx + dz * dz, u = ((x - p.x0) * dx + (z - p.z0) * dz) / L2;
        const across = Math.abs((x - p.x0) * dz - (z - p.z0) * dx) / Math.sqrt(L2);
        if (u >= 0 && u <= 1 && across <= p.w / 2) h = p.y0 + (p.y1 - p.y0) * u;
      }
      if (h <= y + reach && h > best) best = h;
    }
  }
  return best;
}
