import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

// input.js wires itself to window events. Give it a minimal browser: one global event bus,
// a document with a body, matchMedia and a gamepad list we control.
const listeners = new Map();
const on = (type, fn) => { if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(fn); };
const fire = (type, ev = {}) => (listeners.get(type) || []).forEach((fn) => fn({ preventDefault() {}, ...ev }));
globalThis.addEventListener = on;
globalThis.matchMedia = () => ({ matches: false });
globalThis.document = { activeElement: null, body: { dataset: {} }, pointerLockElement: null, addEventListener: () => {}, exitPointerLock: () => {} };
let pads = [];
Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => pads }, configurable: true });

const { Input, ACTIONS, glyph } = await import('../../src/core/input.js');

const btn = (pressed, value = pressed ? 1 : 0) => ({ pressed, value });
const pad = ({ axes = [0, 0, 0, 0], pressed = [] } = {}) => ({ axes, buttons: Array.from({ length: 16 }, (_, i) => btn(pressed.includes(i))) });
const key = (code) => fire('keydown', { code });
const up = (code) => fire('keyup', { code });

let inp;
beforeEach(() => { listeners.clear(); pads = []; inp = new Input(); });

test('no key or pad button is bound to two actions in the same scheme', () => {
  for (const scheme of ['human', 'drone']) {
    const table = { ...ACTIONS.common, ...ACTIONS[scheme] };
    const keys = new Map(), padBtns = new Map(), mouse = new Map();
    for (const [name, m] of Object.entries(table)) {
      for (const k of m.keys || []) { assert.ok(!keys.has(k), `${scheme}: ${k} bound to ${keys.get(k)} and ${name}`); keys.set(k, name); }
      for (const b of m.pad || []) { assert.ok(!padBtns.has(b), `${scheme}: pad ${b} bound to ${padBtns.get(b)} and ${name}`); padBtns.set(b, name); }
      for (const b of m.mouse || []) { assert.ok(!mouse.has(b), `${scheme}: mouse ${b} bound twice`); mouse.set(b, name); }
    }
  }
});

test('glyphs per device', () => {
  assert.equal(glyph('human', 'reload', 'kbm'), '<kbd>R</kbd>');
  assert.equal(glyph('human', 'jump', 'kbm'), '<kbd>Space</kbd>');
  assert.equal(glyph('human', 'weapon1', 'kbm'), '<kbd>1</kbd>');
  assert.equal(glyph('human', 'fire', 'kbm'), '<kbd>LMB</kbd>');
  assert.equal(glyph('human', 'aim', 'kbm'), '<kbd>RMB</kbd>');
  assert.equal(glyph('human', 'jump', 'pad'), '<span class="pad pad-a">A</span>');
  assert.equal(glyph('drone', 'tiltUp', 'kbm'), '<kbd>]</kbd>');
  assert.equal(glyph('human', 'menu', 'kbm'), '<kbd>Esc</kbd>', 'common actions resolve from any scheme');
  assert.equal(glyph('human', 'jump', 'touch'), '');
  assert.equal(glyph('human', 'nope', 'kbm'), '');
  assert.equal(glyph('human', 'weapon1', 'pad'), '<kbd>1</kbd>', 'no pad binding falls back to the key');
});

test('pressed is true for one poll only; held lasts while down', () => {
  key('KeyR'); inp.poll();
  assert.equal(inp.pressed('reload'), true);
  assert.equal(inp.held('reload'), true);
  inp.poll();
  assert.equal(inp.pressed('reload'), false);
  assert.equal(inp.held('reload'), true);
  up('KeyR'); inp.poll();
  assert.equal(inp.held('reload'), false);
});

test('the active scheme decides what a key means', () => {
  key('KeyF'); inp.poll();
  assert.ok(inp.held('interact'));
  assert.ok(!inp.held('fire1'));
  inp.scheme = 'drone'; inp.poll();
  assert.ok(inp.held('fire1'));
  assert.ok(!inp.held('interact'));
});

test('disabled input reports nothing held, but Menu can still be pressed', () => {
  inp.enabled = false;
  key('KeyR'); key('Escape'); inp.poll();
  assert.equal(inp.held('reload'), false);
  assert.equal(inp.pressed('reload'), false);
  assert.equal(inp.pressed('menu'), true);
  assert.deepEqual(inp.human(0.016), { moveX: 0, moveY: 0, lookX: 0, lookY: 0 });
  assert.equal(inp.axes('quad'), null);
});

test('typing in a text field does not drive the game', () => {
  document.activeElement = { tagName: 'INPUT' };
  key('KeyW'); inp.poll();
  document.activeElement = null;
  assert.equal(inp.human(0.016).moveY, 0);
});

test('window blur releases every key', () => {
  key('KeyW'); fire('blur'); inp.poll();
  assert.equal(inp.human(0.016).moveY, 0);
});

test('WASD movement on foot, clamped to [-1, 1]', () => {
  key('KeyW'); key('KeyD'); inp.poll();
  const h = inp.human(0.016);
  assert.equal(h.moveY, 1);
  assert.equal(h.moveX, 1);
  key('KeyS'); inp.poll();
  assert.equal(inp.human(0.016).moveY, 0, 'W and S cancel');
});

test('mouse look only while the pointer is locked, and huge spikes are dropped', () => {
  fire('mousemove', { movementX: 50, movementY: 0 });
  assert.equal(inp.lookX, 0, 'not locked');
  document.pointerLockElement = {};
  inp.lockT = -1e9;
  fire('mousemove', { movementX: 50, movementY: -20 });
  fire('mousemove', { movementX: 900, movementY: 0 });
  assert.equal(inp.lookX, 50);
  assert.equal(inp.lookY, -20);
  const h = inp.human(0.016);
  assert.ok(h.lookX > 0);
  assert.equal(inp.lookX, 0, 'look is consumed when read');
  document.pointerLockElement = null;
});

test('invert Y flips vertical look', () => {
  document.pointerLockElement = {}; inp.lockT = -1e9;
  fire('mousemove', { movementX: 0, movementY: 10 });
  const a = inp.human(0.016).lookY;
  inp.invertY = true;
  fire('mousemove', { movementX: 0, movementY: 10 });
  const b = inp.human(0.016).lookY;
  assert.ok(a > 0 && b < 0 && Math.abs(a + b) < 1e-12);
  document.pointerLockElement = null;
});

test('gamepad: sticks have a dead zone and rescale outside it', () => {
  pads = [pad({ axes: [0.1, -0.05, 1, 0] })];
  inp.poll();
  assert.equal(inp.pad.lx, 0);
  assert.equal(inp.pad.ly, 0);
  assert.equal(inp.pad.rx, 1);
  pads = [pad({ axes: [0.56, 0, 0, 0] })];
  inp.poll();
  assert.ok(Math.abs(inp.pad.lx - 0.5) < 1e-9);
});

test('gamepad buttons map to actions and switch the device to pad', () => {
  const seen = [];
  inp.onDevice = (d) => seen.push(d);
  pads = [pad({ pressed: [0] })];
  inp.poll();
  assert.ok(inp.held('jump'));
  assert.equal(inp.device, 'pad');
  assert.equal(document.body.dataset.device, 'pad');
  assert.deepEqual(seen, ['pad']);
  key('KeyW');
  assert.equal(inp.device, 'kbm', 'a key press switches back');
});

test('triggers count as pressed past half travel', () => {
  pads = [pad()];
  pads[0].buttons[7] = btn(false, 0.4); inp.poll();
  assert.ok(!inp.held('fire'));
  pads[0].buttons[7] = btn(false, 0.6); inp.poll();
  assert.ok(inp.held('fire'));
});

test('hack terminal on a pad: X/Y/B answer 1/2/3 instead of reload/swap/crouch', () => {
  inp.hackMode = true;
  pads = [pad({ pressed: [2, 3, 1] })];
  inp.poll();
  assert.equal(inp.device, 'pad');
  inp.poll();
  for (const a of ['reload', 'swap', 'crouch']) assert.ok(!inp.held(a), a);
  for (const a of ['weapon1', 'weapon2', 'weapon3']) assert.ok(inp.held(a), a);
});

test('holding B for half a second goes prone once', () => {
  pads = [pad({ pressed: [1] })]; inp.poll();
  assert.equal(inp.padHoldB(0.3), false);
  assert.equal(inp.padHoldB(0.3), true);
  assert.equal(inp.padHoldB(0.3), false, 'fires once per hold');
  pads = [pad()]; inp.poll(); inp.padHoldB(0.1);
  pads = [pad({ pressed: [1] })]; inp.poll();
  assert.equal(inp.padHoldB(0.6), true, 're-arms after release');
});

test('touch buttons hold actions; touch sticks steer', () => {
  inp.touch.held.add('jump'); inp.poll();
  assert.ok(inp.held('jump'));
  inp.touch.l.y = -1; // stick up
  assert.equal(inp.human(0.016).moveY, 1);
});

test('the strongest input wins when several devices disagree', () => {
  key('KeyA'); // -1
  pads = [pad({ axes: [0.5, 0, 0, 0] })]; inp.poll(); // pad lx ≈ +0.43
  assert.equal(inp.human(0.016).moveX, -1);
});

test('drone axes for a quad: pitch/roll on WASD, throttle on Space/C', () => {
  inp.scheme = 'drone';
  key('KeyW'); key('KeyA'); key('Space'); inp.poll();
  const a = inp.axes('quad');
  assert.equal(a.pitch, 1);
  assert.equal(a.roll, -1);
  assert.equal(a.throttle, 1);
  assert.equal(a.thrKey, 1);
  assert.equal(a.boost, false);
});

test('ground locomotion: throttle/steer and Space is the action', () => {
  inp.scheme = 'drone';
  key('KeyS'); key('KeyD'); key('Space'); inp.poll();
  const a = inp.axes('treads');
  assert.equal(a.throttle, -1);
  assert.equal(a.steer, 1);
  assert.equal(a.action, true);
});

test('submarine dives on C and rises on Space', () => {
  inp.scheme = 'drone';
  key('KeyC'); inp.poll();
  assert.equal(inp.axes('sub').dive, -1);
  up('KeyC'); key('Space'); inp.poll();
  assert.equal(inp.axes('sub').dive, 1);
});

test('submarine on a pad: D-pad down dives, D-pad up and A rise, B stays redeploy', () => {
  inp.scheme = 'drone';
  pads = [pad({ pressed: [13] })]; inp.poll();
  assert.equal(inp.axes('sub').dive, -1);
  pads = [pad({ pressed: [12] })]; inp.poll();
  assert.equal(inp.axes('sub').dive, 1);
  pads = [pad({ pressed: [0] })]; inp.poll();
  assert.equal(inp.axes('sub').dive, 1);
  pads = [pad({ pressed: [1] })]; inp.poll();
  assert.equal(inp.axes('sub').dive, 0, 'B does not dive');
  assert.ok(inp.pressed('redeploy'), 'B still redeploys');
  pads = [pad({ axes: [0, 1, 0, 0] })]; inp.poll();
  assert.equal(inp.axes('sub').dive, -1, 'left stick down still dives');
});

test('wheel delta accumulates and is consumed', () => {
  fire('wheel', { deltaY: 100 }); fire('wheel', { deltaY: -30 });
  assert.equal(inp.takeWheel(), 70);
  assert.equal(inp.takeWheel(), 0);
});

test('gamepad action wheel: holding RB opens it, a quick tap still throws a grenade', () => {
  inp.scheme = 'human';
  pads = [pad({ pressed: [5] })];
  for (let i = 0; i < 20; i++) inp.poll();
  assert.equal(inp.radial.open, true, 'held ~0.3 s: wheel open');
  pads = [pad()]; inp.poll();
  assert.equal(inp.radial.open, false);
  assert.equal(inp.radial.pick, 'release');
  pads = [pad({ pressed: [5] })]; inp.poll(); inp.poll();
  pads = [pad()]; inp.poll(); inp.poll();
  assert.equal(inp.held('grenade'), true, 'tap throws');
});
