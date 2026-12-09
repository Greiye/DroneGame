/* Models for the extra locomotion types: treads, motorcycle, legged walkers (biped, quadruped,
   spider, scorpion, centipede), avian wings, hovercraft, rolling ball, snake and pogo hopper.
   Forward is -Z, up is +Y. Each builder adds to `body` and fills `out` with animated parts.
   animateLoco() poses them from speed / turn / level so local and remote drones look alive. */
import * as THREE from 'three';

const cache = new Map();
const mat = (color, opts = {}) => {
  const k = color + JSON.stringify(opts);
  if (!cache.has(k)) cache.set(k, new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.3, ...opts }));
  return cache.get(k);
};
const box = (w, h, d, c, o) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c, o)); m.castShadow = true; return m; };
const cyl = (rt, rb, h, c, seg = 10, o) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat(c, o)); m.castShadow = true; return m; };
const at = (o, x, y, z) => { o.position.set(x, y, z); return o; };
const JOINT = '#5a606b', LEG = '#2b2f36';

// A leg: hip pivot -> upper segment -> knee pivot -> lower segment. `sprawl` legs stick out sideways
// (spiders), others hang down (animals). Returns { pivot, knee }.
function leg(parent, x, y, z, upper, lower, side, sprawl, color = LEG, thick = 0.025) {
  const pivot = new THREE.Group(); pivot.position.set(x, y, z);
  const knee = new THREE.Group();
  if (sprawl) {
    // Out to the side and up, then down to the ground.
    const u = box(upper, thick, thick, color); u.position.x = side * upper / 2; pivot.add(u);
    knee.position.set(side * upper, 0, 0); pivot.add(knee);
    const l = box(thick, lower, thick, color); l.position.y = -lower / 2; knee.add(l);
    pivot.rotation.z = side * 0.55; knee.rotation.z = -side * 0.55;
  } else {
    const u = box(thick * 1.3, upper, thick * 1.3, color); u.position.y = -upper / 2; pivot.add(u);
    knee.position.y = -upper; pivot.add(knee);
    knee.add(at(cyl(thick * 0.9, thick * 0.9, thick * 2, JOINT, 8), 0, 0, 0)).rotation.z = Math.PI / 2;
    const l = box(thick, lower, thick, color); l.position.y = -lower / 2; knee.add(l);
    knee.add(at(box(thick * 2.2, 0.02, thick * 3, '#111'), 0, -lower, -thick));
  }
  parent.add(pivot);
  return { pivot, knee, side, sprawl };
}

export function buildLocoMesh(t, ctx) {
  const { body, out, heavy, frameCol, accent } = ctx;
  out.legs = []; out.segments = []; out.wings = []; out.extra = {};
  const r = { half: new THREE.Vector3(0.25, 0.1, 0.35), top: 0.08, front: -0.3, bottom: -0.08 };
  if (t === 'treads') {
    body.add(at(box(0.5, heavy ? 0.2 : 0.16, 0.7, frameCol), 0, 0.06, 0));
    body.add(at(box(0.36, 0.08, 0.3, accent), 0, 0.18, 0.05));
    for (const sx of [-1, 1]) {
      body.add(at(box(0.14, 0.18, 0.86, '#161616'), sx * 0.32, -0.08, 0));
      for (let i = 0; i < 4; i++) {
        const w = cyl(0.07, 0.07, 0.15, '#3a3d42', 10); w.rotation.z = Math.PI / 2; w.position.set(sx * 0.32, -0.1, -0.3 + i * 0.2); body.add(w); out.wheels.push(w);
      }
    }
    r.half.set(0.38, 0.14, 0.43); r.top = 0.2; r.front = -0.36; r.bottom = -0.17;
  } else if (t === 'moto') {
    const lean = new THREE.Group(); body.add(lean); out.extra.lean = lean;
    lean.add(at(box(0.14, 0.16, 0.6, frameCol), 0, 0.06, 0));
    lean.add(at(box(0.16, 0.08, 0.28, accent), 0, 0.17, -0.02));
    lean.add(at(box(0.3, 0.02, 0.02, '#111'), 0, 0.2, -0.26));
    for (const z of [-0.34, 0.34]) {
      const w = new THREE.Group(); w.position.set(0, -0.09, z);
      const tire = cyl(0.15, 0.15, 0.07, '#141414', 18); tire.rotation.z = Math.PI / 2; w.add(tire);
      w.add(box(0.075, 0.2, 0.04, '#c9ced6'));
      lean.add(w); out.wheels.push(w);
    }
    r.half.set(0.1, 0.14, 0.48); r.top = 0.2; r.front = -0.36; r.bottom = -0.24;
  } else if (t === 'biped' || t === 'quadruped') {
    const quad = t === 'quadruped';
    body.add(at(box(quad ? 0.3 : 0.28, quad ? 0.16 : 0.22, quad ? 0.6 : 0.26, frameCol), 0, 0, 0));
    body.add(at(box(0.2, 0.06, quad ? 0.4 : 0.18, accent), 0, quad ? 0.11 : 0.14, 0));
    if (quad) { body.add(at(box(0.16, 0.14, 0.18, frameCol), 0, 0.06, -0.36)); body.add(at(box(0.04, 0.04, 0.22, frameCol), 0, 0.06, 0.38)).rotation.x = -0.6; }
    const L = quad ? 0.2 : 0.26;
    const hips = quad ? [[0.13, -0.24], [-0.13, -0.24], [0.13, 0.24], [-0.13, 0.24]] : [[0.1, 0], [-0.1, 0]];
    hips.forEach(([x, z], i) => { const l = leg(body, x, -0.06, z, L, L, x > 0 ? 1 : -1, false, LEG, quad ? 0.025 : 0.035); l.phase = quad ? [0, Math.PI, Math.PI, 0][i] : i * Math.PI; out.legs.push(l); });
    r.half.set(quad ? 0.17 : 0.15, quad ? 0.1 : 0.12, quad ? 0.32 : 0.15); r.top = quad ? 0.1 : 0.12; r.front = quad ? -0.45 : -0.14; r.bottom = -0.1;
    out.ride = L * 2 * 0.92 + 0.06;
  } else if (t === 'spider' || t === 'scorpion') {
    const scorp = t === 'scorpion';
    body.add(at(box(0.26, 0.1, scorp ? 0.44 : 0.3, frameCol), 0, 0, 0));
    body.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 8), mat(scorp ? '#6b4a1f' : frameCol)), 0, 0.02, 0.24)).scale.set(1, 0.6, 1.2);
    for (let i = 0; i < 4; i++) for (const sx of [-1, 1]) {
      const l = leg(body, sx * 0.12, 0, -0.14 + i * 0.1, 0.2, 0.2, sx, true, LEG, 0.018);
      l.pivot.rotation.y = sx * (-0.5 + i * 0.33);
      l.baseY = l.pivot.rotation.y;
      l.phase = (i % 2 ? Math.PI : 0) + (sx > 0 ? 0 : Math.PI);
      out.legs.push(l);
    }
    if (scorp) {
      // Claws and a segmented tail with a stinger.
      for (const sx of [-1, 1]) { const c = box(0.06, 0.04, 0.16, '#6b4a1f'); c.position.set(sx * 0.12, 0, -0.32); body.add(c); body.add(at(box(0.08, 0.03, 0.06, '#6b4a1f'), sx * 0.12, 0, -0.42)); }
      const tail = new THREE.Group(); tail.position.set(0, 0.04, 0.3); body.add(tail);
      let p = tail;
      for (let i = 0; i < 5; i++) { const seg = new THREE.Group(); seg.position.set(0, 0, i === 0 ? 0 : 0.08); seg.rotation.x = 0.45; seg.add(at(box(0.06, 0.05, 0.09, '#6b4a1f'), 0, 0, 0.04)); p.add(seg); out.segments.push(seg); p = seg; }
      const sting = cyl(0.0, 0.025, 0.1, '#d1d5db', 8); sting.rotation.x = -Math.PI / 2; sting.position.set(0, 0, 0.12); p.add(sting);
      out.extra.tail = out.segments;
    } else for (const sx of [-1, 1]) body.add(at(box(0.03, 0.03, 0.05, '#ff2a2a', { emissive: '#ff0000', emissiveIntensity: 1.5 }), sx * 0.05, 0.04, -0.16));
    r.half.set(0.2, 0.07, scorp ? 0.3 : 0.22); r.top = 0.06; r.front = scorp ? -0.24 : -0.16; r.bottom = -0.06;
    out.ride = 0.2;
  } else if (t === 'centipede') {
    body.add(at(box(0.18, 0.08, 0.16, frameCol), 0, 0, 0));
    body.add(at(box(0.05, 0.02, 0.12, accent), 0.07, 0.04, -0.06)).rotation.y = 0.5;
    body.add(at(box(0.05, 0.02, 0.12, accent), -0.07, 0.04, -0.06)).rotation.y = -0.5;
    for (let i = 0; i < 9; i++) {
      const seg = new THREE.Group(); seg.position.set(0, 0, 0.15 + i * 0.13); body.add(seg); out.segments.push(seg);
      seg.add(box(0.16, 0.07, 0.11, i % 2 ? frameCol : '#3a2d22'));
      for (const sx of [-1, 1]) { const l = leg(seg, sx * 0.07, 0, 0, 0.08, 0.08, sx, true, LEG, 0.012); l.phase = i * 0.9 + (sx > 0 ? 0 : Math.PI); out.legs.push(l); }
    }
    r.half.set(0.12, 0.06, 0.7); r.top = 0.05; r.front = -0.08; r.bottom = -0.06;
    out.ride = 0.11; out.halfOffsetZ = 0.55;
  } else if (t === 'cable') {
    // Short flat body on four pairs of hooked gripper feet that clamp round cables and pipes.
    body.add(at(box(0.16, 0.05, 0.42, frameCol), 0, 0, 0));
    body.add(at(box(0.12, 0.02, 0.3, accent), 0, 0.035, 0));
    for (let i = 0; i < 4; i++) for (const sx of [-1, 1]) {
      const l = leg(body, sx * 0.07, 0, -0.15 + i * 0.1, 0.06, 0.07, sx, true, '#3b3f46', 0.012);
      l.knee.add(at(new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.005, 4, 8, Math.PI * 1.4), mat('#c9ced6', { metalness: 0.8 })), 0, -0.07, 0));
      l.phase = i * 1.3 + (sx > 0 ? 0 : Math.PI); out.legs.push(l);
    }
    r.half.set(0.1, 0.05, 0.22); r.top = 0.03; r.front = -0.21; r.bottom = -0.05;
    out.ride = 0.1;
  } else if (t === 'sub') {
    // Torpedo hull with a sail and twin shrouded thrusters at the tail.
    const hull = cyl(0.13, 0.13, 0.8, '#2f3b3a', 14); hull.rotation.x = Math.PI / 2; body.add(hull);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 10), mat('#2f3b3a')); nose.scale.z = 1.3; body.add(at(nose, 0, 0, -0.4));
    body.add(at(box(0.05, 0.12, 0.18, '#26302f'), 0, 0.15, -0.08));
    body.add(at(box(0.36, 0.015, 0.08, accent), 0, 0, 0.32));
    for (const sx of [-1, 1]) {
      const duct = cyl(0.06, 0.06, 0.08, '#1d2524', 12); duct.rotation.x = Math.PI / 2; body.add(at(duct, sx * 0.16, 0, 0.36));
      const fan = new THREE.Group(); fan.position.set(sx * 0.16, 0, 0.36); fan.add(box(0.1, 0.012, 0.01, '#b8c0c8')); body.add(fan); out.props.push(fan);
    }
    out.spinAxis = 'z';
    r.half.set(0.14, 0.13, 0.5); r.top = 0.13; r.front = -0.55; r.bottom = -0.13;
  } else if (t === 'avian') {
    body.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8), mat(frameCol)), 0, 0, 0)).scale.set(0.9, 0.8, 1.6);
    body.add(at(cyl(0.0, 0.05, 0.12, '#e0b020', 8), 0, 0, -0.28)).rotation.x = -Math.PI / 2;
    body.add(at(box(0.18, 0.02, 0.16, accent), 0, 0.02, 0.28));
    for (const sx of [-1, 1]) {
      const pivot = new THREE.Group(); pivot.position.set(sx * 0.1, 0.06, -0.02);
      const w = box(0.55, 0.015, 0.22, '#e9e6df'); w.position.x = sx * 0.28; pivot.add(w);
      const tip = box(0.25, 0.012, 0.16, accent); tip.position.x = sx * 0.62; pivot.add(tip);
      body.add(pivot); out.wings.push({ pivot, side: sx });
    }
    r.half.set(0.16, 0.1, 0.26); r.top = 0.1; r.front = -0.25; r.bottom = -0.1;
  } else if (t === 'hover') {
    body.add(at(box(0.5, 0.12, 0.8, frameCol), 0, 0.04, 0));
    body.add(at(box(0.6, 0.1, 0.9, '#1d1d1d'), 0, -0.08, 0));
    const duct = cyl(0.2, 0.2, 0.06, '#333', 18); duct.rotation.x = Math.PI / 2; duct.position.set(0, 0.22, 0.32); body.add(duct);
    const fan = new THREE.Group(); fan.position.set(0, 0.22, 0.32); fan.add(box(0.36, 0.02, 0.03, '#ccc')); body.add(fan); out.props.push(fan); out.spinAxis = 'z';
    body.add(at(box(0.3, 0.06, 0.2, accent), 0, 0.13, -0.15));
    r.half.set(0.3, 0.12, 0.45); r.top = 0.12; r.front = -0.4; r.bottom = -0.13;
    out.ride = 0.32;
  } else if (t === 'ball') {
    const shell = new THREE.Group(); body.add(shell); out.extra.shell = shell;
    const sph = new THREE.Mesh(new THREE.SphereGeometry(0.26, 16, 12), mat('#9aa3ad', { transparent: true, opacity: 0.55, roughness: 0.2 })); shell.add(sph);
    for (let i = 0; i < 3; i++) { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.012, 6, 28), mat(accent)); ring.rotation.y = (i * Math.PI) / 3; shell.add(ring); }
    body.add(at(box(0.16, 0.12, 0.16, frameCol), 0, 0, 0));
    r.half.set(0.24, 0.24, 0.24); r.top = 0.08; r.front = -0.1; r.bottom = -0.24;
    out.ride = 0.26;
  } else if (t === 'snake') {
    body.add(at(box(0.14, 0.08, 0.2, frameCol), 0, 0, 0));
    for (const sx of [-1, 1]) body.add(at(box(0.02, 0.02, 0.02, '#ffd166', { emissive: '#ffb020', emissiveIntensity: 1.5 }), sx * 0.05, 0.04, -0.08));
    for (let i = 0; i < 10; i++) { const seg = new THREE.Group(); seg.position.set(0, 0, 0.17 + i * 0.12); body.add(seg); out.segments.push(seg); seg.add(box(0.12 - i * 0.006, 0.07, 0.12, i % 2 ? frameCol : accent)); }
    r.half.set(0.08, 0.05, 0.7); r.top = 0.05; r.front = -0.1; r.bottom = -0.05;
    out.ride = 0.06; out.halfOffsetZ = 0.55;
  } else if (t === 'hopper') {
    body.add(at(box(0.26, 0.2, 0.26, frameCol), 0, 0.05, 0));
    body.add(at(box(0.28, 0.05, 0.28, accent), 0, 0.17, 0));
    const spring = new THREE.Group(); spring.position.set(0, -0.06, 0); body.add(spring); out.extra.spring = spring;
    spring.add(at(new THREE.Mesh(new THREE.TorusKnotGeometry(0.05, 0.012, 40, 6, 1, 6), mat('#c9ced6', { metalness: 0.8 })), 0, -0.12, 0)).scale.set(1, 3, 1);
    spring.add(at(box(0.18, 0.03, 0.18, '#111'), 0, -0.3, 0));
    r.half.set(0.15, 0.13, 0.15); r.top = 0.19; r.front = -0.14; r.bottom = -0.1;
    out.ride = 0.42;
  }
  return r;
}

// Pose animated parts. s: { speed (m/s along ground), turn, level 0..1, dt, phase, air, sting }
export function animateLoco(out, s) {
  const t = out.type, dt = s.dt || 0;
  out.animPhase = (out.animPhase || 0) + dt * (2 + Math.min(14, s.speed * (t === 'biped' ? 2.4 : t === 'quadruped' ? 1.6 : 3.2)));
  const ph = out.animPhase, move = Math.min(1, s.speed / 1.2);
  for (const l of out.legs || []) {
    const a = ph + (l.phase || 0);
    if (l.sprawl) {
      l.pivot.rotation.y = (l.baseY || 0) + Math.sin(a) * 0.35 * move;
      l.pivot.rotation.z = l.side * (0.55 + Math.max(0, Math.cos(a)) * 0.35 * move);
    } else {
      l.pivot.rotation.x = Math.sin(a) * 0.6 * move;
      l.knee.rotation.x = Math.max(0, -Math.sin(a + 0.8)) * 0.9 * move;
    }
  }
  if (t === 'centipede' || t === 'snake') out.segments.forEach((seg, i) => {
    seg.position.x = Math.sin(ph * (t === 'snake' ? 0.8 : 0.4) - i * 0.7) * (t === 'snake' ? 0.08 : 0.03) * (0.3 + move) * Math.min(1, (i + 1) / 3);
    seg.rotation.y = Math.cos(ph * 0.8 - i * 0.7) * 0.25 * move;
  });
  if (out.extra.tail) out.extra.tail.forEach((seg, i) => { seg.rotation.x = 0.45 + (s.sting || 0) * (i < 3 ? 0.35 : -0.2) + Math.sin(ph * 0.3 + i) * 0.04; });
  for (const w of out.wings || []) {
    const flap = s.air ? Math.sin(performance.now() / 1000 * (8 + s.level * 10)) * (0.2 + s.level * 0.7) : -0.9;
    w.pivot.rotation.z = w.side * flap;
  }
  for (const w of out.wheels || []) if (t === 'treads' || t === 'moto') w.rotation.x -= s.signedSpeed * dt / (t === 'moto' ? 0.15 : 0.07);
  if (out.extra.lean) out.extra.lean.rotation.z += (-(s.turn || 0) * Math.min(1, s.speed / 6) * 0.45 - out.extra.lean.rotation.z) * Math.min(1, 6 * dt);
  if (out.extra.shell) out.extra.shell.rotation.x -= (s.signedSpeed || 0) * dt / 0.26;
  if (out.extra.spring) out.extra.spring.scale.y = 1 - Math.min(0.35, (s.compress || 0) * 2);
}
