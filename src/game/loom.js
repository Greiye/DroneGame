/* T6 (TETHER.md §6, first cut): the Loom-Weaver.
   Crown-Web junction boxes sit on a few building faces. With the slate in hand, hold the interact key at one
   to plug in: the operator's body stays where it is, crouched at the box, and the view drops into the Loom —
   a point cloud of the ward (cold cyan dust, densest on edges, fading to black), live nodes as cyan sparks,
   Falconers amber, machines ember red only near a live node or while they are hunting (their Song).
   Fly within LOOM_R of the junction. At a node, cast a Hex (Thread pays; Trace builds):
     1 Lure     a false ping at the node: machines within 40 m go to look
     2 Scramble 5 s of optic static on every machine within 22 m of the node
     3 Arc-Surge a current through the node (14 m in water, 6 m dry) that hurts what stands in it
   Loom Trace decays slowly; past 40 Briars grow toward the junction (shards, static); at 100 the Host
   sends a Fetch to the body. G cuts the thread (Trace gone, the junction burnt out). R unplugs; being hurt
   unplugs you. Host effects go through applyHack so they work for a client weaver. */
import * as THREE from 'three';
import { sfx } from '../core/audio.js';
import { raycast } from '../core/physics.js';

const LOOM_R = 120, MAX_PTS = 160000;
const HEX = [
  { id: 'lure', name: 'Lure', cost: 25, trace: 18, rank: 0 },
  { id: 'scram', name: 'Scramble', cost: 35, trace: 25, rank: 1 },
  { id: 'arc', name: 'Arc-Surge', cost: 50, trace: 35, rank: 2 },
  { id: 'eye', name: 'Eye', cost: 10, trace: 6, rank: 1 },
  { id: 'sluice', name: 'Sluice', cost: 30, trace: 20, rank: 2 },
];
// Weaver ranks: casts that landed, kept across runs on this device. Each rank opens Hexes; a Master's
// Thread comes back faster and every Hex costs less.
export const RANKS = [
  { name: 'Carder', at: 0 }, { name: 'Spinner', at: 5 }, { name: 'Weaver', at: 15 }, { name: 'Master of the Loom', at: 40 },
];
const RANK_KEY = 'skydrone.loom';
const EYE_DRAIN = 3, EYE_R = 60, SLUICE_R = 45, SLUICE_T = 90;

const VERT = `
attribute vec3 color; attribute float size; attribute float loose;
uniform float time, pr, near;
varying vec3 vC; varying float vF;
void main() {
  vec3 p = position;
  float h = fract(sin(dot(position.xz, vec2(12.9898, 78.233))) * 43758.5453);
  p.y += loose * mod(time * (0.25 + h * 0.4) + h * 6.0, 4.0);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float d = -mv.z;
  vF = (1.0 - smoothstep(near * 0.25, near, d)) * (loose > 0.0 ? 1.0 - mod(time * (0.25 + h * 0.4) + h * 6.0, 4.0) / 4.0 : 1.0);
  vC = color;
  gl_PointSize = size * pr * clamp(40.0 / max(d, 0.5), 0.6, 9.0);
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = `
varying vec3 vC; varying float vF;
void main() {
  vec2 c = gl_PointCoord - 0.5; float r = dot(c, c);
  if (r > 0.25) discard;
  gl_FragColor = vec4(vC * vF * (1.0 - r * 3.2), 1.0);
}`;

function pointsMat(pr) {
  return new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, depthTest: false,
    blending: THREE.AdditiveBlending, uniforms: { time: { value: 0 }, pr: { value: pr }, near: { value: LOOM_R } },
  });
}

export class Loom {
  constructor(game, hud, rnd = Math.random) {
    this.game = game; this.hud = hud; this.r = rnd;
    this.active = false; this.thread = 100; this.trace = 0; this.hex = 0; this.briars = []; this.fetchSent = 0;
    this.cam = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.1, 400);
    this.scene = null; this.junctions = []; this.cams = []; this.eye = null; this.ray = raycast;
    try { this.casts = JSON.parse(localStorage.getItem(RANK_KEY) || '{}').casts | 0; } catch { this.casts = 0; }
    this.place();
  }

  // ---------- junction boxes ----------
  place() {
    const w = this.game.world, r = this.r;
    const pool = (w.buildings || []).filter((b) => !b.kit && b.h > 5 && !b.wrecked);
    const n = Math.min(pool.length, 6 + Math.floor(r() * 5));
    const boxGeo = new THREE.BoxGeometry(0.55, 0.75, 0.22), ledGeo = new THREE.BoxGeometry(0.08, 0.08, 0.04);
    const boxMat = new THREE.MeshStandardMaterial({ color: '#4a5056', roughness: 0.6, metalness: 0.5 });
    this.ledMat = new THREE.MeshBasicMaterial({ color: '#4fe8ff' });
    const deadMat = new THREE.MeshBasicMaterial({ color: '#301010' });
    this.deadMat = deadMat;
    for (let i = 0; i < n; i++) {
      const k = Math.floor(r() * pool.length), b = pool.splice(k, 1)[0];
      const lx = (r() - 0.5) * b.hx * 1.2, pos = b.toWorld(lx, -b.hz - 0.13, 1.35);
      const g = new THREE.Group();
      const box = new THREE.Mesh(boxGeo, boxMat), led = new THREE.Mesh(ledGeo, this.ledMat);
      led.position.set(0.16, 0.26, -0.12);
      g.add(box, led); g.position.copy(pos); g.rotation.y = b.yaw;
      // A conduit running up the wall from the box.
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, Math.max(1, b.hp - 1.4), 5), boxMat);
      pipe.position.set(-0.18, (Math.max(1, b.hp - 1.4)) / 2 + 0.3, 0.02); g.add(pipe);
      this.game.scene.add(g);
      const stand = b.toWorld(lx, -b.hz - 0.9, 0);
      this.junctions.push({ pos, stand, group: g, led, b, dead: false });
    }
    // Crown-Web CCTV: small domes high on building corners (red eye). The Eye Hex looks through them.
    const domeGeo = new THREE.SphereGeometry(0.2, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), armGeo = new THREE.BoxGeometry(0.06, 0.06, 0.4);
    const domeMat = new THREE.MeshStandardMaterial({ color: '#20262b', roughness: 0.25, metalness: 0.6 }), eyeMat = new THREE.MeshBasicMaterial({ color: '#ff2a1c' });
    const nc = Math.min(pool.length, 4 + Math.floor(r() * 5));
    for (let i = 0; i < nc; i++) {
      const b = pool.splice(Math.floor(r() * pool.length), 1)[0], sx = r() < 0.5 ? -1 : 1;
      const y = Math.min(b.h - 0.5, 4.5 + r() * 2), pos = b.toWorld(sx * (b.hx - 0.3), -b.hz - 0.45, y);
      const g = new THREE.Group();
      const dome = new THREE.Mesh(domeGeo, domeMat); dome.rotation.x = Math.PI; // hanging
      const arm = new THREE.Mesh(armGeo, domeMat); arm.position.set(0, 0.03, 0.22);
      const led = new THREE.Mesh(ledGeo, eyeMat); led.position.set(0, -0.12, -0.12);
      g.add(dome, arm, led); g.position.copy(pos); g.rotation.y = b.yaw; this.game.scene.add(g);
      // Look out from the face and a little along it, toward the street.
      const aim = b.toWorld(-sx * b.hx * 0.2, -b.hz - 10, 0);
      this.cams.push({ pos, group: g, b, yaw: Math.atan2(pos.x - aim.x, pos.z - aim.z) });
    }
    // The other live nodes the Loom can reach: payphones (speakers on the Crown-Web) and the domes.
    this.nodes = [...this.junctions.map((j) => ({ pos: j.pos, j })), ...this.cams.map((c) => ({ pos: c.pos, cam: c })),
      ...(w.payphones || []).map((p) => ({ pos: p.pos.clone().setY(p.pos.y + 1.6) }))];
  }

  near(h) {
    if (!h || h.weapon !== 'hack' || this.active) return null;
    return this.junctions.find((j) => !j.dead && Math.hypot(j.pos.x - h.pos.x, j.pos.z - h.pos.z) < 1.9 && Math.abs(j.pos.y - h.pos.y - 1) < 2.2) || null;
  }

  // ---------- the point cloud ----------
  // The cloud is sampled in slices in the background (loom update), so plugging in never stalls a frame.
  build() { if (this.scene) return; const g = this.gen ||= this.buildGen(); while (!g.next().done); }
  buildSome(ms) { if (this.scene) return; const g = this.gen ||= this.buildGen(), t = performance.now(); while (performance.now() - t < ms) if (g.next().done) return; }
  *buildGen() {
    const w = this.game.world, r = this.r; let P = [], C = [], S = [], L = [];
    const push = (x, y, z, c, s, l = 0) => { if (P.length / 3 >= MAX_PTS) return; P.push(x, y, z); C.push(c[0], c[1], c[2]); S.push(s); L.push(l); };
    const cy = [0.12, 0.42, 0.62], edge = [0.3, 0.75, 1.0];
    // The ground: a sparse haze, darker; water reads a little brighter and bluer.
    const B = w.bounds || 245;
    for (let i = 0; i < 22000; i++) {
      const x = (r() * 2 - 1) * B, z = (r() * 2 - 1) * B, wl = w.waterLevelAt?.(x, z) ?? -Infinity;
      const y = Math.max(w.groundAt(x, z), wl);
      push(x, y + 0.05, z, wl > -Infinity ? [0.1, 0.42, 0.75] : [0.09, 0.28, 0.4], 1.1, r() < 0.02 ? 1 : 0);
      if (i % 2000 === 1999) yield;
    }
    const J = () => (r() - 0.5) * 0.12;
    for (const b of w.buildings || []) {
      yield;
      if (b.wrecked) continue;
      const H = b.h, hx = b.hx, hz = b.hz;
      const put = (lx, lz, y, c, sz, l = 0) => { const v = b.toWorld(lx + J(), lz + J(), y + J()); push(v.x, v.y, v.z, c, sz, l); };
      const dim = (k) => [cy[0] * k, cy[1] * k, cy[2] * k];
      // Corners: dense, scattered along the edge (not a dotted line), brighter.
      for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) for (let i = 0, n = H * 3.2; i < n; i++) put(sx * hx, sz * hz, r() * H, r() < 0.5 ? edge : dim(1.2), 1.1 + r() * 0.6);
      // Roof rim dense; floor lines faint and broken.
      const rim = (yy, n, c, sz) => { const per = (hx + hz) * 4; for (let i = 0; i < n; i++) { let u = r() * per; if (u < 2 * hx) put(u - hx, -hz, yy, c, sz); else if ((u -= 2 * hx) < 2 * hx) put(u - hx, hz, yy, c, sz); else if ((u -= 2 * hx) < 2 * hz) put(-hx, u - hz, yy, c, sz); else put(hx, u - 2 * hz - hz, yy, c, sz); } };
      const per = (hx + hz) * 4;
      rim(H, per * 2.4, edge, 1.2); rim(0, per * 1.2, dim(1), 1);
      for (let y = 3; y < H - 1; y += 3) if (r() < 0.6) rim(y, per * 0.5 * r(), dim(0.7), 0.8);
      // Dust over the faces, thinning upward from the street.
      const nf = Math.min(1400, per * H * 0.11);
      for (let i = 0; i < nf; i++) {
        const side = Math.floor(r() * 4), t = r() * 2 - 1, y = H * Math.pow(r(), 1.4);
        const c = dim(0.8 + r() * 0.7), sz = 0.8 + r() * 0.5, l = r() < 0.03 ? 1 : 0;
        if (side === 0) put(t * hx, -hz, y, c, sz, l); else if (side === 1) put(t * hx, hz, y, c, sz, l); else if (side === 2) put(-hx, t * hz, y, c, sz, l); else put(hx, t * hz, y, c, sz, l);
      }
    }
    // Low preset (older phones): keep one point in two; the ward still reads, the fill rate halves.
    if (this.game.perfLow) {
      const k = (a, n) => a.filter((_, i) => Math.floor(i / n) % 2 === 0);
      P = k(P, 3); C = k(C, 3); S = k(S, 1); L = k(L, 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
    geo.setAttribute('size', new THREE.Float32BufferAttribute(S, 1));
    geo.setAttribute('loose', new THREE.Float32BufferAttribute(L, 1));
    const pr = Math.min(devicePixelRatio || 1, 2);
    this.mat = pointsMat(pr);
    this.cloud = new THREE.Points(geo, this.mat); this.cloud.frustumCulled = false;
    // Dynamic layer: machines (ember), Falconers (amber), nodes (cyan sparks), Briars (black-red).
    const D = 6000;
    this.dyn = new THREE.BufferGeometry();
    this.dyn.setAttribute('position', new THREE.BufferAttribute(new Float32Array(D * 3), 3));
    this.dyn.setAttribute('color', new THREE.BufferAttribute(new Float32Array(D * 3), 3));
    this.dyn.setAttribute('size', new THREE.BufferAttribute(new Float32Array(D), 1));
    this.dyn.setAttribute('loose', new THREE.BufferAttribute(new Float32Array(D), 1));
    this.dynMax = D;
    this.dynPts = new THREE.Points(this.dyn, pointsMat(pr)); this.dynPts.frustumCulled = false;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#000000');
    this.scene.add(this.cloud, this.dynPts);
    this.count = P.length / 3;
  }

  // ---------- plug in / unplug ----------
  enter(j) {
    const h = this.game.human;
    this.build();
    this.active = true; this.j = j; this.hp0 = h.hp; this.t = 0;
    this.cam.position.copy(j.pos).add(new THREE.Vector3(0, 2, 0));
    const out = j.b.toWorld(0, -j.b.hz - 10, 0); this.yaw = Math.atan2(j.pos.x - out.x, j.pos.z - out.z); this.pitch = -0.15;
    this.cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    this.ui(true);
    sfx.loomIn();
    this.hud?.toast('Plugged into the Crown-Web · the Loom', 1600);
  }
  exit(msg) {
    if (!this.active) return;
    this.exitEye();
    this.active = false; this.ui(false); sfx.loomOut();
    if (msg) this.hud?.toast(msg, 1800);
  }
  cut() {
    const j = this.j;
    this.trace = 0; this.briars.length = 0;
    if (j) { j.dead = true; j.led.material = this.deadMat; }
    this.exit('Thread cut · the Briars die with it · that junction is burnt out');
  }

  ui(on) {
    let el = document.getElementById('loom');
    if (!el && on) {
      el = document.createElement('div'); el.id = 'loom';
      el.innerHTML = '<div class="tears"></div><pre class="read"></pre>';
      document.body.appendChild(el);
      const st = document.createElement('style');
      st.textContent = `#loom{position:fixed;inset:0;pointer-events:none;z-index:6;font:13px/1.35 'VT323','Courier New',monospace;color:#6fe6ff;text-shadow:0 0 6px #1cb8ff}
#loom .read{position:absolute;left:16px;bottom:16px;margin:0;white-space:pre-wrap;max-width:min(560px,calc(100vw - 32px));background:#000a;padding:8px 10px;border:1px solid #1d6b80}
#loom .tears{position:absolute;inset:0;background:repeating-linear-gradient(90deg,transparent 0 37px,#4fe8ff22 37px 38px,transparent 38px 91px,#4fe8ff14 91px 93px);opacity:var(--tear,0.2);mix-blend-mode:screen;animation:loomflick .18s steps(2) infinite}
#loom.hot .read{color:#ff6a5a;border-color:#80241d;text-shadow:0 0 6px #ff2a1c}
body.in-loom #hud>*:not(#toast):not(#poster):not(#hint){visibility:hidden}
body.loom-eye canvas{filter:grayscale(1) contrast(1.35) brightness(1.1) sepia(.25) hue-rotate(60deg)}
body.loom-eye #loom .tears{background:repeating-linear-gradient(0deg,transparent 0 2px,#0006 2px 4px);opacity:.6;animation:none}
body.loom-eye #loom::after{content:'';position:absolute;inset:0;box-shadow:inset 0 0 160px #000}
@keyframes loomflick{50%{transform:translateX(3px)}}`;
      document.head.appendChild(st);
    }
    if (el) el.hidden = !on;
    document.body.classList.toggle('in-loom', !!on);
  }

  // ---------- per-frame (operator input) ----------
  control(dt, hin) {
    const h = this.game.human;
    if (!h?.alive) return this.exit('The body is down · the Loom lets go');
    if (h.hp < this.hp0 - 0.5) return this.exit('Your body is hit · you tear out of the Loom');
    if (hin.reload) return this.exit('Unplugged');
    if (hin.grenade) { this.exitEye(); return this.cut(); }
    if (this.eye) return this.eyeControl(dt, hin);
    this.yaw -= hin.lookX || 0; this.pitch = THREE.MathUtils.clamp(this.pitch - (hin.lookY || 0), -1.45, 1.45);
    this.cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    // Fast along the wiring (near a node or the conduit up the junction's wall), slow drift through void.
    const nn = this.nearNode(this.cam.position, 14);
    const sp = (hin.sprint ? 2 : 1) * (nn ? 16 : 7);
    const f = new THREE.Vector3(0, 0, -1).applyEuler(this.cam.rotation), rt = new THREE.Vector3(1, 0, 0).applyEuler(this.cam.rotation);
    const v = f.multiplyScalar(hin.moveY || 0).addScaledVector(rt, hin.moveX || 0);
    v.y += (hin.jumpHeld ? 1 : 0) - (hin.crouch ? 1 : 0);
    this.cam.position.addScaledVector(v, sp * dt);
    const o = this.j.pos, d = this.cam.position.clone().sub(o);
    if (d.length() > LOOM_R) this.cam.position.copy(o).addScaledVector(d.normalize(), LOOM_R);
    const w = this.game.world, gy = w.groundAt(this.cam.position.x, this.cam.position.z);
    this.cam.position.y = THREE.MathUtils.clamp(this.cam.position.y, gy + 0.4, gy + 90);
    if (hin.weapon1) this.pick(0); else if (hin.weapon2) this.pick(1); else if (hin.weapon3) this.pick(2);
    else if (hin.weapon4) this.pick(this.hex === 3 ? 4 : 3); // 4: Eye ↔ Sluice
    this.focus = this.nearNode(this.cam.position, 9);
    if ((hin.firePressed || hin.interactPressed) && this.focus) this.cast(HEX[this.hex], this.focus);
  }

  nearNode(p, r) {
    let best = null, bd = r;
    for (const n of this.nodes) { if (n.j?.dead) continue; const d = n.pos.distanceTo(p); if (d < bd) { bd = d; best = n; } }
    return best;
  }

  get rank() { let k = 0; for (let i = 0; i < RANKS.length; i++) if (this.casts >= RANKS[i].at) k = i; return k; }
  costOf(hx) { return Math.round(hx.cost * (this.rank >= 3 ? 0.8 : 1)); }
  landed() {
    const before = this.rank; this.casts++;
    try { localStorage.setItem(RANK_KEY, JSON.stringify({ casts: this.casts })); } catch {}
    if (this.rank > before) {
      const open = HEX.filter((x) => x.rank === this.rank).map((x) => x.name).join(', ');
      this.hud?.poster?.({ k: 'The Loom', t: RANKS[this.rank].name, ascii: 'seraph', s: open ? `The wire opens to you: ${open}.` : 'Your Thread comes back faster; every Hex costs less.', m: `${this.casts} casts`, tone: 'win', ms: 2200 });
    }
  }
  pick(i) {
    const hx = HEX[i]; if (!hx) return;
    if (hx.rank > this.rank) { const R = RANKS[hx.rank]; this.hud?.toast(`${hx.name} opens at ${R.name} (${R.at - this.casts} more casts)`, 1200); return; }
    this.hex = i;
  }

  // ---------- the Eye: look through a CCTV dome ----------
  enterEye(node) {
    const c = node.cam;
    this.eye = { node, yaw: c.yaw, pitch: -0.35, scan: 0, seen: 0, cam: new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.1, 600) };
    this.eye.cam.position.copy(c.pos).add(new THREE.Vector3(0, -0.25, 0));
    document.body.classList.add('loom-eye');
    sfx.eye();
  }
  exitEye(msg) {
    if (!this.eye) return;
    this.eye = null; document.body.classList.remove('loom-eye');
    if (msg) this.hud?.toast(msg, 1100);
  }
  eyeControl(dt, hin) {
    const E = this.eye, c = E.node.cam;
    if (hin.reload || hin.weapon4) return this.exitEye('Eye closed');
    this.thread -= EYE_DRAIN * (this.rank >= 3 ? 0.67 : 1) * dt;
    if (this.thread <= 0) { this.thread = 0; return this.exitEye('Thread spent · the Eye goes dark'); }
    // A dome turns about ±80° off its mount and tips down to the street.
    let dy = E.yaw - c.yaw - (hin.lookX || 0); dy = THREE.MathUtils.clamp(dy, -1.4, 1.4);
    E.yaw = c.yaw + dy; E.pitch = THREE.MathUtils.clamp(E.pitch - (hin.lookY || 0), -1.2, 0.25);
    E.cam.rotation.set(E.pitch, E.yaw, 0, 'YXZ');
    if ((E.scan -= dt) <= 0) { E.scan = 0.3; this.eyeScan(); }
  }
  // Machines the dome can see are marked for every Falconer weapon (spottedT, as a Sparrow spot).
  eyeScan() {
    const E = this.eye, o = E.cam.position, f = new THREE.Vector3(0, 0, -1).applyEuler(E.cam.rotation);
    const cosA = Math.cos(THREE.MathUtils.degToRad(E.cam.fov * 0.75)), tmp = new THREE.Vector3();
    for (const e of this.game.enemies?.list || []) {
      if (!e.alive) continue;
      tmp.copy(e.position); tmp.y += 1.2 * (e.T?.scale || 1); tmp.sub(o);
      const d = tmp.length(); if (d > EYE_R || d < 0.5) continue;
      tmp.divideScalar(d); if (tmp.dot(f) < cosA) continue;
      const hit = this.ray?.(o, tmp, d);
      if (hit && hit.distance < d - 1.5 && hit.owner?.ref !== e) continue;
      if (!(e.spottedT > 0)) E.seen++;
      e.spottedT = 20;
    }
  }

  // ---------- Sluice: drain the flooded halls on this wire ----------
  sluice(p) {
    const rooms = (this.game.world.floodRooms || []).filter((f) => !(f.drained > 0) && Math.hypot(f.cx - p.x, f.cz - p.z) < SLUICE_R);
    for (const f of rooms) { f.drained = SLUICE_T; if (f.mesh) f.mesh.visible = false; }
    return rooms.length;
  }

  cast(hx, node) {
    if (hx.id === 'eye' && !node.cam) { this.hud?.toast('The Eye needs a CCTV dome', 1000); return; }
    if (hx.id === 'sluice' && !(this.game.world.floodRooms || []).some((f) => !(f.drained > 0) && Math.hypot(f.cx - node.pos.x, f.cz - node.pos.z) < SLUICE_R)) { this.hud?.toast('No flooded hall on this wire', 1000); return; }
    const cost = this.costOf(hx);
    if (this.thread < cost) { this.hud?.toast(`Not enough Thread (${Math.floor(this.thread)}/${cost})`, 1000); return; }
    if (hx.id === 'eye' || hx.id === 'sluice') {
      this.thread -= cost; this.trace += hx.trace; this.landed();
      this.game.song?.raiseTrace(hx.id === 'eye' ? 1 : 3, node.pos);
      if (hx.id === 'eye') return this.enterEye(node);
      const n = this.sluice(node.pos); sfx.short?.();
      this.flash = { pos: node.pos.clone(), t: 0.6, c: [0.2, 0.6, 1] };
      this.hud?.toast(`Sluice · ${n} hall${n > 1 ? 's' : ''} pumped dry for ${SLUICE_T} s`, 1400);
      return;
    }
    if (this.thread < hx.cost) { this.hud?.toast(`Not enough Thread (${Math.floor(this.thread)}/${hx.cost})`, 1000); return; }
    const g = this.game, list = g.enemies?.list || [], p = node.pos;
    const w = g.world, wet = (w.waterLevelAt?.(p.x, p.z) ?? -Infinity) > -Infinity;
    const R = hx.id === 'lure' ? 40 : hx.id === 'scram' ? 22 : wet ? 14 : 6;
    let n = 0;
    for (const e of list) {
      if (!e.alive || e.proxy || e.position.distanceTo(p) > R) continue;
      g.applyHack(e, hx.id === 'lure' ? `lure:${p.x.toFixed(1)}:${p.z.toFixed(1)}` : hx.id === 'scram' ? 'scram' : 'arc');
      n++;
    }
    this.thread -= cost; this.trace += hx.trace; this.landed();
    g.song?.raiseTrace(3, p);
    sfx.short?.();
    this.flash = { pos: p.clone(), t: 0.6, c: hx.id === 'arc' ? [0.7, 0.9, 1] : [0.3, 1, 1] };
    this.hud?.toast(`${hx.name}${n ? ` · ${n} machine${n > 1 ? 's' : ''}` : ''}${hx.id === 'arc' && !wet ? ' (dry: short reach)' : ''}`, 1200);
  }

  // ---------- always (Thread, Trace, Briars, the Fetch) ----------
  update(dt) {
    if (!this.eye) this.thread = Math.min(100, this.thread + dt * (this.active ? 4 : 8) * (this.rank >= 3 ? 1.5 : 1));
    for (const f of this.game.world.floodRooms || []) if (f.drained > 0 && (f.drained -= dt) <= 0) { f.drained = 0; if (f.mesh) f.mesh.visible = true; }
    this.trace = Math.max(0, this.trace - dt * (this.active ? 1.2 : 4));
    if (!this.active) { this.briars.length = 0; if (this.t0 === undefined) this.t0 = 0; if ((this.t0 += dt) > 3) this.buildSome(0.8); return; }
    this.t += dt;
    // Briars grow along the wire toward the junction while Trace is high.
    const want = this.trace > 40 ? Math.min(8, Math.floor((this.trace - 40) / 8) + 1) : 0;
    if (want > this.briars.length) sfx.briar(want > 4 ? 1.4 : 1); // a new Briar on the wire: you hear it before you see it
    while (this.briars.length < want) {
      const a = this.r() * Math.PI * 2;
      this.briars.push({ pos: this.j.pos.clone().add(new THREE.Vector3(Math.cos(a) * 60, 2 + this.r() * 10, Math.sin(a) * 60)) });
    }
    if (this.briars.length > want) this.briars.length = want;
    for (const b of this.briars) b.pos.lerp(this.j.pos, Math.min(1, dt * 0.03 * (1 + this.trace / 60)));
    if (this.trace >= 100) {
      this.trace = 55; this.fetchSent++;
      this.sendFetch();
    }
    if (this.flash && (this.flash.t -= dt) <= 0) this.flash = null;
    this.readout();
  }

  sendFetch() {
    const g = this.game, h = g.human, any = (g.enemies?.list || []).find((e) => e.alive && !e.proxy);
    if (any && h) g.applyHack(any, `loomfetch:${h.pos.x.toFixed(1)}:${h.pos.z.toFixed(1)}`);
    sfx.alarm?.();
    this.hud?.poster?.({ k: 'The Loom', t: 'Briars at the Junction', ascii: 'seraph', s: 'The Host has followed the thread back to your body.', m: 'A Fetch is coming for the blind', tone: 'lose', ms: 2400 });
  }

  readout() {
    const el = document.getElementById('loom'); if (!el) return;
    const pre = el.firstChild.nextSibling, hot = this.trace > 40;
    el.classList.toggle('hot', hot);
    el.style.setProperty('--tear', (0.15 + this.trace / 140).toFixed(2));
    const bar = (v) => '█'.repeat(Math.round(v / 10)).padEnd(10, '·');
    const rk = this.rank, nx = RANKS[rk + 1];
    const hx = HEX.map((x, i) => x.rank > rk ? `  ${Math.min(i + 1, 4)} ░░░░` : `${i === this.hex ? '▶' : ' '}${Math.min(i + 1, 4)} ${x.name} (${this.costOf(x)})`).join('  ');
    const node = this.focus ? (this.focus.j ? 'JUNCTION' : this.focus.cam ? 'CCTV DOME' : 'SPEAKER') : '—';
    const rank = `${RANKS[rk].name.toUpperCase()} · ${this.casts} casts${nx ? ` · ${nx.at - this.casts} to ${nx.name}` : ''}`;
    let txt;
    if (this.eye) {
      const E = this.eye, deg = Math.round(THREE.MathUtils.radToDeg(E.yaw - E.node.cam.yaw));
      txt = `THE EYE · CROWN-WEB CCTV  ● REC\nTHREAD ${bar(this.thread)} ${Math.floor(this.thread)}  (−${EYE_DRAIN}/s)\nTRACE  ${bar(this.trace)} ${Math.floor(this.trace)}\nPAN ${deg > 0 ? '+' : ''}${deg}°  MARKED ${E.seen}\nLook to pan · machines in view are marked · 4/R close the Eye`;
    } else txt = `THE LOOM · CROWN-WEB · ${rank}\nTHREAD ${bar(this.thread)} ${Math.floor(this.thread)}\nTRACE  ${bar(this.trace)} ${Math.floor(this.trace)}${hot ? '  BRIARS ON THE WIRE' : ''}\nNODE ${node}\n${hx}\nFire/F cast at node · 4 Eye↔Sluice · R unplug · G cut the thread`;
    if (pre.textContent !== txt) pre.textContent = txt;
  }

  // ---------- render ----------
  render(renderer, now) {
    if (!this.active || !this.scene) return false;
    if (this.eye) {
      const c = this.eye.cam; c.aspect = innerWidth / innerHeight; c.updateProjectionMatrix();
      renderer.setRenderTarget(null); renderer.render(this.game.scene, c);
      return true;
    }
    const g = this.game, d = this.dyn, P = d.attributes.position.array, C = d.attributes.color.array, S = d.attributes.size.array, L = d.attributes.loose.array;
    let k = 0;
    const put = (x, y, z, c, s, l = 0) => { if (k >= this.dynMax) return; P[k * 3] = x; P[k * 3 + 1] = y; P[k * 3 + 2] = z; C[k * 3] = c[0]; C[k * 3 + 1] = c[1]; C[k * 3 + 2] = c[2]; S[k] = s; L[k] = l; k++; };
    const blob = (p, hgt, rad, c, n, s) => { for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, rr = rad * Math.sqrt(Math.random()); put(p.x + Math.cos(a) * rr, p.y + Math.random() * hgt, p.z + Math.sin(a) * rr, c, s); } };
    const pulse = 0.6 + 0.4 * Math.sin(now * 6);
    // Live nodes: cyan sparks; the focused one burns brighter.
    for (const n of this.nodes) {
      if (n.j?.dead) continue;
      const f = n === this.focus;
      blob(n.pos, 0.3, 0.25, [0.5 * pulse, 1, 1], f ? 40 : 14, f ? 4 : 2.6);
      if (n.j) for (let y = 0; y < Math.max(1, n.j.b.hp - 1.4); y += 0.5) put(n.pos.x, n.pos.y + y, n.pos.z, [0.15, 0.6, 0.8], 1.6);
    }
    // Machines: only near a live node, or while hunting (their Song).
    for (const e of g.enemies?.list || []) {
      if (!e.alive) continue;
      const sing = !!(e.target || e.visible) || (e.heardT ?? 99) < 3;
      if (!sing && !this.nodes.some((n) => !n.j?.dead && n.pos.distanceToSquared(e.position) < 900)) continue;
      const sc = e.T?.scale || 1, c = sing ? [1, 0.18, 0.08] : [0.7, 0.12, 0.05];
      blob(e.position, 1.8 * sc, 0.45 * sc, c, sing ? 60 : 30, 2);
    }
    // Falconers and Familiars: amber.
    const amber = [1, 0.62, 0.15];
    if (g.human?.alive) blob(g.human.pos, 1.2, 0.35, amber, 50, 2);
    for (const b of [g.bot, ...(g.strays || [])]) if (b?.alive) blob(b.pos, 0.4, 0.4, amber, 20, 2);
    for (const r of g.net?.humans?.values() || []) { const q = r.pos || r.position || r.group?.position; if (q) blob(q, 1.7, 0.35, amber, 40, 2); }
    for (const r of g.net?.remotes?.values() || []) if (r.alive && r.position) blob(r.position, 0.4, 0.4, amber, 20, 2);
    // Briars: black-red shards that eat the dust near them.
    for (const b of this.briars) for (let i = 0; i < 26; i++) { const a = Math.random() * 6.283, l = Math.random() * 2.2; put(b.pos.x + Math.cos(a) * l, b.pos.y + (Math.random() - 0.5) * 2.2, b.pos.z + Math.sin(a) * l, [0.45, 0.02, 0.02], 3.2); }
    if (this.flash) blob(this.flash.pos, 2, 3 * (1 - this.flash.t), this.flash.c, 200, 2.4);
    d.setDrawRange(0, k);
    for (const a of ['position', 'color', 'size', 'loose']) d.attributes[a].needsUpdate = true;
    this.mat.uniforms.time.value = now; this.dynPts.material.uniforms.time.value = now;
    // Signal smear: the cloud shivers as Trace climbs.
    const jit = this.trace > 40 ? (this.trace - 40) / 600 : 0;
    this.cloud.position.set((Math.random() - 0.5) * jit, 0, (Math.random() - 0.5) * jit);
    this.cam.aspect = innerWidth / innerHeight; this.cam.updateProjectionMatrix();
    renderer.setRenderTarget(null);
    renderer.render(this.scene, this.cam);
    return true;
  }

  markers(pos, slate) { if (!slate || this.active || this.game.diegetic) return []; return this.junctions.filter((j) => !j.dead && j.pos.distanceTo(pos) < 45).map((j) => ({ pos: j.pos.clone().setY(j.pos.y + 0.6), label: '⌁ Crown-Web junction', color: '#4fe8ff' })); }

  dispose() {
    this.exit();
    for (const j of this.junctions) this.game.scene.remove(j.group);
    for (const c of this.cams) this.game.scene.remove(c.group);
    this.cloud?.geometry.dispose(); this.dyn?.dispose(); this.mat?.dispose();
    this.scene = null;
  }
}
