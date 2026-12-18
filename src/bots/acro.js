/* FPV acro (rate-mode) flight model: Betaflight "Actual Rates", a damped P/D rate loop, motor spool,
   local-up thrust, quadratic drag, propwash and impacts. Pure math on three.js vectors, no physics engine.

   Two ways to use it:
   1. In this game: `Quad` (src/bots/bot.js) calls `actualRate`, `RateLoop`, `propwash*` and `impactSpin`
      from inside the Rapier step. Rapier keeps collisions and gravity; the builder parts set mass and thrust.
      `readRadio` (src/core/input.js) turns a Gamepad into Mode 2 sticks.
   2. Standalone: `new AcroSim()` and call `sim.update(frameDt, sticks)` from any requestAnimationFrame loop.
      It sub-steps at FIXED_DT itself and needs nothing but three.js.

   Nothing here calls Math.random (the unit tests and replays seed it), and the per-step paths reuse
   scratch objects so a frame allocates nothing. */
import * as THREE from 'three';

// ---------- tuning ----------
// Rates (Betaflight Actual Rates). Center = the slope at stick centre, max = deg/s at full stick.
export const CENTER_RATE_DEG = 200;
export const MAX_RATE_DEG = 670;
export const EXPO = 0.3;
export const DEADBAND = 0.04; // on yaw, pitch and roll only; throttle stays linear
export const RATES = {
  roll: { center: CENTER_RATE_DEG, max: MAX_RATE_DEG, expo: EXPO },
  pitch: { center: CENTER_RATE_DEG, max: MAX_RATE_DEG, expo: EXPO },
  yaw: { center: CENTER_RATE_DEG, max: 500, expo: 0.2 },
};
// Physics
export const FIXED_DT = 1 / 240; // rate loop and standalone integrator step (s)
export const MAX_FRAME_DT = 0.05; // longest frame fed to the accumulator (spiral-of-death guard)
export const MOTOR_TAU = 0.03; // motor spool time constant (s)
export const GRAVITY = 9.81; // m/s²
export const AIR_DRAG = 0.012; // quadratic drag per unit mass (1/m): a = -AIR_DRAG * v * |v|
export const THRUST_TO_WEIGHT = 4; // standalone sim only; in game the parts decide it
export const RATE_RESPONSE_HZ = 10; // rate loop natural frequency: motor torque lag + frame inertia
export const RATE_DAMPING = 0.7; // rate loop damping ratio (<1 gives a hint of overshoot)
export const ANGLE_MODE = false; // standalone sim: self-level instead of rate (the game uses its Level mode)
export const ANGLE_MAX_TILT_DEG = 55;
// Feel
export const CAM_UPTILT_DEG = 25; // FPV camera pitched up from the body
export const PROPWASH_VEL_THRESHOLD = -3; // m/s along the thrust axis; below this you sink into your own wash
export const PROPWASH_INTENSITY = 40; // peak jitter, rad/s² on pitch and roll
export const IMPACT_MIN_DV = 2.5; // m/s velocity change that counts as a hit
export const IMPACT_SPIN = 1.6; // rad/s of tumble per m/s of impact above the minimum
export const IMPACT_RESTITUTION = 0.3; // standalone ground bounce

const DEG = Math.PI / 180;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// ---------- input shaping ----------
/** Deadband with rescale: |x| <= db -> 0, the rest maps smoothly onto 0..1. */
export function deadband(x, db = DEADBAND) {
  const a = Math.abs(x);
  if (a <= db) return 0;
  return Math.sign(x) * Math.min(1, (a - db) / (1 - db));
}

/** Betaflight Actual Rates: stick -1..1 -> deg/s. Full stick gives exactly `max`. */
export function actualRate(x, r = RATES.roll) {
  const absX = Math.min(1, Math.abs(x));
  if (absX === 0) return 0;
  const curved = absX * (1 - r.expo) + absX ** 3 * r.expo;
  const rateGain = Math.max(0, (r.max - r.center) / r.center);
  return Math.sign(x) * r.center * curved * (1 + absX * rateGain);
}

// ---------- Gamepad API, Mode 2 ----------
/* Axis maps. `invert` flips the raw value so that stick forward / right / up reads positive.
   `range: 'upper'` uses only the top half of a self-centring stick for throttle (centre = 0);
   `range: 'full'` maps a radio's non-centring throttle -1..1 onto 0..1.
   gamepad: Xbox / PlayStation "standard" mapping. Browsers report stick up as -1, hence the inverts.
   radio: EdgeTX / OpenTX / ExpressLRS radios in USB joystick mode, AETR channel order
   (CH1 roll -> axis 0, CH2 pitch -> 1, CH3 throttle -> 2, CH4 yaw -> 3). If a radio flies backwards,
   flip `invert` on that axis here, or reorder channels in the radio's USB joystick screen. */
export const PAD_PROFILES = {
  gamepad: {
    throttle: { axis: 1, invert: true, range: 'upper' },
    yaw: { axis: 0, invert: false },
    pitch: { axis: 3, invert: true },
    roll: { axis: 2, invert: false },
  },
  radio: {
    throttle: { axis: 2, invert: false, range: 'full' },
    yaw: { axis: 3, invert: false },
    pitch: { axis: 1, invert: false },
    roll: { axis: 0, invert: false },
  },
};
const RADIO_ID = /edgetx|opentx|radiomaster|frsky|taranis|jumper|tx16|tx12|boxer|zorro|betafpv|literadio|elrs|expresslrs|flysky|spektrum/i;

/** 'radio' when gp.id names an RC transmitter (EdgeTX, Radiomaster, ELRS...), else 'gamepad'. */
export function detectProfile(gp) {
  if (!gp) return 'gamepad';
  return RADIO_ID.test(gp.id || '') ? 'radio' : 'gamepad';
}

/** Read one gamepad into Mode 2 sticks. Writes into `out` (reused, no allocation) and returns it.
    out.throttle is 0..1 (linear, no deadband); out.throttleSigned is -1..1 for 3D mode;
    yaw / pitch / roll are -1..1 with the deadband applied. */
export function readRadio(gp, out, profile = 'auto', db = DEADBAND) {
  const map = PAD_PROFILES[profile === 'auto' ? detectProfile(gp) : profile] || PAD_PROFILES.gamepad;
  const ax = gp.axes;
  const raw = (m) => { const v = ax[m.axis] || 0; return clamp(m.invert ? -v : v, -1, 1); };
  const t = raw(map.throttle);
  out.throttleSigned = t;
  out.throttle = map.throttle.range === 'full' ? (t + 1) / 2 : Math.max(0, t);
  out.yaw = deadband(raw(map.yaw), db);
  out.pitch = deadband(raw(map.pitch), db);
  out.roll = deadband(raw(map.roll), db);
  out.profile = map === PAD_PROFILES.radio ? 'radio' : 'gamepad';
  return out;
}

// ---------- rate loop ----------
/* Per-axis second-order response of body rate toward the target rate:
     dω/dt = α,  dα/dt = ωn²(target − ω) − 2ζωn·α + disturbance
   α is the motors' net torque (per inertia), so it lags; ζ < 1 lets the frame overshoot a touch.
   Sub-stepped at FIXED_DT (ωn·h must stay well under 2 for the semi-implicit integrator). */
export class RateLoop {
  constructor() { this.alpha = new THREE.Vector3(); }
  reset() { this.alpha.set(0, 0, 0); }
  /** w: local body rates (rad/s), updated in place. target: local rad/s. dist: local rad/s² or null.
      dt: time to cover; sub-steps at FIXED_DT. hz/zeta: optional overrides. */
  step(w, target, dist, dt, hz = RATE_RESPONSE_HZ, zeta = RATE_DAMPING) {
    const wn = 2 * Math.PI * hz, k = wn * wn, c = 2 * zeta * wn, a = this.alpha;
    const n = Math.max(1, Math.ceil(dt / FIXED_DT - 1e-9)), h = dt / n;
    for (let i = 0; i < n; i++) {
      a.x += (k * (target.x - w.x) - c * a.x + (dist ? dist.x : 0)) * h;
      a.y += (k * (target.y - w.y) - c * a.y + (dist ? dist.y : 0)) * h;
      a.z += (k * (target.z - w.z) - c * a.z + (dist ? dist.z : 0)) * h;
      w.x += a.x * h; w.y += a.y * h; w.z += a.z * h;
    }
    if (!Number.isFinite(w.x + w.y + w.z + a.x + a.y + a.z)) { w.set(0, 0, 0); a.set(0, 0, 0); }
    return w;
  }
}

/** Fill `out` (local rad/s) with the stick target: Actual Rates per axis. Sign convention matches the
    game: +pitch = stick forward = nose down, +roll = right, +yaw = right. */
export function stickRates(sticks, out, scale = 1) {
  const k = DEG * scale;
  return out.set(-actualRate(sticks.pitch, RATES.pitch) * k, -actualRate(sticks.yaw, RATES.yaw) * k, -actualRate(sticks.roll, RATES.roll) * k);
}

// ---------- propwash ----------
/** 0..PROPWASH_INTENSITY: how hard the quad shakes. vAxial: velocity along the thrust axis (m/s, negative =
    sinking into the wash); horiz: speed across it (flying out of the wash calms it); load: motor output 0..1
    (pulling out of a dive at full throttle shakes most). */
export function propwashAmp(vAxial, horiz, load) {
  const into = clamp((PROPWASH_VEL_THRESHOLD - vAxial) / 6, 0, 1);
  if (into === 0) return 0;
  const clear = 1 / (1 + (horiz / 6) ** 2);
  return PROPWASH_INTENSITY * into * clear * (0.35 + 0.65 * clamp(load, 0, 1));
}

/** Deterministic high-frequency jitter on pitch (x) and roll (z), unit amplitude, into `out`. */
export function propwashNoise(t, out) {
  const T = 2 * Math.PI * t;
  out.x = 0.6 * Math.sin(T * 23 + 1.7 * Math.sin(T * 3.1)) + 0.4 * Math.sin(T * 37.3 + 0.5);
  out.y = 0;
  out.z = 0.6 * Math.sin(T * 27.7 + 1.3 * Math.sin(T * 2.3 + 1)) + 0.4 * Math.sin(T * 41.9 + 2.1);
  return out;
}

// ---------- impacts ----------
const _ax = new THREE.Vector3();
/** World-space tumble (rad/s) to add after a hit. dv: world velocity change of the hit; up: body up.
    A side hit tips the quad over the struck arm; a flat hit spins it about its forward axis. */
export function impactSpin(dv, up, fwd, out) {
  const m = dv.length();
  out.set(0, 0, 0);
  if (!(m > IMPACT_MIN_DV)) return out;
  _ax.copy(dv).divideScalar(m).cross(up);
  if (_ax.lengthSq() < 0.04) _ax.copy(fwd);
  return out.copy(_ax.normalize()).multiplyScalar(Math.min(25, (m - IMPACT_MIN_DV) * IMPACT_SPIN));
}

/** Camera uptilt: camera.quaternion = bodyQuat * uptiltQuat(). */
export function uptiltQuat(deg = CAM_UPTILT_DEG, out = new THREE.Quaternion()) {
  return out.setFromAxisAngle(_X, deg * DEG);
}
const _X = new THREE.Vector3(1, 0, 0);

// ---------- standalone simulator ----------
/* Self-contained quad for any game loop:
     const sim = new AcroSim();
     function frame(now) { sim.update(dt, sticks); mesh.position.copy(sim.pos); mesh.quaternion.copy(sim.q);
                           sim.cameraQuat(camera.quaternion); ... }
   `sticks` = { throttle 0..1, yaw, pitch, roll -1..1 } (readRadio's output, or keyboard).
   `collide(pos, vel, outNormal) -> boolean` is optional; the default is a ground plane at y = 0. */
const _wq = new THREE.Quaternion(), _up = new THREE.Vector3(), _fwd = new THREE.Vector3(), _tgt = new THREE.Vector3();
const _pw = new THREE.Vector3(), _n = new THREE.Vector3(), _dv = new THREE.Vector3(), _spin = new THREE.Vector3();
const _err = new THREE.Vector3(), _want = new THREE.Vector3(), _qi = new THREE.Quaternion(), _e = new THREE.Euler();
const groundPlane = (pos, vel, n) => { if (pos.y >= 0.05) return false; pos.y = 0.05; n.set(0, 1, 0); return true; };

export class AcroSim {
  constructor({ angleMode = ANGLE_MODE, collide = groundPlane } = {}) {
    this.pos = new THREE.Vector3(0, 0.05, 0);
    this.vel = new THREE.Vector3();
    this.q = new THREE.Quaternion();
    this.w = new THREE.Vector3(); // local body rates, rad/s
    this.motor = 0; // spooled throttle 0..1
    this.rate = new RateLoop();
    this.angleMode = angleMode;
    this.collide = collide;
    this.acc = 0; this.t = 0;
    this.lastImpact = 0;
  }

  /** Call once per rendered frame with the real frame delta. */
  update(frameDt, sticks) {
    this.acc += Math.min(MAX_FRAME_DT, Math.max(0, frameDt));
    while (this.acc >= FIXED_DT) { this.step(FIXED_DT, sticks); this.acc -= FIXED_DT; }
  }

  step(h, s) {
    const up = _up.set(0, 1, 0).applyQuaternion(this.q);
    // Target rates: sticks (acro) or a tilt error (angle mode).
    if (this.angleMode) {
      // Desired up = stick tilt about the current heading; steer local up toward it.
      _fwd.set(0, 0, -1).applyQuaternion(this.q);
      _e.set(-s.pitch * ANGLE_MAX_TILT_DEG * DEG, Math.atan2(-_fwd.x, -_fwd.z), -s.roll * ANGLE_MAX_TILT_DEG * DEG, 'YXZ');
      _want.set(0, 1, 0).applyEuler(_e).applyQuaternion(_qi.copy(this.q).invert());
      _err.set(0, 1, 0).cross(_want);
      _tgt.set(_err.x * 8, -actualRate(s.yaw, RATES.yaw) * DEG, _err.z * 8);
    } else stickRates(s, _tgt);
    // Propwash, from the velocity along the thrust axis.
    const vAx = this.vel.dot(up);
    const horiz = Math.sqrt(Math.max(0, this.vel.lengthSq() - vAx * vAx));
    const amp = propwashAmp(vAx, horiz, this.motor);
    if (amp > 0) propwashNoise(this.t, _pw).multiplyScalar(amp);
    this.rate.step(this.w, _tgt, amp > 0 ? _pw : null, h);
    // Attitude: q ← q · exp(ω h) in body frame.
    const wl = this.w.length();
    if (wl > 1e-9) { _wq.setFromAxisAngle(_n.copy(this.w).divideScalar(wl), wl * h); this.q.multiply(_wq).normalize(); }
    // Motors spool toward the throttle, thrust along local +Y.
    this.motor += (clamp(s.throttle, 0, 1) - this.motor) * (1 - Math.exp(-h / MOTOR_TAU));
    up.set(0, 1, 0).applyQuaternion(this.q);
    const thrustA = this.motor * THRUST_TO_WEIGHT * GRAVITY;
    const sp = this.vel.length();
    this.vel.x += (up.x * thrustA - AIR_DRAG * this.vel.x * sp) * h;
    this.vel.y += (up.y * thrustA - GRAVITY - AIR_DRAG * this.vel.y * sp) * h;
    this.vel.z += (up.z * thrustA - AIR_DRAG * this.vel.z * sp) * h;
    this.pos.addScaledVector(this.vel, h);
    this.t += h;
    // Collision: reflect the velocity into the surface with restitution, add tumble.
    if (this.collide(this.pos, this.vel, _n)) {
      const vn = this.vel.dot(_n);
      if (vn < 0) {
        _dv.copy(_n).multiplyScalar(-vn * (1 + IMPACT_RESTITUTION));
        this.vel.add(_dv).multiplyScalar(0.8); // scrub some speed on contact
        this.impact(_dv);
      }
    }
  }

  /** Hit from outside (a wall your game detected): dv = world velocity change. */
  impact(dv) {
    _up.set(0, 1, 0).applyQuaternion(this.q); _fwd.set(0, 0, -1).applyQuaternion(this.q);
    impactSpin(dv, _up, _fwd, _spin);
    if (_spin.lengthSq() === 0) return;
    this.w.add(_spin.applyQuaternion(_qi.copy(this.q).invert()));
    this.rate.reset();
    this.lastImpact = this.t;
  }

  /** FPV camera orientation with uptilt, into `out`. */
  cameraQuat(out, deg = CAM_UPTILT_DEG) { return out.copy(this.q).multiply(uptiltQuat(deg, _wq)); }
}
