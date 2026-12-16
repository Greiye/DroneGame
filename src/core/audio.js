/* Tiny synthesized sound effects (no audio files). */
let ctx = null, master = null, noiseBuf = null, uwf = null, uwOn = false;
let motor = null;

export function initAudio() {
  if (ctx) { if (ctx.state !== 'running') ctx.resume().catch(() => {}); return; }
  // iPhone: play through the ring / silent switch like a game, not like a ringtone (Safari 16.4+).
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* older Safari */ }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
  } catch (e) { return; }
  master = ctx.createGain();
  master.gain.value = 0.5;
  // Everything passes a lowpass that closes when the listener is under the water.
  uwf = ctx.createBiquadFilter(); uwf.type = 'lowpass'; uwf.frequency.value = 20000; uwf.Q.value = 0.7;
  master.connect(uwf); uwf.connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}

// Underwater: muffle everything (a smooth sweep, so diving sounds like going under).
export function setUnderwater(on) {
  if (!uwf || on === uwOn) return;
  uwOn = on;
  uwf.frequency.cancelScheduledValues(ctx.currentTime);
  uwf.frequency.setTargetAtTime(on ? 520 : 20000, ctx.currentTime, on ? 0.06 : 0.12);
}

// Listener for positional one-shots: the active camera (set once from main).
let ear = null;
export function setListener(cam) { ear = cam; }
const _m = [];
// Distance falloff, air absorption (muffling) and stereo pan for a world-space source.
function spatial(pos) {
  if (!pos || !ear) return { k: 1, lp: 1, pan: 0 };
  const e = ear.matrixWorld.elements, dx = pos.x - e[12], dy = pos.y - e[13], dz = pos.z - e[14];
  const d = Math.hypot(dx, dy, dz);
  const k = 1 / (1 + (d / 12) ** 1.6); // ~0.5 at 12 m, ~0.1 at 50 m, ~0.03 at 100 m
  const pan = d > 0.5 ? Math.max(-1, Math.min(1, (dx * e[0] + dy * e[1] + dz * e[2]) / d)) * Math.min(1, d / 6) * 0.8 : 0;
  return { k, lp: 1 / (1 + d / 35), pan, d };
}
// Gunfire voice budget: overlapping distant shots fold into a few voices instead of stacking up.
const shotTimes = [];
function shotVoice(k) {
  const t = ctx.currentTime;
  while (shotTimes.length && t - shotTimes[0] > 0.25) shotTimes.shift();
  if (shotTimes.length >= 5 && k < 0.6) return false;
  shotTimes.push(t);
  return true;
}

function noise(dur, freq, gain, type = 'lowpass', pan = 0) {
  if (!ctx || gain < 0.004) return;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const f = ctx.createBiquadFilter();
  f.type = type; f.frequency.value = freq;
  const g = ctx.createGain();
  const t = ctx.currentTime;
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(f); f.connect(g);
  if (pan && ctx.createStereoPanner) { const sp = ctx.createStereoPanner(); sp.pan.value = pan; g.connect(sp); sp.connect(master); } else g.connect(master);
  src.start(t, Math.random()); src.stop(t + dur);
}

// A pitched blip: osc type, start/end frequency, length, gain, pan, start delay.
function tone(f0, f1, dur, gain, type = 'sine', pan = 0, delay = 0) {
  if (!ctx || gain < 0.004) return;
  const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + delay;
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + Math.min(0.01, dur / 4)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g);
  if (pan && ctx.createStereoPanner) { const sp = ctx.createStereoPanner(); sp.pan.value = pan; g.connect(sp); sp.connect(master); } else g.connect(master);
  o.start(t); o.stop(t + dur + 0.02);
}
const later = (ms, fn) => setTimeout(fn, ms);
let uiLast = 0;

export const sfx = {
  // ---- body & movement ----
  step(k = 1, wet = false) { noise(0.07, wet ? 900 : 380 + Math.random() * 160, 0.16 * k, 'lowpass', (Math.random() - 0.5) * 0.2); noise(0.04, 2600, 0.035 * k, 'highpass'); if (wet) noise(0.12, 1800, 0.06 * k, 'bandpass'); },
  jump() { noise(0.08, 500, 0.12); noise(0.1, 3000, 0.03, 'highpass'); },
  land(k = 1) { noise(0.16, 260, 0.35 * Math.min(1.5, k)); noise(0.05, 2000, 0.06 * k, 'highpass'); },
  whoosh(k = 1) { noise(0.28, 1400, 0.12 * k, 'bandpass'); },
  slide() { noise(0.6, 700, 0.12, 'bandpass'); },
  ladder() { tone(520 + Math.random() * 80, 300, 0.09, 0.06, 'triangle'); noise(0.04, 3000, 0.04, 'highpass'); },
  splash(k = 1) { noise(0.5, 1200, 0.3 * k, 'bandpass'); noise(0.25, 400, 0.2 * k); },
  // ---- weapons ----
  dry() { tone(2400, 1800, 0.03, 0.08, 'square'); },
  magOut() { tone(900, 600, 0.05, 0.08, 'square'); noise(0.06, 2500, 0.08, 'highpass'); },
  magIn() { noise(0.05, 1800, 0.14, 'bandpass'); tone(700, 500, 0.04, 0.1, 'square', 0, 0.03); },
  magCheck() { noise(0.04, 2600, 0.06, 'highpass'); tone(820, 700, 0.03, 0.05, 'square'); }, // magazine half out, a look
  boltLoad() { noise(0.025, 3200, 0.07, 'bandpass'); tone(1400, 1100, 0.02, 0.04, 'square'); }, // one bolt thumbed in
  magDrop() { later(220, () => { noise(0.07, 900, 0.12, 'lowpass'); tone(260, 180, 0.05, 0.06, 'triangle'); }); }, // the old magazine hits the ground
  rack() { noise(0.05, 2200, 0.12, 'bandpass'); later(90, () => { noise(0.05, 1500, 0.14, 'bandpass'); tone(500, 380, 0.04, 0.08, 'square'); }); },
  swap() { noise(0.12, 900, 0.08, 'bandpass'); tone(1200, 900, 0.03, 0.04, 'square', 0, 0.08); },
  pin() { tone(3200, 2600, 0.05, 0.06, 'triangle'); noise(0.04, 4000, 0.04, 'highpass'); },
  slash() { noise(0.18, 2500, 0.14, 'bandpass'); },
  // ---- items ----
  pickup() { noise(0.08, 1600, 0.1, 'bandpass'); tone(660, 880, 0.08, 0.05, 'triangle', 0, 0.05); },
  bandage() { noise(0.35, 3000, 0.12, 'highpass'); later(450, () => noise(0.3, 2600, 0.1, 'highpass')); },
  healed() { tone(523, 523, 0.14, 0.06, 'sine'); tone(784, 784, 0.22, 0.05, 'sine', 0, 0.12); },
  graft() { tone(180, 420, 0.18, 0.06, 'sawtooth'); tone(1500, 1500, 0.03, 0.05, 'square', 0, 0.18); },
  thud(k = 1) { tone(110, 50, 0.18, 0.3 * k); noise(0.08, 500, 0.15 * k); },
  // ---- machines & drones ----
  servo(k = 1) { tone(220, 520, 0.35 * k, 0.05, 'sawtooth'); tone(240, 560, 0.35 * k, 0.03, 'square'); },
  clamp() { tone(400, 180, 0.08, 0.1, 'square'); noise(0.05, 2000, 0.1, 'bandpass'); },
  ping() { tone(1250, 1180, 1.1, 0.07, 'sine'); tone(2500, 2400, 0.4, 0.015, 'sine', 0, 0.02); },
  launch() { tone(160, 900, 0.5, 0.06, 'sawtooth'); noise(0.4, 1500, 0.08, 'bandpass'); },
  twang() { tone(220, 140, 0.12, 0.08, 'triangle'); noise(0.08, 1800, 0.06, 'bandpass'); },
  lantern() { tone(988, 988, 0.4, 0.05, 'triangle'); tone(1319, 1319, 0.5, 0.04, 'triangle', 0, 0.12); },
  short() { for (let i = 0; i < 5; i++) later(i * 60 + Math.random() * 40, () => noise(0.04, 5000, 0.12, 'highpass')); },
  // ---- slate / UI ----
  key() { noise(0.018, 3500 + Math.random() * 2000, 0.05, 'bandpass'); },
  ok() { tone(880, 880, 0.08, 0.06, 'square'); tone(1320, 1320, 0.12, 0.05, 'square', 0, 0.09); },
  fail() { tone(300, 200, 0.25, 0.08, 'square'); },
  alarm() { tone(880, 660, 0.18, 0.06, 'square'); tone(880, 660, 0.18, 0.06, 'square', 0, 0.22); },
  ui(kind = 'click') {
    const t = performance.now(); if (t - uiLast < 25) return; uiLast = t;
    if (kind === 'hover') tone(1800, 1800, 0.025, 0.015, 'triangle');
    else if (kind === 'open') { tone(420, 840, 0.12, 0.04, 'triangle'); }
    else if (kind === 'close') { tone(840, 420, 0.12, 0.04, 'triangle'); }
    else { tone(1100, 900, 0.04, 0.05, 'square'); }
  },
  // State cues (the Loom, its Eye, the Briars, the Shepherd, lance marks): short, distinct, quiet.
  loomIn() { tone(1760, 220, 0.7, 0.05, 'sine'); noise(0.8, 5200, 0.05, 'highpass'); tone(110, 110, 0.9, 0.04, 'triangle', 0, 0.3); },
  loomOut() { tone(220, 1320, 0.35, 0.05, 'sine'); noise(0.18, 3000, 0.06, 'bandpass'); },
  eye() { tone(7800, 7600, 0.5, 0.012, 'sine'); noise(0.25, 6000, 0.05, 'highpass'); tone(60, 60, 0.3, 0.05, 'square', 0, 0.05); },
  briar(k = 1) { for (let i = 0; i < 4; i++) later(i * 45 + Math.random() * 30, () => noise(0.03, 900 + Math.random() * 700, 0.08 * k, 'bandpass')); tone(55, 48, 0.4, 0.06 * k, 'sawtooth'); },
  shepNote() { tone(196, 196, 0.35, 0.05, 'triangle'); tone(233, 233, 0.5, 0.045, 'triangle', 0, 0.3); },
  shepLearn() { tone(392, 392, 0.3, 0.05, 'sawtooth'); tone(311, 311, 0.3, 0.05, 'sawtooth', 0, 0.28); tone(196, 190, 0.7, 0.06, 'sawtooth', 0, 0.56); },
  mark() { tone(2800, 3600, 0.07, 0.035, 'sine'); tone(3400, 2400, 0.12, 0.03, 'sine', 0, 0.09); },
  toast() { tone(1046, 1046, 0.07, 0.025, 'triangle'); },

  // pos: world-space source (omit for the player's own weapon, played full and centred).
  shot(big, pos) {
    if (!ctx) return;
    const s = spatial(pos);
    if (pos && (s.d > 220 || !shotVoice(s.k))) return;
    const dur = (big ? 0.35 : 0.15) * (pos ? 1 + Math.min(1.2, s.d / 60) : 1); // far shots ring out softer and longer
    noise(dur, (big ? 1800 : 3000) * (pos ? 0.25 + 0.75 * s.lp : 1), (big ? 0.9 : 0.5) * s.k, 'lowpass', s.pan);
  },
  // A crossbow loosing: string thrum and the clack of the lock (heavy: a bigger prod). pos as for shot().
  bolt(heavy, pos) {
    if (!ctx) return;
    const s = spatial(pos);
    if (pos && (s.d > 140 || !shotVoice(s.k))) return;
    const k = s.k * (heavy ? 1 : 0.75);
    tone(heavy ? 150 : 210, heavy ? 85 : 130, heavy ? 0.16 : 0.1, 0.16 * k, 'triangle', s.pan);
    noise(heavy ? 0.07 : 0.05, (heavy ? 1500 : 2200) * (pos ? 0.4 + 0.6 * s.lp : 1), 0.22 * k, 'bandpass', s.pan);
    noise(0.03, 3800, 0.06 * k, 'highpass', s.pan);
  },
  explosion(dist = 0) { const k = 1 / (1 + dist / 40); noise(1.6, 400, 1.2 * k); noise(0.4, 2000, 0.5 * k); },
  hit() { noise(0.06, 5000, 0.3, 'highpass'); },
  beep() {
    if (!ctx) return;
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
    o.frequency.value = 1800; g.gain.setValueAtTime(0.2, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.12);
  },
  crash() { noise(0.5, 900, 0.8); },
  // Your own body taking a hit (heard through the headset): low thud.
  bodyHit(k = 1) {
    if (!ctx) return;
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
    o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.25);
    g.gain.setValueAtTime(0.9 * k, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.3);
    noise(0.12, 600, 0.6 * k);
  },
  heartbeat(k = 1) {
    if (!ctx) return;
    for (const [dt, a] of [[0, 1], [0.16, 0.7]]) {
      const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + dt;
      o.frequency.setValueAtTime(60, t); o.frequency.exponentialRampToValueAtTime(35, t + 0.12);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.6 * k * a, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.18);
    }
  },
};

// Continuous motor / engine hum. level 0..1, kind changes timbre.
export function motorSound(level, kind = 'quad', saw = false, pan = 0) {
  if (!ctx) return;
  if (!motor) {
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    const o2 = ctx.createOscillator(); o2.type = 'square';
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900;
    const g = ctx.createGain(); g.gain.value = 0;
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    o.connect(f); o2.connect(f); f.connect(g);
    if (p) { g.connect(p); p.connect(master); } else g.connect(master);
    o.start(); o2.start();
    motor = { o, o2, f, g, p };
  }
  const base = { quad: 140, wing: 110, wheels: 55, boat: 70 }[kind] || 100;
  const t = ctx.currentTime;
  motor.o.frequency.setTargetAtTime(base + level * base * 1.6, t, 0.05);
  motor.o2.frequency.setTargetAtTime(saw ? 95 + level * 60 : (base + level * base * 1.6) * 0.5, t, 0.05);
  motor.g.gain.setTargetAtTime(level <= 0 ? 0 : 0.02 + level * 0.07 + (saw ? 0.06 : 0), t, 0.08);
  motor.p?.pan.setTargetAtTime(pan, t, 0.05);
}

export function silenceMotor() { if (motor) motor.g.gain.setTargetAtTime(0, ctx.currentTime, 0.1); }
