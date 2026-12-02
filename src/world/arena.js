/* Generated arena: an overgrown, long-abandoned city beside a park and pond.
   Fully deterministic from (seed, size, vegetation) so every multiplayer peer builds the same world. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { R, phys, GROUPS, own, disown } from '../core/physics.js';

export function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const DEG = Math.PI / 180;

export const SIZES = { small: 600, medium: 800, large: 1100, huge: 1500 };
export const WATER_Y = -0.4;

function windowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#9c968b'; g.fillRect(0, 0, 128, 128);
  const r = rng(7);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
    const broken = r() < 0.35;
    g.fillStyle = broken ? '#14181c' : (r() < 0.5 ? '#2c3846' : '#3a4858');
    g.fillRect(8 + x * 30, 10 + y * 30, 20, 20);
    if (!broken) { g.fillStyle = 'rgba(255,255,255,0.1)'; g.fillRect(8 + x * 30, 10 + y * 30, 20, 4); }
    // Grime streaks.
    g.fillStyle = 'rgba(40,35,25,0.25)';
    g.fillRect(10 + x * 30, 30 + y * 30, 3 + r() * 6, 6 + r() * 14);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function boxGeo(w, h, d, tint, uvScale = 7.5, roofUV = true) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) {
    const k = f * 4 + i;
    if (f === 2 || f === 3) { if (roofUV) uv.setXY(k, 0.01, 0.01); continue; }
    const su = (f < 2 ? d : w) / uvScale, sv = h / uvScale;
    uv.setXY(k, uv.getX(k) * Math.max(1, Math.round(su)), uv.getY(k) * Math.max(1, Math.round(sv)));
  }
  const col = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < col.length; i += 3) { col[i] = tint.r; col[i + 1] = tint.g; col[i + 2] = tint.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
const tinted = (geo, tint) => {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const col = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < col.length; i += 3) { col[i] = tint.r; col[i + 1] = tint.g; col[i + 2] = tint.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  return g;
};

export function createArena(ctx, opts = {}) {
  const { scene } = ctx;
  const world = phys.world;
  const seed = opts.seed ?? 1337;
  const S = SIZES[opts.size] || SIZES.medium;
  const H = S / 2 - 55;                     // playable half-extent
  const veg = Math.max(0, Math.min(1, opts.vegetation ?? 0.6));
  const r = rng(seed);
  const root = new THREE.Group();
  root.name = 'arena';
  scene.add(root);

  // ---------- layout ----------
  const CITY = { x0: -H, x1: -8, z0: -H, z1: H, street: 14, pitch: 70 };
  const POND = { x: 0.45 * H, z: 0.12 * H, rx: 0.2 * H, rz: 0.14 * H };
  const RUNWAY = { x: 0.8 * H, half: 12, z0: -0.7 * H, z1: 0.7 * H };
  const pondD = (x, z) => Math.hypot((x - POND.x) / POND.rx, (z - POND.z) / POND.rz);
  const inCity = (x, z) => x >= CITY.x0 && x <= CITY.x1 && z >= CITY.z0 && z <= CITY.z1;
  const inCityBlock = (x, z) => {
    if (!inCity(x, z)) return false;
    const lx = ((x - CITY.x0) % CITY.pitch + CITY.pitch) % CITY.pitch;
    const lz = ((z - CITY.z0) % CITY.pitch + CITY.pitch) % CITY.pitch;
    const s = CITY.street / 2;
    return lx > s && lx < CITY.pitch - s && lz > s && lz < CITY.pitch - s;
  };
  const onPath = (x, z) => Math.abs(pondD(x, z) - 1.28) < 0.035 || (Math.abs(z) < 2.2 && x > 10 && x < POND.x) || (Math.abs(x - 0.15 * H) < 2 && Math.abs(z) < H - 20);

  function heightAt(x, z) {
    let h = 0;
    if (x > 20) {
      const k = smooth(20, 60, x);
      h = k * (1.6 * Math.sin(x * 0.021 + seed) * Math.cos(z * 0.017) + 0.8 * Math.sin(x * 0.05 + z * 0.03) + 0.6);
      h *= smooth(RUNWAY.half + 2, RUNWAY.half + 22, Math.abs(x - RUNWAY.x));
    }
    const d = pondD(x, z);
    if (d < 1.2) h = mix(-4.5 * (1 - smooth(0.5, 1.05, d)), h, smooth(0.95, 1.2, d));
    const e = Math.max(Math.abs(x), Math.abs(z));
    if (e > H + 15) h += (e - H - 15) * 0.8 + 4 * Math.sin(x * 0.05) * Math.cos(z * 0.04) * smooth(H + 15, H + 50, e);
    return h;
  }

  function groundColor(x, z, h, out) {
    const n = (Math.sin(x * 0.7) * Math.cos(z * 0.9) + Math.sin(x * 0.13 + z * 0.17)) * 0.03;
    // Overgrowth: grass creeping through the asphalt in patches.
    const moss = veg * smooth(0.2, 0.8, 0.5 + 0.5 * Math.sin(x * 0.11 + Math.cos(z * 0.07) * 3) * Math.cos(z * 0.09 + x * 0.02));
    const asphalt = (o, base) => o.setRGB(mix(base, 0.24, moss) + n, mix(base, 0.36, moss) + n, mix(base + 0.01, 0.16, moss) + n);
    if (Math.max(Math.abs(x), Math.abs(z)) > H + 18) return out.setRGB(0.34 + n, 0.34 + n, 0.3 + n);
    if (x <= 8) {
      if (inCityBlock(x, z)) return asphalt(out, 0.38);
      const crack = Math.abs(Math.sin(x * 0.9 + Math.sin(z * 0.3) * 2)) < 0.03 ? -0.06 : 0;
      return asphalt(out, 0.15 + crack);
    }
    if (Math.abs(x - RUNWAY.x) < RUNWAY.half && Math.abs(z) < RUNWAY.z1) return asphalt(out, Math.abs(x - RUNWAY.x) < 0.6 && Math.floor(z / 12) % 2 === 0 ? 0.8 : 0.2);
    const d = pondD(x, z);
    if (d < 1.05) return h < WATER_Y - 0.5 ? out.setRGB(0.28, 0.25, 0.18) : out.setRGB(0.66, 0.6, 0.44);
    if (onPath(x, z)) return asphalt(out, 0.55);
    return out.setRGB(0.24 + n * 2, 0.42 + n * 2, 0.17 + n);
  }

  // ---------- physics helpers ----------
  const statics = [];
  const addStatic = (desc, type = 'static', ref = null) => {
    const c = world.createCollider(desc.setCollisionGroups(GROUPS.static));
    own(c, type, ref);
    statics.push(c);
    return c;
  };
  const rotBox = (w, h, d, x, y, z, q, type) => addStatic(R.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(x, y, z).setRotation(q), type);

  // ---------- sky, light, fog ----------
  scene.background = new THREE.Color('#9cc7ee');
  const hemi = new THREE.HemisphereLight('#dfefff', '#4a5a3a', 0.55);
  scene.environmentIntensity = 0.35;
  const moonGlow = new THREE.Mesh(new THREE.SphereGeometry(18, 16, 12), new THREE.MeshBasicMaterial({ color: '#e8eefc', fog: false }));
  moonGlow.visible = false;
  root.add(moonGlow, hemi);
  const sun = new THREE.DirectionalLight('#fff3dd', 2.0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -90, right: 90, top: 90, bottom: -90, near: 10, far: 500 });
  sun.shadow.bias = -0.0005;
  root.add(sun, sun.target);

  // ---------- terrain ----------
  const TS = S + 160;
  const CELLS = Math.min(360, Math.round(TS / 3));
  const STEP = TS / CELLS;
  const geo = new THREE.PlaneGeometry(TS, TS, CELLS, CELLS);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = heightAt(x, z);
    pos.setY(i, h);
    groundColor(x, z, h, c);
    colors.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const terrain = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
  terrain.receiveShadow = true;
  root.add(terrain);
  const heights = new Float32Array((CELLS + 1) * (CELLS + 1));
  for (let col = 0; col <= CELLS; col++) for (let row = 0; row <= CELLS; row++) heights[col * (CELLS + 1) + row] = heightAt(-TS / 2 + col * STEP, -TS / 2 + row * STEP);
  addStatic(R.ColliderDesc.heightfield(CELLS, CELLS, heights, { x: TS, y: 1, z: TS }).setFriction(0.9), 'terrain');

  // ---------- water ----------
  const waterGeo = new THREE.CircleGeometry(1, 64);
  waterGeo.rotateX(-Math.PI / 2);
  const water = new THREE.Mesh(waterGeo, new THREE.MeshStandardMaterial({ color: '#2f5f5a', transparent: true, opacity: 0.78, roughness: 0.15, metalness: 0.2 }));
  water.scale.set(POND.rx, 1, POND.rz);
  water.position.set(POND.x, WATER_Y, POND.z);
  water.userData.noHeat = true;
  root.add(water);

  // Reserved areas (no clutter): gates, insertion.
  const sides = [
    { id: 'east', pos: new THREE.Vector3(H - 2, 0, 0), yaw: -Math.PI / 2, inward: new THREE.Vector3(-1, 0, 0) },
    { id: 'west', pos: new THREE.Vector3(-H + 2, 0, 0), yaw: Math.PI / 2, inward: new THREE.Vector3(1, 0, 0) },
    { id: 'north', pos: new THREE.Vector3(-4, 0, -H + 2), yaw: 0, inward: new THREE.Vector3(0, 0, 1) },
    { id: 'south', pos: new THREE.Vector3(-4, 0, H - 2), yaw: Math.PI, inward: new THREE.Vector3(0, 0, -1) },
  ];
  const insertion = sides.find((s) => s.id === opts.entry) || sides[Math.floor(r() * 4)];
  const reserved = sides.map((s) => ({ p: s.pos.clone().addScaledVector(s.inward, 14), r: 22 }));
  const isReserved = (x, z, pad = 0) => reserved.some((q) => Math.hypot(x - q.p.x, z - q.p.z) < q.r + pad);

  // ---------- city ----------
  const tex = windowTexture();
  const cityGeos = [], concreteGeos = [], metalGeos = [];
  const buildings = [], lotProps = [], ladders = [];
  const climbChance = 0.14;
  for (let bx = CITY.x0; bx < CITY.x1 - 20; bx += CITY.pitch) {
    for (let bz = CITY.z0; bz < CITY.z1 - 20; bz += CITY.pitch) {
      const s = CITY.street / 2, size = CITY.pitch - CITY.street, alley = 3.5;
      const x0 = bx + s, z0 = bz + s;
      const splitsX = [0, mix(0.35, 0.65, r()), 1];
      const splitsZ = r() < 0.5 ? [0, mix(0.35, 0.65, r()), 1] : [0, mix(0.25, 0.4, r()), mix(0.6, 0.75, r()), 1];
      for (let i = 0; i < splitsX.length - 1; i++) for (let j = 0; j < splitsZ.length - 1; j++) {
        const ax = x0 + splitsX[i] * size + (i > 0 ? alley / 2 : 0);
        const ax2 = x0 + splitsX[i + 1] * size - (i < splitsX.length - 2 ? alley / 2 : 0);
        const az = z0 + splitsZ[j] * size + (j > 0 ? alley / 2 : 0);
        const az2 = z0 + splitsZ[j + 1] * size - (j < splitsZ.length - 2 ? alley / 2 : 0);
        const w = ax2 - ax, d = az2 - az, cx = (ax + ax2) / 2, cz = (az + az2) / 2;
        if (isReserved(cx, cz, 10) || r() < 0.08) { lotProps.push({ x: cx, z: cz, w, d }); continue; }
        const centre = Math.exp(-((cx + H / 2) ** 2 + cz ** 2) / ((H * 0.5) ** 2));
        const climb = r() < climbChance;
        const h = climb ? 7 + r() * 5 : 9 + r() * 18 + centre * 55 * r();
        const tint = new THREE.Color().setHSL(0.08 + r() * 0.1, 0.08 + r() * 0.12, 0.42 + r() * 0.3);
        const g = boxGeo(w, h, d, tint); g.translate(cx, h / 2, cz);
        cityGeos.push(g);
        addStatic(R.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(cx, h / 2, cz), 'building');
        const b = { ax, az, bx: ax2, bz: az2, cx, cz, w, d, h };
        buildings.push(b);
        if (climb) addClimbable(b);
      }
    }
  }

  // External stairs and a ladder on low buildings so humans can reach the roof.
  function addClimbable(b) {
    const side = r() < 0.5 ? 1 : -1;
    // Stairs run along the +/- z face, rising toward +x.
    const len = Math.min(b.w - 1, b.h / Math.tan(38 * DEG));
    const run = Math.min(len, b.w - 1);
    const angle = Math.atan2(b.h, run);
    const sz = side > 0 ? b.bz + 1.2 : b.az - 1.2;
    const midX = b.ax + run / 2;
    const rampLen = Math.hypot(run, b.h);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, angle));
    rotBox(rampLen, 0.25, 2.2, midX, b.h / 2, sz, q, 'stairs');
    // Visual: steps.
    const steps = Math.ceil(b.h / 0.35);
    for (let k = 0; k < steps; k++) {
      const g = new THREE.BoxGeometry(run / steps + 0.05, 0.12, 2.2);
      g.translate(b.ax + (k + 0.5) * (run / steps), (k + 1) * (b.h / steps), sz);
      metalGeos.push(tinted(g, new THREE.Color('#5b5f63')));
    }
    const rail = new THREE.BoxGeometry(rampLen, 0.06, 0.06);
    rail.applyMatrix4(new THREE.Matrix4().makeRotationZ(angle));
    rail.translate(midX, b.h / 2 + 1, sz + side * 1.05);
    metalGeos.push(tinted(rail, new THREE.Color('#3d4043')));
    // Landing on the roof edge.
    const land = new THREE.BoxGeometry(2, 0.2, 2.2); land.translate(b.ax + run + 0.8, b.h, sz);
    metalGeos.push(tinted(land, new THREE.Color('#5b5f63')));
    rotBox(2, 0.2, 2.2, b.ax + run + 0.8, b.h, sz, new THREE.Quaternion(), 'stairs');
    // Ladder on the opposite x face.
    const lx = b.bx + 0.25, lz = b.cz;
    for (const dz of [-0.25, 0.25]) { const rail2 = new THREE.BoxGeometry(0.06, b.h + 1, 0.06); rail2.translate(lx, (b.h + 1) / 2, lz + dz); metalGeos.push(tinted(rail2, new THREE.Color('#2a2d30'))); }
    for (let y = 0.4; y < b.h + 0.8; y += 0.4) { const rung = new THREE.BoxGeometry(0.05, 0.05, 0.5); rung.translate(lx, y, lz); metalGeos.push(tinted(rung, new THREE.Color('#2a2d30'))); }
    ladders.push({ base: new THREE.Vector3(lx + 0.35, 0, lz), top: b.h, normal: new THREE.Vector3(1, 0, 0), roof: new THREE.Vector3(b.bx - 1, b.h, lz) });
  }

  // Collapsed buildings leaning across streets at 30/45/60 degrees.
  const leanAngles = [30, 45, 60];
  const nLean = Math.max(2, Math.round(buildings.length * 0.035));
  for (let k = 0; k < (buildings.length ? nLean : 0); k++) {
    const b = buildings[Math.floor(r() * buildings.length)];
    const angle = leanAngles[Math.floor(r() * 3)] * DEG;
    const dir = r() < 0.5 ? 1 : -1; // lean toward +x or -x street
    const baseX = dir > 0 ? b.bx + 1 : b.ax - 1;
    const len = 18 + r() * 18, wid = 6 + r() * 4, thick = 5;
    // Rotate about the base edge: centre is half-way up the tilted slab.
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -dir * angle));
    const cx = baseX + dir * Math.sin(angle) * len / 2, cy = Math.cos(angle) * len / 2;
    const g = boxGeo(thick, len, wid, new THREE.Color().setHSL(0.08, 0.08, 0.38));
    g.applyQuaternion(q); g.translate(cx, cy, b.cz);
    cityGeos.push(g);
    rotBox(thick, len, wid, cx, cy, b.cz, q, 'building');
    rubbleAt(baseX + dir * 3, b.cz, 5);
  }

  // ---------- generic clutter helpers ----------
  const streetPoint = (tries = 30) => {
    for (let i = 0; i < tries; i++) {
      const x = CITY.x0 + r() * (CITY.x1 - CITY.x0), z = CITY.z0 + r() * (CITY.z1 - CITY.z0);
      if (!inCityBlock(x, z) && !isReserved(x, z)) return new THREE.Vector3(x, 0, z);
    }
    return null;
  };
  const parkPoint = (tries = 30, avoidPath = true) => {
    for (let i = 0; i < tries; i++) {
      const x = 20 + r() * (H - 30), z = -H + 10 + r() * (2 * H - 20);
      if (pondD(x, z) < 1.18 || (avoidPath && onPath(x, z)) || Math.abs(x - RUNWAY.x) < RUNWAY.half + 4 || isReserved(x, z)) continue;
      return new THREE.Vector3(x, heightAt(x, z), z);
    }
    return null;
  };

  // Rubble heaps: piles of slabs, also act as small ramps.
  function rubbleAt(x, z, rad) {
    const n = 8 + Math.floor(r() * 10);
    for (let i = 0; i < n; i++) {
      const s = 0.4 + r() * 1.4;
      const g = new THREE.BoxGeometry(s * (1 + r()), s * 0.5, s);
      g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(r() * 0.6, r() * 3, r() * 0.6)));
      const a = r() * Math.PI * 2, d = r() * rad;
      g.translate(x + Math.cos(a) * d, heightAt(x, z) + s * 0.2 * (1 - d / rad) + 0.1, z + Math.sin(a) * d);
      concreteGeos.push(tinted(g, new THREE.Color().setHSL(0.08, 0.05, 0.35 + r() * 0.2)));
    }
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, r() * 3, 0.18));
    rotBox(rad * 1.4, 1.2, rad * 1.2, x, heightAt(x, z) - 0.2, z, q, 'rubble');
  }
  const areaK = (S / 800) ** 2;
  for (let i = 0; i < Math.round(22 * areaK); i++) { const p = streetPoint(); if (p) rubbleAt(p.x, p.z, 2 + r() * 3); }

  // Ramps everywhere (streets, park, runway).
  const rampMat = [];
  function ramp(x, z, yaw, len = 8, wid = 4, ang = 16) {
    const y0 = heightAt(x, z);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(ang * DEG, yaw, 0, 'YXZ'));
    const g = new THREE.BoxGeometry(wid, 0.3, len); g.applyQuaternion(q);
    const cy = y0 + Math.sin(ang * DEG) * len / 2 - 0.1;
    g.translate(x, cy, z);
    rampMat.push(tinted(g, new THREE.Color(r() < 0.5 ? '#6a5a42' : '#55595e')));
    rotBox(wid, 0.3, len, x, cy, z, q, 'ramp');
    // Support under the high end.
    const hi = new THREE.Vector3(0, 0, -len / 2).applyQuaternion(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw));
    const sh = Math.sin(ang * DEG) * len;
    const sup = new THREE.BoxGeometry(wid, sh, 0.4); sup.applyMatrix4(new THREE.Matrix4().makeRotationY(yaw)); sup.translate(x + hi.x, y0 + sh / 2, z + hi.z);
    rampMat.push(tinted(sup, new THREE.Color('#3d3f42')));
  }
  for (let i = 0; i < Math.round(14 * areaK); i++) { const p = streetPoint(); if (p) ramp(p.x, p.z, Math.round(r() * 4) * Math.PI / 2, 7 + r() * 5, 4, 12 + r() * 12); }
  for (let i = 0; i < Math.round(10 * areaK); i++) { const p = parkPoint(); if (p) ramp(p.x, p.z, r() * Math.PI * 2, 6 + r() * 6, 3.5, 14 + r() * 14); }
  for (let i = 0; i < 4; i++) ramp(RUNWAY.x, mix(RUNWAY.z0 + 60, RUNWAY.z1 - 60, i / 3), Math.PI, 10, 6, 18);

  // Overpasses: elevated roads over city streets with ramps at both ends.
  const nBridges = Math.max(1, Math.round(2 * Math.sqrt(areaK)));
  for (let k = 0; k < nBridges; k++) {
    const bz = CITY.z0 + CITY.pitch * (1 + Math.floor(r() * ((CITY.z1 - CITY.z0) / CITY.pitch - 1)));
    const x0 = CITY.x0 + 40 + r() * (CITY.x1 - CITY.x0 - 200), len = 90 + r() * 60, hgt = 8.5, wid = 9;
    const deck = new THREE.BoxGeometry(len, 0.8, wid); deck.translate(x0 + len / 2, hgt, bz);
    concreteGeos.push(tinted(deck, new THREE.Color('#6d6f70')));
    addStatic(R.ColliderDesc.cuboid(len / 2, 0.4, wid / 2).setTranslation(x0 + len / 2, hgt, bz), 'bridge');
    for (const side of [-1, 1]) { const rail = new THREE.BoxGeometry(len, 0.9, 0.3); rail.translate(x0 + len / 2, hgt + 0.85, bz + side * (wid / 2 - 0.15)); concreteGeos.push(tinted(rail, new THREE.Color('#7a7c7d'))); addStatic(R.ColliderDesc.cuboid(len / 2, 0.45, 0.15).setTranslation(x0 + len / 2, hgt + 0.85, bz + side * (wid / 2 - 0.15)), 'bridge'); }
    for (let px = x0 + 12; px < x0 + len - 6; px += 22) { const pil = new THREE.CylinderGeometry(0.9, 1.1, hgt, 10); pil.translate(px, hgt / 2, bz); concreteGeos.push(tinted(pil, new THREE.Color('#5f6162'))); addStatic(R.ColliderDesc.cylinder(hgt / 2, 1).setTranslation(px, hgt / 2, bz), 'bridge'); }
    for (const end of [0, 1]) {
      const rl = hgt / Math.sin(14 * DEG);
      const dir = end ? 1 : -1;
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -dir * 14 * DEG));
      const ex = (end ? x0 + len : x0) + dir * Math.cos(14 * DEG) * rl / 2;
      const g = new THREE.BoxGeometry(rl, 0.8, wid); g.applyQuaternion(q); g.translate(ex, hgt / 2, bz);
      concreteGeos.push(tinted(g, new THREE.Color('#6d6f70')));
      rotBox(rl, 0.8, wid, ex, hgt / 2, bz, q, 'bridge');
    }
  }

  // Wrecked cars (some burn at night).
  const cars = [];
  const carColors = ['#6b2b26', '#2f4a5e', '#7b7a6e', '#3e4b36', '#9a8b6a', '#222'];
  for (let i = 0; i < Math.round(45 * areaK); i++) {
    const p = i % 5 === 4 ? parkPoint() : streetPoint();
    if (!p) continue;
    const yaw = r() < 0.7 ? Math.round(r() * 2) * Math.PI / 2 + (r() - 0.5) * 0.4 : r() * Math.PI * 2;
    const roll = r() < 0.15 ? Math.PI / 2 : r() < 0.08 ? Math.PI : 0;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, roll, 'YXZ'));
    const col = new THREE.Color(carColors[Math.floor(r() * carColors.length)]).multiplyScalar(0.7 + r() * 0.3);
    const y = heightAt(p.x, p.z) + (roll === Math.PI / 2 ? 0.95 : 0.75);
    const body = new THREE.BoxGeometry(1.9, 0.8, 4.3); body.applyQuaternion(q); body.translate(p.x, y, p.z);
    const cabin = new THREE.BoxGeometry(1.7, 0.65, 2.2); cabin.translate(0, 0.7, -0.2); cabin.applyQuaternion(q); cabin.translate(p.x, y, p.z);
    metalGeos.push(tinted(body, col), tinted(cabin, col.clone().multiplyScalar(0.6)));
    rotBox(1.9, 1.5, 4.3, p.x, y + 0.3, p.z, q, 'car');
    cars.push({ pos: new THREE.Vector3(p.x, y + 0.8, p.z) });
  }

  // Boulders in the park and on the mountain edge.
  const boulderGeos = [];
  for (let i = 0; i < Math.round(60 * areaK); i++) {
    const p = parkPoint(30, false);
    if (!p) continue;
    const s = 0.7 + r() * 2.4;
    const g = new THREE.IcosahedronGeometry(s, 1);
    const ps = g.attributes.position;
    for (let k = 0; k < ps.count; k++) ps.setXYZ(k, ps.getX(k) * (0.8 + r() * 0.4), ps.getY(k) * (0.6 + r() * 0.3), ps.getZ(k) * (0.8 + r() * 0.4));
    g.computeVertexNormals();
    g.translate(p.x, p.y + s * 0.3, p.z);
    boulderGeos.push(tinted(g, new THREE.Color().setHSL(0.1, 0.06, 0.38 + r() * 0.12)));
    addStatic(R.ColliderDesc.ball(s * 0.8).setTranslation(p.x, p.y + s * 0.3, p.z), 'boulder');
  }

  // Street lamps and power poles; some fallen at 30/45/60 degrees.
  const poleGeos = [];
  for (let i = 0; i < Math.round(70 * areaK); i++) {
    const p = streetPoint();
    if (!p) continue;
    const hgt = 7 + r() * 3;
    const fallen = r() < 0.3;
    const ang = fallen ? leanAngles[Math.floor(r() * 3)] * DEG : 0;
    const yaw = r() * Math.PI * 2;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, -ang, 'YXZ'));
    const up = new THREE.Vector3(0, hgt / 2, 0).applyQuaternion(q);
    const g = new THREE.CylinderGeometry(0.12, 0.16, hgt, 6); g.applyQuaternion(q); g.translate(p.x + up.x, up.y, p.z + up.z);
    poleGeos.push(tinted(g, new THREE.Color('#3a3c3e')));
    const arm = new THREE.BoxGeometry(1.6, 0.12, 0.2); arm.translate(0.7, hgt / 2 - 0.1, 0); arm.applyQuaternion(q); arm.translate(p.x + up.x, up.y, p.z + up.z);
    poleGeos.push(tinted(arm, new THREE.Color('#3a3c3e')));
    addStatic(R.ColliderDesc.cylinder(hgt / 2, 0.16).setTranslation(p.x + up.x, up.y, p.z + up.z).setRotation(q), 'pole');
  }

  // Gates on every side: two towers and an arch spanning a glowing gate field.
  const gates = [];
  const gateFieldMat = new THREE.MeshBasicMaterial({ color: '#7cf3ff', transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false });
  for (const sd of sides) {
    const grp = new THREE.Group();
    grp.position.copy(sd.pos).setY(heightAt(sd.pos.x, sd.pos.z));
    grp.rotation.y = sd.yaw;
    const towerMat = new THREE.MeshStandardMaterial({ map: tex, color: '#8d8a82', roughness: 0.85 });
    for (const sx of [-9, 9]) {
      const t = new THREE.Mesh(new THREE.BoxGeometry(6, 22, 6), towerMat); t.position.set(sx, 11, 0); t.castShadow = true; grp.add(t);
    }
    const arch = new THREE.Mesh(new THREE.BoxGeometry(24, 3, 6), towerMat); arch.position.set(0, 20.5, 0); grp.add(arch);
    const field = new THREE.Mesh(new THREE.PlaneGeometry(12, 19), gateFieldMat); field.position.set(0, 9.5, 0); field.userData.noHeat = true; grp.add(field);
    root.add(grp);
    grp.updateMatrixWorld(true);
    for (const sx of [-9, 9]) { const wp = new THREE.Vector3(sx, 11, 0).applyMatrix4(grp.matrixWorld); addStatic(R.ColliderDesc.cuboid(3, 11, 3).setTranslation(wp.x, wp.y, wp.z).setRotation(grp.quaternion), 'building'); }
    gates.push({ side: sd.id, pos: grp.position.clone(), inward: sd.inward.clone(), field, zoneR: 9 });
  }
  // Walls between gates keep players inside the map.
  for (const [w, h2, x, z] of [[4, 2 * H, H + 2, 0], [4, 2 * H, -H - 2, 0], [2 * H, 4, 0, H + 2], [2 * H, 4, 0, -H - 2]]) addStatic(R.ColliderDesc.cuboid(w / 2, 30, h2 / 2).setTranslation(x, 25, z), 'wall');

  // Payphone booths on street corners.
  const payphones = [];
  for (let i = 0; i < Math.max(3, Math.round(6 * Math.sqrt(areaK))); i++) {
    const p = streetPoint();
    if (!p) continue;
    const grp = new THREE.Group();
    grp.position.copy(p);
    grp.rotation.y = r() * Math.PI * 2;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.3, 1.1), new THREE.MeshStandardMaterial({ color: '#1f4e8c', metalness: 0.4, roughness: 0.6 }));
    frame.position.y = 1.15;
    const sign = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.3, 1.12), new THREE.MeshStandardMaterial({ color: '#e8eefc', emissive: '#9fd0ff', emissiveIntensity: 0.6 }));
    sign.position.y = 2.2;
    grp.add(frame, sign);
    frame.castShadow = true;
    root.add(grp);
    addStatic(R.ColliderDesc.cuboid(0.55, 1.15, 0.55).setTranslation(p.x, 1.15, p.z), 'payphone');
    payphones.push({ pos: p.clone(), mesh: grp });
  }

  // Drone rings and slot walls (style points).
  const rings = [];
  const ringMat = new THREE.MeshStandardMaterial({ color: '#ffb020', emissive: '#ff9500', emissiveIntensity: 0.8, metalness: 0.4 });
  for (let i = 0; i < Math.round(26 * Math.sqrt(areaK)); i++) {
    const p = i % 2 ? streetPoint() : parkPoint();
    if (!p) continue;
    const rad = 1.4 + r() * 1.6, yaw = r() * Math.PI;
    const y = heightAt(p.x, p.z) + 3 + r() * 14;
    const mesh = new THREE.Mesh(new THREE.TorusGeometry(rad, 0.12, 8, 32), ringMat);
    mesh.position.set(p.x, y, p.z);
    mesh.rotation.y = yaw;
    mesh.userData.noHeat = true;
    root.add(mesh);
    rings.push({ pos: mesh.position.clone(), normal: new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw), rad, mesh });
  }
  for (let i = 0; i < Math.round(6 * Math.sqrt(areaK)); i++) {
    const p = parkPoint();
    if (!p) continue;
    const yaw = r() * Math.PI, gap = 1.6 + r() * 0.6, gy = 2.5 + r() * 2;
    const rot = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    const parts = [[8, gy - gap / 2, 0, (gy - gap / 2) / 2], [8, 7 - gy - gap / 2, 0, gy + gap / 2 + (7 - gy - gap / 2) / 2], [(8 - gap) / 2, gap, -(gap / 2 + (8 - gap) / 4), gy], [(8 - gap) / 2, gap, gap / 2 + (8 - gap) / 4, gy]];
    for (const [w, h2, ox, oy] of parts) {
      const o = new THREE.Vector3(ox, 0, 0).applyQuaternion(rot);
      const g = new THREE.BoxGeometry(w, h2, 0.5); g.applyQuaternion(rot); g.translate(p.x + o.x, p.y + oy, p.z + o.z);
      concreteGeos.push(tinted(g, new THREE.Color('#7f7a70')));
      rotBox(w, h2, 0.5, p.x + o.x, p.y + oy, p.z + o.z, rot, 'wall');
    }
    rings.push({ pos: new THREE.Vector3(p.x, p.y + gy, p.z), normal: new THREE.Vector3(0, 0, 1).applyQuaternion(rot), rad: gap / 2, slot: true });
  }

  // Humvee at the insertion gate.
  const humveePos = insertion.pos.clone().addScaledVector(insertion.inward, 16).setY(0);
  humveePos.y = heightAt(humveePos.x, humveePos.z);
  const humvee = new THREE.Group();
  humvee.position.copy(humveePos);
  humvee.rotation.y = Math.atan2(-insertion.inward.x, -insertion.inward.z);
  const hMat = new THREE.MeshStandardMaterial({ color: '#5a5a3c', roughness: 0.8, metalness: 0.2 });
  const hb = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.0, 4.8), hMat); hb.position.y = 1.1;
  const hc = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.8, 2.4), hMat); hc.position.set(0, 2, 0.4);
  const hg = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.5, 0.05), new THREE.MeshStandardMaterial({ color: '#8fb3c9', roughness: 0.1, transparent: true, opacity: 0.25 })); hg.position.set(0, 2.05, -0.82);
  humvee.add(hb, hc, hg);
  for (const [wx, wz] of [[1.15, 1.5], [-1.15, 1.5], [1.15, -1.5], [-1.15, -1.5]]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.4, 14), new THREE.MeshStandardMaterial({ color: '#151515' })); w.rotation.z = Math.PI / 2; w.position.set(wx, 0.5, wz); humvee.add(w); }
  const doors = [];
  for (const sx of [1, -1]) { const pivot = new THREE.Group(); pivot.position.set(sx * 1.16, 1.5, -0.4); const dr = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.2, 1.3), hMat); dr.position.z = 0.65; pivot.add(dr); humvee.add(pivot); doors.push({ pivot, side: sx }); }
  humvee.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  root.add(humvee);
  addStatic(R.ColliderDesc.cuboid(1.15, 1.1, 2.4).setTranslation(humveePos.x, humveePos.y + 1.2, humveePos.z).setRotation(humvee.quaternion), 'car');
  const ammoPos = humveePos.clone().add(new THREE.Vector3(0, 0, 0).addScaledVector(insertion.inward, -3.2));
  const home = humveePos.clone().addScaledVector(insertion.inward, 5);

  // ---------- vegetation (overgrowth) ----------
  const trees = [];
  const nPark = Math.round(220 * areaK * (0.4 + veg));
  for (let i = 0; i < nPark; i++) { const p = parkPoint(); if (p) trees.push({ x: p.x, z: p.z, s: 0.7 + r() * 0.8, y: p.y }); }
  const nCity = Math.round(buildings.length * 1.6 * veg);
  for (let i = 0; i < nCity; i++) { const p = streetPoint(); if (p && Math.hypot(p.x - humveePos.x, p.z - humveePos.z) > 12) trees.push({ x: p.x, z: p.z, s: 0.6 + r() * 0.7, y: 0, city: true }); }
  for (const lot of lotProps) for (let i = 0; i < Math.round(3 * veg); i++) trees.push({ x: lot.x + (r() - 0.5) * lot.w * 0.7, z: lot.z + (r() - 0.5) * lot.d * 0.7, s: 0.8 + r() * 0.9, y: 0, city: true });
  const trunkGeo = new THREE.CylinderGeometry(0.25, 0.35, 4, 6); trunkGeo.translate(0, 2, 0);
  const leafGeo = new THREE.IcosahedronGeometry(2.6, 1); leafGeo.translate(0, 5.6, 0);
  const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: '#5b412b' }), Math.max(1, trees.length));
  const leaves = new THREE.InstancedMesh(leafGeo, new THREE.MeshStandardMaterial({ color: '#ffffff', flatShading: true }), Math.max(1, trees.length));
  const mtx = new THREE.Matrix4(), qq = new THREE.Quaternion(), sc = new THREE.Vector3();
  trees.forEach((t, i) => {
    mtx.compose(new THREE.Vector3(t.x, t.y, t.z), qq.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * 6), sc.set(t.s, t.s * (0.9 + r() * 0.4), t.s));
    trunks.setMatrixAt(i, mtx); leaves.setMatrixAt(i, mtx);
    leaves.setColorAt(i, c.setHSL(0.24 + r() * 0.1, 0.4 + r() * 0.15, 0.22 + r() * 0.12));
    addStatic(R.ColliderDesc.cylinder(2 * t.s, 0.3 * t.s).setTranslation(t.x, t.y + 2 * t.s, t.z), 'tree');
    addStatic(R.ColliderDesc.ball(2.3 * t.s).setTranslation(t.x, t.y + 5.6 * t.s, t.z), 'tree');
  });
  trunks.count = leaves.count = trees.length;
  trunks.castShadow = leaves.castShadow = true;
  root.add(trunks, leaves);

  // Bushes: soft cover (no collision) that hides you from machines. Machetes cut them.
  const bushGrid = new Map();
  const bushes = [];
  const nBush = Math.round(2200 * areaK * veg);
  for (let i = 0; i < nBush; i++) {
    const city = r() < 0.45;
    const p = city ? streetPoint(5) : parkPoint(5, false);
    if (!p) continue;
    if (city) { // hug building edges
      const b = buildings[Math.floor(r() * buildings.length)];
      if (b && r() < 0.6) { p.x = r() < 0.5 ? b.ax - 0.8 : b.bx + 0.8; p.z = mix(b.az, b.bz, r()); }
    }
    p.y = heightAt(p.x, p.z);
    if (pondD(p.x, p.z) < 1.02 || Math.hypot(p.x - humveePos.x, p.z - humveePos.z) < 10) continue;
    bushes.push({ pos: p, s: 0.6 + r() * 1.1, alive: true });
  }
  const bushMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: '#ffffff', flatShading: true, roughness: 0.9 }), Math.max(1, bushes.length));
  bushes.forEach((b, i) => {
    mtx.compose(b.pos.clone().setY(b.pos.y + b.s * 0.45), qq.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * 6), sc.set(b.s * (1 + r() * 0.5), b.s * 0.75, b.s));
    bushMesh.setMatrixAt(i, mtx);
    bushMesh.setColorAt(i, c.setHSL(0.22 + r() * 0.12, 0.45, 0.2 + r() * 0.12));
    const key = `${Math.floor(b.pos.x / 6)},${Math.floor(b.pos.z / 6)}`;
    (bushGrid.get(key) || bushGrid.set(key, []).get(key)).push(i);
  });
  bushMesh.count = bushes.length;
  bushMesh.castShadow = true;
  root.add(bushMesh);

  // Vines: climbing up facades (visual) and hanging curtains across streets/alleys (drone obstacles, cuttable).
  const vineFace = [];
  for (const b of buildings) {
    if (r() > veg * 0.9) continue;
    const n = 1 + Math.floor(r() * 3 * veg);
    for (let k = 0; k < n; k++) {
      const face = Math.floor(r() * 4);
      const hgt = b.h * (0.3 + r() * 0.7), w = 2 + r() * 5;
      const g = new THREE.PlaneGeometry(w, hgt, 1, 4);
      const pp = g.attributes.position;
      for (let v = 0; v < pp.count; v++) pp.setX(v, pp.getX(v) * (0.6 + 0.4 * Math.sin(pp.getY(v) * 2 + k)));
      let x, z, ry;
      if (face === 0) { x = b.bx + 0.05; z = mix(b.az + w / 2, b.bz - w / 2, r()); ry = Math.PI / 2; }
      else if (face === 1) { x = b.ax - 0.05; z = mix(b.az + w / 2, b.bz - w / 2, r()); ry = -Math.PI / 2; }
      else if (face === 2) { z = b.bz + 0.05; x = mix(b.ax + w / 2, b.bx - w / 2, r()); ry = 0; }
      else { z = b.az - 0.05; x = mix(b.ax + w / 2, b.bx - w / 2, r()); ry = Math.PI; }
      g.rotateY(ry); g.translate(x, hgt / 2, z);
      vineFace.push(tinted(g, new THREE.Color().setHSL(0.27, 0.5, 0.18 + r() * 0.08)));
    }
  }
  const vines = [];
  const vineMat = new THREE.MeshStandardMaterial({ color: '#2f5a26', side: THREE.DoubleSide, roughness: 0.9 });
  for (let i = 0; i < Math.round(60 * areaK * veg); i++) {
    const b = buildings[Math.floor(r() * buildings.length)];
    if (!b) continue;
    const alongX = r() < 0.5;
    const x = alongX ? mix(b.ax, b.bx, r()) : (r() < 0.5 ? b.ax - 1.75 : b.bx + 1.75);
    const z = alongX ? (r() < 0.5 ? b.az - 1.75 : b.bz + 1.75) : mix(b.az, b.bz, r());
    const top = Math.min(b.h, 6 + r() * 10), len = 3 + r() * (top - 2);
    const g = new THREE.PlaneGeometry(3.6, len, 6, 4);
    const pp = g.attributes.position;
    for (let v = 0; v < pp.count; v++) { const yy = pp.getY(v); pp.setZ(v, Math.sin(pp.getX(v) * 3 + yy) * 0.15); if (yy < -len / 2 + 0.01) pp.setY(v, yy + (Math.sin(pp.getX(v) * 4) * 0.6)); }
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, vineMat);
    mesh.position.set(x, top - len / 2, z);
    mesh.rotation.y = alongX ? Math.PI / 2 : 0;
    root.add(mesh);
    const ref = { mesh, alive: true, pos: mesh.position.clone() };
    ref.collider = addStatic(R.ColliderDesc.cuboid(alongX ? 0.05 : 1.8, len / 2, alongX ? 1.8 : 0.05).setTranslation(x, top - len / 2, z), 'vine', ref);
    vines.push(ref);
  }

  // ---------- merge static geometry ----------
  const addMerged = (geos, mat, shadow = true) => {
    if (!geos.length) return null;
    const m = new THREE.Mesh(mergeGeometries(geos.map((g) => (g.index ? g.toNonIndexed() : g))), mat);
    m.castShadow = shadow; m.receiveShadow = true;
    root.add(m);
    geos.forEach((g) => g.dispose());
    return m;
  };
  addMerged(cityGeos, new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, roughness: 0.85 }));
  addMerged([...concreteGeos, ...boulderGeos, ...rampMat], new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }));
  addMerged([...metalGeos, ...poleGeos], new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.5 }));
  addMerged(vineFace, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 }), false);

  // ---------- grass field that follows the camera ----------
  const GRASS_R = 40, GRASS_N = Math.round(14000 * veg + 2500);
  const blade = new THREE.BufferGeometry();
  const bv = [];
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI, ox = Math.cos(a) * 0.035, oz = Math.sin(a) * 0.035, lean = (k - 1) * 0.06;
    bv.push(-ox, 0, -oz, ox, 0, oz, lean, 0.42, lean * 0.5);
  }
  blade.setAttribute('position', new THREE.Float32BufferAttribute(bv, 3));
  blade.computeVertexNormals();
  const grass = new THREE.InstancedMesh(blade, new THREE.MeshStandardMaterial({ color: '#ffffff', side: THREE.DoubleSide, roughness: 1 }), GRASS_N);
  grass.frustumCulled = false;
  root.add(grass);
  const grassSeeds = [];
  const gr = rng(seed + 99);
  for (let i = 0; i < GRASS_N; i++) grassSeeds.push([gr() * 2 - 1, gr() * 2 - 1, 0.5 + gr() * 0.7, gr() * 6, gr()]);
  let grassCenter = null;
  function placeGrass(cx, cz) {
    grassCenter = new THREE.Vector2(cx, cz);
    let n = 0;
    for (const [u, v, s, rot, hue] of grassSeeds) {
      const x = cx + u * GRASS_R, z = cz + v * GRASS_R;
      const inPark = x > 12 && pondD(x, z) > 1.05 && !onPath(x, z) && Math.abs(x - RUNWAY.x) > RUNWAY.half;
      const cityGrass = x <= 8 && veg > 0.3 && hue < veg * 0.55 && !inCityBlock(x, z);
      if (!inPark && !cityGrass) continue;
      mtx.compose(new THREE.Vector3(x, heightAt(x, z), z), qq.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rot), sc.set(s, s * (0.8 + veg), s));
      grass.setMatrixAt(n, mtx);
      grass.setColorAt(n, c.setHSL(0.22 + hue * 0.08, 0.5, 0.25 + hue * 0.15));
      n++;
    }
    grass.count = n;
    grass.instanceMatrix.needsUpdate = true;
    if (grass.instanceColor) grass.instanceColor.needsUpdate = true;
  }

  // ---------- dynamic props ----------
  const props = [];
  const crateMat = new THREE.MeshStandardMaterial({ color: '#8a6438', roughness: 0.85 });
  const barrelMat = new THREE.MeshStandardMaterial({ color: '#8f2f28', roughness: 0.6, metalness: 0.3 });
  const binMat = new THREE.MeshStandardMaterial({ color: '#2f4d36', roughness: 0.6, metalness: 0.4 });
  const coneMat = new THREE.MeshStandardMaterial({ color: '#d9661a' });
  const barrels = [];
  function addProp(kind, x, z, y0 = 0) {
    const y = heightAt(x, z) + y0;
    let mesh, desc, mass;
    if (kind === 'crate') { mesh = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.9), crateMat); desc = R.ColliderDesc.cuboid(0.45, 0.45, 0.45); mass = 4; }
    else if (kind === 'barrel') { mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.9, 12), barrelMat); desc = R.ColliderDesc.cylinder(0.45, 0.3); mass = 6; barrels.push(new THREE.Vector3(x, y + 0.9, z)); }
    else if (kind === 'bin') { mesh = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.2, 1.0), binMat); desc = R.ColliderDesc.cuboid(0.9, 0.6, 0.5); mass = 120; }
    else { mesh = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.6, 10), coneMat); desc = R.ColliderDesc.cone(0.3, 0.22); mass = 0.8; }
    mesh.castShadow = mesh.receiveShadow = true;
    root.add(mesh);
    const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(x, y + 1, z).setRotation(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, r() * 6, 0))).setCanSleep(true));
    own(world.createCollider(desc.setMass(mass).setFriction(0.7).setCollisionGroups(GROUPS.prop), body), 'prop', null);
    props.push({ mesh, body, kind });
  }
  for (let i = 0; i < Math.round(40 * areaK); i++) {
    const b = buildings[Math.floor(r() * buildings.length)];
    if (!b) continue;
    const side = r() < 0.5;
    addProp(r() < 0.3 ? 'bin' : r() < 0.6 ? 'crate' : 'barrel', side ? b.bx + 1.75 : mix(b.ax, b.bx, r()), side ? mix(b.az, b.bz, r()) : b.bz + 1.75);
  }
  for (const lot of lotProps) if (!isReserved(lot.x, lot.z)) for (let i = 0; i < 5; i++) addProp(r() < 0.5 ? 'crate' : 'barrel', lot.x + (r() - 0.5) * lot.w * 0.6, lot.z + (r() - 0.5) * lot.d * 0.6, (i % 2) * 1);
  for (let i = 0; i < 8; i++) addProp(r() < 0.5 ? 'crate' : 'barrel', humveePos.x + (r() - 0.5) * 16 + insertion.inward.x * 8, humveePos.z + (r() - 0.5) * 16 + insertion.inward.z * 8);

  // ---------- fires (night) ----------
  const fireSpots = [...cars.filter(() => r() < 0.35).map((cc) => cc.pos.clone()), ...barrels.filter(() => r() < 0.3)];
  for (const b of buildings) if (r() < 0.05) fireSpots.push(new THREE.Vector3(r() < 0.5 ? b.ax - 0.3 : b.bx + 0.3, 3 + r() * Math.max(1, b.h - 4), mix(b.az, b.bz, r())));
  const fireTex = (() => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const g = cv.getContext('2d'); const grd = g.createRadialGradient(32, 40, 2, 32, 34, 30);
    grd.addColorStop(0, 'rgba(255,250,200,1)'); grd.addColorStop(0.35, 'rgba(255,150,40,0.9)'); grd.addColorStop(1, 'rgba(200,40,0,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const fires = fireSpots.map((p) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: fireTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    s.position.copy(p); s.scale.set(2, 2.6, 1); s.visible = false;
    root.add(s);
    return { pos: p, sprite: s, phase: r() * 10 };
  });
  const fireLights = Array.from({ length: 6 }, () => { const l = new THREE.PointLight('#ff8a3a', 0, 22, 1.6); root.add(l); return l; });
  let firesOn = false, fireT = 0;

  // ---------- API ----------
  const TIMES = {
    day: { bg: '#9cc7ee', fog: '#b9d4ec', density: 0.0011, hemi: 0.55, sun: 2.0, sunColor: '#fff3dd', env: 0.35, pos: [120, 200, 80] },
    dusk: { bg: '#e9926a', fog: '#c98a72', density: 0.0016, hemi: 0.35, sun: 1.6, sunColor: '#ff9a5a', env: 0.2, pos: [200, 40, -60] },
    night: { bg: '#04070f', fog: '#070b16', density: 0.0024, hemi: 0.1, sun: 0.28, sunColor: '#9fb4ff', env: 0.04, pos: [-80, 160, 120], moon: true },
    fog: { bg: '#a7adb3', fog: '#a7adb3', density: 0.012, hemi: 0.6, sun: 0.8, sunColor: '#ffffff', env: 0.3, pos: [120, 200, 80] },
  };
  let sunOffset = new THREE.Vector3(120, 200, 80);
  let fogCfg = { on: true, mult: 1 };
  const api = {
    name: 'Arena', seed, size: opts.size || 'medium', root, home, pads: [], sun, ammoPos, bounds: H, buildings, lots: lotProps, trees,
    gates, insertion, payphones, rings, ladders, vines, humvee: { pos: humveePos, group: humvee, doors, inward: insertion.inward.clone() },
    time: 'day',
    setTime(kind) {
      const t = TIMES[kind] || TIMES.day;
      this.time = kind;
      this.timeCfg = t;
      scene.background = new THREE.Color(t.bg);
      this.applyFog();
      hemi.intensity = t.hemi;
      sun.intensity = t.sun; sun.color.set(t.sunColor);
      scene.environmentIntensity = t.env;
      sunOffset = new THREE.Vector3(...t.pos);
      moonGlow.visible = !!t.moon;
      moonGlow.position.set(-900, 700, 800);
      firesOn = kind === 'night';
      for (const f of fires) f.sprite.visible = firesOn;
    },
    setFog(on, mult) { fogCfg = { on, mult }; this.applyFog(); },
    applyFog() {
      const t = this.timeCfg || TIMES.day;
      scene.fog = fogCfg.on ? new THREE.FogExp2(t.fog, t.density * fogCfg.mult) : null;
    },
    get fogDensity() { return scene.fog ? scene.fog.density : 0; },
    waterLevelAt: (x, z) => (pondD(x, z) < 1.0 ? WATER_Y : -Infinity),
    groundAt: heightAt,
    // Geometry the AI can hide behind (see src/ai/cover.js).
    coverSources() {
      const R0 = { bin: 0.75, crate: 0.5, barrel: 0.35 };
      const props2 = props.filter((p) => R0[p.kind]);
      return {
        boxes: buildings.map((a) => ({ cx: (a.ax + a.bx) / 2, cz: (a.az + a.bz) / 2, hx: (a.bx - a.ax) / 2, hz: (a.bz - a.az) / 2 })),
        posts: trees.map((t) => ({ x: t.x, z: t.z, r: 0.35 * t.s })),
        props: () => props2.map((p) => { const t = p.body.translation(); return { x: t.x, z: t.z, r: R0[p.kind], low: true }; }),
      };
    },
    inCity,
    // 0..1 concealment at a point: bushes and tall grass.
    coverAt(p) {
      let best = 0;
      const kx = Math.floor(p.x / 6), kz = Math.floor(p.z / 6);
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
        for (const i of bushGrid.get(`${kx + dx},${kz + dz}`) || []) {
          const b = bushes[i];
          if (!b.alive) continue;
          const d = Math.hypot(p.x - b.pos.x, p.z - b.pos.z);
          if (d < b.s * 1.3 && p.y < b.pos.y + b.s * 1.4) best = Math.max(best, 0.85);
        }
      }
      const grassy = p.x > 12 && pondD(p.x, p.z) > 1.05 && !onPath(p.x, p.z);
      return { bush: best, grass: grassy ? 0.35 + veg * 0.3 : veg * 0.25 };
    },
    // Machete: clear bushes and vines near a point. Returns number cleared.
    cut(p, radius) {
      let n = 0;
      const kx = Math.floor(p.x / 6), kz = Math.floor(p.z / 6);
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
        for (const i of bushGrid.get(`${kx + dx},${kz + dz}`) || []) {
          const b = bushes[i];
          if (!b.alive || b.pos.distanceTo(p) > radius + b.s) continue;
          b.alive = false; n++;
          bushMesh.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0));
          bushMesh.instanceMatrix.needsUpdate = true;
        }
      }
      for (const v of vines) if (v.alive && v.pos.distanceTo(p) < radius + 3) { this.removeVine(v); n++; }
      return n;
    },
    removeVine(v) {
      if (!v.alive) return;
      v.alive = false;
      root.remove(v.mesh);
      disown(v.collider);
      world.removeCollider(v.collider, false);
    },
    humanSpawn(i = 0) {
      const side = new THREE.Vector3(insertion.inward.z, 0, -insertion.inward.x);
      const p = humveePos.clone().addScaledVector(side, (i % 2 ? -1 : 1) * 2.2).addScaledVector(insertion.inward, -0.4 + Math.floor(i / 2) * 1.2);
      p.y = heightAt(p.x, p.z) + 0.1;
      return { pos: p, yaw: Math.atan2(-insertion.inward.x, -insertion.inward.z) };
    },
    // Random walkable point (street level, not water, not inside buildings).
    randomGroundPoint(rand = Math.random) {
      for (let i = 0; i < 40; i++) {
        const x = -H + 10 + rand() * (2 * H - 20), z = -H + 10 + rand() * (2 * H - 20);
        if (pondD(x, z) < 1.15 || inCityBlock(x, z)) continue;
        return new THREE.Vector3(x, heightAt(x, z), z);
      }
      return new THREE.Vector3(30, heightAt(30, 20), 20);
    },
    update(dt, focus, camPos) {
      for (const p of props) {
        if (p.body.isSleeping()) continue;
        const t = p.body.translation(), rq = p.body.rotation();
        p.mesh.position.set(t.x, t.y, t.z);
        p.mesh.quaternion.set(rq.x, rq.y, rq.z, rq.w);
      }
      if (focus) { sun.target.position.copy(focus); sun.position.copy(focus).add(sunOffset); }
      const cp = camPos || focus;
      if (cp && (!grassCenter || Math.hypot(cp.x - grassCenter.x, cp.z - grassCenter.y) > GRASS_R * 0.35)) placeGrass(cp.x, cp.z);
      for (const g of gates) g.field.material.opacity = 0.18 + Math.sin(performance.now() / 400) * 0.08;
      if (firesOn && cp) {
        fireT += dt;
        for (const f of fires) { const k = 0.85 + Math.sin(fireT * 9 + f.phase) * 0.1 + Math.sin(fireT * 23 + f.phase) * 0.05; f.sprite.scale.set(2 * k, 2.6 * k, 1); }
        if (Math.floor(fireT * 2) !== Math.floor((fireT - dt) * 2)) {
          const near = [...fires].sort((a, b) => a.pos.distanceToSquared(cp) - b.pos.distanceToSquared(cp)).slice(0, fireLights.length);
          fireLights.forEach((l, i) => { const f = near[i]; if (f) { l.position.copy(f.pos).add(new THREE.Vector3(0, 0.8, 0)); l.userData.base = 14; } else l.userData.base = 0; });
        }
        fireLights.forEach((l, i) => { l.intensity = (l.userData.base || 0) * (0.8 + Math.sin(fireT * 11 + i) * 0.2); });
        if (Math.random() < dt * 4 && ctx.combat) { const f = fires[Math.floor(Math.random() * fires.length)]; if (f && f.pos.distanceTo(cp) < 120) ctx.combat.puff(f.pos.clone().add(new THREE.Vector3(0, 1.2, 0))); }
      } else fireLights.forEach((l) => { l.intensity = 0; });
    },
    fires,
    dispose() {
      scene.remove(root);
      root.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      scene.fog = null;
    },
  };
  api.setTime('day');
  return api;
}
