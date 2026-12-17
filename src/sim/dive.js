/* Headless, seeded sub dive: a Sparrow on Sub Thrusters in a canal, on a fixed 60 Hz step.

   The vertical and forward motion use the game's own numbers: the design's mass and float from
   parts.js, the generic water buoyancy and drag from bot.js, and the Sub locomotion's ballast,
   depth hold, thrust and battery draw from ballast.js (the same functions bot.js runs). Rapier is
   replaced by a plain semi-implicit Euler step on x (forward) and y (up); there is no rotation.

   controls(tick) returns the sub's axes for that step ({ throttle, dive, steer, boost }). The replay
   harness feeds it from the real Input class (keyboard and gamepad states the script records), so a
   broken binding (say, the pad's D-pad dive) shows up as a changed dive. Without controls, the
   script's inputs give the axes directly. No Math.random, no clock. */
import { part, computeStats, G, RHO_AIR } from '../bots/parts.js';
import { subDepthStep, subBallastForce, subThrust, subPower } from '../bots/ballast.js';

export const HZ = 60;
export const DT = 1 / HZ;
const r2 = (x) => Math.round(x * 100) / 100;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// The canal bed: straight lines between [x, y] points, flat beyond the ends.
function bedAt(bed, x) {
  if (x <= bed[0][0]) return bed[0][1];
  for (let i = 1; i < bed.length; i++) {
    const [x0, y0] = bed[i - 1], [x1, y1] = bed[i];
    if (x <= x1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return bed[bed.length - 1][1];
}

// Axes straight from the script, held until the next entry: { t, throttle?, dive?, boost? }.
function scriptedAxes(inputs) {
  const evs = inputs.map((e) => ({ ...e, tick: Math.round(e.t * HZ) })).sort((a, b) => a.tick - b.tick);
  const cur = { throttle: 0, dive: 0, steer: 0, boost: false };
  let i = 0;
  return (tick) => {
    while (i < evs.length && evs[i].tick <= tick) { const { t, tick: _, ...ax } = evs[i++]; Object.assign(cur, ax); }
    return { ...cur };
  };
}

export function runDive(script, { controls } = {}) {
  const design = { parts: script.sparrow.parts };
  const st = computeStats(design);
  const frame = part(design.parts.frame), L = part(design.parts.locomotion);
  if (L?.type !== 'sub') throw new Error('dive replay: the Sparrow needs Sub Thrusters');
  const m = st.mass, wl = script.water.line, bed = script.water.bed;
  const hh = Math.max(0.08, (script.sparrow.hullHalf ?? 0.1) * frame.scale * 1.4);
  const ctl = controls || scriptedAxes(script.inputs || []);
  const ticks = Math.round((script.duration ?? 30) * HZ);
  let x = script.sparrow.at?.[0] ?? 0, y = script.sparrow.at?.[1] ?? wl, vx = 0, vy = 0, depth = null, energy = 0;
  let minY = y, maxSink = 0, bedTouches = 0, onBed = false, reached = null, wetTicks = 0;
  const samples = [], every = Math.round((script.sampleEvery ?? 1) * HZ), target = script.reach;

  for (let tick = 0; tick < ticks; tick++) {
    const inp = ctl(tick) || {};
    const sub = clamp((wl - (y - hh)) / (2 * hh), 0, 1);
    let Fx = 0, Fy = -m * G, power = 1;
    // bot.js, every frame in water: buoyancy, water drag.
    const sp = Math.hypot(vx, vy);
    const floatF = (frame.float + (L.float || 0)) * G * sub;
    if (sub > 0) { Fy += floatF; const k = (m * 2.2 + sp * 0.8) * sub; Fx -= vx * k; Fy -= vy * k; }
    const cda = (L.cda || 0.06) * frame.scale;
    if (sp > 0.1) { const k = 0.5 * RHO_AIR * cda * sp; Fx -= vx * k; Fy -= vy * k; }
    // The Sub locomotion: ballast and depth hold once it is properly wet.
    if (sub > 0.3) {
      wetTicks++;
      depth ??= y;
      depth = subDepthStep(depth, inp.dive, DT, { floor: bedAt(bed, x) + 0.35, y, wl });
      Fy += subBallastForce({ m, G, floatF, depth, y, vy, submerged: sub }) * sub;
      const T = subThrust(inp.throttle, L.thrust, inp.boost);
      Fx += T;
      power = subPower(T, inp.dive);
    } else depth = null;
    vx += (Fx / m) * DT; vy += (Fy / m) * DT;
    x += vx * DT; y += vy * DT;
    const g = bedAt(bed, x);
    if (y - hh < g) { y = g + hh; if (vy < 0) vy = 0; if (!onBed) bedTouches++; onBed = true; } else onBed = false;
    energy += power * DT;
    minY = Math.min(minY, y); maxSink = Math.max(maxSink, -vy);
    if (target != null && reached == null && y <= target) reached = r2((tick + 1) * DT);
    if ((tick + 1) % every === 0) samples.push([r2((tick + 1) * DT), r2(y), depth == null ? null : r2(depth), r2(x)]);
  }
  return {
    name: script.name, seed: script.seed, seconds: r2(ticks * DT), ticks,
    design: { mass: r2(m), topSpeed: r2(st.topSpeed), endurance: r2(st.endurance), sealed: st.sealed },
    final: { x: r2(x), y: r2(y), vx: r2(vx), vy: r2(vy), setpoint: depth == null ? null : r2(depth) },
    deepest: r2(wl - minY), maxSinkRate: r2(maxSink), reachedTarget: reached, bedTouches,
    wetSeconds: r2(wetTicks * DT), energyJ: r2(energy), batteryUsedPct: r2((energy / st.energy) * 100),
    samples,
  };
}
