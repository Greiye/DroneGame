/* Physics for the extra locomotion types. One controller covers everything that moves over a
   surface: a ride-height spring holds the body off the ground (legs, treads, wheels, a hover skirt
   or a ball all "ride" at some height), traction drives it along the surface, and it turns about
   the surface normal. Wall crawlers (spider, centipede) adopt the surface they walk into as their
   floor and switch gravity off while they are stuck to it. */
import * as THREE from 'three';
import { raycast, v3, GROUP, groups } from '../core/physics.js';
import { G } from './parts.js';

const UP = new THREE.Vector3(0, 1, 0), FWD = new THREE.Vector3(0, 0, -1), RIGHT = new THREE.Vector3(1, 0, 0);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const SOLID = groups(0xffff, GROUP.STATIC | GROUP.PROP);

export class Rider {
  constructor(bot, yaw) {
    this.bot = bot;
    this.level = 0;
    this.normal = UP.clone();
    this.grounded = false;
    this.jumpCd = 0; this.stingCd = 0; this.sting = 0; this.hopT = 0; this.compress = 0;
    this.speed = 0; this.signed = 0; this.turn = 0;
    this.wallT = 0;
  }

  get L() { return this.bot.P.loco; }
  get ride() { return this.bot.mesh.ride ?? this.L.ride ?? 0.3; }

  update(inp, dt) {
    const bot = this.bot, b = bot.body, q = bot.q, L = this.L;
    const pos = bot.pos, v = bot.preVel, m = bot.mass;
    const up = UP.clone().applyQuaternion(q), fwd = FWD.clone().applyQuaternion(q);
    const eff = bot.powered ? bot.motorEff : 0;
    const legsOk = eff > 0.5;
    this.jumpCd -= dt; this.stingCd -= dt; this.sting = Math.max(0, this.sting - dt * 3);

    // ---- find the surface ----
    const wall = !!L.wall && legsOk && bot.powered;
    if (!wall && this.normal.y < 0.99) this.normal.lerp(UP, Math.min(1, 6 * dt)).normalize();
    const down = this.normal.clone().negate();
    const reach = this.ride * 2.2 + 0.5;
    // Rays that start inside a shape report distance 0 and no usable normal: ignore those.
    const cast = (dir, len) => { const h = raycast(pos, dir, len, { excludeBody: b, groups: SOLID }); return h && h.distance > 0.01 && h.normal.lengthSq() > 0.5 ? h : null; };
    let hit = cast(down, reach);
    if (!hit && wall && this.normal.y < 0.9) hit = cast(UP.clone().negate(), reach); // dropped off a wall
    // Hovercraft and snakes treat water as a floor.
    let dist = hit ? hit.distance : Infinity, n = hit ? hit.normal : null;
    const wl = bot.game.world.waterLevelAt(pos.x, pos.z);
    if ((L.hover || L.swim) && wl > -Infinity && pos.y - wl < dist) { dist = Math.max(0, pos.y - wl); n = UP.clone(); }
    this.grounded = dist < this.ride * 1.5 + 0.12;

    // Wall crawling: walking into a wall makes it the floor.
    if (wall && inp.throttle > 0.2) {
      const ahead = cast(fwd, this.ride + 0.45);
      if (ahead && ahead.normal.dot(this.normal) < 0.75) { this.normal.copy(ahead.normal); this.wallT = 0.3; }
    }
    if (wall && n && this.grounded) this.normal.lerp(n, Math.min(1, 8 * dt)).normalize();
    const onWall = wall && this.normal.y < 0.8 && (this.grounded || this.wallT > 0);
    this.wallT -= dt;
    b.setGravityScale(onWall ? 0 : 1, true);
    if (onWall) b.applyImpulse(this.normal.clone().multiplyScalar(-m * G * 0.5 * dt), true); // grip
    const nrm = this.grounded ? this.normal : UP;

    // ---- ride-height spring along the surface normal ----
    if (this.grounded && bot.powered || (this.grounded && L.rigid)) {
      const x = this.ride - dist;
      const vn = v.dot(nrm);
      const k = L.stiff || 70, c = 2 * Math.sqrt(k) * 0.9;
      const f = m * (G * Math.max(0, nrm.y) * (onWall ? 0 : 1) + k * x - c * vn);
      if (x > -0.15) b.applyImpulse(nrm.clone().multiplyScalar(Math.max(0, f) * dt), true);
      this.compress = Math.max(0, x);
    } else this.compress = 0;

    // ---- drive along the surface ----
    const fT = fwd.clone().addScaledVector(nrm, -fwd.dot(nrm)).normalize();
    const rT = fT.clone().cross(nrm).normalize();
    const vT = v.clone().addScaledVector(nrm, -v.dot(nrm));
    const top = (L.speed || 6) * bot.stats.speedK * (inp.boost ? 1.35 : 1) * (0.35 + 0.65 * eff) * (onWall ? L.wallSpeed ?? 0.6 : 1);
    let thr = bot.powered ? clamp(inp.throttle, -1, 1) : 0;
    // Hopper moves in bounds; a ball/snake can't reverse quickly.
    const want = fT.clone().multiplyScalar(thr * top * (thr < 0 ? (L.reverse ?? 0.5) : 1));
    if (this.grounded && bot.powered) {
      const fwdV = vT.dot(fT), latV = vT.dot(rT);
      const accel = (L.accel || 10) * (inp.boost ? 1.3 : 1);
      const dF = clamp(want.dot(fT) - fwdV, -accel * dt, accel * dt);
      const grip = L.grip ?? 1;
      const dL = clamp(-latV, -accel * grip * dt * 1.5, accel * grip * dt * 1.5);
      b.applyImpulse(fT.clone().multiplyScalar(dF * m).addScaledVector(rT, dL * m), true);
    }
    this.signed = vT.dot(fT);
    this.speed = vT.length();

    // ---- turning + keeping upright relative to the surface ----
    const turnRate = (L.turn || 2.4) * bot.stats.handling * (L.speedTurn ? clamp(this.speed / 3, 0.2, 1) * (this.signed < -0.3 ? -1 : 1) : 1);
    this.turn = bot.powered ? inp.steer : 0;
    const yawW = -this.turn * turnRate * (this.grounded || L.airTurn ? 1 : 0.2);
    const align = up.clone().cross(nrm).multiplyScalar(this.grounded ? 12 : 4);
    const w = v3(b.angvel());
    const desired = nrm.clone().multiplyScalar(yawW).add(align);
    b.setAngvel(w.lerp(desired, Math.min(1, (this.grounded ? 10 : 2) * dt)), true);

    // ---- specials ----
    if (L.jump && inp.action && this.grounded && this.jumpCd <= 0 && bot.powered) {
      b.applyImpulse(nrm.clone().multiplyScalar(m * L.jump).addScaledVector(fT, m * L.jump * 0.25 * Math.max(0, thr)), true);
      this.jumpCd = 0.7;
    }
    if (L.hop && this.grounded && bot.powered && Math.abs(thr) > 0.1 && (this.hopT -= dt) <= 0) {
      this.hopT = 0.5;
      b.applyImpulse(nrm.clone().multiplyScalar(m * L.hop).addScaledVector(fT, m * L.hop * 0.6 * Math.sign(thr)), true);
    }
    if (L.sting && inp.action && this.stingCd <= 0 && bot.powered) {
      this.stingCd = 1.1; this.sting = 1;
      const g = bot.game, tip = pos.clone().addScaledVector(fT, 0.6).addScaledVector(nrm, 0.25);
      for (const e of g.enemies?.list || []) if (e.alive && e.center.distanceTo(tip) < 1.6) { g.hitEnemy(e, L.sting, fT.clone().multiplyScalar(3), tip); g.combat.sparks(tip, nrm.clone(), 8); }
    }
    this.level = Math.abs(thr) * (this.grounded ? 1 : 0.3);
    return bot.powered ? (L.power || 20) * (0.25 + 0.75 * Math.abs(thr)) * (onWall ? 1.6 : 1) + 2 : 0;
  }
  dispose() { this.bot.body.setGravityScale(1, true); }
}

/* Flapping flight: control like Beginner mode on a quad, but weaker, with glide lift when moving
   forward and a flap rhythm for the wings. */
export class Avian {
  constructor(bot, yaw) { this.bot = bot; this.yaw = yaw; this.level = 0; }
  update(inp, dt) {
    const bot = this.bot, b = bot.body, q = bot.q, L = bot.P.loco, h = bot.stats.handling;
    if (!bot.powered) { this.level = 0; return 0; }
    const v = bot.preVel, up = UP.clone().applyQuaternion(q), fwd = FWD.clone().applyQuaternion(q);
    this.yaw -= (inp.yaw || 0) * 2.4 * Math.min(1.2, h) * dt;
    const tilt = (inp.boost ? 45 : 32) * Math.PI / 180;
    const target = new THREE.Quaternion().setFromEuler(new THREE.Euler(-(inp.pitch || 0) * tilt, this.yaw, -(inp.roll || 0) * tilt, 'YXZ'));
    // Steer the body toward the target attitude.
    const qe = target.clone().multiply(q.clone().invert());
    if (qe.w < 0) { qe.x = -qe.x; qe.y = -qe.y; qe.z = -qe.z; qe.w = -qe.w; }
    const ang = 2 * Math.acos(clamp(qe.w, -1, 1)), s = Math.sqrt(Math.max(0, 1 - qe.w * qe.w));
    const wd = s < 1e-4 ? new THREE.Vector3() : new THREE.Vector3(qe.x / s, qe.y / s, qe.z / s).multiplyScalar(ang * 6 * h);
    b.setAngvel(v3(b.angvel()).lerp(wd, Math.min(1, 10 * dt)), true);
    const vyT = (inp.throttle || 0) * (inp.boost ? 9 : 6);
    const maxT = L.thrust * bot.motorEff * (0.82 + 0.18 * bot.energy / bot.stats.energy);
    let T = clamp((bot.mass * (G + 3 * (vyT - v.y))) / Math.max(0.3, up.y), 0, maxT);
    // Gliding: forward airspeed gives free lift.
    const vf = Math.max(0, v.dot(fwd));
    b.applyImpulse(UP.clone().multiplyScalar(Math.min(bot.mass * G * 0.7, 0.04 * vf * vf * (L.wingArea || 0.4) * 10) * dt), true);
    b.applyImpulse(up.clone().multiplyScalar(T * dt), true);
    this.level = T / L.thrust;
    this.thr = this.level;
    return 0.5 * Math.pow(T, 1.45) + 3;
  }
}
