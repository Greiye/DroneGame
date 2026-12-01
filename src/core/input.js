/* Unified keyboard / gamepad / touch input. */

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const pick = (...vals) => vals.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a), 0);
const dz = (v) => (Math.abs(v) < 0.12 ? 0 : (v - Math.sign(v) * 0.12) / 0.88);

// Action -> keyboard codes / mouse buttons / gamepad buttons.
const ACTIONS = {
  fire1: { keys: ['KeyF'], mouse: [0], pad: [5] },
  fire2: { keys: ['KeyG'], mouse: [2], pad: [4] },
  heat: { keys: ['KeyH'], pad: [2] },
  static: { keys: ['KeyN'], pad: [8] },
  view: { keys: ['KeyV'], pad: [3] },
  respawn: { keys: ['Enter'], pad: [1] },
  menu: { keys: ['Escape'], pad: [9] },
  boost: { keys: ['ShiftLeft', 'ShiftRight'], pad: [10] },
  tiltUp: { keys: ['BracketRight', 'PageUp'], pad: [12] },
  tiltDown: { keys: ['BracketLeft', 'PageDown'], pad: [13] },
  mode: { keys: ['KeyM'], pad: [15] },
};

export class Input {
  constructor() {
    this.keys = new Set();
    this.mouse = new Set();
    this.wheel = 0;
    this.pad = { lx: 0, ly: 0, rx: 0, ry: 0, lt: 0, rt: 0, a: false, buttons: [], connected: false };
    this.touch = { l: { x: 0, y: 0 }, r: { x: 0, y: 0 }, held: new Set() };
    this.prev = new Set();
    this.now = new Set();
    this.enabled = true;

    const typing = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName);
    addEventListener('keydown', (e) => {
      if (typing()) return;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code) && this.enabled) e.preventDefault();
      this.keys.add(e.code);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.mouse.clear(); });
    addEventListener('wheel', (e) => { this.wheel += e.deltaY; }, { passive: true });
  }

  bindCanvas(canvas) {
    canvas.addEventListener('mousedown', (e) => this.mouse.add(e.button));
    addEventListener('mouseup', (e) => this.mouse.delete(e.button));
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  bindStick(el, side) {
    const knob = el.querySelector('.knob');
    const target = this.touch[side];
    let id = null;
    const move = (e) => {
      const r = el.getBoundingClientRect();
      const max = r.width / 2 - 20;
      let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      const d = Math.hypot(dx, dy);
      if (d > max) { dx *= max / d; dy *= max / d; }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      target.x = dx / max; target.y = dy / max;
    };
    el.addEventListener('pointerdown', (e) => { id = e.pointerId; el.setPointerCapture(id); move(e); });
    el.addEventListener('pointermove', (e) => { if (e.pointerId === id) move(e); });
    const end = (e) => { if (e.pointerId !== id) return; id = null; target.x = target.y = 0; knob.style.transform = ''; };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  // Touch button that holds an action while pressed.
  bindButton(el, action) {
    const on = (e) => { e.preventDefault(); this.touch.held.add(action); };
    const off = () => this.touch.held.delete(action);
    el.addEventListener('pointerdown', on);
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => el.addEventListener(ev, off));
  }

  // Call once per frame before reading.
  poll() {
    const gp = [...(navigator.getGamepads ? navigator.getGamepads() : [])].find(Boolean);
    const p = this.pad;
    p.connected = !!gp;
    if (gp) {
      const ax = gp.axes, B = gp.buttons;
      p.lx = dz(ax[0] || 0); p.ly = dz(ax[1] || 0); p.rx = dz(ax[2] || 0); p.ry = dz(ax[3] || 0);
      p.lt = B[6] ? B[6].value : 0; p.rt = B[7] ? B[7].value : 0;
      p.a = !!(B[0] && B[0].pressed);
      p.buttons = B.map((b) => b.pressed);
      p.pad = gp;
    } else {
      p.lx = p.ly = p.rx = p.ry = p.lt = p.rt = 0; p.a = false; p.buttons = [];
    }
    this.prev = this.now;
    this.now = new Set();
    for (const [name, m] of Object.entries(ACTIONS)) {
      if (m.keys?.some((k) => this.keys.has(k)) || m.mouse?.some((b) => this.mouse.has(b)) ||
        m.pad?.some((i) => p.buttons[i]) || this.touch.held.has(name)) this.now.add(name);
    }
  }

  held(action) { return this.enabled && this.now.has(action); }
  pressed(action) { return this.now.has(action) && !this.prev.has(action) && (this.enabled || action === 'menu'); }
  padPressed(i) { return !!this.pad.buttons[i]; }

  takeWheel() { const w = this.wheel; this.wheel = 0; return w; }

  rumble(strength, ms) {
    const va = this.pad.pad?.vibrationActuator;
    if (va?.playEffect) va.playEffect('dual-rumble', { duration: ms, strongMagnitude: strength, weakMagnitude: strength }).catch(() => {});
  }

  // Control axes for a locomotion type.
  axes(type) {
    if (!this.enabled) return { pitch: 0, roll: 0, yaw: 0, throttle: 0, steer: 0, action: false, boost: false };
    const k = (c) => (this.keys.has(c) ? 1 : 0);
    const p = this.pad, t = this.touch;
    const boost = this.held('boost');
    let out;
    if (type === 'quad' || type === 'wing') {
      out = {
        pitch: pick(k('KeyW') - k('KeyS'), -p.ry, -t.r.y),
        roll: pick(k('KeyD') - k('KeyA'), p.rx, t.r.x),
        yaw: pick(k('KeyE') + k('ArrowRight') - k('KeyQ') - k('ArrowLeft'), p.lx, t.l.x),
        throttle: pick(k('Space') + k('ArrowUp') - k('KeyC') - k('ArrowDown') - k('ControlLeft'), -p.ly, type === 'wing' ? p.rt - p.lt : 0, -t.l.y),
        // Separate throttle sources so acro/3D modes can treat sticks as absolute and keys as incremental.
        thrKey: k('Space') + k('ArrowUp') - k('KeyC') - k('ArrowDown') - k('ControlLeft'),
        thrStick: pick(-p.ly, -t.l.y),
        stickActive: p.connected || t.l.x !== 0 || t.l.y !== 0,
      };
    } else {
      out = {
        throttle: pick(k('KeyW') + k('ArrowUp') - k('KeyS') - k('ArrowDown'), p.rt - p.lt, -p.ry, -t.r.y),
        steer: pick(k('KeyD') + k('ArrowRight') + k('KeyE') - k('KeyA') - k('ArrowLeft') - k('KeyQ'), p.lx, t.l.x),
        action: !!(k('Space') || p.a || t.held.has('action')),
      };
    }
    for (const key of Object.keys(out)) if (typeof out[key] === 'number') out[key] = clamp(out[key], -1, 1);
    out.boost = boost;
    return out;
  }
}
