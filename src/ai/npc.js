/* Freed rescue survivors. They head back to the operator base, and when a machine can see them
   they break for cover (same cover map and behavior-tree pieces as the machines) and crouch until
   the threat has been gone for a few seconds. The host simulates; other peers interpolate. */
import * as THREE from 'three';
import { R, phys, GROUPS, own, removeBody, raycast } from '../core/physics.js';
import { poseHumanoid } from '../game/humanoid.js';
import { FEEL, freshFeel, feelTick, feelPose, feelRoll } from '../game/bodyFeel.js';
import { sel, seq, cond, act, RUNNING, SUCCESS } from './bt.js';
import { COVER_GROUPS } from './cover.js';
import { navSteer } from './nav.js';
import { rand } from './rng.js';

const DEG = Math.PI / 180;
const TREE = sel('root', [
  seq('Hide', [cond((n) => n.threat || n.calmT < 3), act('Taking cover', (n) => n.hide())]),
  act('Extracting', (n) => n.extract()),
]);

export class Survivor {
  constructor(game, model, pos, sim) {
    this.game = game;
    this.model = model;
    this.sim = sim;
    this.pos = pos.clone();
    this.yaw = model.root.rotation.y;
    this.anim = { phase: 0, move: 0, aim: 0, run: false, crouch: true };
    this.crouch = true;
    this.extracted = false;
    this.threat = null; this.calmT = 99; this.lookT = 0; this.cover = null; this.stuck = 0; this.detour = null;
    this.vy = 0;
    this.target = null; // network interpolation target
    if (sim) {
      this.body = phys.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(pos.x, pos.y + 0.95, pos.z));
      this.collider = own(phys.world.createCollider(R.ColliderDesc.capsule(0.62, 0.3).setCollisionGroups(GROUPS.remote), this.body), 'npc', this);
      this.ctl = phys.world.createCharacterController(0.05);
      this.ctl.enableAutostep(0.45, 0.25, false);
      this.ctl.enableSnapToGround(0.6);
      this.ctl.setMaxSlopeClimbAngle(50 * DEG);
    }
  }

  get chest() { return this.pos.clone().setY(this.pos.y + (this.crouch ? 0.8 : 1.3)); }

  // Nearest machine within 45 m with a clear line to us.
  perceive() {
    let best = null, bestD = 45;
    for (const e of this.game.enemies?.list || []) {
      if (!e.alive) continue;
      const d = e.position.distanceTo(this.pos);
      if (d >= bestD) continue;
      const from = e.eye, to = this.chest, dir = to.clone().sub(from), len = dir.length();
      const hit = raycast(from, dir.divideScalar(len), len, { groups: COVER_GROUPS });
      if (hit && hit.distance < len - 0.5) continue;
      best = e; bestD = d;
    }
    this.threat = best;
    if (best) this.calmT = 0;
  }

  hide() {
    const cover = this.game.cover;
    const eye = this.threat ? this.threat.eye : this.lastThreat;
    if (this.threat) this.lastThreat = this.threat.eye;
    if (!eye) return SUCCESS;
    if (cover && (!this.cover || (this.threat && this.recheck && !cover.covered(this.cover.pos, true, eye)))) {
      this.cover = cover.find(this.pos, eye, { away: true, searchR: 30, minD: 6, maxD: 500, rays: 4 }) || { pos: this.pos.clone().add(this.pos.clone().sub(eye).setY(0).setLength(12)), open: true };
    }
    this.recheck = false;
    if (!this.cover) return SUCCESS;
    const d = Math.hypot(this.cover.pos.x - this.pos.x, this.cover.pos.z - this.pos.z);
    if (d > 0.8) { this.move(this.cover.pos, 5.5, false); return RUNNING; }
    this.move(null, 0, true, eye);
    return RUNNING;
  }

  extract() {
    this.cover = null;
    const home = this.game.world.home;
    const d = Math.hypot(home.x - this.pos.x, home.z - this.pos.z);
    if (d < 5) {
      this.extracted = true;
      this.game.announce?.('Smallfolk reached the base');
      return SUCCESS;
    }
    const near = (this.game.enemies?.list || []).some((e) => e.alive && e.position.distanceToSquared(this.pos) < 70 * 70);
    this.move(this.detour || home, near ? 5 : 2.6, false);
    return RUNNING;
  }

  move(goal, speed, crouch, face) {
    const dt = this.dt;
    this.crouch = crouch;
    const vel = new THREE.Vector3();
    if (goal) goal = navSteer(this.game.nav, this, goal, dt);
    if (goal) {
      const dir = goal.clone().sub(this.pos); dir.y = 0;
      if (dir.lengthSq() > 0.25) vel.copy(dir.normalize().multiplyScalar(speed));
      if (this.detour && Math.hypot(this.detour.x - this.pos.x, this.detour.z - this.pos.z) < 2) this.detour = null;
    }
    const look = face || (vel.lengthSq() > 0.01 ? this.pos.clone().add(vel) : null);
    if (look) {
      const want = Math.atan2(-(look.x - this.pos.x), -(look.z - this.pos.z));
      const dy = ((want - this.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      this.yaw += Math.sign(dy) * Math.min(Math.abs(dy), 5 * dt);
    }
    this.vy = Math.max(-20, this.vy - 9.81 * dt);
    const desired = { x: vel.x * dt, y: this.vy * dt, z: vel.z * dt };
    this.ctl.computeColliderMovement(this.collider, desired, R.QueryFilterFlags.EXCLUDE_SENSORS);
    const mv = this.ctl.computedMovement();
    if (this.ctl.computedGrounded()) this.vy = 0;
    const t = this.body.translation();
    const next = { x: t.x + mv.x, y: t.y + mv.y, z: t.z + mv.z };
    this.body.setNextKinematicTranslation(next);
    this.pos.set(next.x, next.y - 0.95, next.z);
    const want = Math.hypot(desired.x, desired.z), got = Math.hypot(mv.x, mv.z);
    // Blocked by a building: step sideways and try again.
    if (want > 0.001 && got < want * 0.3) {
      if ((this.stuck += dt) > 1) {
        this.stuck = 0;
        const side = new THREE.Vector3(-vel.z, 0, vel.x).setLength(10 * (rand() < 0.5 ? -1 : 1));
        this.detour = this.pos.clone().add(side).addScaledVector(vel.clone().normalize(), -3);
        this.cover = this.cover?.open ? null : this.cover;
      }
    } else this.stuck = 0;
    this.speed = got / Math.max(dt, 1e-3);
  }

  update(dt) {
    if (this.extracted) { this.model.root.visible = false; return; }
    if (this.sim) {
      this.dt = dt;
      this.calmT += dt;
      if ((this.lookT -= dt) <= 0) { this.lookT = 0.4; this.perceive(); this.recheck = true; }
      TREE.tick(this);
    } else if (this.target) {
      const k = 1 - Math.exp(-8 * dt);
      const before = this.pos.clone();
      this.pos.lerp(this.target.p, k);
      this.yaw += (((this.target.yaw - this.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * k;
      this.crouch = this.target.crouch;
      this.speed = before.distanceTo(this.pos) / Math.max(dt, 1e-3);
    }
    const a = this.anim;
    a.move = Math.min(1, (this.speed || 0) / 1.5);
    a.run = (this.speed || 0) > 3.5;
    a.crouch = this.crouch && a.move < 0.3;
    a.phase += dt * Math.min(this.speed || 0, 7) * (a.run ? 2.2 : 3.2);
    { // Cosmetic lean and bank from how far it moved this frame (bodyFeel.js; deterministic, no randomness).
      const F = this.feel ||= freshFeel(false), idt = dt > 0 ? 1 / dt : 0;
      if (!F.init) { F.px = this.pos.x; F.pz = this.pos.z; }
      feelTick(F, dt, (this.pos.x - F.px) * idt, (this.pos.z - F.pz) * idt, this.yaw, null, a.crouch ? FEEL.CROUCH_K : 1);
      F.px = this.pos.x; F.pz = this.pos.z;
      feelPose(F, a);
      this.model.root.rotation.z = feelRoll(F);
    }
    this.model.root.position.copy(this.pos);
    this.model.root.rotation.y = this.yaw;
    poseHumanoid(this.model, a);
  }

  state() {
    const r = (v) => Math.round(v * 10) / 10;
    return [r(this.pos.x), r(this.pos.y), r(this.pos.z), Math.round(this.yaw * 100) / 100, this.crouch ? 1 : 0, this.extracted ? 1 : 0];
  }
  applyState(s) {
    this.target = { p: new THREE.Vector3(s[0], s[1], s[2]), yaw: s[3], crouch: !!s[4] };
    this.extracted = !!s[5];
  }

  dispose() { if (this.sim) { removeBody(this.body); phys.world.removeCharacterController(this.ctl); } }
}
