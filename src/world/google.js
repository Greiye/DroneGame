/* Real-world mode: Google Photorealistic 3D Tiles. Visible tiles near the player get trimesh
   colliders so bots, bombs and enemies physically collide with real buildings and terrain.
   After the first load the play area (±BOUNDS m) is scanned with physics rays into a 2 m grid:
   - street level = cells reachable from home by small steps (roofs and walls are not),
   - everything else blocks the nav grid and becomes cover boxes,
   - a heightfield under the streets catches anything that falls through while tiles swap LOD. */
import * as THREE from 'three';
import { TilesRenderer } from '3d-tiles-renderer';
import { GoogleCloudAuthPlugin, ReorientationPlugin, TileCompressionPlugin, UnloadTilesPlugin, GLTFExtensionsPlugin } from '3d-tiles-renderer/plugins';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { R, phys, GROUPS, own, disown } from '../core/physics.js';

const DEG = Math.PI / 180;
const COLLIDER_RADIUS = 360;
const BOUNDS = 300;       // play area half-size (nav grid, spawns)
const CELL = 2;           // must match ai/nav.js
const STEP = 0.9;         // max height change between neighbouring street cells

export const PLACES = [
  { name: 'Manhattan', lat: 40.7536, lng: -73.9832 },
  { name: 'Shibuya', lat: 35.6595, lng: 139.7005 },
  { name: 'Paris', lat: 48.8606, lng: 2.3376 },
  { name: 'London', lat: 51.5072, lng: -0.1276 },
  { name: 'San Francisco', lat: 37.7946, lng: -122.3999 },
  { name: 'Hong Kong', lat: 22.2830, lng: 114.1588 },
  { name: 'Rome', lat: 41.8986, lng: 12.4769 },
  { name: 'Sydney', lat: -33.8688, lng: 151.2093 },
];

export async function createGoogleWorld(ctx, { key, lat, lng, seed = 1 }) {
  const { scene, camera, renderer } = ctx;
  const root = new THREE.Group();
  scene.add(root);
  const oldBg = scene.background;
  scene.background = new THREE.Color('#a8c8ec');
  scene.fog = new THREE.Fog('#bcd3ea', 1500, 6000);
  root.add(new THREE.HemisphereLight('#ffffff', '#666655', 2.2));
  const sun = new THREE.DirectionalLight('#fff3dd', 1.5);
  sun.position.set(100, 200, 60);
  root.add(sun, sun.target);

  const tiles = new TilesRenderer();
  tiles.registerPlugin(new GoogleCloudAuthPlugin({ apiToken: key, autoRefreshToken: true }));
  tiles.registerPlugin(new TileCompressionPlugin());
  tiles.registerPlugin(new UnloadTilesPlugin());
  tiles.registerPlugin(new GLTFExtensionsPlugin({ dracoLoader: new DRACOLoader().setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/') }));
  tiles.registerPlugin(new ReorientationPlugin({ lat: lat * DEG, lon: lng * DEG, height: 0, recenter: true }));
  tiles.errorTarget = 14;
  tiles.setCamera(camera);
  tiles.setResolutionFromRenderer(camera, renderer);
  root.add(tiles.group);

  let failed = null;
  tiles.addEventListener('load-error', (e) => { if (!failed && /root|tileset|json/i.test(String(e.url || ''))) failed = e.error || new Error('load failed'); });

  // ---------- colliders from visible tiles ----------
  const tileColliders = new Map(); // tile -> collider[]
  const pending = new Set();
  let focus = new THREE.Vector3();
  tiles.addEventListener('tile-visibility-change', ({ tile, scene: s, visible }) => {
    if (visible) { pending.add(tile); tile.__scene = s; }
    else { pending.delete(tile); dropColliders(tile); }
  });
  tiles.addEventListener('dispose-model', ({ tile }) => { pending.delete(tile); dropColliders(tile); });

  function dropColliders(tile) {
    const list = tileColliders.get(tile);
    if (!list) return;
    for (const c of list) { disown(c); phys.world.removeCollider(c, false); }
    tileColliders.delete(tile);
  }

  const box = new THREE.Box3();
  function buildColliders(tile) {
    const s = tile.__scene;
    if (!s || tileColliders.has(tile)) return true;
    s.updateMatrixWorld(true);
    box.setFromObject(s);
    if (box.distanceToPoint(focus) > COLLIDER_RADIUS) return false;
    const list = [];
    const v = new THREE.Vector3();
    s.traverse((m) => {
      if (!m.isMesh) return;
      const g = m.geometry, pos = g.attributes.position;
      const verts = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
        verts[i * 3] = v.x; verts[i * 3 + 1] = v.y; verts[i * 3 + 2] = v.z;
      }
      let idx;
      if (g.index) idx = new Uint32Array(g.index.array);
      else { idx = new Uint32Array(pos.count); for (let i = 0; i < pos.count; i++) idx[i] = i; }
      const c = phys.world.createCollider(R.ColliderDesc.trimesh(verts, idx).setCollisionGroups(GROUPS.static).setFriction(0.9));
      own(c, 'building', null);
      list.push(c);
    });
    tileColliders.set(tile, list);
    return true;
  }

  function disposeAll() {
    for (const t of [...tileColliders.keys()]) dropColliders(t);
    for (const c of extraColliders) { disown(c); phys.world.removeCollider(c, false); }
    extraColliders.length = 0;
    tiles.dispose();
    scene.remove(root);
    scene.fog = null;
    scene.background = oldBg;
  }
  const extraColliders = [];

  // Wait for the root tileset (fails fast on a bad key).
  try {
    await new Promise((resolve, reject) => {
      const t0 = performance.now();
      const tick = () => {
        if (failed) return reject(new Error('Google rejected the key, or the Map Tiles API is not enabled for it (Google Cloud console → APIs → Map Tiles API, billing on).'));
        if (tiles.root) return resolve();
        if (performance.now() - t0 > 20000) return reject(new Error('Timed out loading Google 3D tiles.'));
        tiles.update();
        setTimeout(tick, 100);
      };
      tick();
    });
  } catch (e) { disposeAll(); throw e; }

  const raycaster = new THREE.Raycaster();
  function tileGroundAt(x, z) {
    raycaster.set(new THREE.Vector3(x, 9000, z), new THREE.Vector3(0, -1, 0));
    raycaster.far = 20000;
    const hit = raycaster.intersectObject(tiles.group, true)[0];
    return hit ? hit.point.y : null;
  }
  function physTop(x, z, y0) {
    const hit = phys.world.castRay(new R.Ray({ x, y: y0, z }, { x: 0, y: -1, z: 0 }), 2000, true);
    return hit ? y0 - hit.timeOfImpact : NaN;
  }

  // ---------- street-level scan ----------
  const H = BOUNDS + 6, n = Math.ceil((2 * H) / CELL), N = n * n;
  const top = new Float32Array(N).fill(NaN);
  const street = new Uint8Array(N);       // 1 = reachable street level
  const ground = new Float32Array(N);     // street height, or best guess for blocked cells
  const streetCells = [];
  let coverBoxes = [];
  const cellIdx = (x, z) => {
    const i = Math.floor((x + H) / CELL), j = Math.floor((z + H) / CELL);
    return i < 0 || j < 0 || i >= n || j >= n ? -1 : j * n + i;
  };
  const cellX = (k) => -H + ((k % n) + 0.5) * CELL;
  const cellZ = (k) => -H + (Math.floor(k / n) + 0.5) * CELL;

  function flood(seedK) {
    const seen = new Uint8Array(N), q = [seedK];
    seen[seedK] = 1;
    for (let h = 0; h < q.length; h++) {
      const k = q[h], i = k % n, j = (k - i) / n, t = top[k];
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ii = i + di, jj = j + dj;
        if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
        const kk = jj * n + ii;
        if (seen[kk] || !(Math.abs(top[kk] - t) < STEP)) continue;
        seen[kk] = 1; q.push(kk);
      }
    }
    return { seen, list: q };
  }

  function scan(homeY) {
    const y0 = homeY + 800;
    phys.world.step();
    for (let k = 0; k < N; k++) top[k] = physTop(cellX(k), cellZ(k), y0);
    // Seed: the lowest-ish cells near the origin; keep the biggest connected street area.
    const cand = [];
    for (let k = 0; k < N; k++) if (!isNaN(top[k]) && Math.hypot(cellX(k), cellZ(k)) < 90) cand.push(k);
    cand.sort((a, b) => top[a] - top[b]);
    let best = null;
    for (let c = 0; c < Math.min(cand.length, 400) && (!best || best.list.length < N * 0.15); c += 25) {
      if (best?.seen[cand[c]]) continue;
      const f = flood(cand[c]);
      if (!best || f.list.length > best.list.length) best = f;
    }
    if (best) for (const k of best.list) { street[k] = 1; streetCells.push(k); }
    // Ground under blocked cells: nearest street height (multi-pass dilation).
    const has = new Uint8Array(N);
    for (let k = 0; k < N; k++) if (street[k]) { ground[k] = top[k]; has[k] = 1; } else ground[k] = homeY;
    for (let pass = 0; pass < 60; pass++) {
      let changed = 0;
      for (let k = 0; k < N; k++) {
        if (has[k]) continue;
        const i = k % n, j = (k - i) / n;
        let s = 0, c = 0;
        if (i > 0 && has[k - 1] === 1) { s += ground[k - 1]; c++; }
        if (i < n - 1 && has[k + 1] === 1) { s += ground[k + 1]; c++; }
        if (j > 0 && has[k - n] === 1) { s += ground[k - n]; c++; }
        if (j < n - 1 && has[k + n] === 1) { s += ground[k + n]; c++; }
        if (c) { ground[k] = s / c; has[k] = 2; changed++; }
      }
      for (let k = 0; k < N; k++) if (has[k] === 2) has[k] = 1;
      if (!changed) break;
    }
    // Cover boxes: 4-connected blobs of tall blocked cells, as axis boxes.
    const lab = new Int32Array(N).fill(-1);
    coverBoxes = [];
    for (let k = 0; k < N; k++) {
      if (street[k] || lab[k] >= 0 || isNaN(top[k]) || top[k] - ground[k] < 1.2) continue;
      const q = [k]; lab[k] = coverBoxes.length;
      let i0 = n, i1 = 0, j0 = n, j1 = 0;
      for (let h = 0; h < q.length; h++) {
        const kk = q[h], i = kk % n, j = (kk - i) / n;
        i0 = Math.min(i0, i); i1 = Math.max(i1, i); j0 = Math.min(j0, j); j1 = Math.max(j1, j);
        for (const m of [kk - 1, kk + 1, kk - n, kk + n]) {
          if (m < 0 || m >= N || lab[m] >= 0 || street[m] || isNaN(top[m]) || top[m] - ground[m] < 1.2) continue;
          if (Math.abs((m % n) - i) > 1) continue;
          lab[m] = lab[k]; q.push(m);
        }
      }
      const hx = ((i1 - i0 + 1) * CELL) / 2, hz = ((j1 - j0 + 1) * CELL) / 2;
      coverBoxes.push({ cx: -H + i0 * CELL + hx, cz: -H + j0 * CELL + hz, hx, hz, cells: q.length });
    }
    coverBoxes = coverBoxes.filter((b) => b.cells >= 3 && b.hx < 45 && b.hz < 45 && b.cells > b.hx * b.hz * 0.3).slice(0, 600);
    // Safety heightfield just under the street (x-major, per Rapier's layout).
    const hf = new Float32Array(N);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) hf[i * n + j] = ground[j * n + i] - 0.35;
    const c = phys.world.createCollider(R.ColliderDesc.heightfield(n - 1, n - 1, hf, { x: (n - 1) * CELL, y: 1, z: (n - 1) * CELL }).setCollisionGroups(GROUPS.static));
    own(c, 'ground', null);
    extraColliders.push(c);
  }

  const world = {
    name: 'Real world',
    kind: 'google',
    root, tiles, sun,
    seed,
    size: 'google',
    home: new THREE.Vector3(),
    pads: [],
    bounds: BOUNDS,
    waterY: -Infinity,
    buildings: [], trees: [], lots: [], ladders: [], blocks: [],
    gates: [],
    campGates: [],
    insertion: { id: 'none', inward: new THREE.Vector3(0, 0, -1) },
    waterLevelAt: () => -Infinity, waterDepthAt: () => 0, deepAt: () => false,
    groundAt(x, z) {
      const k = cellIdx(x, z);
      if (k >= 0) return ground[k];
      return tileGroundAt(x, z) ?? world.home.y;
    },
    // Stream tiles around the origin, build colliders, then scan the play area.
    async prepare(onProgress) {
      const t0 = performance.now();
      let g = null;
      while (performance.now() - t0 < 40000) {
        camera.position.set(0, (g ?? 0) + 320, 260);
        camera.lookAt(0, g ?? 0, 0);
        camera.updateMatrixWorld();
        tiles.update();
        focus.set(0, g ?? 0, 0);
        for (const t of pending) if (buildColliders(t)) pending.delete(t);
        phys.world.step(); // refresh scene queries for the new colliders
        g = tileGroundAt(0, 0) ?? g;
        const hit = g !== null && phys.world.castRay(new R.Ray({ x: 0, y: g + 200, z: 0 }, { x: 0, y: -1, z: 0 }), 400, true);
        onProgress?.(Math.min(0.9, (performance.now() - t0) / 20000));
        if (hit && tiles.loadProgress > 0.97 && performance.now() - t0 > 3000) break;
        await new Promise((r) => setTimeout(r, 120));
      }
      if (g === null) throw new Error('No 3D tiles at this location (Google has no photorealistic coverage here).');
      onProgress?.(0.95);
      await new Promise((r) => setTimeout(r, 0));
      scan(g);
      if (streetCells.length < 200) throw new Error('Could not find walkable streets here — try another spot (open plazas and downtown streets work best).');
      // Home: the street cell nearest the origin.
      let hk = -1, hd = Infinity;
      for (const k of streetCells) { const d = Math.hypot(cellX(k), cellZ(k)); if (d < hd) { hd = d; hk = k; } }
      if (hk < 0) world.home.set(0, g, 0); else world.home.set(cellX(hk), top[hk], cellZ(hk));
      world.pads = [{ x: world.home.x, y: world.home.y + 0.05, z: world.home.z, kind: 'home' }];
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 0.1, 32), new THREE.MeshStandardMaterial({ color: '#1d2733', emissive: '#00c2ff', emissiveIntensity: 0.4 }));
      pad.position.copy(world.home).add(new THREE.Vector3(0, 0.05, 0));
      root.add(pad);
      extraColliders.push(phys.world.createCollider(R.ColliderDesc.cylinder(0.05, 2.4).setTranslation(pad.position.x, pad.position.y, pad.position.z).setCollisionGroups(GROUPS.static)));
      // Rebel camps: far street cells in four directions.
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        let bk = -1, bs = -Infinity;
        for (const k of streetCells) {
          const x = cellX(k) - world.home.x, z = cellZ(k) - world.home.z, d = Math.hypot(x, z);
          if (d > BOUNDS - 30) continue;
          const s = (x * dx + z * dz) - Math.abs(x * dz - z * dx) * 0.5;
          if (s > bs) { bs = s; bk = k; }
        }
        if (bk >= 0) {
          const pos = new THREE.Vector3(cellX(bk), top[bk], cellZ(bk));
          const inward = world.home.clone().sub(pos).setY(0).normalize();
          world.campGates.push({ pos: pos.clone().addScaledVector(inward, -25), inward });
        }
      }
      onProgress?.(1);
    },
    // Nav grid hook: only street cells are walkable.
    navMask(nav) {
      if (nav.n !== n) return;
      for (let k = 0; k < N; k++) if (!street[k]) nav.cost[k] = 255;
    },
    coverSources() {
      return { boxes: coverBoxes, posts: [], props: () => [] };
    },
    humanSpawn(i = 0) {
      const p = world.home.clone().add(new THREE.Vector3((i % 2 ? -1 : 1) * 1.4, 0.1, Math.floor(i / 2) * 1.4));
      return { pos: p, yaw: 0 };
    },
    spawnFor(type) {
      const h = world.home;
      if (type === 'wing') return { pos: h.clone().add(new THREE.Vector3(0, 60, 0)), yaw: 0, vel: new THREE.Vector3(0, 0, -15) };
      return { pos: h.clone().add(new THREE.Vector3(0, 0.8, 0)), yaw: 0 };
    },
    // Random street-level point inside the play area.
    randomGroundPoint(rand = Math.random) {
      if (!streetCells.length) return world.home.clone();
      for (let i = 0; i < 30; i++) {
        const k = streetCells[Math.floor(rand() * streetCells.length)];
        const x = cellX(k), z = cellZ(k);
        if (Math.abs(x) > BOUNDS - 12 || Math.abs(z) > BOUNDS - 12) continue;
        return new THREE.Vector3(x, top[k], z);
      }
      return world.home.clone();
    },
    attributions() {
      return tiles.getAttributions().map((a) => a.value).filter((v) => typeof v === 'string').join(' · ');
    },
    setPerf(o = {}) {
      if (o.tileError) tiles.errorTarget = o.tileError;
    },
    update(dt, f) {
      if (f) focus = f;
      tiles.setResolutionFromRenderer(camera, renderer);
      tiles.update();
      let budget = 3;
      for (const t of pending) { if (budget <= 0) break; if (buildColliders(t)) { pending.delete(t); budget--; } }
      // Drop colliders that drifted far away.
      for (const [t] of tileColliders) {
        const s = t.__scene;
        if (s && box.setFromObject(s).distanceToPoint(focus) > COLLIDER_RADIUS * 1.5) { dropColliders(t); pending.add(t); }
      }
      if (f) { sun.position.copy(f).add(new THREE.Vector3(100, 200, 60)); sun.target.position.copy(f); }
    },
    dispose: disposeAll,
  };
  return world;
}
