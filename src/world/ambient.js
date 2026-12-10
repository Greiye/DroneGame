/* Ambient life from the overgrowth references (docs/ref/overgrown-*.webp): pale butterflies drifting
   over the weeds by day, and dust / pollen motes hanging in the light around the focus. Both follow
   the player or Sparrow in a small box, so they cost a fixed ~60 sprites wherever you are. */
import * as THREE from 'three';

const N_FLY = 14, N_MOTE = 160, BOX = 18;

function wingTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.beginPath(); g.ellipse(9, 12, 8, 9, -0.4, 0, Math.PI * 2); g.ellipse(10, 24, 5, 6, 0.3, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(40,40,40,.55)'; g.beginPath(); g.ellipse(6, 8, 2.5, 2.5, 0, 0, Math.PI * 2); g.fill();
  g.fillRect(16, 6, 2, 22);
  return new THREE.CanvasTexture(c);
}

export class Ambient {
  constructor(scene, groundAt) {
    this.groundAt = groundAt;
    this.root = new THREE.Group(); scene.add(this.root);
    const tex = wingTexture();
    const cols = ['#f4f1e6', '#f2e3a6', '#dfe8f5', '#f6d7a8'];
    this.flies = [];
    for (let i = 0; i < N_FLY; i++) {
      const m = new THREE.MeshBasicMaterial({ map: tex, color: cols[i % cols.length], transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, fog: true });
      const g = new THREE.Group();
      const geo = new THREE.PlaneGeometry(0.09, 0.09); geo.translate(-0.045, 0, 0);
      const L = new THREE.Mesh(geo, m), R = new THREE.Mesh(geo, m);
      L.rotation.x = R.rotation.x = -Math.PI / 2; R.scale.x = -1;
      const wl = new THREE.Group(); wl.add(L); const wr = new THREE.Group(); wr.add(R);
      g.add(wl, wr);
      this.root.add(g);
      this.flies.push({ g, wl, wr, ph: Math.random() * 6, v: new THREE.Vector3(), home: null, t: Math.random() * 10 });
    }
    const pos = new Float32Array(N_MOTE * 3);
    this.motes = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ color: '#fff4d6', size: 0.05, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.motes.geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.motes.frustumCulled = false;
    this.root.add(this.motes);
    this.seeded = false; this.clock = 0;
  }

  update(dt, focus, time) {
    if (!focus) return;
    const day = time !== 'night';
    // Butterflies: daytime only, a lazy random walk that stays within reach of the focus, near the weeds.
    for (const f of this.flies) {
      f.g.visible = day;
      if (!day) continue;
      if (!f.home || f.home.distanceTo(focus) > BOX) {
        f.home = new THREE.Vector3(focus.x + (Math.random() - 0.5) * BOX * 1.4, 0, focus.z + (Math.random() - 0.5) * BOX * 1.4);
        f.home.y = (this.groundAt?.(f.home.x, f.home.z) ?? 0) + 0.6 + Math.random() * 1.2;
        f.g.position.copy(f.home);
      }
      f.t += dt;
      const p = f.g.position;
      const want = f.home.clone().add(new THREE.Vector3(Math.sin(f.t * 0.7 + f.ph) * 2.2, Math.sin(f.t * 1.9 + f.ph) * 0.35, Math.cos(f.t * 0.53 + f.ph * 2) * 2.2));
      f.v.lerp(want.sub(p).multiplyScalar(0.9), Math.min(1, dt * 2));
      p.addScaledVector(f.v, dt);
      if (f.v.lengthSq() > 1e-4) f.g.rotation.y = Math.atan2(-f.v.x, -f.v.z);
      const flap = Math.sin(f.t * 22 + f.ph) * 0.9 + 0.3;
      f.wl.rotation.z = flap; f.wr.rotation.z = -flap;
    }
    // Motes: wrap around the focus so they always surround the camera.
    const a = this.motes.geometry.attributes.position, arr = a.array;
    const H = 6;
    for (let i = 0; i < N_MOTE; i++) {
      const j = i * 3;
      if (!this.seeded) { arr[j] = focus.x + (Math.random() - 0.5) * BOX; arr[j + 1] = focus.y + (Math.random() - 0.3) * H; arr[j + 2] = focus.z + (Math.random() - 0.5) * BOX; }
      arr[j] += Math.sin(i * 1.7 + this.clock * 0.3) * 0.08 * dt;
      arr[j + 1] += (Math.sin(i * 2.3 + this.clock * 0.5) * 0.05 + 0.02) * dt;
      arr[j + 2] += Math.cos(i * 1.1 + this.clock * 0.27) * 0.08 * dt;
      const wrap = (k, c, r) => { if (arr[k] - c > r) arr[k] -= 2 * r; else if (c - arr[k] > r) arr[k] += 2 * r; };
      wrap(j, focus.x, BOX / 2); wrap(j + 2, focus.z, BOX / 2); wrap(j + 1, focus.y + H * 0.2, H / 2);
    }
    this.seeded = true;
    this.clock += dt;
    a.needsUpdate = true;
    this.motes.material.opacity = day ? 0.45 : 0.18;
  }

  dispose() { this.root.parent?.remove(this.root); }
}
