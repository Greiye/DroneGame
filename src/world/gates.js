/* Gates on top of the arena:
   - Perimeter: a fenced compound around the insertion point with sliding gates. They open for
     operators, drones, mercenaries and survivors; machines have to bash or shoot them down. Broken
     base gates repair themselves after a while.
   - City: chain-link gates across alley mouths and around empty lots. Same rules, but they stay
     broken, and players can shoot them open too.
   - Race: a numbered drone course with a lap timer and a best time per map.
   Layout is seeded from the map seed so every peer builds the same gates; the host owns gate health. */
import * as THREE from 'three';
import { R, phys, GROUPS, GROUP, groups, own, disown } from '../core/physics.js';
import { rng } from './arena.js';

const UP = new THREE.Vector3(0, 1, 0);
const store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } },
};

function chainTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.strokeStyle = '#c9ced4'; g.lineWidth = 3;
  g.beginPath();
  for (let i = -64; i <= 128; i += 16) { g.moveTo(i, 0); g.lineTo(i + 64, 64); g.moveTo(i, 64); g.lineTo(i + 64, 0); }
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Gates {
  constructor(game, world) {
    this.game = game;
    this.world = world;
    this.root = new THREE.Group();
    world.root.add(this.root);
    this.colliders = [];
    this.gates = [];
    this.fenceSegs = []; // for the nav grid
    this.chain = chainTexture();
    this.mats = {
      post: new THREE.MeshStandardMaterial({ color: '#4a4f55', metalness: 0.7, roughness: 0.45 }),
      base: new THREE.MeshStandardMaterial({ color: '#3c4a30', metalness: 0.5, roughness: 0.6 }),
      city: new THREE.MeshStandardMaterial({ color: '#6b5a4a', metalness: 0.5, roughness: 0.75 }),
      stripe: new THREE.MeshStandardMaterial({ color: '#e0b020', roughness: 0.6 }),
    };
    const seed = (world.seed ?? 1) | 0;
    this.r = rng(seed * 31 + 7);
    // No fences, camp gates or drone race course any more (no human camps in the Burgh). The
    // insertion frame is kept because the workbench and spawns are placed from it.
    this.buildPerimeter();
    this.race = { update() {}, markers: () => [], dispose() {}, hide() { const el = document.getElementById('race-hud'); if (el) el.hidden = true; } };
    this.race.hide();
  }

  // ---------- helpers ----------
  addCollider(desc, type = 'static', ref = null) {
    const c = own(phys.world.createCollider(desc.setCollisionGroups(type === 'fence' ? groups(GROUP.FENCE, 0xffff) : GROUPS.static)), type, ref);
    this.colliders.push(c);
    return c;
  }
  ground(x, z) { return this.world.groundAt(x, z); }
  insideBuilding(x, z, pad = 0.5) {
    for (const b of this.world.buildings || []) {
      if (x < b.ax - pad || x > b.bx + pad || z < b.az - pad || z > b.bz + pad) continue;
      if (b.c === undefined) return true;
      const dx = x - b.cx, dz = z - b.cz;
      if (Math.abs(dx * b.c - dz * b.s) < b.hx + pad && Math.abs(dx * b.s + dz * b.c) < b.hz + pad) return true;
    }
    return false;
  }

  // Chain-link fence run from a to b (ground points), with posts every ~3 m.
  fence(a, b, h = 2.4) {
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (len < 0.3) return;
    this.fenceSegs.push({ a: a.clone(), b: b.clone() });
    const mid = new THREE.Vector3((a.x + b.x) / 2, 0, (a.z + b.z) / 2);
    const yaw = Math.atan2(b.z - a.z, b.x - a.x);
    const gy = Math.min(this.ground(a.x, a.z), this.ground(b.x, b.z), this.ground(mid.x, mid.z));
    const mat = new THREE.MeshStandardMaterial({ map: this.chain.clone(), transparent: true, alphaTest: 0.4, side: THREE.DoubleSide, metalness: 0.6, roughness: 0.5 });
    mat.map.repeat.set(len / 1.2, h / 1.2); mat.map.needsUpdate = true;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(len, h), mat);
    mesh.position.set(mid.x, gy + h / 2, mid.z);
    mesh.rotation.y = -yaw;
    mesh.userData.noHeat = true;
    this.root.add(mesh);
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, len, 6), this.mats.post);
    rail.rotation.set(0, -yaw, Math.PI / 2); rail.position.set(mid.x, gy + h, mid.z);
    this.root.add(rail);
    const n = Math.max(1, Math.round(len / 3));
    for (let i = 0; i <= n; i++) {
      const x = a.x + (b.x - a.x) * (i / n), z = a.z + (b.z - a.z) * (i / n);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, h + 0.1, 8), this.mats.post);
      post.position.set(x, this.ground(x, z) + h / 2, z);
      post.castShadow = true;
      this.root.add(post);
    }
    const q = new THREE.Quaternion().setFromAxisAngle(UP, -yaw);
    this.addCollider(R.ColliderDesc.cuboid(len / 2, h / 2, 0.06).setTranslation(mid.x, gy + h / 2, mid.z).setRotation(q), 'fence');
  }

  addGate(a, b, kind) {
    const g = new Gate(this, a, b, kind, this.gates.length);
    this.gates.push(g);
    return g;
  }

  // A fence line from a to b with a gate of width w at its middle.
  fenceWithGate(a, b, w, kind) {
    const dir = new THREE.Vector3(b.x - a.x, 0, b.z - a.z);
    const len = dir.length(); dir.divideScalar(len);
    const m = new THREE.Vector3((a.x + b.x) / 2, 0, (a.z + b.z) / 2);
    const g0 = m.clone().addScaledVector(dir, -w / 2), g1 = m.clone().addScaledVector(dir, w / 2);
    this.fence(a, g0); this.fence(g1, b);
    return this.addGate(g0, g1, kind);
  }

  // ---------- base perimeter ----------
  buildPerimeter() {
    const w = this.world, ins = w.insertion, hv = w.humvee?.pos;
    if (!ins || !hv) return;
    const inward = ins.inward.clone().setY(0).normalize();
    const side = new THREE.Vector3(inward.z, 0, -inward.x);
    const c = hv.clone().addScaledVector(inward, 4).setY(0);
    const half = 13;
    const corner = (u, v) => c.clone().addScaledVector(side, u * half).addScaledVector(inward, v * half);
    const A = corner(-1, -1), B = corner(1, -1), C = corner(1, 1), D = corner(-1, 1);
    this.base = { center: c, half, inward, side };
  }

  // ---------- city gates ----------
  buildCity() {
    const r = this.r, B = this.world.buildings || [], bounds = this.world.bounds || 330;
    let made = 0;
    const near = (x, z) => this.base && Math.hypot(x - this.base.center.x, z - this.base.center.z) < 30;
    // Alley mouths: two neighbouring buildings with the same orientation separated by a ~3.5 m gap.
    // Worked out in the first building's frame (x along its frontage), so rotated blocks work too.
    const frameOf = (p) => ({ c: p.c ?? 1, s: p.s ?? 0, cx: p.cx ?? (p.ax + p.bx) / 2, cz: p.cz ?? (p.az + p.bz) / 2 });
    for (let i = 0; i < B.length && made < 22; i++) {
      const p = B[i], F = frameOf(p);
      const toL = (x, z) => { const dx = x - F.cx, dz = z - F.cz; return [dx * F.c - dz * F.s, dx * F.s + dz * F.c]; };
      const toW = (lx, lz) => new THREE.Vector3(F.cx + lx * F.c + lz * F.s, 0, F.cz - lx * F.s + lz * F.c);
      const P = { ax: -(p.hx ?? (p.bx - p.ax) / 2), bx: p.hx ?? (p.bx - p.ax) / 2, az: -(p.hz ?? (p.bz - p.az) / 2), bz: p.hz ?? (p.bz - p.az) / 2 };
      for (let j = 0; j < B.length && made < 22; j++) {
        if (i === j) continue;
        const q = B[j], G = frameOf(q);
        if (Math.abs(G.cx - F.cx) > 45 || Math.abs(G.cz - F.cz) > 45) continue;
        if (Math.abs(G.c * F.s - G.s * F.c) > 0.03 && Math.abs(G.c * F.c + G.s * F.s) > 0.03) continue; // not parallel
        // q's corners in p's frame -> AABB there.
        const qhx = q.hx ?? (q.bx - q.ax) / 2, qhz = q.hz ?? (q.bz - q.az) / 2;
        const cs = [[-qhx, -qhz], [qhx, -qhz], [qhx, qhz], [-qhx, qhz]].map(([a, b]) => toL(G.cx + a * G.c + b * G.s, G.cz - a * G.s + b * G.c));
        const Q = { ax: Math.min(...cs.map((v) => v[0])), bx: Math.max(...cs.map((v) => v[0])), az: Math.min(...cs.map((v) => v[1])), bz: Math.max(...cs.map((v) => v[1])) };
        // Gap along local x (alley runs along local z).
        const gx = Q.ax - P.bx;
        if (gx > 2.5 && gx < 5) {
          const z0 = Math.max(P.az, Q.az), z1 = Math.min(P.bz, Q.bz);
          if (z1 - z0 < 6 || r() > 0.3) continue;
          const zEnd = r() < 0.5 ? z0 : z1;
          const a = toW(P.bx, zEnd), b = toW(Q.ax, zEnd);
          if (near((a.x + b.x) / 2, (a.z + b.z) / 2) || Math.max(Math.abs(a.x), Math.abs(a.z)) > bounds - 5) continue;
          this.addGate(a, b, 'city');
          made++;
        }
        // Gap along local z (alley runs along local x).
        const gz = Q.az - P.bz;
        if (gz > 2.5 && gz < 5) {
          const x0 = Math.max(P.ax, Q.ax), x1 = Math.min(P.bx, Q.bx);
          if (x1 - x0 < 6 || r() > 0.3) continue;
          const xEnd = r() < 0.5 ? x0 : x1;
          const a = toW(xEnd, P.bz), b = toW(xEnd, Q.az);
          if (near((a.x + b.x) / 2, (a.z + b.z) / 2) || Math.max(Math.abs(a.x), Math.abs(a.z)) > bounds - 5) continue;
          this.addGate(a, b, 'city');
          made++;
        }
      }
    }
    // Empty lots: fenced yards with a gate on one side.
    for (const lot of (this.world.lots || []).slice(0, 10)) {
      if (near(lot.x, lot.z) || lot.w < 8 || lot.d < 8) continue;
      const hx = lot.w / 2 - 0.6, hz = lot.d / 2 - 0.6;
      const c = Math.cos(lot.yaw || 0), s = Math.sin(lot.yaw || 0);
      const P = [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]].map(([x, z]) => new THREE.Vector3(lot.x + x * c + z * s, 0, lot.z - x * s + z * c));
      const gateSide = Math.floor(r() * 4);
      for (let k = 0; k < 4; k++) {
        const a = P[k], b = P[(k + 1) % 4];
        if (k === gateSide) this.fenceWithGate(a, b, 4.5, 'city'); else this.fence(a, b, 2.2);
      }
    }
  }

  // ---------- per frame ----------
  friendlies() {
    const g = this.game, out = [];
    // Base gates only open for the resistance.
    if (g.human?.alive && g.side !== 'machine') out.push(g.human.pos);
    if (g.bot?.alive && g.side !== 'machine') out.push(g.bot.pos);
    for (const h of g.net?.humans?.values() || []) if (h.alive && h.side !== 'machine') out.push(h.position);
    for (const r of g.net?.remotes?.values() || []) if (r.alive) out.push(r.position);
    for (const m of g.mercs?.list || []) if (m.alive) out.push(m.pos);
    for (const s of g.mission?.survivors || []) if (s.npc && !s.npc.extracted) out.push(s.npc.pos);
    return out;
  }

  update(dt) {
    const f = this.friendlies();
    for (const gate of this.gates) gate.update(dt, f);
    this.race.update(dt);
  }

  // Nearest closed, unbroken gate within r of pos (machines bash these when blocked).
  closedNear(pos, r = 3) {
    let best = null, bd = r;
    for (const g of this.gates) {
      if (g.broken || g.open > 0.5) continue;
      const d = Math.hypot(pos.x - g.center.x, pos.z - g.center.z);
      if (d < bd) { bd = d; best = g; }
    }
    return best;
  }

  damage(gate, d, byPlayer) {
    if (!gate || gate.broken) return;
    if (byPlayer && gate.kind === 'base') return; // your own perimeter
    const net = this.game.net;
    if (net && !net.isHost) { net.send({ t: 'hitg', i: gate.i, d, p: byPlayer ? 1 : 0 }); return; }
    gate.hp -= d;
    if (gate.hp <= 0) { this.setBroken(gate, true); net?.send({ t: 'gst', i: gate.i, b: 1 }); }
  }
  blast(pos, r, dmg) {
    for (const g of this.gates) { const d = g.center.distanceTo(pos); if (d < r + 1.5) this.damage(g, dmg * (1 - d / (r + 1.5)) * 1.5, false); }
  }
  setBroken(gate, b) {
    if (gate.broken === b) return;
    gate.setBroken(b);
    if (b && gate.kind === 'base') this.game.hud.toast('⚠ BASE GATE BREACHED', 1800);
  }
  onMsg(m, isHost) {
    const gate = this.gates[m.i];
    if (!gate) return;
    if (m.t === 'hitg' && isHost) this.damage(gate, m.d, !!m.p);
    if (m.t === 'gst' && !isHost) this.setBroken(gate, !!m.b);
  }
  // Late joiners: which gates are down.
  state() { return this.gates.map((g) => (g.broken ? 1 : 0)); }
  applyState(s) { s?.forEach((b, i) => { if (this.gates[i]) this.setBroken(this.gates[i], !!b); }); }

  markers() { return this.race.markers(); }

  dispose() {
    for (const c of this.colliders) { disown(c); if (phys.world.getCollider(c.handle)) phys.world.removeCollider(c, false); }
    for (const g of this.gates) g.dispose();
    this.race.dispose();
    this.root.parent?.remove(this.root);
    this.race.hide();
  }
}

// A sliding gate between posts at a and b (ground points).
class Gate {
  constructor(sys, a, b, kind, i) {
    this.sys = sys; this.kind = kind; this.i = i;
    this.maxHp = kind === 'base' ? 500 : 220;
    this.hp = this.maxHp;
    this.open = 0; this.broken = false; this.repairT = 0;
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    this.width = len;
    this.dir = new THREE.Vector3(b.x - a.x, 0, b.z - a.z).divideScalar(len);
    this.center = new THREE.Vector3((a.x + b.x) / 2, 0, (a.z + b.z) / 2);
    this.center.y = Math.min(sys.ground(a.x, a.z), sys.ground(b.x, b.z), sys.ground(this.center.x, this.center.z));
    const h = kind === 'base' ? 2.6 : 2.3;
    this.h = h;
    const yaw = Math.atan2(b.z - a.z, b.x - a.x);
    this.q = new THREE.Quaternion().setFromAxisAngle(UP, -yaw);
    // Heavy posts.
    for (const p of [a, b]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.3, h + 0.4, 0.3), sys.mats.post);
      post.position.set(p.x, this.center.y + (h + 0.4) / 2, p.z);
      post.castShadow = true;
      sys.root.add(post);
      sys.addCollider(R.ColliderDesc.cuboid(0.15, (h + 0.4) / 2, 0.15).setTranslation(p.x, this.center.y + (h + 0.4) / 2, p.z), 'wall');
    }
    // Panel: frame + chain-link (base gates get hazard stripes).
    const panel = new THREE.Group();
    const frame = kind === 'base' ? sys.mats.base : sys.mats.city;
    const w = len - 0.35;
    const bar = (bw, bh, x, y) => { const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 0.08), frame); m.position.set(x, y, 0); m.castShadow = true; panel.add(m); return m; };
    bar(w, 0.1, 0, h - 0.05); bar(w, 0.1, 0, 0.2); bar(0.1, h - 0.2, -w / 2, h / 2 + 0.05); bar(0.1, h - 0.2, w / 2, h / 2 + 0.05);
    const diag = bar(Math.hypot(w, h - 0.3), 0.07, 0, h / 2 + 0.05); diag.rotation.z = Math.atan2(h - 0.3, w);
    const mat = new THREE.MeshStandardMaterial({ map: sys.chain.clone(), transparent: true, alphaTest: 0.4, side: THREE.DoubleSide, metalness: 0.6, roughness: 0.5 });
    mat.map.repeat.set(w / 1.2, h / 1.2); mat.map.needsUpdate = true;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h - 0.3), mat); mesh.position.y = h / 2 + 0.05; mesh.userData.noHeat = true;
    panel.add(mesh);
    if (kind === 'base') for (let k = -2; k <= 2; k++) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.1, 0.09), sys.mats.stripe); s.position.set(k * w / 5, 0.2, 0); panel.add(s); }
    panel.quaternion.copy(this.q);
    sys.root.add(panel);
    this.panel = panel;
    this.body = phys.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(this.center.x, this.center.y + h / 2, this.center.z).setRotation(this.q));
    this.collider = own(phys.world.createCollider(R.ColliderDesc.cuboid(w / 2, h / 2, 0.06).setCollisionGroups(GROUPS.static), this.body), 'gate', this);
    this.place();
  }

  place() {
    const off = this.dir.clone().multiplyScalar(-this.open * (this.width - 0.3));
    this.panel.position.set(this.center.x + off.x, this.center.y, this.center.z + off.z);
    if (this.body) this.body.setNextKinematicTranslation({ x: this.center.x + off.x, y: this.center.y + this.h / 2, z: this.center.z + off.z });
  }

  update(dt, friendlies) {
    if (this.broken) {
      if (this.kind === 'base' && (!this.sys.game.net || this.sys.game.net.isHost) && (this.repairT -= dt) <= 0) {
        this.hp = this.maxHp;
        this.sys.setBroken(this, false);
        this.sys.game.net?.send({ t: 'gst', i: this.i, b: 0 });
        this.sys.game.hud.toast('Base gate repaired', 1400);
      }
      return;
    }
    const want = friendlies.some((p) => Math.hypot(p.x - this.center.x, p.z - this.center.z) < 6.5 && Math.abs(p.y - this.center.y) < 4) ? 1 : 0;
    if (want === this.open) return;
    this.open = THREE.MathUtils.clamp(this.open + Math.sign(want - this.open) * dt * 0.9, 0, 1);
    this.place();
  }

  setBroken(b) {
    this.broken = b;
    if (b) {
      this.repairT = 45;
      this.sys.game.combat?.sparks?.(this.center.clone().setY(this.center.y + 1.2), UP.clone(), 14);
      // Knocked flat.
      this.panel.rotation.set(0, 0, 0);
      this.panel.quaternion.copy(this.q).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2 + 0.08));
      this.panel.position.copy(this.center).setY(this.center.y + 0.05);
      if (this.body) { disown(this.collider); phys.world.removeRigidBody(this.body); this.body = null; }
    } else {
      this.open = 0;
      this.panel.quaternion.copy(this.q);
      this.body = phys.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(this.center.x, this.center.y + this.h / 2, this.center.z).setRotation(this.q));
      this.collider = own(phys.world.createCollider(R.ColliderDesc.cuboid((this.width - 0.35) / 2, this.h / 2, 0.06).setCollisionGroups(GROUPS.static), this.body), 'gate', this);
      this.place();
    }
  }

  dispose() { if (this.body) { disown(this.collider); phys.world.removeRigidBody(this.body); this.body = null; } }
}

// ---------- drone race ----------
class RaceCourse {
  constructor(sys, r) {
    this.sys = sys;
    this.gates = [];
    this.next = 0; this.running = false; this.t = 0;
    const world = sys.world, base = sys.base;
    const bounds = (world.bounds || 330) - 25;
    const key = `skydrone.race.${world.seed}.${world.size}`;
    this.key = key;
    this.best = +store.get(key) || 0;
    const startDir = base ? base.inward.clone() : new THREE.Vector3(1, 0, 0);
    let pos = base ? base.center.clone().addScaledVector(base.inward, base.half + 14) : new THREE.Vector3(0, 0, 0);
    let heading = Math.atan2(startDir.z, startDir.x);
    const clearOfTrees = (p) => !(world.trees || []).some((t) => Math.abs(t.x - p.x) < 4.5 && Math.abs(t.z - p.z) < 4.5);
    const ok = (p) => Math.abs(p.x) < bounds && Math.abs(p.z) < bounds && !sys.insideBuilding(p.x, p.z, 4) && !(world.deepAt ? world.deepAt(p.x, p.z) : world.waterLevelAt(p.x, p.z) > -Infinity) && clearOfTrees(p);
    for (let k = 0; k < 8 && !ok(pos); k++) pos.addScaledVector(startDir, 3).addScaledVector(new THREE.Vector3(startDir.z, 0, -startDir.x), k % 2 ? 4 : -4);
    const pts = [pos.clone()];
    const N = 10;
    for (let i = 1; i < N; i++) {
      // Curve around and bend back toward the start over the second half.
      let placed = null;
      for (let tries = 0; tries < 24 && !placed; tries++) {
        const turn = (i < N / 2 ? 0.45 : 0.75) * (r() < 0.8 ? 1 : -1) + (r() - 0.5) * 0.6 + (tries > 8 ? (r() - 0.5) * 2 : 0);
        const h = heading + turn;
        const d = 34 + r() * 22;
        const p = pos.clone().add(new THREE.Vector3(Math.cos(h) * d, 0, Math.sin(h) * d));
        if (ok(p)) { placed = p; heading = h; }
      }
      if (!placed) break;
      pos = placed;
      pts.push(pos.clone());
    }
    const mkMat = (c, e) => new THREE.MeshStandardMaterial({ color: c, emissive: e, emissiveIntensity: 0.9, metalness: 0.2, roughness: 0.5 });
    this.matIdle = mkMat('#e8e8e8', '#303030');
    this.matNext = mkMat('#3ddc97', '#1fbf74');
    this.matStart = mkMat('#ffd166', '#c99a1a');
    pts.forEach((p, i) => {
      const nextP = pts[(i + 1) % pts.length], prevP = pts[(i - 1 + pts.length) % pts.length];
      const fwd = nextP.clone().sub(prevP).setY(0).normalize();
      const ground = world.groundAt(p.x, p.z);
      const alt = i === 0 ? 3.5 : 3 + r() * 7;
      const W = 2.4, H = 1.8; // half sizes of the opening
      const grp = new THREE.Group();
      grp.position.set(p.x, ground + alt, p.z);
      grp.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), fwd);
      const mat = i === 0 ? this.matStart : this.matIdle;
      const bars = [[2 * W + 0.5, 0.25, 0, H + 0.12], [2 * W + 0.5, 0.25, 0, -H - 0.12], [0.25, 2 * H, -W - 0.12, 0], [0.25, 2 * H, W + 0.12, 0]];
      const meshes = [];
      for (const [bw, bh, x, y] of bars) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 0.25), mat);
        m.position.set(x, y, 0); m.castShadow = true; m.userData.noHeat = true;
        grp.add(m); meshes.push(m);
        const wp = new THREE.Vector3(x, y, 0).applyQuaternion(grp.quaternion).add(grp.position);
        sys.addCollider(R.ColliderDesc.cuboid(bw / 2, bh / 2, 0.12).setTranslation(wp.x, wp.y, wp.z).setRotation(grp.quaternion), 'wall');
      }
      // Leg down to the ground so gates don't float.
      const legH = grp.position.y - H - ground;
      if (legH > 0.3) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.2, legH, 0.2), sys.mats.post);
        leg.position.set(0, -H - legH / 2, 0); grp.add(leg);
      }
      // Number board.
      const c = document.createElement('canvas'); c.width = 128; c.height = 64;
      const g2 = c.getContext('2d'); g2.fillStyle = '#111'; g2.fillRect(0, 0, 128, 64);
      g2.fillStyle = i === 0 ? '#ffd166' : '#fff'; g2.font = 'bold 44px sans-serif'; g2.textAlign = 'center'; g2.textBaseline = 'middle';
      g2.fillText(i === 0 ? 'START' : String(i), 64, 34);
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
      const board = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.8), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }));
      board.position.set(0, H + 0.75, 0); board.rotation.y = Math.PI; board.userData.noHeat = true; // readable on approach
      grp.add(board);
      sys.root.add(grp);
      this.gates.push({ grp, meshes, pos: grp.position.clone(), q: grp.quaternion.clone(), qi: grp.quaternion.clone().invert(), W, H, side: null });
    });
    this.el = document.getElementById('race-hud');
    this.paint();
  }

  paint() {
    this.gates.forEach((g, i) => {
      const m = !this.running ? (i === 0 ? this.matStart : this.matIdle) : i === this.next ? this.matNext : i === 0 ? this.matStart : this.matIdle;
      for (const mesh of g.meshes) mesh.material = m;
    });
  }

  update(dt) {
    const game = this.sys.game, bot = game.bot;
    if (!bot?.alive) {
      if (this.running) { this.running = false; this.next = 0; this.paint(); }
      this.hud(false);
      return;
    }
    if (this.running) this.t += dt;
    const p = bot.pos;
    // Watch the gate we need next (and the start gate, which also restarts a lap).
    for (const i of this.running ? new Set([this.next, 0]) : [0]) {
      const g = this.gates[i];
      const local = p.clone().sub(g.pos).applyQuaternion(g.qi);
      const prev = g.side;
      g.side = local.z;
      if (prev === null || Math.abs(local.z) > 6) continue;
      if (prev < 0 && local.z >= 0 && Math.abs(local.x) < g.W && Math.abs(local.y) < g.H) this.pass(i);
    }
    const near = p.distanceTo(this.gates[0].pos) < 80;
    this.hud(this.running || (near && game.controlMode === 'drone'));
  }

  pass(i) {
    const game = this.sys.game, n = this.gates.length;
    if (i === 0) {
      if (this.running && this.next === 0) {
        const t = this.t;
        const pb = !this.best || t < this.best;
        if (pb) { this.best = t; store.set(this.key, t.toFixed(2)); }
        game.hud.toast(`LAP ${t.toFixed(2)} s${pb ? ' — NEW BEST' : ` (best ${this.best.toFixed(2)} s)`}`, 2600);
      } else if (this.running) game.hud.toast('Lap restarted', 900);
      this.running = true; this.t = 0; this.next = 1 % n;
    } else if (this.running && i === this.next) {
      this.next = (this.next + 1) % n;
      if (this.next !== 0) game.hud.toast(`GATE ${i}/${n - 1}`, 500);
      else game.hud.toast('Back through START to finish', 900);
    }
    this.paint();
  }

  hud(show) {
    const el = this.el || (this.el = document.getElementById('race-hud'));
    if (!el) return;
    if (el.hidden === !show && !show) return;
    el.hidden = !show;
    if (!show) return;
    const n = this.gates.length - 1;
    const txt = this.running
      ? `RACE ${this.next === 0 ? 'FINISH' : `${this.next}/${n}`} · ${this.t.toFixed(1)} s${this.best ? ` · best ${this.best.toFixed(2)} s` : ''}`
      : `RACE — fly through START${this.best ? ` · best ${this.best.toFixed(2)} s` : ''}`;
    if (el.textContent !== txt) el.textContent = txt;
  }

  markers() {
    const game = this.sys.game;
    if (!(game.controlMode === 'drone' && game.bot?.alive)) return [];
    const g = this.gates[this.running ? this.next : 0];
    if (!g) return [];
    return [{ pos: g.pos.clone().setY(g.pos.y + g.H + 1.4), label: this.running ? (this.next === 0 ? 'FINISH' : `GATE ${this.next}`) : 'RACE START', color: '#3ddc97' }];
  }

  hide() { if (this.el) this.el.hidden = true; }
  dispose() {}
}
