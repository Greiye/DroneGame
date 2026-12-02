/* Rival rebel mercenaries. They fight the machines and chase the same objectives as the players —
   and turn on any player who shoots them. Killing one pays a bounty. Host-simulated. */
import * as THREE from 'three';
import { R, phys, GROUPS, GROUP, groups, own, removeBody, raycast } from '../core/physics.js';
import { buildHumanoid, buildWeapon, poseHumanoid, HMATS } from './humanoid.js';
import { sfx } from '../core/audio.js';

const DEG = Math.PI / 180;
const LOS = groups(0xffff, GROUP.STATIC);
export const MERC_BOUNTY = 60;
const vestMat = new THREE.MeshStandardMaterial({ color: '#7a2f22', roughness: 0.85 });
const fabricMat = new THREE.MeshStandardMaterial({ color: '#6b5a44', roughness: 0.9 });

let nextId = 1;
class Merc {
  constructor(mgr, pos, squad, id, proxy) {
    this.mgr = mgr; this.id = id ?? nextId++; this.squad = squad; this.proxy = !!proxy;
    this.pos = pos.clone(); this.vel = new THREE.Vector3(); this.yaw = Math.random() * 6; this.vy = 0;
    this.hp = 80; this.alive = true; this.cd = Math.random(); this.burst = 4; this.thinkT = Math.random() * 0.4;
    this.target = null; this.hostile = new Set(); this.buffer = [];
    this.anim = { phase: Math.random() * 6, move: 0, aim: 0, run: false };
    this.model = buildHumanoid('soldier');
    this.model.root.traverse((o) => { if (o.isMesh && o.material === HMATS.vest) o.material = vestMat; else if (o.isMesh && o.material === HMATS.fabric) o.material = fabricMat; });
    this.model.hand.add(buildWeapon('rifle'));
    mgr.game.scene.add(this.model.root);
    mgr.game.thermal.add(this.model.root, 0.92);
    this.body = phys.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(pos.x, pos.y + 0.9, pos.z));
    this.collider = own(phys.world.createCollider(R.ColliderDesc.capsule(0.55, 0.3).setCollisionGroups(GROUPS.remote), this.body), 'merc', this);
  }
  get center() { return this.pos.clone().setY(this.pos.y + 0.95); }
  get eye() { return this.pos.clone().setY(this.pos.y + 1.6); }

  perceive() {
    const g = this.mgr.game, eye = this.eye;
    let best = null, bd = 140;
    for (const e of g.enemies?.list || []) {
      const d = e.center.distanceTo(eye);
      if (d < bd && this.see(eye, e.center, d)) { bd = d; best = { kind: 'enemy', ref: e, pos: e.center }; }
    }
    for (const t of g.targets()) {
      if (t.kind === 'merc' || !this.hostile.has(t.id)) continue;
      const d = t.pos.distanceTo(eye);
      if (d < Math.min(bd, 110) && this.see(eye, t.pos, d)) { bd = d; best = { kind: 'player', ref: t, pos: t.pos }; }
    }
    this.target = best;
  }
  see(a, b, d) { const h = raycast(a, b.clone().sub(a).normalize(), d, { groups: LOS }); return !h || h.distance > d - 1; }

  update(dt) {
    if (this.proxy) return this.interpolate(dt);
    const g = this.mgr.game;
    if ((this.thinkT -= dt) <= 0) { this.thinkT = 0.4; this.perceive(); }
    let goal = this.squad.goal, run = false, face = null;
    const t = this.target;
    this.anim.aim = 0;
    if (t) {
      const tp = t.kind === 'enemy' ? t.ref.center : t.ref.pos;
      if (t.kind === 'enemy' && !t.ref.alive) this.target = null;
      else {
        face = tp; this.anim.aim = 1;
        const d = tp.distanceTo(this.pos);
        goal = d > 55 ? tp : null;
        this.cd -= dt;
        if (this.cd <= 0) {
          this.burst--; this.cd = this.burst > 0 ? 0.13 : 1.1 + Math.random(); if (this.burst <= 0) this.burst = 4;
          const dir = tp.clone().sub(this.eye).normalize().add(new THREE.Vector3((Math.random() - 0.5), (Math.random() - 0.5), (Math.random() - 0.5)).multiplyScalar(0.06)).normalize();
          const hit = raycast(this.eye, dir, 200, { excludeBody: this.body });
          const end = hit ? hit.point : this.eye.addScaledVector(dir, 200);
          g.combat.tracer(this.eye, end);
          g.net?.fx({ t: 'shot', a: this.eye.toArray().map((v) => +v.toFixed(2)), b: end.toArray().map((v) => +v.toFixed(2)) });
          if (Math.random() < 0.3) sfx.shot(false);
          const o = hit?.owner;
          if (o?.type === 'enemy') g.enemies.damage(o.ref, 14, dir, hit.point, 'merc');
          else if (o?.type === 'core') g.mission?.hitCore(o.ref, 14, 'merc');
          else if (o && t.kind === 'player') g.damageOwner(o, 9, 'Mercenary fire');
        }
      }
    }
    // Move (formation around the squad goal).
    let vel = new THREE.Vector3();
    if (goal) {
      const off = new THREE.Vector3(Math.cos(this.id * 2.1) * 3, 0, Math.sin(this.id * 2.1) * 3);
      const to = goal.clone().add(off).sub(this.pos); to.y = 0;
      if (to.length() > 1.5) { run = to.length() > 25; vel = to.normalize().multiplyScalar(run ? 5 : 2.6); }
    }
    const look = face || (vel.lengthSq() > 0.1 ? this.pos.clone().add(vel) : null);
    if (look) {
      const want = Math.atan2(-(look.x - this.pos.x), -(look.z - this.pos.z));
      const dy = ((want - this.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      this.yaw += Math.sign(dy) * Math.min(Math.abs(dy), 4 * dt);
    }
    const ctl = this.mgr.ctl;
    this.vy = Math.max(-20, this.vy - 9.8 * dt);
    ctl.computeColliderMovement(this.collider, { x: vel.x * dt, y: this.vy * dt, z: vel.z * dt });
    const mv = ctl.computedMovement();
    if (ctl.computedGrounded()) this.vy = 0;
    const tr = this.body.translation();
    const next = { x: tr.x + mv.x, y: tr.y + mv.y, z: tr.z + mv.z };
    this.body.setNextKinematicTranslation(next);
    this.pos.set(next.x, next.y - 0.9, next.z);
    this.vel.set(mv.x / dt, 0, mv.z / dt);
    this.animate(dt, Math.hypot(mv.x, mv.z) / dt, run);
  }

  interpolate(dt) {
    const rt = performance.now() - 120, buf = this.buffer;
    while (buf.length > 2 && buf[1].t <= rt) buf.shift();
    if (!buf.length) return;
    let p = buf[0].p, yaw = buf[0].yaw;
    if (buf.length > 1 && rt > buf[0].t) { const a = buf[0], b = buf[1], k = Math.min(1, (rt - a.t) / Math.max(1, b.t - a.t)); p = a.p.clone().lerp(b.p, k); yaw = b.yaw; }
    const prev = this.pos.clone();
    this.pos.copy(p); this.yaw = yaw; this.anim.aim = buf[buf.length - 1].aim;
    this.body.setNextKinematicTranslation({ x: p.x, y: p.y + 0.9, z: p.z });
    this.animate(dt, prev.distanceTo(p) / Math.max(dt, 1e-3), false);
  }

  animate(dt, sp, run) {
    const a = this.anim;
    a.move = Math.min(1, sp / 2); a.run = run || sp > 4;
    a.phase += dt * Math.min(sp, 6) * (a.run ? 2.2 : 3.2);
    const m = this.model;
    m.root.position.copy(this.pos);
    m.root.rotation.set(0, this.yaw, 0);
    poseHumanoid(m, a);
  }

  remove() {
    this.mgr.game.thermal.remove(this.model.root);
    this.mgr.game.scene.remove(this.model.root);
    removeBody(this.body);
  }
}

export class Mercs {
  constructor(game, isHost) {
    this.game = game; this.isHost = isHost; this.list = []; this.squads = []; this.snapT = 0;
    this.ctl = phys.world.createCharacterController(0.05);
    this.ctl.enableAutostep(0.45, 0.25, false);
    this.ctl.enableSnapToGround(0.6);
  }

  spawnSquads(n) {
    const w = this.game.world;
    for (let s = 0; s < n; s++) {
      const gate = w.gates[(s + 1) % w.gates.length];
      const base = gate.pos.clone().addScaledVector(gate.inward, 25);
      base.y = w.groundAt(base.x, base.z);
      const squad = { id: s, goal: base.clone(), retarget: 0 };
      this.squads.push(squad);
      for (let i = 0; i < 3; i++) this.list.push(new Merc(this, base.clone().add(new THREE.Vector3(i * 1.5, 0.3, 0)), squad));
    }
  }

  // Squads head for mission objectives, otherwise roam.
  pickGoal(sq) {
    const pts = this.game.mission?.mercGoals?.() || [];
    if (pts.length && Math.random() < 0.8) sq.goal = pts[Math.floor(Math.random() * pts.length)].clone();
    else sq.goal = this.game.world.randomGroundPoint();
  }

  update(dt) {
    if (this.isHost) {
      for (const sq of this.squads) {
        sq.retarget -= dt;
        const members = this.list.filter((m) => m.squad === sq && m.alive);
        const lead = members[0];
        if (!lead) continue;
        if (sq.retarget <= 0 || lead.pos.distanceTo(sq.goal) < 6) { sq.retarget = 40 + Math.random() * 30; this.pickGoal(sq); }
      }
      this.snapT -= dt;
      if (this.snapT <= 0 && this.game.net) {
        this.snapT = 0.12;
        this.game.net.send({ t: 'mc', m: this.list.filter((m) => m.alive).map((m) => [m.id, Math.round(m.pos.x * 10) / 10, Math.round(m.pos.y * 10) / 10, Math.round(m.pos.z * 10) / 10, Math.round(m.yaw * 100) / 100, m.anim.aim ? 1 : 0]) });
      }
    }
    for (const m of this.list) if (m.alive) m.update(dt);
  }

  // Host only.
  damage(m, d, byId) {
    if (!m.alive) return;
    m.hp -= d;
    if (byId && byId !== 'merc' && byId !== 'machine') m.hostile.add(byId), this.list.filter((o) => o.squad === m.squad).forEach((o) => o.hostile.add(byId));
    if (m.hp <= 0) this.kill(m, byId);
  }
  kill(m, byId) {
    m.alive = false;
    this.game.loot?.mercDown(m);
    const meshes = [];
    m.model.root.traverse((o) => { if (o.isMesh) meshes.push(o); });
    this.game.combat.spawnDebris(meshes, m.center, 3, 0.9);
    m.remove();
    this.list = this.list.filter((x) => x !== m);
    if (this.isHost) {
      this.game.net?.send({ t: 'mkill', id: m.id, by: byId });
      if (byId && byId !== 'merc' && byId !== 'machine') this.game.payBounty(byId, MERC_BOUNTY);
    }
  }

  meleeFrom(human, eye, fwd) {
    for (const m of this.list) {
      const to = m.center.sub(eye);
      if (to.length() < 2.6 && fwd.angleTo(to.setY(0).normalize()) < 0.8) this.game.hitMerc(m, 70);
    }
  }

  applySnapshot(arr) {
    const seen = new Set(), now = performance.now();
    for (const [id, x, y, z, yaw, aim] of arr) {
      seen.add(id);
      let m = this.list.find((q) => q.id === id);
      if (!m) { m = new Merc(this, new THREE.Vector3(x, y, z), { goal: null }, id, true); this.list.push(m); }
      m.buffer.push({ t: now, p: new THREE.Vector3(x, y, z), yaw, aim });
      if (m.buffer.length > 10) m.buffer.shift();
    }
    for (const m of [...this.list]) if (!seen.has(m.id)) { m.remove(); this.list = this.list.filter((q) => q !== m); }
  }
  remoteKill(id) { const m = this.list.find((q) => q.id === id); if (m) this.kill(m, null); }

  clear() {
    for (const m of this.list) m.remove();
    this.list = [];
    phys.world.removeCharacterController(this.ctl);
  }
}
