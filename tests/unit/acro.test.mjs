import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  deadband, actualRate, readRadio, detectProfile, RateLoop, stickRates, propwashAmp, propwashNoise, impactSpin,
  AcroSim, RATES, MAX_RATE_DEG, CENTER_RATE_DEG, EXPO, FIXED_DT, PROPWASH_VEL_THRESHOLD, THRUST_TO_WEIGHT,
} from '../../src/bots/acro.js';

const near = (a, b, eps = 1e-6, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg || ''} ${a} ≉ ${b}`);

test('deadband zeroes the centre and rescales the rest to 0..1', () => {
  assert.equal(deadband(0.03), 0);
  assert.equal(deadband(-0.04), 0);
  near(deadband(1), 1);
  near(deadband(-1), -1);
  near(deadband(0.52), 0.5);
  assert.ok(deadband(0.05) > 0 && deadband(0.05) < 0.02, 'continuous at the edge');
});

test('Actual Rates: full stick hits max, centre slope follows expo, odd symmetric', () => {
  near(actualRate(1, RATES.roll), MAX_RATE_DEG);
  near(actualRate(-1, RATES.roll), -MAX_RATE_DEG);
  assert.equal(actualRate(0, RATES.roll), 0);
  const x = 1e-4;
  near(actualRate(x, RATES.roll) / x, CENTER_RATE_DEG * (1 - EXPO), 0.5, 'centre slope');
  // spec formula at half stick
  const r = RATES.roll, curved = 0.5 * (1 - r.expo) + 0.125 * r.expo;
  near(actualRate(0.5, r), r.center * curved * (1 + 0.5 * (r.max - r.center) / r.center));
  // monotonic
  let prev = -Infinity;
  for (let s = -1; s <= 1; s += 0.05) { const v = actualRate(s, r); assert.ok(v >= prev); prev = v; }
});

test('Mode 2 gamepad: axes[1] up (-1) is full throttle, right stick is pitch/roll', () => {
  const out = {};
  const gp = { id: 'Xbox Wireless Controller', mapping: 'standard', axes: [0.5, -1, 0.02, -1] };
  readRadio(gp, out);
  assert.equal(out.profile, 'gamepad');
  near(out.throttle, 1);
  assert.equal(out.roll, 0, 'inside the deadband');
  near(out.pitch, 1, 1e-9, 'stick forward = +pitch');
  near(out.yaw, deadband(0.5));
  readRadio({ ...gp, axes: [0, 0.6, 0, 0] }, out);
  assert.equal(out.throttle, 0, 'lower half of a self-centring stick is zero throttle');
  readRadio({ ...gp, axes: [0, -0.5, 0, 0] }, out);
  near(out.throttle, 0.5, 1e-9, 'throttle linear, no deadband');
});

test('RC radio profile: full-travel throttle maps -1..1 onto 0..1, detected by name', () => {
  const gp = { id: 'Radiomaster TX16S Joystick (Vendor: 1209)', mapping: '', axes: [0, 0, -1, 0] };
  assert.equal(detectProfile(gp), 'radio');
  assert.equal(detectProfile({ id: 'Wireless Controller', mapping: 'standard' }), 'gamepad');
  const out = {};
  readRadio(gp, out);
  near(out.throttle, 0);
  readRadio({ ...gp, axes: [0, 0, 0, 0] }, out);
  near(out.throttle, 0.5);
  readRadio({ ...gp, axes: [1, 1, 1, -1] }, out);
  near(out.throttle, 1); near(out.roll, 1); near(out.pitch, 1); near(out.yaw, -1);
  readRadio({ ...gp, axes: [0, 0, 0, 0] }, out, 'gamepad');
  assert.equal(out.profile, 'gamepad', 'explicit profile overrides detection');
});

test('rate loop: converges to the stick rate, and to zero (hold attitude) when released', () => {
  const loop = new RateLoop(), w = new THREE.Vector3(), tgt = new THREE.Vector3();
  stickRates({ pitch: 0, yaw: 0, roll: 1 }, tgt);
  for (let i = 0; i < 60; i++) loop.step(w, tgt, null, 1 / 60);
  near(w.z, -MAX_RATE_DEG * Math.PI / 180, 0.01, 'full right roll');
  tgt.set(0, 0, 0);
  for (let i = 0; i < 60; i++) loop.step(w, tgt, null, 1 / 60);
  near(w.length(), 0, 1e-3, 'released');
});

test('rate loop: responds with lag (not instant) and stays stable at 1/60 via sub-steps', () => {
  const loop = new RateLoop(), w = new THREE.Vector3(), tgt = new THREE.Vector3(10, 0, 0);
  loop.step(w, tgt, null, 1 / 60);
  assert.ok(w.x > 0 && w.x < 5, `first frame ${w.x}`);
  for (let i = 0; i < 600; i++) loop.step(w, tgt, null, 1 / 60);
  near(w.x, 10, 1e-6);
  w.set(NaN, 0, 0); loop.step(w, tgt, null, 1 / 60);
  assert.ok(Number.isFinite(w.x), 'NaN resets instead of poisoning the body');
});

test('propwash: only below the threshold, calmer when moving sideways, louder on throttle', () => {
  assert.equal(propwashAmp(0, 0, 1), 0);
  assert.equal(propwashAmp(PROPWASH_VEL_THRESHOLD + 0.1, 0, 1), 0);
  const deep = propwashAmp(-9, 0, 1);
  assert.ok(deep > 0);
  assert.ok(propwashAmp(-9, 15, 1) < deep * 0.3);
  assert.ok(propwashAmp(-9, 0, 0) < deep);
  const n = new THREE.Vector3();
  propwashNoise(0.123, n);
  assert.equal(n.y, 0, 'pitch/roll only');
  assert.ok(Math.abs(n.x) <= 1 && Math.abs(n.z) <= 1);
  const n2 = propwashNoise(0.123, new THREE.Vector3());
  assert.deepEqual(n2.toArray(), n.toArray(), 'deterministic');
});

test('impact: small bumps do nothing; a side hit tumbles about a horizontal axis', () => {
  const up = new THREE.Vector3(0, 1, 0), fwd = new THREE.Vector3(0, 0, -1), out = new THREE.Vector3();
  impactSpin(new THREE.Vector3(1, 0, 0), up, fwd, out);
  assert.equal(out.length(), 0);
  impactSpin(new THREE.Vector3(-8, 0, 0), up, fwd, out);
  assert.ok(out.length() > 1);
  near(out.y, 0, 1e-9);
  impactSpin(new THREE.Vector3(0, 9, 0), up, fwd, out);
  assert.ok(out.length() > 1, 'a flat hit still spins');
});

test('standalone sim: hover throttle holds height, sticks centred keep attitude, ground bounces', () => {
  const sim = new AcroSim();
  const hover = 1 / THRUST_TO_WEIGHT;
  sim.pos.y = 10; sim.motor = hover; // already spooled
  for (let i = 0; i < 120; i++) sim.update(1 / 60, { throttle: hover, yaw: 0, pitch: 0, roll: 0 });
  near(sim.pos.y, 10, 0.35, 'hover');
  // Pitch forward briefly, release: attitude stays tilted (acro), quad accelerates forward.
  for (let i = 0; i < 12; i++) sim.update(1 / 60, { throttle: hover, yaw: 0, pitch: 0.4, roll: 0 });
  const q0 = sim.q.clone();
  for (let i = 0; i < 30; i++) sim.update(1 / 60, { throttle: hover, yaw: 0, pitch: 0, roll: 0 });
  assert.ok(sim.q.angleTo(q0) < 0.05, `held attitude, drift ${sim.q.angleTo(q0)}`);
  assert.ok(sim.vel.z < -1, 'flies forward (-Z)');
  // Cut throttle: falls, hits the ground, bounces, and the loop survives.
  for (let i = 0; i < 400; i++) sim.update(1 / 60, { throttle: 0, yaw: 0, pitch: 0, roll: 0 });
  assert.ok(sim.pos.y >= 0.05 - 1e-9);
  assert.ok(sim.lastImpact > 0, 'impact registered');
  assert.ok(Number.isFinite(sim.pos.x + sim.q.w + sim.w.x));
});

test('standalone sim: frame delta is capped and sub-stepped at FIXED_DT', () => {
  const sim = new AcroSim();
  sim.update(5, { throttle: 0, yaw: 0, pitch: 0, roll: 0 });
  assert.ok(sim.t <= 0.05 + 1e-9, 'a 5 s hitch runs at most MAX_FRAME_DT');
  near(sim.t / FIXED_DT, Math.round(sim.t / FIXED_DT), 1e-6);
});

test('angle mode self-levels when sticks are released', () => {
  const sim = new AcroSim({ angleMode: true });
  sim.pos.y = 20;
  sim.q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.6);
  for (let i = 0; i < 120; i++) sim.update(1 / 60, { throttle: 0.25, yaw: 0, pitch: 0, roll: 0 });
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(sim.q);
  assert.ok(up.y > 0.99, `levelled, up.y = ${up.y}`);
});
