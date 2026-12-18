/* Overgrowth dressing after docs/ref/overgrown-*.webp:
   - derelict train cars on a weed-choked siding between the city and the park, in the old layout only (hollow: walk in through
     the doors; vines over the roofs, grass on the floor, god rays through the windows by day);
   - power lines along the arterials, poles leaning, some wires down, vines hanging off the spans;
   - rain puddles pooled in the dips of the streets, reflecting the city through a cube camera that
     follows the player.
   Deterministic from the rng it is given, so every multiplayer peer builds the same thing. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { projUV } from './pixeltex.js';

const tint = (g, col) => {
  g = g.index ? g.toNonIndexed() : g;
  const n = g.attributes.position.count, arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = col.r; arr[i * 3 + 1] = col.g; arr[i * 3 + 2] = col.b; }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
};
const strip = (g) => { for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k); return g; };
const merged = (list, mat, shadow = true) => {
  if (!list.length) return null;
  const m = new THREE.Mesh(mergeGeometries(list.map((g) => strip(g.index ? g.toNonIndexed() : g))), mat);
  m.castShadow = shadow; m.receiveShadow = true;
  list.forEach((g) => g.dispose());
  return m;
};

function rayTexture() {
  const c = document.createElement('canvas'); c.width = 8; c.height = 64;
  const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 64);
  gr.addColorStop(0, 'rgba(255,240,200,1)'); gr.addColorStop(0.7, 'rgba(255,240,200,.35)'); gr.addColorStop(1, 'rgba(255,240,200,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 8, 64);
  return new THREE.CanvasTexture(c);
}

export function buildOvergrowth(A) {
  const { root, r, H, heightAt, city, inCity, isReserved, reserved, addStatic, R, blocks, obbRect, frame, highCover, PT, areaK, veg, siding = true } = A;
  const bodyGeos = [], darkGeos = [], vineGeos = [], tuftGeos = [], rayGeos = [], woodGeos = [];
  const interiorSpots = [];

  // A box in a local frame (matrix M, quaternion q): geometry + optional collider.
  const lbox = (M, q, list, col, w, h, d, x, y, z, collide = true) => {
    const g = new THREE.BoxGeometry(w, h, d); projUV(g, 2);
    g.translate(x, y, z); g.applyMatrix4(M);
    list.push(tint(g, col));
    if (collide) {
      const p = new THREE.Vector3(x, y, z).applyMatrix4(M);
      addStatic(R.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(p.x, p.y, p.z).setRotation(q), 'train');
    }
  };
  const vineCol = () => new THREE.Color().setHSL(0.24 + r() * 0.05, 0.3, 0.6 + r() * 0.35);
  const plane = (w, h) => { const g = new THREE.PlaneGeometry(w, h); return g; };

  // ---------------- derelict train cars ----------------
  const XR = 8, L = 16, W = 3.0;
  const ranges = siding ? [[-(H - 52), -18], [18, H - 52]] : []; // no siding when the city fills the ward
  const cars = [];
  // Rails + sleepers along the siding, following the ground.
  for (const [z0, z1] of ranges) {
    for (let z = z0; z < z1; z += 0.8) {
      const y = heightAt(XR, z);
      const g = new THREE.BoxGeometry(2.4, 0.12, 0.24); projUV(g, 1); g.translate(XR, y + 0.04, z);
      woodGeos.push(tint(g, new THREE.Color().setHSL(0.07, 0.25, 0.28 + r() * 0.12)));
      if (r() < 0.25 * (0.4 + veg)) { const t = plane(0.9, 0.7); t.translate(0, 0.35, 0); t.rotateY(r() * 3); t.translate(XR + (r() - 0.5) * 3, y, z); tuftGeos.push(tint(t, vineCol())); }
    }
    for (let z = z0; z < z1; z += 4) {
      const ya = heightAt(XR, z), yb = heightAt(XR, Math.min(z1, z + 4)), len = Math.min(4, z1 - z);
      for (const sx of [-0.72, 0.72]) {
        const g = new THREE.BoxGeometry(0.08, 0.14, len + 0.02); g.rotateX(-Math.atan2(yb - ya, len)); g.translate(XR + sx, (ya + yb) / 2 + 0.17, z + len / 2);
        darkGeos.push(tint(g, new THREE.Color('#5a4232')));
      }
    }
    // Keep trees, bushes and clutter off the line.
    for (let z = z0; z < z1; z += 10) reserved.push({ p: new THREE.Vector3(XR, 0, z), r: 5 });
  }
  const PAINT = ['#6f7d5c', '#8a5a3c', '#5c6f7a', '#a08b5a', '#7a6a5a'];
  function car(cx, cz, yaw, roll, colHex) {
    const hF = heightAt(cx + Math.sin(yaw) * L / 2, cz + Math.cos(yaw) * L / 2), hB = heightAt(cx - Math.sin(yaw) * L / 2, cz - Math.cos(yaw) * L / 2);
    const y0 = Math.max(hF, hB) - 0.05 + Math.abs(roll) * 0.6;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.atan2(hF - hB, L), yaw, roll, 'YXZ'));
    const M = new THREE.Matrix4().compose(new THREE.Vector3(cx, y0, cz), q, new THREE.Vector3(1, 1, 1));
    const col = new THREE.Color(colHex).multiplyScalar(0.85 + r() * 0.25), rust = new THREE.Color('#6b3b24'), dark = new THREE.Color('#4a4b4c');
    const B = (list, c, w, h, d, x, y, z, k) => lbox(M, q, list, c, w, h, d, x, y, z, k);
    // Bogies (wheel trucks) and floor.
    for (const z of [-5.5, 5.5]) B(darkGeos, dark, 2.2, 0.8, 2.6, 0, 0.4, z);
    B(bodyGeos, rust, W, 0.2, L, 0, 1.1, 0);
    const hw = W / 2 - 0.05;
    // Side walls: a lower band with a door gap, window pillars, an upper band. Doors mid-car on both sides.
    for (const s of [-1, 1]) {
      for (const [za, zb] of [[-L / 2, -0.7], [0.7, L / 2]]) B(bodyGeos, col, 0.1, 0.9, zb - za, s * hw, 1.65, (za + zb) / 2);
      B(bodyGeos, col, 0.1, 0.5, L, s * hw, 3.15, 0);
      for (const zp of [0.95, 2.85, 4.75, 6.65, 7.8]) for (const m of [-1, 1]) B(bodyGeos, col.clone().lerp(rust, 0.35 + r() * 0.4), 0.1, 0.8, 0.4, s * hw, 2.5, m * zp);
      // Steps up to the door.
      B(darkGeos, dark, 0.5, 0.36, 1.3, s * (hw + 0.5), 0.18, 0);
      B(darkGeos, dark, 0.35, 0.74, 1.3, s * (hw + 0.17), 0.37, 0);
    }
    // End walls with a gangway door; roof.
    for (const e of [-1, 1]) {
      for (const xs of [-1, 1]) B(bodyGeos, col, 1.0, 2.2, 0.1, xs * 1.0, 2.3, e * (L / 2 - 0.05));
      B(bodyGeos, col, 1.0, 0.5, 0.1, 0, 3.15, e * (L / 2 - 0.05));
    }
    B(bodyGeos, col.clone().multiplyScalar(0.7), W + 0.1, 0.12, L + 0.1, 0, 3.46, 0);
    B(bodyGeos, col.clone().multiplyScalar(0.6), W - 0.8, 0.1, L - 0.4, 0, 3.56, 0, false);
    // Benches inside, some missing.
    for (let z = -6.6; z <= 6.6; z += 2.2) if (Math.abs(z) > 1.2) for (const s of [-1, 1]) if (r() < 0.8) B(darkGeos, new THREE.Color('#4a3a30'), 0.8, 0.45, 1.5, s * 0.95, 1.43, z);
    // Grass through the floor, vines down the sides and over the roof.
    const P = (g) => { g.applyMatrix4(M); return g; };
    for (let i = 0; i < 6 + r() * 10 * veg; i++) { const t = plane(0.9, 0.6); t.translate(0, 0.3, 0); t.rotateY(r() * 3); t.translate((r() - 0.5) * 2.4, 1.2, (r() - 0.5) * (L - 1)); tuftGeos.push(tint(P(t), vineCol())); }
    for (let i = 0; i < 2 + r() * 5 * veg; i++) {
      const s = r() < 0.5 ? -1 : 1, w = 1.5 + r() * 3, len = 0.6 + r() * 2.2, z = (r() - 0.5) * (L - w);
      const g = plane(w, len); g.rotateY(s * Math.PI / 2); g.translate(s * (hw + 0.07), 3.45 - len / 2, z); vineGeos.push(tint(P(g), vineCol()));
    }
    if (r() < 0.4 + veg * 0.6) { const w = 1.5 + r() * 1.4, len = 4 + r() * 8; const g = plane(w, len); g.rotateX(-Math.PI / 2); g.translate((r() - 0.5) * 0.6, 3.63, (r() - 0.5) * (L - len)); vineGeos.push(tint(P(g), vineCol())); }
    // God rays: slanted light shafts falling through the windows onto the floor (day only).
    for (let i = 0; i < 3; i++) {
      // A slanted sheet across the car from a window on the -x side down to the floor; a crossed twin
      // gives it some body from any angle.
      const z = (i - 1) * 4.8 + (r() - 0.5) * 1.2;
      for (const tw of [0, 0.9]) { const g = plane(1.2, 2.4); g.rotateY(tw); g.rotateZ(0.75); g.translate(-0.3, 2.2, z); rayGeos.push(P(g)); }
    }
    blocks.push(obbRect(frame(cx, cz, yaw), -W / 2 - 0.6, -L / 2 - 0.2, W / 2 + 0.6, L / 2 + 0.2));
    highCover.push({ cx, cz, hx: W / 2, hz: L / 2, c: Math.cos(yaw), s: Math.sin(yaw) });
    interiorSpots.push(new THREE.Vector3(0, 1.25, 3).applyMatrix4(M));
    cars.push({ x: cx, z: cz, yaw, y: y0 });
  }
  const nTrains = ranges.length ? Math.max(2, Math.round(3 * Math.sqrt(areaK))) : 0;
  for (let t = 0; t < nTrains; t++) {
    const [z0, z1] = ranges[t % 2];
    const n = 2 + Math.floor(r() * 3), span = n * (L + 1.2);
    if (z1 - z0 < span + 4) continue;
    const start = z0 + 2 + r() * (z1 - z0 - span - 4);
    if (cars.some((c) => c.z > start - L && c.z < start + span + L)) continue;
    const colHex = PAINT[Math.floor(r() * PAINT.length)];
    const derail = r() < 0.5 ? Math.floor(r() * n) : -1;
    for (let k = 0; k < n; k++) {
      const cz = start + L / 2 + k * (L + 1.2);
      const off = k === derail ? (r() < 0.5 ? -1 : 1) * (1.2 + r() * 1.5) : 0;
      car(XR + off, cz, k === derail ? (r() - 0.5) * 0.35 : 0, k === derail ? (r() < 0.5 ? -1 : 1) * (0.12 + r() * 0.15) : 0, colHex);
    }
  }

  // ---------------- power lines ----------------
  const wirePts = [];
  const poleGeos = [];
  const catenary = (a, b, sag, broken) => {
    const N = 12;
    let prev = a.clone();
    for (let i = 1; i <= N; i++) {
      const t = i / N;
      const p = a.clone().lerp(b, t); p.y -= sag * 4 * t * (1 - t);
      if (broken && t > 0.55) { const g = new THREE.Vector3(p.x, heightAt(p.x, p.z) + 0.05, p.z); wirePts.push(prev.x, prev.y, prev.z, g.x, g.y, g.z); return; }
      wirePts.push(prev.x, prev.y, prev.z, p.x, p.y, p.z);
      prev = p;
    }
  };
  for (const art of city.arterials) {
    let last = null, side = r() < 0.5 ? -1 : 1;
    for (let i = 6; i < art.pts.length - 6; i += 34) {
      const p = art.pts[i], nx = -Math.sin(p.a), nz = Math.cos(p.a);
      const off = art.w / 2 - 0.5;
      const x = p.x + nx * off * side, z = p.z + nz * off * side;
      if (!inCity(x, z) || city.occupied(x, z) || isReserved(x, z, 4)) { last = null; continue; }
      const y0 = heightAt(x, z);
      const lean = r() < 0.3 ? (r() - 0.5) * 0.3 : (r() - 0.5) * 0.06;
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(lean * 0.5, -p.a, lean, 'YXZ'));
      const M = new THREE.Matrix4().compose(new THREE.Vector3(x, y0, z), q, new THREE.Vector3(1, 1, 1));
      const pole = new THREE.CylinderGeometry(0.12, 0.16, 9, 6); pole.translate(0, 4.5, 0); pole.applyMatrix4(M);
      poleGeos.push(tint(pole, new THREE.Color('#4a3b2c').multiplyScalar(0.8 + r() * 0.4)));
      // Crossarm runs across the road (local z = road normal since yaw = -p.a puts local x along the road).
      const arm = new THREE.BoxGeometry(0.14, 0.14, 2.4); arm.translate(0, 8.4, 0); arm.applyMatrix4(M); poleGeos.push(tint(arm, new THREE.Color('#3a2f24')));
      const tops = [-1, 0, 1].map((k) => { const ins = new THREE.BoxGeometry(0.1, 0.22, 0.1); ins.translate(0, 8.58, k); ins.applyMatrix4(M); darkGeos.push(tint(ins, new THREE.Color('#7f8a86'))); return new THREE.Vector3(0, 8.7, k).applyMatrix4(M); });
      const up = new THREE.Vector3(0, 4.5, 0).applyMatrix4(M);
      addStatic(R.ColliderDesc.cylinder(4.5, 0.17).setTranslation(up.x, up.y, up.z).setRotation(q), 'pole');
      // Ivy up the pole.
      if (r() < 0.35 + veg * 0.5) for (const a of [0, Math.PI / 2]) { const h = 2 + r() * 5; const g = plane(0.55, h); g.rotateY(a); g.translate(0, h / 2, 0); g.applyMatrix4(M); vineGeos.push(tint(g, vineCol())); }
      if (last) {
        const broken = r() < 0.1;
        tops.forEach((tp, k) => catenary(last[k], tp, 0.8 + r() * 0.9, broken && k === 1));
        // Vines trailing off the middle wire.
        if (r() < 0.25 + veg * 0.4) {
          const a = last[1], b = tops[1], dir = b.clone().sub(a), yaw = Math.atan2(dir.x, dir.z);
          for (let s = 0; s < 3 + r() * 5; s++) {
            const t = 0.15 + r() * 0.7, p = a.clone().lerp(b, t); p.y -= 1.2 * 4 * t * (1 - t);
            const len = 0.6 + r() * 2.6, g = plane(0.35 + r() * 0.3, len);
            g.translate(0, -len / 2, 0); g.rotateY(yaw + Math.PI / 2); g.translate(p.x, p.y, p.z);
            vineGeos.push(tint(g, vineCol()));
          }
        }
      }
      last = tops;
    }
  }

  // ---------------- materials + meshes ----------------
  const out = [];
  const add = (m) => { if (m) { root.add(m); out.push(m); } return m; };
  add(merged(bodyGeos, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.15, flatShading: true })));
  add(merged(darkGeos, new THREE.MeshStandardMaterial({ map: PT.metal, vertexColors: true, roughness: 0.9 })));
  add(merged(woodGeos, new THREE.MeshStandardMaterial({ map: PT.metal, vertexColors: true, roughness: 1 }), false));
  add(merged(poleGeos, new THREE.MeshStandardMaterial({ map: PT.metal, vertexColors: true, roughness: 1 })));
  const vineMat = new THREE.MeshStandardMaterial({ map: PT.vine, vertexColors: true, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9 });
  add(merged(vineGeos, vineMat));
  add(merged(tuftGeos, new THREE.MeshStandardMaterial({ map: PT.tuft, vertexColors: true, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 1 }), false));
  const rays = add(merged(rayGeos, new THREE.MeshBasicMaterial({ map: rayTexture(), transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: true }), false));
  if (rays) rays.userData.noHeat = true;
  let wires = null;
  if (wirePts.length) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(wirePts, 3));
    wires = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#1b1c1d' }));
    wires.userData.noHeat = true;
    root.add(wires); out.push(wires);
  }

  // ---------------- puddles ----------------
  const puddles = [];
  const nP = Math.round(90 * areaK);
  const grad = (x, z) => [heightAt(x + 0.5, z) - heightAt(x - 0.5, z), heightAt(x, z + 0.5) - heightAt(x, z - 0.5)];
  for (let i = 0, tries = 0; i < nP && tries < nP * 12; tries++) {
    let x = -H + r() * (H - 10), z = (r() * 2 - 1) * H;
    if (!inCity(x, z) || city.occupied(x, z) || isReserved(x, z, 2)) continue;
    // Water runs downhill: walk to the local dip.
    for (let k = 0; k < 10; k++) {
      const [gx, gz] = grad(x, z), gl = Math.hypot(gx, gz);
      if (gl < 0.004) break;
      const nx2 = x - (gx / gl) * 1.5, nz2 = z - (gz / gl) * 1.5;
      if (!inCity(nx2, nz2) || city.occupied(nx2, nz2)) break;
      x = nx2; z = nz2;
    }
    if (puddles.some((p) => Math.hypot(p.x - x, p.z - z) < p.rad + 2)) continue;
    puddles.push({ x, z, rad: 1.2 + r() * 3.4 * (0.6 + r()) });
    i++;
  }
  let puddleMesh = null, cube = null;
  if (puddles.length) {
    const pos = [], col = [], idx = [];
    const SEG = 18;
    for (const p of puddles) {
      const base = pos.length / 3, ph = r() * 6, k1 = 1 + Math.floor(r() * 3), k2 = 2 + Math.floor(r() * 3), sx = 0.7 + r() * 0.6;
      const put = (x, z, a) => { pos.push(x, heightAt(x, z) + 0.07, z); col.push(1, 1, 1, a); };
      put(p.x, p.z, 0.92);
      for (const [ring, a] of [[0.72, 0.88], [1, 0]]) for (let s = 0; s < SEG; s++) {
        const t = (s / SEG) * Math.PI * 2, rr = p.rad * ring * (0.78 + 0.14 * Math.sin(t * k1 + ph) + 0.1 * Math.cos(t * k2 - ph));
        put(p.x + Math.cos(t) * rr * sx, p.z + Math.sin(t) * rr / sx, a);
      }
      for (let s = 0; s < SEG; s++) {
        const a = base + 1 + s, b = base + 1 + ((s + 1) % SEG), c = a + SEG, d = b + SEG;
        idx.push(base, b, a, a, b, d, a, d, c);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
    g.setIndex(idx); g.computeVertexNormals();
    const n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
    cube = new THREE.CubeCamera(0.3, 400, new THREE.WebGLCubeRenderTarget(128, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }));
    const mat = new THREE.MeshStandardMaterial({ color: '#6e7b82', metalness: 1, roughness: 0.05, envMap: cube.renderTarget.texture, envMapIntensity: 1.1,
      vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    puddleMesh = new THREE.Mesh(g, mat);
    puddleMesh.receiveShadow = true;
    puddleMesh.userData.noHeat = true;
    puddleMesh.renderOrder = 1;
    root.add(puddleMesh); root.add(cube); out.push(puddleMesh);
  }

  let cubeT = 0, lastCube = null, lastTime = null, face = -1;
  // One cube face per frame, so a capture costs a sixth of a full cube render each frame instead of a hitch.
  function renderFace(renderer, scene, i, hide) {
    if (cube.coordinateSystem !== renderer.coordinateSystem) { cube.coordinateSystem = renderer.coordinateSystem; cube.updateCoordinateSystem(); }
    const rt = cube.renderTarget, tex = rt.texture;
    const prevRT = renderer.getRenderTarget(), prevFace = renderer.getActiveCubeFace(), prevMip = renderer.getActiveMipmapLevel();
    const xr = renderer.xr.enabled, auto = renderer.shadowMap.autoUpdate, mips = tex.mipmapsAutoUpdate;
    const vis = hide.map((o) => o && o.visible);
    hide.forEach((o) => { if (o) o.visible = false; });
    puddleMesh.visible = false;
    renderer.xr.enabled = false; renderer.shadowMap.autoUpdate = false;
    tex.mipmapsAutoUpdate = i === 5 && mips; // mipmaps once all six faces are in
    renderer.setRenderTarget(rt, i);
    renderer.render(scene, cube.children[i]);
    tex.mipmapsAutoUpdate = mips;
    renderer.setRenderTarget(prevRT, prevFace, prevMip);
    renderer.xr.enabled = xr; renderer.shadowMap.autoUpdate = auto;
    puddleMesh.visible = true;
    hide.forEach((o, k) => { if (o) o.visible = vis[k]; });
    if (i === 5) tex.needsPMREMUpdate = true;
  }
  return {
    cars, puddles, interiorSpots, cover: highCover,
    // Re-capture the reflections around the focus now and then (only when near water and moved / time changed).
    update(dt, focus, time, renderer, scene, hide = []) {
      if (rays) rays.visible = time === 'day' || time === 'golden' || time === 'dusk';
      if (!cube || !focus || !renderer) return;
      if (face >= 0) { renderFace(renderer, scene, face, hide); face = face < 5 ? face + 1 : -1; return; }
      if ((cubeT -= dt) > 0) return;
      cubeT = 0.5;
      const near = puddles.some((p) => Math.abs(p.x - focus.x) < 90 && Math.abs(p.z - focus.z) < 90);
      puddleMesh.visible = near;
      if (!near) return;
      if (lastCube && lastCube.distanceTo(focus) < 3 && lastTime === time) return;
      lastCube = focus.clone(); lastTime = time;
      cube.position.set(focus.x, heightAt(focus.x, focus.z) + 0.4, focus.z);
      cube.updateMatrixWorld(true);
      face = 0;
    },
    dispose() { cube?.renderTarget.dispose(); },
  };
}
