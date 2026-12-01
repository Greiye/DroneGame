/* Offline arena: city with tight alleys, park with trees, pond, runway and physics props.
   Fully deterministic (seeded) so every multiplayer peer builds the same world. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { R, phys, GROUPS, own } from '../core/physics.js';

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

const SIZE = 800, CELLS = 320, STEP = SIZE / CELLS;
export const POND = { x: 170, z: 40, rx: 75, rz: 50 };
export const WATER_Y = -0.4;
const RUNWAY = { x: 280, half: 12, z0: -250, z1: 250 };
const CITY = { x0: -330, x1: 0, z0: -330, z1: 330, street: 14, pitch: 70 };

const pondD = (x, z) => Math.hypot((x - POND.x) / POND.rx, (z - POND.z) / POND.rz);

function heightAt(x, z) {
  let h = 0;
  if (x > 20) {
    const k = smooth(20, 60, x);
    h = k * (1.6 * Math.sin(x * 0.021 + 1) * Math.cos(z * 0.017) + 0.8 * Math.sin(x * 0.05 + z * 0.03) + 0.6);
    h *= smooth(RUNWAY.half + 2, RUNWAY.half + 22, Math.abs(x - RUNWAY.x));
  }
  const d = pondD(x, z);
  if (d < 1.2) {
    const bowl = -4.5 * (1 - smooth(0.5, 1.05, d));
    h = mix(bowl, h, smooth(0.95, 1.2, d));
  }
  const e = Math.max(Math.abs(x), Math.abs(z));
  if (e > 345) h += (e - 345) * 0.7 + 4 * Math.sin(x * 0.05) * Math.cos(z * 0.04) * smooth(345, 380, e);
  return h;
}

function onPath(x, z) {
  const d = pondD(x, z);
  if (Math.abs(d - 1.28) < 0.035) return true; // loop around the pond
  if (Math.abs(z) < 2.2 && x > 10 && x < 100) return true; // entrance path
  if (Math.abs(x - 60) < 2 && Math.abs(z) < 300) return true; // north-south path
  return false;
}

function inCityBlock(x, z) {
  if (x < CITY.x0 || x > CITY.x1 || z < CITY.z0 || z > CITY.z1) return false;
  const lx = ((x - CITY.x0) % CITY.pitch + CITY.pitch) % CITY.pitch;
  const lz = ((z - CITY.z0) % CITY.pitch + CITY.pitch) % CITY.pitch;
  const s = CITY.street / 2;
  return lx > s && lx < CITY.pitch - s && lz > s && lz < CITY.pitch - s;
}

function groundColor(x, z, h, out) {
  const n = (Math.sin(x * 0.7) * Math.cos(z * 0.9) + Math.sin(x * 0.13 + z * 0.17)) * 0.03;
  if (Math.max(Math.abs(x), Math.abs(z)) > 350) return out.setRGB(0.36 + n, 0.36 + n, 0.33 + n);
  if (x <= 8) {
    if (x >= CITY.x0 - 6 && inCityBlock(x, z)) return out.setRGB(0.42 + n, 0.42 + n, 0.41 + n); // sidewalk/concrete
    return out.setRGB(0.16 + n, 0.16 + n, 0.17 + n); // asphalt
  }
  if (Math.abs(x - RUNWAY.x) < RUNWAY.half && z > RUNWAY.z0 && z < RUNWAY.z1) {
    const stripe = Math.abs(x - RUNWAY.x) < 0.6 && (Math.floor(z / 12) % 2 === 0);
    return stripe ? out.setRGB(0.9, 0.9, 0.85) : out.setRGB(0.2 + n, 0.2 + n, 0.21 + n);
  }
  const d = pondD(x, z);
  if (d < 1.05) return h < WATER_Y - 0.5 ? out.setRGB(0.28, 0.25, 0.18) : out.setRGB(0.76, 0.69, 0.5);
  if (onPath(x, z)) return out.setRGB(0.72, 0.66, 0.52);
  return out.setRGB(0.25 + n * 2, 0.45 + n * 2, 0.18 + n);
}

function windowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#b9b3a8'; g.fillRect(0, 0, 128, 128);
  const r = rng(7);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
    const lit = r() < 0.18;
    g.fillStyle = lit ? '#f3d88a' : (r() < 0.5 ? '#3a4a5e' : '#4a5c72');
    g.fillRect(8 + x * 30, 10 + y * 30, 20, 20);
    g.fillStyle = 'rgba(255,255,255,0.15)';
    g.fillRect(8 + x * 30, 10 + y * 30, 20, 4);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function buildingGeometry(w, h, d, x, z, tint) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  // Face order: +x, -x, +y, -y, +z, -z (4 verts each).
  for (let f = 0; f < 6; f++) {
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i;
      if (f === 2 || f === 3) { uv.setXY(k, 0.01, 0.01); continue; }
      const su = (f < 2 ? d : w) / 7.5, sv = h / 7.5;
      uv.setXY(k, uv.getX(k) * Math.max(1, Math.round(su)), uv.getY(k) * Math.max(1, Math.round(sv)));
    }
  }
  const col = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < col.length; i += 3) { col[i] = tint.r; col[i + 1] = tint.g; col[i + 2] = tint.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.translate(x, h / 2, z);
  return g;
}

export function createArena(ctx) {
  const { scene } = ctx;
  const world = phys.world;
  const root = new THREE.Group();
  root.name = 'arena';
  scene.add(root);
  const r = rng(1337);
  const statics = [];
  const alleys = []; // building footprints (props are placed in the gaps between them)
  const lotProps = []; // empty lots
  const addStatic = (desc, type = 'static') => {
    const c = world.createCollider(desc.setCollisionGroups(GROUPS.static));
    own(c, type, null);
    statics.push(c);
    return c;
  };

  // ---------- sky, light, fog ----------
  scene.background = new THREE.Color('#9cc7ee');
  scene.fog = new THREE.FogExp2('#b9d4ec', 0.0011);
  const hemi = new THREE.HemisphereLight('#dfefff', '#4a5a3a', 0.55);
  scene.environmentIntensity = 0.35;
  const moonGlow = new THREE.Mesh(new THREE.SphereGeometry(18, 16, 12), new THREE.MeshBasicMaterial({ color: '#e8eefc', fog: false }));
  moonGlow.visible = false;
  root.add(moonGlow);
  root.add(hemi);
  const sun = new THREE.DirectionalLight('#fff3dd', 2.0);
  sun.position.set(120, 200, 80);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -90, right: 90, top: 90, bottom: -90, near: 10, far: 500 });
  sun.shadow.bias = -0.0005;
  root.add(sun, sun.target);

  // ---------- terrain ----------
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, CELLS, CELLS);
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
  for (let col = 0; col <= CELLS; col++) {
    for (let row = 0; row <= CELLS; row++) {
      heights[col * (CELLS + 1) + row] = heightAt(-SIZE / 2 + col * STEP, -SIZE / 2 + row * STEP);
    }
  }
  addStatic(R.ColliderDesc.heightfield(CELLS, CELLS, heights, { x: SIZE, y: 1, z: SIZE }).setFriction(0.9), 'terrain');

  // ---------- water ----------
  const waterGeo = new THREE.CircleGeometry(1, 64);
  waterGeo.rotateX(-Math.PI / 2);
  const water = new THREE.Mesh(waterGeo, new THREE.MeshStandardMaterial({ color: '#2d6f86', transparent: true, opacity: 0.72, roughness: 0.1, metalness: 0.2 }));
  water.scale.set(POND.rx, 1, POND.rz);
  water.position.set(POND.x, WATER_Y, POND.z);
  water.userData.noHeat = true;
  root.add(water);

  // ---------- city ----------
  const tex = windowTexture();
  const bGeos = [];
  for (let bx = CITY.x0; bx < CITY.x1; bx += CITY.pitch) {
    for (let bz = CITY.z0; bz < CITY.z1; bz += CITY.pitch) {
      const s = CITY.street / 2, size = CITY.pitch - CITY.street, alley = 3.5;
      const x0 = bx + s, z0 = bz + s;
      const splitsX = [0, mix(0.35, 0.65, r()), 1];
      const nz = r() < 0.5 ? 2 : 3;
      const splitsZ = nz === 2 ? [0, mix(0.35, 0.65, r()), 1] : [0, mix(0.25, 0.4, r()), mix(0.6, 0.75, r()), 1];
      for (let i = 0; i < splitsX.length - 1; i++) {
        for (let j = 0; j < splitsZ.length - 1; j++) {
          const ax = x0 + splitsX[i] * size + (i > 0 ? alley / 2 : 0);
          const bx2 = x0 + splitsX[i + 1] * size - (i < splitsX.length - 2 ? alley / 2 : 0);
          const az = z0 + splitsZ[j] * size + (j > 0 ? alley / 2 : 0);
          const bz2 = z0 + splitsZ[j + 1] * size - (j < splitsZ.length - 2 ? alley / 2 : 0);
          const w = bx2 - ax, d = bz2 - az, cx = (ax + bx2) / 2, cz = (az + bz2) / 2;
          if (r() < 0.08) { lotProps.push({ x: cx, z: cz, w, d }); continue; }
          const centre = Math.exp(-((cx + 165) ** 2 + cz ** 2) / (160 ** 2));
          const h = 9 + r() * 18 + centre * 55 * r();
          const tint = new THREE.Color().setHSL(0.08 + r() * 0.1, 0.1 + r() * 0.15, 0.55 + r() * 0.35);
          bGeos.push(buildingGeometry(w, h, d, cx, cz, tint));
          addStatic(R.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(cx, h / 2, cz), 'building');
          alleys.push({ ax, az, bx: bx2, bz: bz2 });
        }
      }
    }
  }
  const city = new THREE.Mesh(mergeGeometries(bGeos), new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, roughness: 0.8 }));
  city.castShadow = city.receiveShadow = true;
  root.add(city);
  bGeos.forEach((g) => g.dispose());

  // ---------- park trees ----------
  const trees = [];
  while (trees.length < 260) {
    const x = 30 + r() * 300, z = -320 + r() * 640;
    if (pondD(x, z) < 1.18 || onPath(x, z) || Math.abs(x - RUNWAY.x) < RUNWAY.half + 6 || (Math.abs(z) < 12 && x < 60)) continue;
    trees.push({ x, z, s: 0.7 + r() * 0.8, y: heightAt(x, z) });
  }
  const trunkGeo = new THREE.CylinderGeometry(0.25, 0.35, 4, 6);
  trunkGeo.translate(0, 2, 0);
  const leafGeo = new THREE.IcosahedronGeometry(2.6, 1);
  leafGeo.translate(0, 5.6, 0);
  const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: '#6b4a2f' }), trees.length);
  const leaves = new THREE.InstancedMesh(leafGeo, new THREE.MeshStandardMaterial({ color: '#3f7a35', flatShading: true }), trees.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
  trees.forEach((t, i) => {
    m.compose(new THREE.Vector3(t.x, t.y, t.z), q, sc.set(t.s, t.s, t.s));
    trunks.setMatrixAt(i, m); leaves.setMatrixAt(i, m);
    leaves.setColorAt(i, c.setHSL(0.27 + r() * 0.08, 0.45, 0.28 + r() * 0.12));
    addStatic(R.ColliderDesc.cylinder(2 * t.s, 0.3 * t.s).setTranslation(t.x, t.y + 2 * t.s, t.z), 'tree');
    addStatic(R.ColliderDesc.ball(2.3 * t.s).setTranslation(t.x, t.y + 5.6 * t.s, t.z), 'tree');
  });
  trunks.castShadow = leaves.castShadow = true;
  root.add(trunks, leaves);

  // ---------- dock, benches, pads ----------
  const wood = new THREE.MeshStandardMaterial({ color: '#8a6a45', roughness: 0.9 });
  const addBox = (w, h, d, x, y, z, mat, type = 'static') => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    root.add(mesh);
    addStatic(R.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(x, y, z), type);
    return mesh;
  };
  addBox(16, 0.3, 6, POND.x - POND.rx + 10, 0.25, POND.z, wood);
  for (let i = 0; i < 18; i++) {
    const a = r() * Math.PI * 2;
    const x = POND.x + Math.cos(a) * POND.rx * 1.36, z = POND.z + Math.sin(a) * POND.rz * 1.36;
    const b = addBox(1.8, 0.45, 0.5, x, heightAt(x, z) + 0.45, z, wood);
    b.rotation.y = -a;
  }
  // Operator base: where humans spawn, with an ammo crate that refills weapons.
  const pads = [{ x: 18, z: 0, kind: 'home' }];
  const padMat = new THREE.MeshStandardMaterial({ color: '#1d2733', emissive: '#00c2ff', emissiveIntensity: 0.25 });
  const ringMat = new THREE.MeshBasicMaterial({ color: '#00e5ff' });
  for (const p of pads) {
    p.y = p.kind === 'dock' ? 0.42 : heightAt(p.x, p.z) + 0.03;
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 0.08, 32), padMat);
    pad.position.set(p.x, p.y, p.z);
    pad.receiveShadow = true;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.06, 6, 40), ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(p.x, p.y + 0.06, p.z);
    root.add(pad, ring);
  }
  const ammo = new THREE.Group();
  const crateBox = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.7, 0.8), new THREE.MeshStandardMaterial({ color: '#4d5a3a', roughness: 0.8 }));
  crateBox.position.y = 0.35;
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.12, 0.82), new THREE.MeshStandardMaterial({ color: '#ffd166', emissive: '#ffb020', emissiveIntensity: 0.4 }));
  stripe.position.y = 0.5;
  ammo.add(crateBox, stripe);
  const ammoPos = new THREE.Vector3(pads[0].x - 4, heightAt(pads[0].x - 4, -4), -4);
  ammo.position.copy(ammoPos);
  crateBox.castShadow = true;
  root.add(ammo);
  addStatic(R.ColliderDesc.cuboid(0.6, 0.35, 0.4).setTranslation(ammoPos.x, ammoPos.y + 0.35, ammoPos.z), 'static');

  // ---------- dynamic props ----------
  const props = [];
  const crateMat = new THREE.MeshStandardMaterial({ color: '#a8753d', roughness: 0.85 });
  const barrelMat = new THREE.MeshStandardMaterial({ color: '#b5322b', roughness: 0.5, metalness: 0.3 });
  const binMat = new THREE.MeshStandardMaterial({ color: '#2f5d3a', roughness: 0.6, metalness: 0.4 });
  const coneMat = new THREE.MeshStandardMaterial({ color: '#ff7a1a' });
  function addProp(kind, x, z, y0 = 0) {
    const y = heightAt(x, z) + y0;
    let mesh, desc, mass;
    if (kind === 'crate') { mesh = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.9), crateMat); desc = R.ColliderDesc.cuboid(0.45, 0.45, 0.45); mass = 4; }
    else if (kind === 'barrel') { mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.9, 12), barrelMat); desc = R.ColliderDesc.cylinder(0.45, 0.3); mass = 6; }
    else if (kind === 'bin') { mesh = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.2, 1.0), binMat); desc = R.ColliderDesc.cuboid(0.9, 0.6, 0.5); mass = 120; }
    else { mesh = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.6, 10), coneMat); desc = R.ColliderDesc.cone(0.3, 0.22); mass = 0.8; }
    mesh.castShadow = mesh.receiveShadow = true;
    root.add(mesh);
    const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(x, y + 1, z).setRotation(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, r() * 6, 0))).setCanSleep(true));
    const col = world.createCollider(desc.setMass(mass).setFriction(0.7).setCollisionGroups(GROUPS.prop).setActiveEvents(R.ActiveEvents.COLLISION_EVENTS), body);
    own(col, 'prop', null);
    props.push({ mesh, body, kind });
  }
  // Alleys get bins and crates, lots get crate piles, streets get cones.
  for (let i = 0; i < 40; i++) {
    const a = alleys[Math.floor(r() * alleys.length)];
    const side = r() < 0.5;
    const x = side ? a.bx + 1.75 : mix(a.ax, a.bx, r());
    const z = side ? mix(a.az, a.bz, r()) : a.bz + 1.75;
    addProp(r() < 0.3 ? 'bin' : r() < 0.6 ? 'crate' : 'barrel', x, z);
  }
  for (const lot of lotProps) {
    for (let i = 0; i < 6; i++) addProp(r() < 0.5 ? 'crate' : 'barrel', lot.x + (r() - 0.5) * lot.w * 0.6, lot.z + (r() - 0.5) * lot.d * 0.6, (i % 2) * 1);
  }
  for (let i = 0; i < 16; i++) addProp('cone', 8 + r() * 4, -20 + r() * 40);
  for (let i = 0; i < 10; i++) addProp(r() < 0.5 ? 'crate' : 'barrel', 26 + r() * 10, -8 + r() * 16);

  // ---------- API ----------
  const home = new THREE.Vector3(pads[0].x, pads[0].y, pads[0].z);
  const TIMES = {
    day: { bg: '#9cc7ee', fog: '#b9d4ec', density: 0.0011, hemi: 0.55, sun: 2.0, sunColor: '#fff3dd', env: 0.35, pos: [120, 200, 80] },
    dusk: { bg: '#e9926a', fog: '#c98a72', density: 0.0016, hemi: 0.35, sun: 1.6, sunColor: '#ff9a5a', env: 0.2, pos: [200, 40, -60] },
    night: { bg: '#060a16', fog: '#0a1020', density: 0.0022, hemi: 0.12, sun: 0.35, sunColor: '#9fb4ff', env: 0.05, pos: [-80, 160, 120], moon: true },
    fog: { bg: '#a7adb3', fog: '#a7adb3', density: 0.012, hemi: 0.6, sun: 0.8, sunColor: '#ffffff', env: 0.3, pos: [120, 200, 80] },
  };
  let sunOffset = new THREE.Vector3(120, 200, 80);
  return {
    name: 'Arena',
    root, home, pads, sun, ammoPos,
    setTime(kind) {
      const t = TIMES[kind] || TIMES.day;
      scene.background = new THREE.Color(t.bg);
      scene.fog = new THREE.FogExp2(t.fog, t.density);
      hemi.intensity = t.hemi;
      sun.intensity = t.sun; sun.color.set(t.sunColor);
      scene.environmentIntensity = t.env;
      sunOffset = new THREE.Vector3(...t.pos);
      moonGlow.visible = !!t.moon;
      moonGlow.position.set(-900, 700, 800);
      this.time = kind;
    },
    waterLevelAt: (x, z) => (pondD(x, z) < 1.0 ? WATER_Y : -Infinity),
    groundAt: heightAt,
    // Geometry the AI can hide behind (see src/ai/cover.js).
    coverSources() {
      const props2 = props.filter((p) => p.kind !== 'cone');
      const R0 = { bin: 0.75, crate: 0.5, barrel: 0.35 };
      return {
        boxes: alleys.map((a) => ({ cx: (a.ax + a.bx) / 2, cz: (a.az + a.bz) / 2, hx: (a.bx - a.ax) / 2, hz: (a.bz - a.az) / 2 })),
        posts: trees.map((t) => ({ x: t.x, z: t.z, r: 0.35 * t.s })),
        props: () => props2.map((p) => { const t = p.body.translation(); return { x: t.x, z: t.z, r: R0[p.kind], low: true }; }),
      };
    },
    humanSpawn(i = 0) {
      const a = i * 1.3;
      return { pos: new THREE.Vector3(home.x + Math.cos(a) * 2.5, home.y + 0.1, home.z + Math.sin(a) * 2.5), yaw: -Math.PI / 2 };
    },
    // Random walkable point for enemies (street level, not water, not inside buildings).
    randomGroundPoint(rand = Math.random) {
      for (let i = 0; i < 40; i++) {
        const x = -320 + rand() * 640, z = -320 + rand() * 640;
        if (pondD(x, z) < 1.15 || inCityBlock(x, z)) continue;
        return new THREE.Vector3(x, heightAt(x, z), z);
      }
      return new THREE.Vector3(30, heightAt(30, 20), 20);
    },
    update(dt, focus) {
      for (const p of props) {
        if (p.body.isSleeping()) continue;
        const t = p.body.translation(), rq = p.body.rotation();
        p.mesh.position.set(t.x, t.y, t.z);
        p.mesh.quaternion.set(rq.x, rq.y, rq.z, rq.w);
      }
      if (focus) {
        sun.target.position.copy(focus);
        sun.position.copy(focus).add(sunOffset);
      }
    },
    dispose() {
      scene.remove(root);
      root.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      scene.fog = null;
    },
  };
}
