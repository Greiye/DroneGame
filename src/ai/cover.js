/* Cover points for the AI. Static nodes sit beside building corners (with a "peek" spot just past
   the corner) and along long walls; trees and pushable props (crates, barrels, bins) give cover
   computed against the threat on demand. A node only counts as cover once a ray from the threat to
   the node's chest height is blocked, so every result is checked against the real geometry. */
import * as THREE from 'three';
import { raycast, groups, GROUP } from '../core/physics.js';
import { terms, score as scoreSpot } from './tactics.js';

export const COVER_GROUPS = groups(0xffff, GROUP.STATIC | GROUP.PROP);
const CELL = 16;
const _v = new THREE.Vector3();

export class CoverMap {
  constructor(world) {
    this.world = world;
    const src = world.coverSources ? world.coverSources() : { boxes: [], posts: [], props: () => [] };
    this.props = src.props || (() => []);
    this.grid = new Map();
    this.boxes = src.boxes;
    for (const b of src.boxes) this.addBox(b);
    for (const [i, p] of src.posts.entries()) this.insert({ key: `t${i}`, post: true, x: p.x, z: p.z, r: p.r, low: !!p.low });
  }

  cellKey(x, z) { return `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`; }
  insert(n) {
    const k = this.cellKey(n.x, n.z);
    if (!this.grid.has(k)) this.grid.set(k, []);
    this.grid.get(k).push(n);
  }
  near(x, z, r, fn) {
    const c0 = Math.floor((x - r) / CELL), c1 = Math.floor((x + r) / CELL);
    const d0 = Math.floor((z - r) / CELL), d1 = Math.floor((z + r) / CELL);
    for (let i = c0; i <= c1; i++) for (let j = d0; j <= d1; j++) for (const n of this.grid.get(`${i},${j}`) || []) fn(n);
  }
  // Boxes may be oriented: c/s = cos/sin of yaw, local -> world x = cx + c*lx + s*lz, z = cz - s*lx + c*lz.
  insideBox(x, z, pad = 0.4) {
    for (const b of this.boxes) {
      const dx = x - b.cx, dz = z - b.cz, c = b.c ?? 1, s = b.s ?? 0;
      if (Math.abs(dx * c - dz * s) < b.hx + pad && Math.abs(dx * s + dz * c) < b.hz + pad) return true;
    }
    return false;
  }

  addBox(b) {
    if (b.hx < 1.2 || b.hz < 1.2) return;
    const out = 0.9, inset = 1.2, past = 1.1, c = b.c ?? 1, s = b.s ?? 0;
    let n = 0;
    // Arguments in box-local coordinates; stored in the world.
    const add = (lx, lz, lnx, lnz, lpx, lpz) => {
      const x = b.cx + lx * c + lz * s, z = b.cz - lx * s + lz * c;
      const px = lpx === undefined ? undefined : b.cx + lpx * c + lpz * s, pz = lpx === undefined ? undefined : b.cz - lpx * s + lpz * c;
      if (this.insideBox(x, z) || (px !== undefined && this.insideBox(px, pz))) return;
      this.insert({ key: `b${b.cx.toFixed(0)},${b.cz.toFixed(0)}:${n++}`, x, z, nx: lnx * c + lnz * s, nz: -lnx * s + lnz * c, peek: px === undefined ? null : new THREE.Vector2(px, pz) });
    };
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      // On the x-facing wall, just short of the corner; peek steps past the corner.
      add(sx * (b.hx + out), sz * (b.hz - inset), sx, 0, sx * (b.hx + out), sz * (b.hz + past));
      // On the z-facing wall.
      add(sx * (b.hx - inset), sz * (b.hz + out), 0, sz, sx * (b.hx + past), sz * (b.hz + out));
    }
    // Hide spots along long walls (no peek: used to fall back and repair).
    for (const k of [-1, 1]) {
      for (let t = -b.hz + 6; t < b.hz - 6; t += 10) add(k * (b.hx + out), t, k, 0);
      for (let t = -b.hx + 6; t < b.hx - 6; t += 10) add(t, k * (b.hz + out), 0, k);
    }
  }

  // Turn a node into a concrete spot against this threat, or null if it faces the wrong way.
  resolve(n, threat) {
    if (n.post) {
      const away = _v.set(n.x - threat.x, 0, n.z - threat.z);
      const d = away.length();
      if (d < 0.1) return null;
      away.divideScalar(d);
      const off = n.r + 0.7;
      const pos = new THREE.Vector3(n.x + away.x * off, 0, n.z + away.z * off);
      // Low cover: crouch to hide, stand to shoot. Tree trunks: lean out to the side.
      const peek = n.low ? new THREE.Vector2(pos.x, pos.z) : new THREE.Vector2(n.x - away.z * (n.r + 1.0) + away.x * 0.4, n.z + away.x * (n.r + 1.0) + away.z * 0.4);
      return { key: n.key, pos, peek, low: n.low, nx: away.x, nz: away.z };
    }
    // The wall must lie between the threat and the node.
    const tx = threat.x - n.x, tz = threat.z - n.z;
    if (n.nx * tx + n.nz * tz > -0.2 * Math.hypot(tx, tz)) return null;
    return { key: n.key, pos: new THREE.Vector3(n.x, 0, n.z), peek: n.peek, low: false, nx: n.nx, nz: n.nz };
  }

  /* Best cover for an agent at `from` against `threat` (eye position).
     opts: searchR, minD/maxD (distance to threat), ideal, away (prefer far from threat),
     flankFrom (prefer spots at a wide angle to this direction), claimed(key), needPeek, rays,
     profile (tactics.js: cover, advance, flank, retreat, overwatch), crowd (positions to keep clear of).
     Candidates are ranked by their cheap tactical terms; the best few are checked with rays for cover
     and, when the profile values it, for a clear sight line from the peek spot. */
  find(from, threat, opts = {}) {
    const searchR = opts.searchR || 25, minD = opts.minD ?? 6, maxD = opts.maxD ?? 120;
    const world = this.world;
    const profile = opts.profile || (opts.away ? 'retreat' : opts.flankFrom ? 'flank' : 'cover');
    const q = { from, threat, ideal: opts.ideal, flankFrom: opts.flankFrom, crowd: opts.crowd };
    const cands = [];
    const consider = (n) => {
      const c = this.resolve(n, threat);
      if (!c) return;
      if (Math.hypot(c.pos.x - from.x, c.pos.z - from.z) > searchR) return;
      const t = terms(c.pos, q);
      if (t.dThreat < minD || t.dThreat > maxD) return;
      if (opts.needPeek && !c.peek) return;
      if (opts.claimed?.(c.key)) return;
      if (world.deepAt ? world.deepAt(c.pos.x, c.pos.z) : world.waterLevelAt(c.pos.x, c.pos.z) > -Infinity) return;
      c.terms = t; c.score = scoreSpot(t, profile); c.dThreat = t.dThreat;
      cands.push(c);
    };
    this.near(from.x, from.z, searchR, consider);
    for (const [i, p] of this.props().entries()) {
      if (Math.abs(p.x - from.x) > searchR || Math.abs(p.z - from.z) > searchR) continue;
      consider({ key: `p${i}`, post: true, x: p.x, z: p.z, r: p.r, low: p.low });
    }
    cands.sort((a, b) => b.score - a.score);
    let rays = opts.rays ?? 4, peeks = rays; // cover rays and sight-line rays have separate budgets
    const wantPeek = profile !== 'retreat';
    let pick = null;
    for (const c of cands) {
      if (rays <= 0) break;
      // A spot that could not beat the pick even with a clear peek is not worth a ray.
      if (pick && c.score + (wantPeek ? 14 : 0) <= pick.score) break;
      rays--;
      c.pos.y = world.groundAt(c.pos.x, c.pos.z);
      if (!this.covered(c.pos, c.low, threat)) continue;
      if (wantPeek && c.peek && peeks > 0) {
        peeks--;
        c.terms.peek = this.peekClear(c, threat) ? 1 : 0;
        c.score = scoreSpot(c.terms, profile);
      }
      if (!pick || c.score > pick.score) pick = c;
    }
    return pick;
  }

  // Can a machine standing at the node's peek spot see the threat?
  peekClear(c, threat) {
    const from = new THREE.Vector3(c.peek.x, c.pos.y + 1.6, c.peek.y);
    const dir = threat.clone().sub(from);
    const d = dir.length();
    if (d < 0.5) return true;
    const hit = raycast(from, dir.divideScalar(d), d, { groups: COVER_GROUPS });
    return !hit || hit.distance > d - 1;
  }

  // Is a body crouched (low) or standing at `pos` hidden from `threat`?
  covered(pos, low, threat) {
    const to = new THREE.Vector3(pos.x, pos.y + (low ? 0.8 : 1.3), pos.z);
    const dir = to.clone().sub(threat);
    const d = dir.length();
    if (d < 0.5) return false;
    const hit = raycast(threat, dir.divideScalar(d), d, { groups: COVER_GROUPS });
    return !!hit && hit.distance < d - 0.5;
  }
}
