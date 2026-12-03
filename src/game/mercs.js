/* Rival rebel mercenaries. They fight the machines and chase the same objectives as the players —
   and turn on any player who shoots them. Killing one pays a bounty. Host-simulated. */
import * as THREE from 'three';
import { R, phys, GROUPS, GROUP, groups, own, removeBody, raycast } from '../core/physics.js';
import { buildHumanoid, buildWeapon, poseHumanoid, HMATS } from './humanoid.js';
import { sfx } from '../core/audio.js';
import { npcHackPlan } from './hacking.js';
import { navSteer } from '../ai/nav.js';

const DEG = Math.PI / 180;
const LOS = groups(0xffff, GROUP.STATIC);
export const MERC_BOUNTY = 60;
export const MERC_AMMO = 90;   // rounds carried; resupply at camp
const MAX_HIT = 0.75;          // NPC-vs-machine fights: never better than 75% accuracy
const RESPAWN_S = 20;
const vestMat = new THREE.MeshStandardMaterial({ color: '#7a2f22', roughness: 0.85 });
const fabricMat = new THREE.MeshStandardMaterial({ color: '#6b5a44', roughness: 0.9 });
const hackerVest = new THREE.MeshStandardMaterial({ color: '#2f5f4a', roughness: 0.85 });

// A hacker's kit: a rugged laptop held open in front, with a directional antenna.
function hackKit() {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.02, 0.22), new THREE.MeshStandardMaterial({ color: '#2b2f36' })); g.add(base);
  const lid = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.2, 0.015), new THREE.MeshStandardMaterial({ color: '#1b1d20' })); lid.position.set(0, 0.1, 0.11); lid.rotation.x = -0.3; g.add(lid);
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.17), new THREE.MeshBasicMaterial({ color: '#3ddc97' })); scr.position.set(0, 0.1, 0.1); scr.rotation.set(-0.3, Math.PI, 0); g.add(scr);
  const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.4, 6), new THREE.MeshStandardMaterial({ color: '#111' })); ant.position.set(0.14, 0.25, 0.1); g.add(ant);
  g.position.set(0.15, -0.15, -0.25);
  return g;
}

// Rebel kits. Names come from the weapon: Rifleman, Gunner, Marksman, Breacher, Hacker.
export const MERC_KITS = {
  rifle: { name: 'Rifleman', model: 'rifle', burst: 4, gap: 0.13, rest: 1.1, dmgE: 14, dmgP: 9, acc: 0, range: 100, ideal: 30 },
  gunner: { name: 'Gunner', model: 'lmg', burst: 10, gap: 0.09, rest: 1.8, dmgE: 9, dmgP: 6, acc: -0.08, range: 95, ideal: 30 },
  marksman: { name: 'Marksman', model: 'marksman', burst: 1, gap: 0, rest: 2.0, dmgE: 42, dmgP: 22, acc: 0.1, range: 150, ideal: 55 },
  breacher: { name: 'Breacher', model: 'shotgun', burst: 1, gap: 0, rest: 1.0, dmgE: 34, dmgP: 18, acc: 0.05, range: 50, ideal: 12, falloff: 40 },
  hacker: { name: 'Hacker', range: 100 },
};
const ROLES = Object.keys(MERC_KITS);
export function rollRole() {
  const r = Math.random();
  return r < 0.05 ? 'hacker' : r < 0.5 ? 'rifle' : r < 0.68 ? 'gunner' : r < 0.84 ? 'marksman' : 'breacher';
}
const roleCount = {};

let nextId = 1;
class Merc {
  constructor(mgr, pos, squad, id, proxy, role = 'rifle') {
    this.mgr = mgr; this.id = id ?? nextId++; this.squad = squad; this.proxy = !!proxy; this.role = MERC_KITS[role] ? role : 'rifle';
    this.kit = MERC_KITS[this.role];
    roleCount[this.role] = (roleCount[this.role] || 0) + 1;
    this.name = `${this.kit.name} ${proxy ? this.id : roleCount[this.role]}`;
    this.pos = pos.clone(); this.vel = new THREE.Vector3(); this.yaw = Math.random() * 6; this.vy = 0;
    this.hp = 80; this.alive = true; this.cd = Math.random(); this.burst = MERC_KITS[this.role]?.burst || 4; this.thinkT = Math.random() * 0.4;
    this.ammo = MERC_AMMO; this.cover = null; this.coverT = 0; this.peekT = 0; this.peek = true;
    this.target = null; this.hostile = new Set(); this.buffer = [];
    this.anim = { phase: Math.random() * 6, move: 0, aim: 0, run: false };
    this.model = buildHumanoid('soldier');
    this.model.root.traverse((o) => { if (o.isMesh && o.material === HMATS.vest) o.material = role === 'hacker' ? hackerVest : vestMat; else if (o.isMesh && o.material === HMATS.fabric) o.material = fabricMat; });
    if (this.role === 'hacker') this.model.chest.add(hackKit()); else this.model.hand.add(buildWeapon(this.kit.model));
    mgr.game.scene.add(this.model.root);
    mgr.game.thermal.add(this.model.root, 0.92);
    this.body = phys.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(pos.x, pos.y + 0.9, pos.z));
    this.collider = own(phys.world.createCollider(R.ColliderDesc.capsule(0.55, 0.3).setCollisionGroups(GROUPS.remote), this.body), 'merc', this);
  }
  get center() { return this.pos.clone().setY(this.pos.y + 0.95); }
  get eye() { return this.pos.clone().setY(this.pos.y + 1.6); }

  perceive() {
    const g = this.mgr.game, eye = this.eye;
    let best = null, bd = this.kit.range;
    for (const e of g.enemies?.list || []) {
      if (e.hackedT > 0) continue;
      const d = e.center.distanceTo(eye);
      if (d < bd && this.see(eye, e.center, d)) { bd = d; best = { kind: 'enemy', ref: e, pos: e.center }; }
    }
    for (const t of g.targets()) {
      if (t.kind === 'merc' || (!this.hostile.has(t.id) && t.side !== 'machine')) continue; // machine-side players are always fair game
      const d = t.pos.distanceTo(eye);
      if (d < Math.min(bd, 110) && this.see(eye, t.pos, d)) { bd = d; best = { kind: 'player', ref: t, pos: t.pos }; }
    }
    // A beat to react when a new machine shows up.
    if (best && best.ref !== this.target?.ref) this.cd = Math.max(this.cd, 0.6 + Math.random() * 0.5);
    this.target = best;
  }
  see(a, b, d) { const h = raycast(a, b.clone().sub(a).normalize(), d, { groups: LOS }); return !h || h.distance > d - 1; }

  update(dt) {
    if (this.proxy) return this.interpolate(dt);
    const g = this.mgr.game;
    this.firedT = Math.max(0, (this.firedT || 0) - dt);
    if ((this.thinkT -= dt) <= 0) { this.thinkT = 0.4; this.perceive(); }
    let goal = this.squad.goal, run = false, face = null;
    const t = this.target;
    this.anim.aim = 0;
    if (this.role === 'hacker') return this.hackerTick(dt, goal);
    let crouch = false;
    const sq = this.squad;
    // Hurt or out of ammo: fall back to camp (the squad decides when to go as a group).
    if (sq.state === 'resupply' || this.hp < 30) { goal = sq.camp || goal; this.cover = null; run = true; }
    else if (t) {
      const tp = t.kind === 'enemy' ? t.ref.center : t.ref.pos;
      if (t.kind === 'enemy' && !t.ref.alive) this.target = null;
      else {
        face = tp; this.anim.aim = 1;
        const d = tp.distanceTo(this.pos);
        // Fight from cover: find a spot that hides us from the target, then hide / peek in turns.
        if ((this.coverT -= dt) <= 0) {
          this.coverT = 4 + Math.random() * 2;
          const c = g.cover?.find(this.pos, tp, { ideal: this.kit.ideal, minD: Math.min(10, this.kit.ideal * 0.6), maxD: this.kit.range + 10, searchR: 20, rays: 3 });
          this.cover = c || null;
        }
        goal = this.cover ? this.cover.pos : d > this.kit.range * 0.55 ? tp : null;
        const atCover = this.cover && Math.hypot(this.cover.pos.x - this.pos.x, this.cover.pos.z - this.pos.z) < 1.2;
        if (atCover) {
          if ((this.peekT -= dt) <= 0) { this.peek = !this.peek; this.peekT = this.peek ? 1.6 + Math.random() : 1 + Math.random(); }
          crouch = !this.peek;
          if (this.peek && this.cover.peek) goal = new THREE.Vector3(this.cover.peek.x, this.pos.y, this.cover.peek.y);
        }
        this.cd -= dt;
        if (this.cd <= 0 && this.ammo > 0 && (!atCover || this.peek)) {
          const K = this.kit;
          this.burst--; this.cd = this.burst > 0 ? K.gap : K.rest + Math.random(); if (this.burst <= 0) this.burst = K.burst;
          this.ammo--; this.firedT = 1;
          // Hit chance against machines is capped at 75% and falls off with range; a miss goes wide.
          const hitP = t.kind === 'enemy' ? Math.min(MAX_HIT, 0.9 - d / 260 + K.acc) : 0.7 + K.acc;
          const fall = K.falloff ? Math.max(0.25, 1 - d / K.falloff) : 1;
          const wide = Math.random() > hitP ? 0.14 : 0.03;
          const dir = tp.clone().sub(this.eye).normalize().add(new THREE.Vector3((Math.random() - 0.5), (Math.random() - 0.5), (Math.random() - 0.5)).multiplyScalar(wide)).normalize();
          const hit = raycast(this.eye, dir, 200, { excludeBody: this.body });
          const end = hit ? hit.point : this.eye.addScaledVector(dir, 200);
          g.combat.tracer(this.eye, end);
          g.net?.fx({ t: 'shot', a: this.eye.toArray().map((v) => +v.toFixed(2)), b: end.toArray().map((v) => +v.toFixed(2)) });
          if (Math.random() < 0.3) sfx.shot(false);
          const o = hit?.owner;
          if (o?.type === 'enemy') g.enemies.damage(o.ref, K.dmgE * fall, dir, hit.point, 'merc');
          else if (o?.type === 'core') g.mission?.hitCore(o.ref, K.dmgE * fall, 'merc');
          else if (o && t.kind === 'player') g.damageOwner(o, K.dmgP * fall, `Shot by rebel ${this.name}`, { merc: true });
        }
      }
    }
    // Move (formation around the squad goal; exact spot when heading to cover).
    let vel = new THREE.Vector3();
    if (goal) {
      const off = this.cover && goal !== sq.goal ? new THREE.Vector3() : new THREE.Vector3(Math.cos(this.id * 2.1) * 3, 0, Math.sin(this.id * 2.1) * 3);
      const to = navSteer(this.mgr.game.nav, this, goal.clone().add(off), dt).clone().sub(this.pos); to.y = 0;
      if (to.length() > (this.cover ? 0.6 : 1.5)) { run = run || to.length() > 25; vel = to.normalize().multiplyScalar(run ? 5 : crouch ? 1.4 : 2.6); }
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
    this.anim.crouch = crouch;
    this.animate(dt, Math.hypot(mv.x, mv.z) / dt, run);
  }

  // Hackers don't shoot: they find a machine in sight, crouch, and run the same pen-test steps the
  // player does (recon, exploit, payload), then usually flip its IFF so it fights for them.
  hackerTick(dt, goal) {
    const g = this.mgr.game;
    let face = null, crouch = false;
    this.hkCd = (this.hkCd || 0) - dt;
    if (this.hk) {
      const e = this.hk.e, d = e.center.distanceTo(this.eye);
      if (!e.alive || e.hackedT > 0) this.hk = null;
      else {
        if (d > 70 || !this.see(this.eye, e.center, d)) { if ((this.hk.lost += dt) > 2) this.hk = null; }
        else this.hk.lost = 0;
        if (this.hk) {
          this.hk.t += dt; face = e.center; crouch = true; goal = null;
          if (Math.random() < dt * 4) g.combat.tracer(this.eye.add(new THREE.Vector3(0, -0.3, 0)), e.center, 0x3ddc97, 0.1);
          if (this.hk.t >= this.hk.need) {
            if (Math.random() < this.hk.odds) {
              const p = e.T.kind === 'flyer' || Math.random() < 0.7 ? 'iff' : 'halt';
              g.enemies.applyHack(e, p, 'merc');
              if (g.human && g.human.pos.distanceTo(this.pos) < 140) g.hud.toast(`${this.name} ${p === 'iff' ? 'turned' : 'shut down'} a ${e.T.name}`, 1600);
            } else { e.aggro = true; e.aw ||= {}; e.aw['merc' + this.id] = 1.2; }
            this.hk = null; this.hkCd = 7;
          }
        }
      }
    } else if (this.hkCd <= 0 && this.target?.kind === 'enemy' && this.target.ref.alive && !(this.target.ref.hackedT > 0)) {
      const e = this.target.ref, plan = npcHackPlan(e);
      if (plan && e.center.distanceTo(this.eye) < 60) this.hk = { e, t: 0, need: plan.time, odds: plan.odds, lost: 0 };
      else goal = e.position; // get closer
    }
    let vel = new THREE.Vector3(), run = false;
    if (goal) {
      const off = new THREE.Vector3(Math.cos(this.id * 2.1) * 4, 0, Math.sin(this.id * 2.1) * 4);
      const to = navSteer(this.mgr.game.nav, this, goal.clone().add(off), dt).clone().sub(this.pos); to.y = 0;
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
    this.anim.crouch = crouch; this.anim.aim = this.hk ? 1 : 0;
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
    const G = w.campGates?.length ? w.campGates : w.gates;
    for (let s = 0; s < n; s++) {
      const gate = G[(s + 1) % G.length];
      const base = gate.pos.clone().addScaledVector(gate.inward, 25);
      base.y = w.groundAt(base.x, base.z);
      const squad = { id: s, goal: base.clone(), retarget: 0, camp: base.clone(), state: 'hunt', respawn: [], campT: 0 };
      this.game.warfront?.addCamp(base, w);
      this.squads.push(squad);
      for (let i = 0; i < 4; i++) this.list.push(new Merc(this, base.clone().add(new THREE.Vector3(i * 1.5, 0.3, 0)), squad, undefined, false, rollRole()));
    }
  }

  // Squads go looking for machines (nearest first), sometimes chase mission objectives, else roam.
  pickGoal(sq) {
    const lead = this.list.find((m) => m.squad === sq && m.alive);
    const from = lead?.pos || sq.camp;
    let best = null, bd = 450;
    for (const e of this.game.enemies?.list || []) {
      if (!e.alive || e.hackedT > 0 || e.T.boss) continue;
      const d = e.position.distanceTo(from);
      if (d < bd) { bd = d; best = e; }
    }
    const pts = this.game.mission?.mercGoals?.() || [];
    if (best && Math.random() < 0.75) sq.goal = best.position.clone();
    else if (pts.length && Math.random() < 0.6) sq.goal = pts[Math.floor(Math.random() * pts.length)].clone();
    else sq.goal = this.game.world.randomGroundPoint();
  }

  squadTick(sq, dt) {
    const members = this.list.filter((m) => m.squad === sq && m.alive);
    const shooters = members.filter((m) => m.role !== 'hacker');
    const ammo = shooters.reduce((a, m) => a + m.ammo, 0) / Math.max(1, shooters.length);
    // Regroup at camp when ammo runs low or the squad is down to one or two.
    if (sq.state === 'hunt' && (ammo < MERC_AMMO * 0.25 || members.length < 2)) { sq.state = 'resupply'; sq.goal = sq.camp.clone(); }
    if (sq.state === 'resupply') {
      const home = members.length ? members.every((m) => m.pos.distanceTo(sq.camp) < 12) : true;
      if (home && (sq.campT += dt) > 4) {
        // Resupplied, patched up, reinforced: everyone who died comes back now.
        for (const m of members) { m.ammo = MERC_AMMO; m.hp = 80; }
        for (const role of sq.respawn.splice(0)) this.spawnAt(sq, role.role);
        sq.state = 'hunt'; sq.campT = 0; sq.retarget = 0;
      }
    }
    // Dead squadmates also trickle back on a timer (lives never run out).
    for (const r of sq.respawn) r.t -= dt;
    const due = sq.respawn.filter((r) => r.t <= 0);
    if (due.length) { sq.respawn = sq.respawn.filter((r) => r.t > 0); for (const r of due) this.spawnAt(sq, r.role); }
  }

  spawnAt(sq, role) {
    if (this.game.enemyCfg?.npc?.on === false && this.game.side !== 'machine') return;
    const p = sq.camp.clone().add(new THREE.Vector3((Math.random() - 0.5) * 6, 0.3, (Math.random() - 0.5) * 6));
    this.list.push(new Merc(this, p, sq, undefined, false, role));
  }

  update(dt) {
    if (this.isHost) {
      for (const sq of this.squads) {
        sq.retarget -= dt;
        const members = this.list.filter((m) => m.squad === sq && m.alive);
        const lead = members[0];
        if (!lead) { this.squadTick(sq, dt); continue; }
        this.squadTick(sq, dt);
        if (sq.state === 'hunt' && (sq.retarget <= 0 || lead.pos.distanceTo(sq.goal) < 6)) { sq.retarget = 15 + Math.random() * 15; this.pickGoal(sq); }
      }
      this.snapT -= dt;
      if (this.snapT <= 0 && this.game.net) {
        this.snapT = 0.12;
        this.game.net.send({ t: 'mc', m: this.list.filter((m) => m.alive).map((m) => [m.id, Math.round(m.pos.x * 10) / 10, Math.round(m.pos.y * 10) / 10, Math.round(m.pos.z * 10) / 10, Math.round(m.yaw * 100) / 100, (m.anim.aim ? 1 : 0) | (m.role === 'hacker' ? 2 : 0) | (m.anim.crouch ? 4 : 0) | (ROLES.indexOf(m.role) << 3)]) });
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
    this.game.mission?.onMercKilled?.(byId);
    this.game.loot?.mercDown(m);
    const meshes = [];
    m.model.root.traverse((o) => { if (o.isMesh) meshes.push(o); });
    this.game.combat.spawnDebris(meshes, m.center, 3, 0.9);
    m.remove();
    this.list = this.list.filter((x) => x !== m);
    if (this.isHost && m.squad?.respawn) m.squad.respawn.push({ role: m.role, t: RESPAWN_S });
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
      if (!m) { m = new Merc(this, new THREE.Vector3(x, y, z), { goal: null }, id, true, ROLES[aim >> 3] || (aim & 2 ? 'hacker' : 'rifle')); this.list.push(m); }
      m.anim.crouch = !!(aim & 4);
      m.buffer.push({ t: now, p: new THREE.Vector3(x, y, z), yaw, aim: aim & 1 });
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
