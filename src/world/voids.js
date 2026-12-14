/* Rubble voids (BACKLOG W6/8): where a floor came down flat it left a cavity under the slab, 0.5 m
   high: a Sparrow fits, a Falconer does not, even prone. The Host buried a relay junction in some of
   them. Fly in and touch it: the Sparrow taps the relay's chatter, marking every machine within 90 m
   for 30 s, and prises out a few parts. One tap per relay; it is not synced (marks are per player).
   Placement is seeded, the same on every peer. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { R, phys, GROUPS, own, disown, raycast } from '../core/physics.js';
import { rng } from './arena.js';

const HX = 3.5, HZ = 3, CH = 0.5, SLAB = 0.35, GAP = 0.95, REACH = 90, MARK = 30;

export class Voids {
  constructor(game, world) {
    this.game = game; this.list = []; this.colliders = []; this.meshes = [];
    if (world.kind === 'google' || !world.buildings) return;
    const r = rng(((world.seed ?? 1) | 0) * 41 + 11);
    const want = 1 + Math.floor(r() * 2);
    for (let t = 0; t < 800 && this.list.length < want; t++) {
      const p = world.randomGroundPoint(r);
      if (!p || (world.waterDepthAt?.(p.x, p.z) ?? 0) > 0) continue;
      const pad = 6;
      if (world.buildings.some((b) => (b.ax !== undefined ? p.x > b.ax - pad && p.x < b.bx + pad && p.z > b.az - pad && p.z < b.bz + pad : Math.hypot(p.x - b.cx, p.z - b.cz) < Math.max(b.hx, b.hz) + pad))) continue;
      if ((world.tunnels || []).some((u) => Math.hypot(p.x - u.cx, p.z - u.cz) < 45)) continue;
      if ((game.vaults?.list || []).some((v) => v.pos.distanceTo(p) < 25)) continue;
      if ((game.drains?.list || []).some((d) => d.pts.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 10))) continue;
      if ((world.gates || []).some?.((g) => g.pos.distanceTo(p) < 30)) continue;
      if (this.list.some((v) => v.pos.distanceTo(p) < 80)) continue;
      const yaw = r() * Math.PI * 2, c = Math.cos(yaw), s = Math.sin(yaw);
      const at = (lx, lz) => [p.x + lx * c + lz * s, p.z - lx * s + lz * c];
      const hs = [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]].map(([a, b]) => world.groundAt(...at(a * HX, b * HZ)));
      if (Math.max(...hs) - Math.min(...hs) > 0.6) continue;
      if (this.clutter(p, Math.max(...hs))) continue;
      this.list.push(this.build(this.list.length, new THREE.Vector3(p.x, Math.max(...hs) + 0.04, p.z), yaw, r));
    }
    for (const v of this.list) game.nav?.blockBox?.(v.pos.x, v.pos.z, HX + 0.8, HZ + 0.8, Math.cos(v.yaw), Math.sin(v.yaw));
  }

  // Props, wrecks or barricades already standing there.
  clutter(p, y) {
    for (let a = 0; a < 8; a++) {
      const d = { x: Math.cos(a * Math.PI / 4), y: 0, z: Math.sin(a * Math.PI / 4) };
      const hit = raycast({ x: p.x, y: y + 0.4, z: p.z }, d, HX + 1.5);
      if (hit && hit.owner?.type !== 'terrain') return true;
    }
    const down = raycast({ x: p.x, y: y + 12, z: p.z }, { x: 0, y: -1, z: 0 }, 12);
    return !!(down && down.owner?.type !== 'terrain');
  }

  build(id, pos, yaw, r) {
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    const conc = [], dark = [];
    const box = (w, h, d, x, y, z, list, solid = true, tilt = null) => {
      const qq = tilt ? q.clone().multiply(tilt) : q;
      const o = new THREE.Vector3(x, y, z).applyQuaternion(q).add(pos);
      const g = new THREE.BoxGeometry(w, h, d); g.applyQuaternion(qq); g.translate(o.x, o.y, o.z); list.push(g);
      if (solid) this.colliders.push(own(phys.world.createCollider(R.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(o.x, o.y, o.z).setRotation(qq).setCollisionGroups(GROUPS.static)), 'static'));
    };
    const WT = 0.5, wallH = CH + 1.2, wy = CH - wallH / 2; // rubble skirt runs 1.2 m into the ground
    box(2 * HX, 0.1, 2 * HZ, 0, -0.05, 0, dark, false);
    box(2 * HX + 2 * WT, SLAB, 2 * HZ + 2 * WT, 0, CH + SLAB / 2, 0, conc);
    // A second floor slab slid off the first, tipped against it: the silhouette reads as a pancake.
    box(2 * HX - 1, SLAB, 2 * HZ - 0.6, 0.6, CH + SLAB + 0.55, -0.4, conc, true, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.16));
    box(WT, wallH, 2 * HZ + 2 * WT, -HX - WT / 2, wy, 0, conc); box(WT, wallH, 2 * HZ + 2 * WT, HX + WT / 2, wy, 0, conc);
    box(2 * HX, wallH, WT, 0, wy, -HZ - WT / 2, conc);
    const side = HX - GAP / 2;
    box(side, wallH, WT, -(GAP / 2 + side / 2), wy, HZ + WT / 2, conc); box(side, wallH, WT, GAP / 2 + side / 2, wy, HZ + WT / 2, conc);
    // Broken blocks heaped round the skirt (looks only).
    for (let i = 0; i < 14; i++) {
      const a = r() * Math.PI * 2, rx = Math.cos(a) * (HX + 0.7), rz = Math.sin(a) * (HZ + 0.7);
      if (rz > HZ && Math.abs(rx) < GAP + 0.4) continue; // keep the mouth clear
      const sz = 0.3 + r() * 0.5; box(sz * 1.4, sz, sz, rx, sz / 2 - 0.05, rz, conc, false, new THREE.Quaternion().setFromEuler(new THREE.Euler(r(), r() * 3, r() * 0.5)));
    }
    // Rebar ends sticking out of the slab edge.
    for (let i = 0; i < 6; i++) box(0.03, 0.03, 0.6 + r() * 0.6, -HX + 0.8 + i * 1.1, CH + 0.18, HZ + WT + 0.2, dark, false, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.3 - r() * 0.4));
    // The relay: a squat junction box at the back, one red eye.
    const relayAt = new THREE.Vector3(0, 0, -HZ + 0.6);
    box(0.7, 0.32, 0.4, relayAt.x, 0.16, relayAt.z, dark, false);
    const mc = new THREE.Mesh(mergeGeometries(conc), Voids.mat('conc'));
    const md = new THREE.Mesh(mergeGeometries(dark), Voids.mat('dark'));
    conc.forEach((g) => g.dispose()); dark.forEach((g) => g.dispose());
    const eyeMat = new THREE.MeshStandardMaterial({ color: '#400', emissive: '#ff2a1a', emissiveIntensity: 1.6 });
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 0.04), eyeMat);
    eye.position.copy(relayAt.clone().add(new THREE.Vector3(0, 0.22, 0.22)).applyQuaternion(q).add(pos)); eye.quaternion.copy(q);
    // Light spill at the mouth so it can be found from the air.
    const glow = new THREE.PointLight('#ff5a2a', 1.4, 5, 2);
    glow.position.copy(new THREE.Vector3(0, 0.25, HZ - 0.8).applyQuaternion(q).add(pos));
    for (const m of [mc, md, eye]) { m.castShadow = m !== eye; m.receiveShadow = true; m.userData.heat = 0.2; this.game.scene.add(m); this.meshes.push(m); }
    this.game.scene.add(glow); this.meshes.push(glow);
    return {
      id, pos, yaw, eyeMat, glow, tapped: false,
      relay: relayAt.clone().setY(0.2).applyQuaternion(q).add(pos),
      mouth: new THREE.Vector3(0, 0.25, HZ + WT + 0.6).applyQuaternion(q).add(pos),
    };
  }

  static mat(k) {
    Voids._m ||= { conc: new THREE.MeshStandardMaterial({ color: '#7a766c', roughness: 0.97 }), dark: new THREE.MeshStandardMaterial({ color: '#262626', roughness: 0.7, metalness: 0.5 }) };
    return Voids._m[k];
  }

  update() {
    const g = this.game, bot = g.bot;
    for (const v of this.list) {
      if (v.tapped) continue;
      v.eyeMat.emissiveIntensity = 1.2 + Math.sin(performance.now() * 0.006) * 0.6;
      if (bot?.alive && bot.pos.distanceTo(v.relay) < 1.1) this.tap(v);
    }
  }

  tap(v) {
    const g = this.game;
    v.tapped = true; v.eyeMat.emissive.set('#3cff6a'); v.glow.color.set('#3cff6a');
    let n = 0;
    for (const e of g.enemies?.list || []) if (e.alive && e.center.distanceTo(v.relay) < REACH) { e.spottedT = Math.max(e.spottedT || 0, MARK); n++; }
    const parts = 1 + (v.id % 2);
    if (g.human) g.human.spareParts = (g.human.spareParts || 0) + parts;
    g.hud.toast(`Relay tapped: ${n} machine${n === 1 ? '' : 's'} marked within ${REACH} m for ${MARK} s · +${parts} parts`, 2800);
    g.hud.reveal?.(3500);
  }

  markers(pos, drone) {
    const out = [];
    for (const v of this.list) {
      const d = v.pos.distanceTo(pos);
      if (drone && d < 40) out.push({ pos: v.mouth.clone().setY(v.mouth.y + 0.8), label: v.tapped ? 'RUBBLE VOID · RELAY TAPPED' : 'RUBBLE VOID · DRONE ONLY · HOST RELAY', color: v.tapped ? '#7cf3ff' : '#f2c230' });
      if (!drone && d < 20) out.push({ pos: v.mouth.clone().setY(v.mouth.y + 1.4), label: 'Void under the slab: too low for you; a Sparrow fits', color: '#c9a27a' });
    }
    return out;
  }

  dispose() {
    for (const m of this.meshes) { this.game.scene.remove(m); m.geometry?.dispose(); m.dispose?.(); }
    for (const c of this.colliders) { disown(c); phys.world.removeCollider(c, true); }
    this.meshes = []; this.colliders = []; this.list = [];
  }
}
