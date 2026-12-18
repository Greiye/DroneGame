/* Procedural body feel: a cheap layer on top of poseHumanoid that makes figures read heavy.
   - Lean: torso tips forward when speeding up, rocks back when braking (acceleration along facing).
   - Bank: the body tilts into turns (sideways acceleration, plus yaw rate while moving).
   - Dip: knees give on landings, stops and pivots (gait.js state weights + landing kicks).
   - Gear: a back cradle and a whip antenna lag, overshoot and settle (operator only).
   - Flinch: a spring kick away from a hit.
   All of it is cosmetic: written at render time, never read by AI, physics, hit tests or the
   network, and it never calls Math.random. State is plain numbers and springs made once per
   entity, so ticking allocates nothing. */
import { makeSpring, tune, step, kick, reset } from '../core/spring.js';
import { START, STOP, PIVOT, LAND_LIGHT, STUMBLE } from './gait.js';

const D = Math.PI / 180;
export const FEEL = {
  LEAN_MAX_PITCH: 8 * D, LEAN_ACC_FULL: 25,   // full lean at this acceleration (m/s^2)
  BANK_MAX: 9 * D, BANK_ACC_FULL: 20, BANK_YAW_K: 0.12,
  LEAN_SPRING: [2.2, 0.65, 0],                 // f Hz, zeta, r
  ACCEL_FILTER: [6, 1, 0],                     // smooths frame-to-frame velocity noise
  START_PITCH: 3 * D, STOP_PITCH: 4 * D, PIVOT_PITCH: 5 * D, STUMBLE_PITCH: 14 * D,
  STOP_DIP: 0.04, PIVOT_DIP: 0.05, LIGHT_DIP: 0.03, STUMBLE_DIP: 0.18,
  SETTLE_SPRING: [3.5, 0.45, 0],
  LAND_DIP_K: 0.22, LAND_PITCH_K: 0.03,        // landing kicks per m/s of impact
  HEAD_COUNTER: 0.5, PELVIS_SHARE: 0.35,
  CROUCH_K: 0.6, ADS_K: 0.4,
  HEAVY_FREQ_K: 0.75, HEAVY_AMP_K: 1.25, HEAVY_KG: 25,
  GEAR_SPRING: [3.0, 0.35, 0], WHIP_SPRING: [4.5, 0.18, 0], WHIP_TIP: [6, 0.2, 0],
  GEAR_ACC_K: 0.02, WHIP_ACC_K: 0.03, GEAR_MAX: 25 * D, GEAR_LAND_K: 0.6, GEAR_STEP_KICK: 0.8,
  FLINCH_K: 0.006, FLINCH_MAX: 0.35, FLINCH_SPRING: [3.5, 0.4, 0], FLINCH_V: 20,
  CAM_PITCH_K: 0.15, CAM_ROLL_K: 0.25,
  DEATH_SPRING: [2, 0.5, 0],
  FEEL_LOD_DIST: 60,                           // m: machines beyond skip it
};

const sp = (a) => makeSpring(a[0], a[1], a[2]);
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function freshFeel(gear = false) {
  return {
    init: false, pvx: 0, pvz: 0, pyaw: 0, px: 0, pz: 0, ampK: 1, freqK: 1,
    ax: sp(FEEL.ACCEL_FILTER), az: sp(FEEL.ACCEL_FILTER),
    pitch: sp(FEEL.LEAN_SPRING), bank: sp(FEEL.LEAN_SPRING), dip: sp(FEEL.SETTLE_SPRING),
    flP: sp(FEEL.FLINCH_SPRING), flR: sp(FEEL.FLINCH_SPRING),
    leanP: 0, bankR: 0, dipY: 0, aF: 0, aR: 0,
    gear: gear ? { p: sp(FEEL.GEAR_SPRING), r: sp(FEEL.GEAR_SPRING), whip: sp(FEEL.WHIP_SPRING), whipR: sp(FEEL.WHIP_SPRING), tip: sp(FEEL.WHIP_TIP), tipR: sp(FEEL.WHIP_TIP) } : null,
  };
}

// A heavier kit lags and sways more (kg over the comfort weight, as in stamina.js).
export function setLoad(F, overKg) {
  const t = clamp((overKg || 0) / FEEL.HEAVY_KG, 0, 1);
  const fk = 1 + (FEEL.HEAVY_FREQ_K - 1) * t;
  if (Math.abs(fk - F.freqK) < 1e-3) return;
  F.freqK = fk; F.ampK = 1 + (FEEL.HEAVY_AMP_K - 1) * t;
  const L = FEEL.LEAN_SPRING, G = FEEL.GEAR_SPRING;
  tune(F.pitch, L[0] * fk, L[1], L[2]); tune(F.bank, L[0] * fk, L[1], L[2]);
  if (F.gear) { tune(F.gear.p, G[0] * fk, G[1], G[2]); tune(F.gear.r, G[0] * fk, G[1], G[2]); }
}

/* One frame. vx, vz: horizontal velocity (m/s); yaw: body facing; G: gait state or null;
   k: amplitude (stance, aiming, machine heft; 0 turns the layer off smoothly). */
export function feelTick(F, dt, vx, vz, yaw, G, k = 1) {
  if (!(dt > 0)) return F;
  dt = Math.min(dt, 1 / 20);
  if (!F.init) { F.init = true; F.pvx = vx; F.pvz = vz; F.pyaw = yaw; }
  const ax = step(F.ax, dt, (vx - F.pvx) / dt), az = step(F.az, dt, (vz - F.pvz) / dt);
  const yawRate = clamp(wrap(yaw - F.pyaw) / dt, -10, 10);
  F.pvx = vx; F.pvz = vz; F.pyaw = yaw;
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw); // figures face -z
  const aF = ax * fx + az * fz, aR = ax * -fz + az * fx;
  F.aF = aF; F.aR = aR;
  const speed01 = Math.min(1, Math.hypot(vx, vz) / 5.6);
  const amp = k * F.ampK;
  let tp = clamp(aF / FEEL.LEAN_ACC_FULL, -1, 1) * FEEL.LEAN_MAX_PITCH * amp;
  let td = 0;
  if (G) {
    const w = G.w;
    tp += (w[START] * FEEL.START_PITCH - w[STOP] * FEEL.STOP_PITCH + w[PIVOT] * FEEL.PIVOT_PITCH + w[STUMBLE] * FEEL.STUMBLE_PITCH) * (k > 0 ? 1 : 0);
    td = w[STOP] * FEEL.STOP_DIP + w[PIVOT] * FEEL.PIVOT_DIP + w[LAND_LIGHT] * FEEL.LIGHT_DIP + w[STUMBLE] * FEEL.STUMBLE_DIP;
  }
  const tb = clamp(aR / FEEL.BANK_ACC_FULL - yawRate * speed01 * FEEL.BANK_YAW_K, -1, 1) * FEEL.BANK_MAX * amp;
  F.leanP = step(F.pitch, dt, tp);
  F.bankR = step(F.bank, dt, tb);
  F.dipY = Math.max(0, step(F.dip, dt, td));
  step(F.flP, dt, 0); step(F.flR, dt, 0);
  const g = F.gear;
  if (g) {
    const m = FEEL.GEAR_MAX, ak = FEEL.GEAR_ACC_K * F.ampK;
    const gp = step(g.p, dt, clamp(aF * ak, -m, m)), gr = step(g.r, dt, clamp(aR * ak, -m, m));
    const wp = step(g.whip, dt, clamp(gp * 1.5 + aF * FEEL.WHIP_ACC_K, -m, m)), wr = step(g.whipR, dt, clamp(gr * 1.5 + aR * FEEL.WHIP_ACC_K, -m, m));
    step(g.tip, dt, wp); step(g.tipR, dt, wr);
  }
  return F;
}

// Touchdown: knees give, torso pitches, gear slams down.
export function feelLand(F, impact) {
  kick(F.dip, impact * FEEL.LAND_DIP_K);
  kick(F.pitch, impact * FEEL.LAND_PITCH_K);
  if (F.gear) { kick(F.gear.p, -impact * FEEL.GEAR_LAND_K); kick(F.gear.whip, -impact * FEEL.GEAR_LAND_K * 1.5); }
}

// A footfall bounces the gear a little (k ~1 walking, more sprinting).
export function feelStep(F, k = 1) {
  if (!F.gear) return;
  kick(F.gear.p, -FEEL.GEAR_STEP_KICK * 0.3 * k);
  kick(F.gear.whip, -FEEL.GEAR_STEP_KICK * k);
}

/* A hit: the torso snaps away from the shot and springs back. along / side: the push direction
   in the body's frame (+along = toward its front, +side = toward its right). */
export function feelHit(F, amount, along = -1, side = 0) {
  const a = Math.min(FEEL.FLINCH_MAX, amount * FEEL.FLINCH_K) * FEEL.FLINCH_V;
  kick(F.flP, along * a);   // pushed from behind tips it forward
  kick(F.flR, side * a);
}

// Write the layer into a poseHumanoid anim object (poseHumanoid levels the held gun after it).
export function feelPose(F, a) {
  const p = F.leanP, fl = F.flP.y;
  a.lp = p * FEEL.PELVIS_SHARE + fl * 0.35;
  a.cp = p * (1 - FEEL.PELVIS_SHARE) + fl;
  a.hp = p * FEEL.HEAD_COUNTER;
  a.hr = F.bankR * FEEL.HEAD_COUNTER;
  a.cr = -F.flR.y;
  a.dip = F.dipY;
}

// Whole-body tilt into turns, to add to root.rotation.z (figures tilt right with -z).
export const feelRoll = (F) => -F.bankR;

// Gear pivots: { cradle, whip, tip } groups (humanoid.js addGear).
export function feelGear(F, gear) {
  const g = F.gear;
  if (!g || !gear) return;
  gear.cradle.rotation.set(g.p.y, 0, g.r.y);
  gear.whip.rotation.set(g.whip.y - g.p.y, 0, g.whipR.y - g.r.y);
  gear.tip.rotation.set(g.tip.y - g.whip.y, 0, g.tipR.y - g.whipR.y);
}

export function feelReset(F) {
  F.init = false;
  for (const s of [F.ax, F.az, F.pitch, F.bank, F.dip, F.flP, F.flR]) reset(s);
  if (F.gear) for (const s of Object.values(F.gear)) reset(s);
  F.leanP = F.bankR = F.dipY = 0;
}
