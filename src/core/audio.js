/* Tiny synthesized sound effects (no audio files). */
let ctx = null, master = null, noiseBuf = null;
let motor = null;

export function initAudio() {
  if (ctx) { ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
  } catch (e) { return; }
  master = ctx.createGain();
  master.gain.value = 0.5;
  master.connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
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

export const sfx = {
  // pos: world-space source (omit for the player's own weapon, played full and centred).
  shot(big, pos) {
    if (!ctx) return;
    const s = spatial(pos);
    if (pos && (s.d > 220 || !shotVoice(s.k))) return;
    const dur = (big ? 0.35 : 0.15) * (pos ? 1 + Math.min(1.2, s.d / 60) : 1); // far shots ring out softer and longer
    noise(dur, (big ? 1800 : 3000) * (pos ? 0.25 + 0.75 * s.lp : 1), (big ? 0.9 : 0.5) * s.k, 'lowpass', s.pan);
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
