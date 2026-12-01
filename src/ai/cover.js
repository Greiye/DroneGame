/* Cover points for the AI. Static nodes sit beside building corners (with a "peek" spot just past
   the corner) and along long walls; trees and pushable props (crates, barrels, bins) give cover
   computed against the threat on demand. A node only counts as cover once a ray from the threat to
   the node's chest height is blocked, so every result is checked against the real geometry. */
import * as THREE from 'three';
import { raycast, groups, GROUP } from '../core/physics.js';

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
  insideBox(x, z, pad = 0.4) {
    for (const b of this.boxes) if (Math.abs(x - b.cx) < b.hx + pad && Math.abs(z - b.cz) < b.hz + pad) return true;
    return false;
  }

  addBox(b) {
    if (b.hx < 1.2 || b.hz < 1.2) return;
    const out = 0.9, inset = 1.2, past = 1.1;
    let n = 0;
    const add = (x, z, nx, nz, px, pz) => {
      if (this.insideBox(x, z) || (px !== undefined && this.insideBox(px, pz))) return;
      this.insert({ key: `b${b.cx.toFixed(0)},${b.cz.toFixed(0)}:${n++}`, x, z, nx, nz, peek: px === undefined ? null : new THREE.Vector2(px, pz) });
    };
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      // On the x-facing wall, just short of the corner; peek steps past the corner.
      add(b.cx + sx * (b.hx + out), b.cz + sz * (b.hz - inset), sx, 0, b.cx + sx * (b.hx + out), b.cz + sz * (b.hz + past));
      // On the z-facing wall.
      add(b.cx + sx * (b.hx - inset), b.cz + sz * (b.hz + out), 0, sz, b.cx + sx * (b.hx + past), b.cz + sz * (b.hz + out));
    }
    // Hide spots along long walls (no peek: used to fall back and repair).
    for (const s of [-1, 1]) {
      for (let t = -b.hz + 6; t < b.hz - 6; t += 10) add(b.cx + s * (b.hx + out), b.cz + t, s, 0);
      for (let t = -b.hx + 6; t < b.hx - 6; t += 10) add(b.cx + t, b.cz + s * (b.hz + out), 0, s);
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
     flankFrom (prefer spots at a wide angle to this direction), claimed(key), needPeek, rays. */
  find(from, threat, opts = {}) {
    const searchR = opts.searchR || 25, minD = opts.minD ?? 6, maxD = opts.maxD ?? 120;
    const world = this.world;
    const cands = [];
    const consider = (n) => {
      const c = this.resolve(n, threat);
      if (!c) return;
      const dAgent = Math.hypot(c.pos.x - from.x, c.pos.z - from.z);
      if (dAgent > searchR) return;
      const dThreat = Math.hypot(c.pos.x - threat.x, c.pos.z - threat.z);
      if (dThreat < minD || dThreat > maxD) return;
      if (opts.needPeek && !c.peek) return;
      if (opts.claimed?.(c.key)) return;
      if (world.waterLevelAt(c.pos.x, c.pos.z) > -Infinity) return;
      let score = dAgent + Math.abs(dThreat - (opts.ideal ?? dThreat)) * 0.6;
      if (opts.away) score -= dThreat * 0.8;
      if (opts.flankFrom) {
        const a = new THREE.Vector2(c.pos.x - threat.x, c.pos.z - threat.z).normalize();
        const b = new THREE.Vector2(opts.flankFrom.x - threat.x, opts.flankFrom.z - threat.z).normalize();
        score += (a.dot(b) + 0.2) * 25; // reward spots 70°+ around the target
      }
      c.score = score; c.dThreat = dThreat;
      cands.push(c);
    };
    this.near(from.x, from.z, searchR, consider);
    for (const [i, p] of this.props().entries()) {
      if (Math.abs(p.x - from.x) > searchR || Math.abs(p.z - from.z) > searchR) continue;
      consider({ key: `p${i}`, post: true, x: p.x, z: p.z, r: p.r, low: p.low });
    }
    cands.sort((a, b) => a.score - b.score);
    let rays = opts.rays ?? 4;
    for (const c of cands) {
      if (rays-- <= 0) break;
      c.pos.y = world.groundAt(c.pos.x, c.pos.z);
      if (this.covered(c.pos, c.low, threat)) return c;
    }
    return null;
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
