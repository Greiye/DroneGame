/* Humanoid endoskeleton robot enemies. Host simulates them; other peers show interpolated proxies. */
import * as THREE from 'three';
import { R, phys, GROUPS, own, removeBody, v3 } from '../core/physics.js';

const chrome = new THREE.MeshStandardMaterial({ color: '#9aa1aa', metalness: 1, roughness: 0.28 });
const dark = new THREE.MeshStandardMaterial({ color: '#2a2d33', metalness: 0.8, roughness: 0.45 });
const eyeMat = new THREE.MeshStandardMaterial({ color: '#ff1a1a', emissive: '#ff0000', emissiveIntensity: 4 });

function part(geo, material, x, y, z, parent, heat = 0.85) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.userData.heat = heat;
  parent.add(m);
  return m;
}
const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const Cy = (r, h) => new THREE.CylinderGeometry(r, r, h, 8);

function buildTerminator() {
  const root = new THREE.Group();
  const limbs = [];
  const L = (m) => { limbs.push(m); return m; };
  const pelvis = new THREE.Group(); pelvis.position.y = 0.98; root.add(pelvis);
  L(part(B(0.36, 0.12, 0.2), chrome, 0, 0, 0, pelvis));
  L(part(Cy(0.035, 0.34), dark, 0, 0.2, 0, pelvis));
  const chest = new THREE.Group(); chest.position.y = 0.48; pelvis.add(chest);
  L(part(B(0.46, 0.36, 0.24), chrome, 0, 0, 0, chest));
  for (let i = 0; i < 3; i++) L(part(B(0.48, 0.03, 0.26), dark, 0, -0.12 + i * 0.1, 0, chest));
  L(part(B(0.2, 0.12, 0.05), dark, 0, 0.05, -0.13, chest, 0.95));
  const head = new THREE.Group(); head.position.y = 0.34; chest.add(head);
  L(part(Cy(0.03, 0.1), dark, 0, -0.06, 0, head));
  L(part(B(0.2, 0.22, 0.22), chrome, 0, 0.08, 0, head, 0.9));
  L(part(B(0.16, 0.06, 0.12), chrome, 0, -0.04, -0.05, head));
  part(B(0.04, 0.025, 0.02), eyeMat, 0.05, 0.1, -0.115, head, 1);
  part(B(0.04, 0.025, 0.02), eyeMat, -0.05, 0.1, -0.115, head, 1);
  const arms = [], legs = [];
  for (const side of [1, -1]) {
    const sh = new THREE.Group(); sh.position.set(side * 0.3, 0.12, 0); chest.add(sh);
    L(part(new THREE.SphereGeometry(0.06, 8, 6), dark, 0, 0, 0, sh));
    L(part(Cy(0.04, 0.3), chrome, 0, -0.17, 0, sh));
    const el = new THREE.Group(); el.position.y = -0.33; sh.add(el);
    L(part(Cy(0.035, 0.28), chrome, 0, -0.15, 0, el));
    L(part(B(0.08, 0.1, 0.05), dark, 0, -0.33, 0, el, 0.7));
    arms.push({ sh, el, side });
    const hip = new THREE.Group(); hip.position.set(side * 0.12, -0.04, 0); pelvis.add(hip);
    L(part(Cy(0.05, 0.42), chrome, 0, -0.22, 0, hip));
    const kn = new THREE.Group(); kn.position.y = -0.44; hip.add(kn);
    L(part(new THREE.SphereGeometry(0.055, 8, 6), dark, 0, 0, 0, kn));
    L(part(Cy(0.045, 0.42), chrome, 0, -0.22, 0, kn));
    L(part(B(0.11, 0.06, 0.22), dark, 0, -0.46, -0.04, kn, 0.6));
    legs.push({ hip, kn, side });
  }
  return { root, pelvis, chest, head, arms, legs, limbs };
}

let nextId = 1;

class Terminator {
  constructor(mgr, pos, id, proxy) {
    this.mgr = mgr;
    this.id = id ?? nextId++;
    this.proxy = proxy;
    this.hp = 100;
    this.alive = true;
    this.model = buildTerminator();
    this.position = pos.clone();
    this.yaw = Math.random() * Math.PI * 2;
    this.speed = 1.2 + Math.random() * 0.6;
    this.phase = Math.random() * 10;
    this.walking = 0;
    this.vy = 0;
    this.idle = Math.random() * 2;
    this.stuck = 0;
    this.target = null;
    this.buffer = [];
    mgr.game.scene.add(this.model.root);
    mgr.game.thermal.add(this.model.root, 0.85);
    this.body = phys.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(pos.x, pos.y + 0.95, pos.z));
    this.collider = own(phys.world.createCollider(R.ColliderDesc.capsule(0.62, 0.3).setCollisionGroups(GROUPS.enemy)
      .setActiveEvents(R.ActiveEvents.COLLISION_EVENTS), this.body), 'enemy', this);
    this.sync();
  }

  think(dt) {
    const world = this.mgr.game.world;
    if (!this.target || this.position.distanceTo(this.target) < 2) {
      if ((this.idle -= dt) > 0) { this.walking = 0; return null; }
      const a = Math.random() * Math.PI * 2, d = 15 + Math.random() * 40;
      const p = this.position.clone().add(new THREE.Vector3(Math.cos(a) * d, 0, Math.sin(a) * d));
      if (world.bounds && (Math.abs(p.x) > world.bounds || Math.abs(p.z) > world.bounds)) p.multiplyScalar(0.5);
      if (world.waterLevelAt(p.x, p.z) > -Infinity) return null;
      this.target = p;
      this.idle = 1 + Math.random() * 3;
    }
    const dir = this.target.clone().sub(this.position); dir.y = 0;
    if (dir.lengthSq() < 0.01) return null;
    dir.normalize();
    // Turn smoothly toward the target. Model faces -Z.
    const want = Math.atan2(-dir.x, -dir.z);
    let dy = ((want - this.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    this.yaw += Math.sign(dy) * Math.min(Math.abs(dy), 2.5 * dt);
    this.walking = Math.abs(dy) < 1 ? 1 : 0.3;
    return new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)).multiplyScalar(this.speed * this.walking);
  }

  update(dt) {
    if (this.proxy) return this.interpolate();
    const ctl = this.mgr.controller;
    const vel = this.think(dt) || new THREE.Vector3();
    this.vy = Math.max(-20, this.vy - 9.81 * dt);
    const desired = { x: vel.x * dt, y: this.vy * dt, z: vel.z * dt };
    ctl.computeColliderMovement(this.collider, desired, R.QueryFilterFlags.EXCLUDE_SENSORS);
    const mv = ctl.computedMovement();
    if (ctl.computedGrounded()) this.vy = 0;
    const t = this.body.translation();
    const next = { x: t.x + mv.x, y: t.y + mv.y, z: t.z + mv.z };
    this.body.setNextKinematicTranslation(next);
    this.position.set(next.x, next.y - 0.95, next.z);
    const want = Math.hypot(desired.x, desired.z), got = Math.hypot(mv.x, mv.z);
    if (want > 0.001 && got < want * 0.3) { if ((this.stuck += dt) > 1.2) { this.target = null; this.idle = 0; this.stuck = 0; } }
    else this.stuck = 0;
    if (this.position.y < -50) this.mgr.respawn(this);
    this.animate(dt, got / Math.max(dt, 1e-3));
  }

  interpolate() {
    const renderT = performance.now() - 120;
    const buf = this.buffer;
    while (buf.length > 2 && buf[1].t <= renderT) buf.shift();
    if (!buf.length) return;
    let s = buf[0];
    if (buf.length > 1 && renderT > buf[0].t) {
      const a = buf[0], b = buf[1], k = Math.min(1, (renderT - a.t) / (b.t - a.t));
      s = { p: a.p.clone().lerp(b.p, k), yaw: a.yaw + (((b.yaw - a.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * k, w: b.w };
    }
    const prev = this.position.clone();
    this.position.copy(s.p);
    this.yaw = s.yaw;
    this.body.setNextKinematicTranslation({ x: s.p.x, y: s.p.y + 0.95, z: s.p.z });
    this.animate(1 / 60, prev.distanceTo(s.p) * 60);
  }

  animate(dt, speed) {
    const m = this.model;
    this.phase += dt * Math.min(speed, 3) * 3.4;
    const k = Math.min(1, speed / 1.2);
    const sw = Math.sin(this.phase) * 0.55 * k;
    m.legs.forEach((l) => {
      l.hip.rotation.x = sw * l.side;
      l.kn.rotation.x = Math.max(0, -Math.sin(this.phase + (l.side > 0 ? 0 : Math.PI)) * 0.9 * k);
    });
    m.arms.forEach((a) => { a.sh.rotation.x = -sw * a.side * 0.8; a.el.rotation.x = -0.35; });
    m.pelvis.position.y = 0.98 + Math.abs(Math.cos(this.phase)) * 0.03 * k;
    m.head.rotation.y = Math.sin(this.phase * 0.21) * 0.4;
    this.sync();
  }

  sync() {
    this.model.root.position.copy(this.position);
    this.model.root.rotation.y = this.yaw;
  }

  remove() {
    this.mgr.game.thermal.remove(this.model.root);
    this.mgr.game.scene.remove(this.model.root);
    removeBody(this.body);
  }
}

export class Enemies {
  constructor(game, isHost) {
    this.game = game;
    this.isHost = isHost;
    this.list = [];
    this.target = 0;
    this.respawnT = 0;
    this.controller = phys.world.createCharacterController(0.05);
    this.controller.enableAutostep(0.45, 0.25, false);
    this.controller.enableSnapToGround(0.6);
    this.controller.setMaxSlopeClimbAngle(50 * Math.PI / 180);
    this.controller.setApplyImpulsesToDynamicBodies(true);
  }

  populate(count) {
    this.target = count;
    for (let i = 0; i < count; i++) this.spawnRandom();
  }

  spawnRandom() {
    const p = this.game.world.randomGroundPoint();
    if (!p) return null;
    // Keep away from players.
    const bot = this.game.bot;
    if (bot && bot.pos.distanceTo(p) < 40) p.add(new THREE.Vector3(60, 0, 0));
    const e = new Terminator(this, p.add(new THREE.Vector3(0, 0.2, 0)));
    this.list.push(e);
    return e;
  }

  respawn(e) { this.kill(e, null, null, true); }

  update(dt) {
    for (const e of this.list) e.update(dt);
    if (this.isHost && this.list.length < this.target) {
      this.respawnT -= dt;
      if (this.respawnT <= 0) { this.spawnRandom(); this.respawnT = 6; }
    }
  }

  // Host only. Returns true if the enemy died.
  damage(e, amount, impulse, point, by) {
    if (!e.alive) return false;
    e.hp -= amount;
    if (e.hp <= 0) { this.kill(e, impulse, point); this.game.onEnemyKilled(e, by); return true; }
    if (impulse) { e.vy = Math.max(e.vy, Math.min(4, impulse.y * 0.3)); }
    return false;
  }

  kill(e, impulse, point, silent) {
    if (!e.alive) return;
    e.alive = false;
    const idx = this.list.indexOf(e);
    if (idx >= 0) this.list.splice(idx, 1);
    removeBody(e.body);
    if (!silent) {
      const center = point || e.position.clone().add(new THREE.Vector3(0, 1, 0));
      const strength = impulse ? Math.min(14, 3 + impulse.length()) : 5;
      this.game.combat.spawnDebris(e.model.limbs, center, strength, 0.85);
    }
    e.model.limbs.length = 0;
    this.game.thermal.remove(e.model.root);
    this.game.scene.remove(e.model.root);
    if (this.isHost) this.game.net?.send({ t: 'ekill', id: e.id, p: (point || e.position).toArray(), s: impulse ? impulse.length() : 5 });
  }

  byId(id) { return this.list.find((e) => e.id === id); }

  // ---------- networking ----------
  snapshot() {
    return this.list.map((e) => [e.id, +e.position.x.toFixed(2), +e.position.y.toFixed(2), +e.position.z.toFixed(2), +e.yaw.toFixed(2)]);
  }
  applySnapshot(arr) {
    const seen = new Set();
    const now = performance.now();
    for (const [id, x, y, z, yaw] of arr) {
      seen.add(id);
      let e = this.byId(id);
      if (!e) { e = new Terminator(this, new THREE.Vector3(x, y, z), id, true); this.list.push(e); }
      e.buffer.push({ t: now, p: new THREE.Vector3(x, y, z), yaw });
      if (e.buffer.length > 10) e.buffer.shift();
    }
    for (const e of [...this.list]) if (!seen.has(e.id)) this.kill(e, null, null, true);
  }
  remoteKill(id, p, s) {
    const e = this.byId(id);
    if (e) this.kill(e, new THREE.Vector3(0, s, 0), new THREE.Vector3(...p));
  }

  clear() {
    for (const e of this.list) e.remove();
    this.list = [];
    phys.world.removeCharacterController(this.controller);
  }
}
