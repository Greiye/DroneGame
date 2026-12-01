/* Google Photorealistic 3D Tiles world. Visible tiles near the player get trimesh colliders so
   bots, bombs and enemies physically collide with real buildings and terrain. */
import * as THREE from 'three';
import { TilesRenderer } from '3d-tiles-renderer';
import { GoogleCloudAuthPlugin, ReorientationPlugin, TileCompressionPlugin, UnloadTilesPlugin, GLTFExtensionsPlugin } from '3d-tiles-renderer/plugins';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { R, phys, GROUPS, own, disown } from '../core/physics.js';

const DEG = Math.PI / 180;
const COLLIDER_RADIUS = 320;

export async function createGoogleWorld(ctx, { key, lat, lng }) {
  const { scene, camera, renderer } = ctx;
  const root = new THREE.Group();
  scene.add(root);
  scene.background = new THREE.Color('#a8c8ec');
  scene.fog = new THREE.Fog('#bcd3ea', 1500, 6000);
  root.add(new THREE.HemisphereLight('#ffffff', '#666655', 2.2));
  const sun = new THREE.DirectionalLight('#fff3dd', 1.5);
  sun.position.set(100, 200, 60);
  root.add(sun);

  const tiles = new TilesRenderer();
  tiles.registerPlugin(new GoogleCloudAuthPlugin({ apiToken: key, autoRefreshToken: true }));
  tiles.registerPlugin(new TileCompressionPlugin());
  tiles.registerPlugin(new UnloadTilesPlugin());
  tiles.registerPlugin(new GLTFExtensionsPlugin({ dracoLoader: new DRACOLoader().setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/') }));
  tiles.registerPlugin(new ReorientationPlugin({ lat: lat * DEG, lon: lng * DEG, height: 0, recenter: true }));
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

  // Wait for the root tileset (fails fast on a bad key).
  await new Promise((resolve, reject) => {
    const t0 = performance.now();
    const tick = () => {
      if (failed) return reject(new Error('Google rejected the key, or the Map Tiles API is not enabled for it.'));
      if (tiles.root) return resolve();
      if (performance.now() - t0 > 20000) return reject(new Error('Timed out loading Google 3D tiles.'));
      tiles.update();
      setTimeout(tick, 100);
    };
    tick();
  });

  const raycaster = new THREE.Raycaster();
  function tileGroundAt(x, z) {
    raycaster.set(new THREE.Vector3(x, 9000, z), new THREE.Vector3(0, -1, 0));
    raycaster.far = 20000;
    const hit = raycaster.intersectObject(tiles.group, true)[0];
    return hit ? hit.point.y : null;
  }

  const world = {
    name: 'Google 3D',
    root, tiles, sun,
    home: new THREE.Vector3(),
    pads: [],
    bounds: 2000,
    waterY: -Infinity,
    waterLevelAt: (x, z) => world.waterY,
    groundAt: (x, z) => tileGroundAt(x, z) ?? 0,
    // Find the ground under the origin; returns once local colliders exist.
    async prepare(onProgress) {
      const t0 = performance.now();
      let g = null;
      while (performance.now() - t0 < 30000) {
        camera.position.set(0, (g ?? 0) + 250, 250);
        camera.lookAt(0, g ?? 0, 0);
        camera.updateMatrixWorld();
        tiles.update();
        focus.set(0, g ?? 0, 0);
        for (const t of pending) if (buildColliders(t)) pending.delete(t);
        g = tileGroundAt(0, 0) ?? g;
        const hit = g !== null && phys.world.castRay(new R.Ray({ x: 0, y: g + 200, z: 0 }, { x: 0, y: -1, z: 0 }), 400, true);
        onProgress?.(Math.min(0.95, (performance.now() - t0) / 15000));
        if (hit && tiles.loadProgress > 0.9) { g = g + 200 - hit.timeOfImpact; break; }
        await new Promise((r) => setTimeout(r, 120));
      }
      world.home.set(0, g ?? 0, 0);
      world.pads = [{ x: 0, y: world.home.y + 0.05, z: 0, kind: 'home' }];
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 0.1, 32), new THREE.MeshStandardMaterial({ color: '#1d2733', emissive: '#00c2ff', emissiveIntensity: 0.4 }));
      pad.position.copy(world.home).add(new THREE.Vector3(0, 0.05, 0));
      root.add(pad);
      phys.world.createCollider(R.ColliderDesc.cylinder(0.05, 2.4).setTranslation(pad.position.x, pad.position.y, pad.position.z).setCollisionGroups(GROUPS.static));
    },
    spawnFor(type) {
      const h = world.home;
      if (type === 'wing') return { pos: h.clone().add(new THREE.Vector3(0, 60, 0)), yaw: 0, vel: new THREE.Vector3(0, 0, -15) };
      if (type === 'boat') {
        // Lowest nearby point is usually water; set water level there.
        let best = null;
        for (let i = 0; i < 48; i++) {
          const a = i * 2.399, d = 30 + (i % 8) * 50;
          const x = Math.cos(a) * d, z = Math.sin(a) * d, y = tileGroundAt(x, z);
          if (y !== null && (!best || y < best.y)) best = { x, y, z };
        }
        if (best) { world.waterY = best.y + 0.15; return { pos: new THREE.Vector3(best.x, best.y + 0.4, best.z), yaw: 0 }; }
      }
      return { pos: h.clone().add(new THREE.Vector3(0, 0.8, 0)), yaw: 0 };
    },
    randomGroundPoint() {
      const c = ctx.getFocus();
      for (let i = 0; i < 20; i++) {
        const a = Math.random() * Math.PI * 2, d = 40 + Math.random() * 120;
        const x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d;
        const hit = phys.world.castRayAndGetNormal(new R.Ray({ x, y: c.y + 300, z }, { x: 0, y: -1, z: 0 }), 600, true);
        if (!hit || hit.normal.y < 0.85) continue;
        const y = c.y + 300 - hit.timeOfImpact;
        if (Math.abs(y - world.home.y) > 25) continue; // stay at street level
        return new THREE.Vector3(x, y, z);
      }
      return null;
    },
    attributions() {
      return tiles.getAttributions().map((a) => a.value).filter((v) => typeof v === 'string').join(' · ');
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
    dispose() {
      for (const t of [...tileColliders.keys()]) dropColliders(t);
      tiles.dispose();
      scene.remove(root);
      scene.fog = null;
    },
  };
  return world;
}
