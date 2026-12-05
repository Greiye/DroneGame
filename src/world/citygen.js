/* Organic city layout (deterministic from the seed's rng).
   - Density centres: a downtown, 2-4 satellite clusters and 1-2 old quarters. Each owns a district
     (additively weighted Voronoi, so district borders curve) with its own street grid: rotated,
     domain-warped (streets bend), line positions jittered and some segments dropped (T-junctions).
   - District borders are roads, so every district's streets connect; curving arterials join the
     centres to each other and to the map gates.
   - Buildings are packed along block frontages (old quarter: narrow, low, irregular; mid-rise;
     downtown: slim towers), each an oriented rectangle facing its street, validated against the road
     raster and each other so nothing overlaps a street.
   Output is pure data; arena.js turns it into geometry. Local frames: a building's local -z faces its street. */

const TAU = Math.PI * 2;

export function generateCity(o) {
  const { r, x0, x1, z0, z1, gates = [], reserved = () => false, scale = 1 } = o;
  const C = 1; // raster cell (m)
  const nx = Math.ceil((x1 - x0) / C), nz = Math.ceil((z1 - z0) / C);
  const road = new Uint8Array(nx * nz);   // 0 lot, 1 street, 2 arterial / district border
  const rdir = new Float32Array(nx * nz); // street tangent angle (world): (cos a, sin a) in x/z
  const occ = new Uint16Array(nx * nz);   // building / lot occupancy (id + 1)
  const W = x1 - x0, D = z1 - z0, M = Math.min(W, D);
  const idx = (x, z) => { const i = Math.floor((x - x0) / C), j = Math.floor((z - z0) / C); return i < 0 || j < 0 || i >= nx || j >= nz ? -1 : j * nx + i; };
  const hash = (a, b, c) => { let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

  // ---------- density centres / districts ----------
  const STYLE = {
    downtown: { pitch: [52, 62], street: 13, drop: 0.04, warp: [3, 7] },
    mid: { pitch: [46, 58], street: 11, drop: 0.1, warp: [5, 10] },
    old: { pitch: [32, 42], street: 7.5, drop: 0.18, warp: [6, 12] },
  };
  const centres = [];
  const mk = (x, z, kind, rad, wgt) => {
    const st = STYLE[kind === 'satellite' ? 'mid' : kind];
    const c = {
      x, z, kind, style: kind === 'satellite' ? 'mid' : kind, rad, wgt,
      yaw: r() * Math.PI / 2, pitch: st.pitch[0] + r() * (st.pitch[1] - st.pitch[0]), street: st.street, drop: st.drop,
      A: st.warp[0] + r() * (st.warp[1] - st.warp[0]), f: TAU / (150 + r() * 120), p1: r() * TAU, p2: r() * TAU, salt: Math.floor(r() * 1e6),
      bias: rad * 0.45,
    };
    c.cos = Math.cos(c.yaw); c.sin = Math.sin(c.yaw);
    centres.push(c);
    return c;
  };
  mk(x0 + W * (0.38 + 0.24 * r()), z0 + D * (0.32 + 0.36 * r()), 'downtown', M * 0.3, 1);
  const place = (kind, n, rad, wgt, minD) => {
    for (let k = 0, made = 0; k < 200 && made < n; k++) {
      const x = x0 + 40 + r() * (W - 80), z = z0 + 40 + r() * (D - 80);
      if (centres.some((c) => Math.hypot(c.x - x, c.z - z) < minD)) continue;
      mk(x, z, kind, rad * (0.85 + r() * 0.3), wgt); made++;
    }
  };
  const area = (W * D) / (340 * 690);
  place('satellite', Math.max(2, Math.min(4, Math.round((2 + r() * 2) * Math.sqrt(area)))), M * 0.17, 0.6, M * 0.42);
  place('old', Math.max(1, Math.round((1 + r()) * Math.sqrt(area))), M * 0.2, 0.25, M * 0.38);

  // World <-> district street space (rotated, then warped so the grid bends).
  const toUV = (c, x, z) => {
    const dx = x - c.x, dz = z - c.z;
    const lx = dx * c.cos + dz * c.sin, lz = -dx * c.sin + dz * c.cos;
    return [lx + c.A * Math.sin(lz * c.f + c.p1), lz + c.A * Math.sin(lx * c.f + c.p2)];
  };
  const fromUV = (c, u, v) => { // invert the warp by fixed-point iteration (the warp is gentle)
    let lx = u, lz = v;
    for (let k = 0; k < 6; k++) { lx = u - c.A * Math.sin(lz * c.f + c.p1); lz = v - c.A * Math.sin(lx * c.f + c.p2); }
    return [c.x + lx * c.cos - lz * c.sin, c.z + lx * c.sin + lz * c.cos];
  };
  const line = (c, axis, k) => k * c.pitch + (hash(k, axis, c.salt) - 0.5) * c.pitch * (c.style === 'old' ? 0.45 : 0.22);
  const near = (c, axis, t) => { // nearest grid line index and distance along this axis
    const k0 = Math.round(t / c.pitch);
    let best = 1e9, bk = k0;
    for (let k = k0 - 1; k <= k0 + 1; k++) { const d = Math.abs(t - line(c, axis, k)); if (d < best) { best = d; bk = k; } }
    return [bk, best];
  };
  const interval = (c, axis, t) => { let k = Math.floor(t / c.pitch) + 1; while (line(c, axis, k) > t) k--; return k; };
  const district = (x, z) => {
    let b1 = 1e9, b2 = 1e9, c1 = null;
    for (const c of centres) { const d = Math.hypot(x - c.x, z - c.z) - c.bias; if (d < b1) { b2 = b1; b1 = d; c1 = c; } else if (d < b2) b2 = d; }
    return [c1, b2 - b1];
  };
  const density = (x, z) => { let d = 0; for (const c of centres) d = Math.max(d, c.wgt * Math.exp(-(((x - c.x) ** 2 + (z - c.z) ** 2) / (c.rad * c.rad)))); return d; };

  // ---------- rasterize streets ----------
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = x0 + (i + 0.5) * C, z = z0 + (j + 0.5) * C, k = j * nx + i;
    const [c, gap] = district(x, z);
    if (gap < 4.5) { road[k] = 2; continue; } // district border road (direction filled in below)
    const edge = Math.min(x - x0, z - z0, z1 - z);
    if ((edge > 9 && edge < 19) || x1 - x < 10) { road[k] = 2; rdir[k] = edge === x - x0 ? Math.PI / 2 : 0; continue; } // ring road
    const [u, v] = toUV(c, x, z);
    const [ku, du] = near(c, 0, u), [kv, dv] = near(c, 1, v);
    const hw = c.street / 2;
    let onU = du < hw && hash(ku, interval(c, 1, v), c.salt + 1) > c.drop;
    let onV = dv < hw && hash(kv, interval(c, 0, u), c.salt + 2) > c.drop;
    if (!onU && !onV) continue;
    road[k] = 1;
    // Tangent: along a u-line (u = const) the street runs perpendicular to grad u.
    const e = 0.5, [ua] = toUV(c, x + e, z), [ub] = toUV(c, x, z + e), [, va] = toUV(c, x + e, z), [, vb] = toUV(c, x, z + e);
    rdir[k] = onU && (!onV || du < dv) ? Math.atan2(-(ua - u), ub - u) : Math.atan2(-(va - v), vb - v);
  }
  // Border-road tangent: perpendicular to the gradient of the district gap.
  for (let j = 1; j < nz - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const k = j * nx + i;
    if (road[k] !== 2 || rdir[k]) continue;
    const x = x0 + (i + 0.5) * C, z = z0 + (j + 0.5) * C;
    const g0 = district(x, z)[1], gx = district(x + 1, z)[1] - g0, gz = district(x, z + 1)[1] - g0;
    rdir[k] = Math.atan2(gx, -gz);
  }

  // ---------- arterials ----------
  const arterials = [];
  function stamp(x, z, a, hw, val = 2) {
    for (let dz = -hw; dz <= hw; dz += C) for (let dx = -hw; dx <= hw; dx += C) {
      if (dx * dx + dz * dz > hw * hw) continue;
      const k = idx(x + dx, z + dz);
      if (k >= 0) { road[k] = Math.max(road[k], val); rdir[k] = a; }
    }
  }
  function arterial(a, b, jit, w) {
    const len = Math.hypot(b.x - a.x, b.z - a.z), px = -(b.z - a.z) / len, pz = (b.x - a.x) / len;
    const P = [a, ...[1 / 3, 2 / 3].map((t) => { const o = (r() - 0.5) * 2 * jit * len; return { x: a.x + (b.x - a.x) * t + px * o, z: a.z + (b.z - a.z) * t + pz * o }; }), b];
    const ctrl = [P[0], ...P, P[3]];
    const pts = [];
    for (let s = 1; s < ctrl.length - 2; s++) {
      const p0 = ctrl[s - 1], p1 = ctrl[s], p2 = ctrl[s + 1], p3 = ctrl[s + 2];
      const segLen = Math.hypot(p2.x - p1.x, p2.z - p1.z), steps = Math.max(2, Math.ceil(segLen / C));
      for (let q = 0; q < steps; q++) {
        const t = q / steps, t2 = t * t, t3 = t2 * t;
        const f = (A, B, Cc, Dd) => 0.5 * (2 * B + (-A + Cc) * t + (2 * A - 5 * B + 4 * Cc - Dd) * t2 + (-A + 3 * B - 3 * Cc + Dd) * t3);
        pts.push({ x: f(p0.x, p1.x, p2.x, p3.x), z: f(p0.z, p1.z, p2.z, p3.z) });
      }
    }
    pts.push({ x: b.x, z: b.z });
    for (let q = 0; q < pts.length; q++) {
      const pa = pts[Math.max(0, q - 1)], pb = pts[Math.min(pts.length - 1, q + 1)];
      pts[q].a = Math.atan2(pb.z - pa.z, pb.x - pa.x);
      if (pts[q].x > x0 && pts[q].x < x1 && pts[q].z > z0 && pts[q].z < z1) stamp(pts[q].x, pts[q].z, pts[q].a, w / 2);
    }
    arterials.push({ pts, w, straight: jit < 0.06 });
  }
  const down = centres[0];
  const clampIn = (g) => ({ x: Math.min(x1 - 4, Math.max(x0 + 4, g.x)), z: Math.min(z1 - 4, Math.max(z0 + 4, g.z)) });
  gates.forEach((g, i) => {
    const gp = clampIn(g);
    const tgt = i === 0 ? down : centres.reduce((a, c) => (Math.hypot(c.x - gp.x, c.z - gp.z) < Math.hypot(a.x - gp.x, a.z - gp.z) ? c : a));
    arterial(gp, tgt, i === 0 ? 0.03 : 0.12, i === 0 ? 14 : 12);
  });
  { // Minimum spanning tree over the centres, plus one extra loop.
    const inT = [0], out = centres.map((_, i) => i).slice(1), links = [];
    while (out.length) {
      let best = null;
      for (const a of inT) for (const b of out) { const d = Math.hypot(centres[a].x - centres[b].x, centres[a].z - centres[b].z); if (!best || d < best[2]) best = [a, b, d]; }
      links.push(best); inT.push(best[1]); out.splice(out.indexOf(best[1]), 1);
    }
    if (centres.length > 3) links.push([1, centres.length - 1]);
    for (const [a, b] of links) arterial(centres[a], centres[b], 0.14, 11.5);
  }

  // ---------- buildings ----------
  const buildings = [], lots = [];
  const fits = (cx, cz, w, d, yaw, margin, id) => {
    const c = Math.cos(yaw), s = Math.sin(yaw), hw = w / 2 + margin, hd = d / 2 + margin;
    if (reserved(cx, cz, Math.max(w, d) / 2)) return false;
    for (let a = -hw; a <= hw + 0.01; a += Math.min(1, hw)) for (let b = -hd; b <= hd + 0.01; b += Math.min(1, hd)) {
      const x = cx + a * c + b * s, z = cz - a * s + b * c, k = idx(x, z);
      if (k < 0 || road[k] || (occ[k] && occ[k] !== id)) return false;
    }
    return true;
  };
  const mark = (cx, cz, w, d, yaw, margin, id) => {
    const c = Math.cos(yaw), s = Math.sin(yaw), hw = w / 2 + margin, hd = d / 2 + margin;
    for (let a = -hw; a <= hw; a += 0.5) for (let b = -hd; b <= hd; b += 0.5) { const k = idx(cx + a * c + b * s, cz - a * s + b * c); if (k >= 0 && !occ[k]) occ[k] = id; }
  };
  // Try a footprint, shrinking it if it collides. Returns the accepted spec or null.
  function tryPlace(spec) {
    for (const [kw, kd] of [[1, 1], [0.8, 1], [1, 0.75], [0.75, 0.75], [0.6, 0.6]]) {
      const w = spec.w * kw, d = spec.d * kd;
      if (w < 6 || d < 6) break;
      if (fits(spec.cx, spec.cz, w, d, spec.yaw, 0.9, 0)) {
        const b = { ...spec, w, d, id: buildings.length + 1 };
        mark(b.cx, b.cz, w, d, b.yaw, 0.5, b.id);
        buildings.push(b);
        return b;
      }
    }
    return null;
  }
  const heightFor = (style, dens, tower) => {
    if (tower) return 40 + dens * 60 + r() * 35;
    if (style === 'old') return 6.5 + r() * 9;
    return 9 + r() * 12 + dens * 26 * r();
  };
  for (const c of centres) {
    // Blocks of this district that could hold buildings: scan the district's (u, v) range.
    const cornersUV = [[x0, z0], [x1, z0], [x0, z1], [x1, z1]].map(([x, z]) => toUV(c, x, z));
    const umin = Math.min(...cornersUV.map((p) => p[0])), umax = Math.max(...cornersUV.map((p) => p[0]));
    const vmin = Math.min(...cornersUV.map((p) => p[1])), vmax = Math.max(...cornersUV.map((p) => p[1]));
    const st = c.style, hw = c.street / 2;
    for (let ku = Math.floor(umin / c.pitch) - 1; ku <= Math.ceil(umax / c.pitch); ku++) {
      for (let kv = Math.floor(vmin / c.pitch) - 1; kv <= Math.ceil(vmax / c.pitch); kv++) {
        const ua = line(c, 0, ku) + hw + 1.2, ub = line(c, 0, ku + 1) - hw - 1.2;
        const va = line(c, 1, kv) + hw + 1.2, vb = line(c, 1, kv + 1) - hw - 1.2;
        if (ub - ua < 10 || vb - va < 10) continue;
        const [mx, mz] = fromUV(c, (ua + ub) / 2, (va + vb) / 2);
        if (mx < x0 || mx > x1 || mz < z0 || mz > z1) continue;
        const [dc] = district(mx, mz);
        if (dc !== c) continue;
        const dens = density(mx, mz);
        const blockYaw = (() => { const [ax, az] = fromUV(c, ua, (va + vb) / 2), [bx, bz] = fromUV(c, ub, (va + vb) / 2); return Math.atan2(-(bz - az), bx - ax); })();
        // Open lot / plaza.
        if (r() < (st === 'downtown' ? 0.1 : 0.06)) {
          for (const k of [0.85, 0.65, 0.45]) {
            const lw = Math.min(ub - ua, 40) * k, ld = Math.min(vb - va, 40) * k;
            if (lw > 9 && ld > 9 && fits(mx, mz, lw, ld, blockYaw, 0.5, 0)) { const id = 60000 + lots.length; mark(mx, mz, lw, ld, blockYaw, 0, id); lots.push({ x: mx, z: mz, w: lw, d: ld, yaw: blockYaw }); break; }
          }
          continue;
        }
        // Downtown core: one or two slim towers per block, the rest a low podium or plaza.
        if (st === 'downtown' && dens > 0.45) {
          const n = (ub - ua) > 40 && r() < 0.6 ? 2 : 1;
          for (let t = 0; t < n; t++) {
            const w = 13 + r() * 11, d = 13 + r() * 11;
            const u = n === 1 ? mix(ua + w / 2, ub - w / 2, 0.3 + r() * 0.4) : t === 0 ? ua + w / 2 + r() * 3 : ub - w / 2 - r() * 3;
            const v = mix(va + d / 2, vb - d / 2, 0.2 + r() * 0.6);
            const [cx, cz] = fromUV(c, u, v);
            tryPlace({ cx, cz, w, d, yaw: blockYaw + (r() < 0.15 ? (r() - 0.5) * 0.5 : 0), h: heightFor(st, dens, true), style: 'tower', district: st });
          }
          continue;
        }
        // Perimeter block: buildings along each edge, facing outward to the street.
        const edges = [
          { a: [ua, va], b: [ub, va], n: [0, -1] }, { a: [ub, vb], b: [ua, vb], n: [0, 1] },
          { a: [ua, vb], b: [ua, va], n: [-1, 0] }, { a: [ub, va], b: [ub, vb], n: [1, 0] },
        ];
        const fwR = st === 'old' ? [8, 15] : [11, 23], dpR = st === 'old' ? [9, 16] : [12, 22];
        for (const e of edges) {
          if (r() < 0.12) continue; // gap: courtyard opening
          const L = Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]);
          const tu = (e.b[0] - e.a[0]) / L, tv = (e.b[1] - e.a[1]) / L;
          let t = r() * 2;
          while (t < L - 6) {
            const fw = Math.min(L - t, fwR[0] + r() * (fwR[1] - fwR[0])), dp = Math.min((st === 'old' ? 0.5 : 0.48) * Math.min(ub - ua, vb - va), dpR[0] + r() * (dpR[1] - dpR[0]));
            const setback = st === 'old' ? 0 : r() * 2.5;
            const u0 = e.a[0] + tu * t - e.n[0] * setback, v0 = e.a[1] + tv * t - e.n[1] * setback;
            const uc = u0 + tu * fw / 2 - e.n[0] * dp / 2, vc = v0 + tv * fw / 2 - e.n[1] * dp / 2;
            const [cx, cz] = fromUV(c, uc, vc);
            const [ax, az] = fromUV(c, u0, v0), [bx, bz] = fromUV(c, u0 + tu * fw, v0 + tv * fw);
            let yaw = Math.atan2(-(bz - az), bx - ax);
            // Local -z must face the street (outward normal).
            const [ox, oz] = fromUV(c, uc + e.n[0] * 10, vc + e.n[1] * 10);
            if (-Math.sin(yaw) * (ox - cx) - Math.cos(yaw) * (oz - cz) < 0) yaw += Math.PI;
            yaw += (r() - 0.5) * (st === 'old' ? 0.12 : 0.05);
            if (r() < 0.06) yaw += (r() - 0.5) * 0.9; // the odd skewed one
            const got = r() < 0.92 ? tryPlace({ cx, cz, w: fw, d: dp, yaw, h: heightFor(st, dens, false), style: st, district: st }) : null;
            t += got ? got.w + (r() < 0.22 ? 3.6 : 1.9 + r() * 1.2) : 3;
          }
        }
      }
    }
  }
  // Fill pass: frontages along every road the grid pass left empty (arterials, district borders, seams).
  {
    const edgeCells = [];
    for (let j = 2; j < nz - 2; j += 2) for (let i = 2; i < nx - 2; i += 2) {
      const k = j * nx + i;
      if (road[k] || occ[k]) continue;
      for (const [di, dj] of [[3, 0], [-3, 0], [0, 3], [0, -3]]) { const kk = (j + dj) * nx + i + di; if (road[kk]) { edgeCells.push([i, j, di, dj]); break; } }
    }
    for (let n = edgeCells.length - 1; n > 0; n--) { const m = Math.floor(r() * (n + 1)); [edgeCells[n], edgeCells[m]] = [edgeCells[m], edgeCells[n]]; }
    for (const [i, j, di, dj] of edgeCells.slice(0, Math.round(edgeCells.length * 0.35))) {
      const k = j * nx + i;
      if (occ[k]) continue;
      const x = x0 + (i + 0.5) * C, z = z0 + (j + 0.5) * C;
      const a = rdir[(j + dj) * nx + i + di];
      // Outward normal: perpendicular to the street tangent, pointing at the street.
      let nxv = -Math.sin(a), nzv = Math.cos(a);
      if (nxv * di + nzv * dj < 0) { nxv = -nxv; nzv = -nzv; }
      const [dc] = district(x, z), dens = density(x, z);
      const tower = dc.style === 'downtown' && dens > 0.45 && r() < 0.7;
      const st = dc.style;
      const fw = tower ? 13 + r() * 10 : st === 'old' ? 8 + r() * 7 : 11 + r() * 12;
      const dp = tower ? 13 + r() * 10 : st === 'old' ? 8 + r() * 6 : 10 + r() * 9;
      const back = (tower ? 2 + r() * 4 : st === 'old' ? 0 : r() * 2) + dp / 2 - 0.5;
      const cx = x - nxv * back, cz = z - nzv * back;
      const yaw = Math.atan2(-nxv, -nzv) + (r() - 0.5) * (st === 'old' ? 0.12 : 0.05);
      tryPlace({ cx, cz, w: fw, d: dp, yaw, h: heightFor(st, dens, tower), style: tower ? 'tower' : st, district: st });
    }
  }
  function mix(a, b, t) { return a + (b - a) * t; }

  const at = (x, z) => idx(x, z);
  return {
    centres, buildings, lots, arterials, density,
    isStreet: (x, z) => { const k = at(x, z); return k >= 0 && road[k] > 0; },
    roadKind: (x, z) => { const k = at(x, z); return k >= 0 ? road[k] : 0; },
    roadDir: (x, z) => { const k = at(x, z); return k >= 0 ? rdir[k] : 0; },
    occupied: (x, z) => { const k = at(x, z); return k >= 0 && occ[k] > 0; },
    raster: { road, occ, nx, nz, x0, z0, C },
  };
}
