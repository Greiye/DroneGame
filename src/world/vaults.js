/* Sealed vaults: squat concrete strongrooms the Host walled up. The front door is barred from inside.
   A low duct in the back wall (0.9 m wide, 0.5 m tall) is too small for a Falconer, even prone, but a
   Sparrow fits. Fly in and touch the latch (the green lamp) and the door grinds open for everyone.
   Placement is seeded (same on every peer); an opening is broadcast. */
import * as THREE from 'three';
import { R, phys, GROUPS, own, disown } from '../core/physics.js';
import { rng } from './arena.js';

const IN = 3, T = 0.35, HGT = 3.2; // interior half-size, wall thickness, wall height
const DOOR_W = 1.5, DOOR_H = 2.2, DUCT_W = 0.9, DUCT_H = 0.5;

export class Vaults {
  constructor(game, world) {
    this.game = game; this.list = [];
    if (world.kind === 'google' || !world.buildings) return;
    const r = rng(((world.seed ?? 1) | 0) * 17 + 3);
    const want = 2 + Math.floor(r() * 2);
    const conc = new THREE.MeshStandardMaterial({ color: '#7d7a72', roughness: 0.95 });
    const dark = new THREE.MeshStandardMaterial({ color: '#2b2c2e', roughness: 0.7, metalness: 0.4 });
    const hazard = hazardMat();
    for (let t = 0; t < 400 && this.list.length < want; t++) {
      const p = world.randomGroundPoint(r);
      if (!p || world.deepAt?.(p.x, p.z) || (world.waterDepthAt?.(p.x, p.z) ?? 0) > 0) continue;
      const pad = IN + 6;
      if (world.buildings.some((b) => (b.ax !== undefined ? p.x > b.ax - pad && p.x < b.bx + pad && p.z > b.az - pad && p.z < b.bz + pad : Math.hypot(p.x - b.cx, p.z - b.cz) < Math.max(b.hx, b.hz) + pad))) continue;
      if (this.list.some((v) => v.pos.distanceTo(p) < 80)) continue;
      if (world.gates?.some?.((gt) => gt.pos.distanceTo(p) < 40)) continue;
      const hs = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => world.groundAt(p.x + a * (IN + T), p.z + b * (IN + T)));
      if (Math.max(...hs) - Math.min(...hs) > 0.55) continue;
      const y0 = Math.max(...hs) + 0.05;
      this.list.push(this.build(this.list.length, new THREE.Vector3(p.x, y0, p.z), r() * Math.PI * 2, conc, dark, hazard));
    }
    for (const v of this.list) {
      game.nav?.blockBox?.(v.pos.x, v.pos.z, IN + T + 0.6, IN + T + 0.6, Math.cos(v.yaw), Math.sin(v.yaw));
      // What the Host sealed in: Sparrow parts and a strongbox.
      const ins = (lx, lz) => new THREE.Vector3(lx, 0, lz).applyAxisAngle(new THREE.Vector3(0, 1, 0), v.yaw).add(v.pos);
      game.loot?.add(`vault${v.id}a`, 'dronescrap', ins(-1.5, 1.2), r);
      game.loot?.add(`vault${v.id}b`, 'sunken', ins(1.4, 1.4), r);
      game.loot?.add(`vault${v.id}c`, r() < 0.5 ? 'gear' : 'medkit', ins(1.6, -1.4), r);
    }
  }

  build(id, pos, yaw, conc, dark, hazard) {
    const g = new THREE.Group(); g.position.copy(pos); g.rotation.y = yaw;
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    const colliders = [];
    const box = (w, h, d, x, y, z, m = conc) => {
      const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o);
      const wp = new THREE.Vector3(x, y, z).applyQuaternion(q).add(pos);
      const c = own(phys.world.createCollider(R.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(wp.x, wp.y, wp.z).setRotation(q).setCollisionGroups(GROUPS.static)), 'static');
      colliders.push(c); return { o, c };
    };
    const O = IN + T / 2, W = 2 * (IN + T), base = -2; // walls run 2 m below the floor to meet sloping ground
    const wallH = HGT - base;
    // Floor and roof.
    box(2 * IN, 0.2, 2 * IN, 0, -0.1, 0, dark);
    box(W, 0.4, W, 0, HGT + 0.2, 0);
    // Side walls.
    box(T, wallH, W, -O, base + wallH / 2, 0); box(T, wallH, W, O, base + wallH / 2, 0);
    // Front wall (local -z) with the door gap.
    const side = (W - DOOR_W) / 2;
    box(side, wallH, T, -(DOOR_W / 2 + side / 2), base + wallH / 2, -O); box(side, wallH, T, DOOR_W / 2 + side / 2, base + wallH / 2, -O);
    box(DOOR_W, HGT - DOOR_H, T, 0, DOOR_H + (HGT - DOOR_H) / 2, -O);
    box(DOOR_W, -base, T, 0, base / 2, -O);
    const door = box(DOOR_W, DOOR_H, 0.12, 0, DOOR_H / 2, -O - 0.05, dark);
    // Two shallow steps up to the sill, whatever the ground does.
    box(DOOR_W + 0.8, 2, 0.6, 0, -1, -O - T / 2 - 0.3); box(DOOR_W + 1.2, 2, 0.6, 0, -1.25, -O - T / 2 - 0.9);
    // Back wall (local +z) with the duct gap at floor level.
    const ds = (W - DUCT_W) / 2;
    box(ds, wallH, T, -(DUCT_W / 2 + ds / 2), base + wallH / 2, O); box(ds, wallH, T, DUCT_W / 2 + ds / 2, base + wallH / 2, O);
    box(DUCT_W, HGT - DUCT_H, T, 0, DUCT_H + (HGT - DUCT_H) / 2, O);
    box(DUCT_W, -base, T, 0, base / 2, O);
    // Hazard paint round the duct and a broken grate leaning beside it: readable from the air.
    const paint = new THREE.Mesh(new THREE.PlaneGeometry(DUCT_W + 0.5, DUCT_H + 0.35), hazard); paint.position.set(0, (DUCT_H + 0.35) / 2 - 0.05, O + T / 2 + 0.01); g.add(paint);
    const hole = new THREE.Mesh(new THREE.PlaneGeometry(DUCT_W, DUCT_H), new THREE.MeshBasicMaterial({ color: '#050505' })); hole.position.set(0, DUCT_H / 2, O + T / 2 + 0.02); g.add(hole);
    const grate = new THREE.Mesh(new THREE.BoxGeometry(DUCT_W, DUCT_H + 0.1, 0.04), dark); grate.position.set(DUCT_W + 0.2, 0.3, O + T / 2 + 0.25); grate.rotation.x = -0.3; g.add(grate);
    // Bar on the door and the latch lamp inside.
    const bar = new THREE.Mesh(new THREE.BoxGeometry(DOOR_W + 0.3, 0.12, 0.1), new THREE.MeshStandardMaterial({ color: '#6b3a1f', roughness: 0.8 })); bar.position.set(0, 1.2, -O + T / 2 + 0.1); g.add(bar);
    const lampMat = new THREE.MeshStandardMaterial({ color: '#2a5a2a', emissive: '#3cff6a', emissiveIntensity: 0.9 });
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.4, 0.2), lampMat); lamp.position.set(-IN + 0.25, 1.2, -1.2); g.add(lamp);
    g.traverse((o) => { o.userData.heat = 0.2; });
    this.game.scene.add(g);
    const latch = new THREE.Vector3(-IN + 0.25, 1.2, -1.2).applyQuaternion(q).add(pos);
    const duct = new THREE.Vector3(0, 0.3, O + 1).applyQuaternion(q).add(pos);
    const front = new THREE.Vector3(0, 0, -O - 1.5).applyQuaternion(q).add(pos);
    return { id, pos, yaw, g, colliders, door, bar, lampMat, latch, duct, front, open: false, openT: 0 };
  }

  update(dt) {
    const bot = this.game.bot;
    for (const v of this.list) {
      if (!v.open && bot?.alive && bot.pos.distanceTo(v.latch) < 1.3) this.openVault(v, true);
      if (v.open && v.openT < 1) {
        v.openT = Math.min(1, v.openT + dt / 2.5);
        v.door.o.position.y = DOOR_H / 2 + v.openT * (DOOR_H - 0.1); // grinds up into the lintel
        v.door.o.scale.y = 1 - v.openT * 0.95;
      }
    }
  }

  openVault(v, local) {
    if (v.open) return;
    v.open = true; v.bar.visible = false; v.lampMat.emissive.set('#ffb030');
    disown(v.door.c); phys.world.removeCollider(v.door.c, true);
    if (local) { this.game.net?.send({ t: 'vault', id: v.id }); this.game.hud.toast('Latch thrown: the vault door is grinding open', 2200); }
  }
  onMsg(m) { const v = this.list[m.id]; if (v) this.openVault(v, false); }

  // The vault a point is inside, if any.
  inside(p) {
    for (const v of this.list) {
      const dx = p.x - v.pos.x, dz = p.z - v.pos.z, c = Math.cos(v.yaw), s = Math.sin(v.yaw);
      const lx = dx * c - dz * s, lz = dx * s + dz * c, ly = p.y - v.pos.y;
      if (Math.abs(lx) < IN + T && Math.abs(lz) < IN + T && ly > -0.5 && ly < HGT + 0.2) return v;
    }
    return null;
  }
  // A fibre spool or a Signal-Lantern by the duct patches a glass tail through to the strongroom.
  fibred(v) {
    const near = (q) => Math.hypot(q.x - v.duct.x, q.z - v.duct.z) < 4;
    return (this.game.lanterns || []).some((l) => near(l.pos)) || (this.game.gadgets?.list || []).some((g) => g.k === 'fibre' && !g.done && near(g.mesh.position));
  }

  markers(pos, drone) {
    const out = [];
    for (const v of this.list) {
      const d = v.pos.distanceTo(pos);
      if (d > (drone ? 45 : 30)) continue;
      if (drone && !v.open) { out.push({ pos: v.duct.clone().setY(v.duct.y + 0.6), label: this.fibred(v) ? 'DRONE ONLY · FIBRE PATCHED' : 'DRONE ONLY · NO RADIO INSIDE', color: '#f2c230' }); if (pos.distanceTo(v.latch) < 8) out.push({ pos: v.latch.clone().setY(v.latch.y + 0.4), label: 'LATCH', color: '#3cff6a' }); }
      if (!drone) out.push({ pos: v.front.clone().setY(v.front.y + 2.6), label: v.open ? 'VAULT (open)' : `VAULT · barred; a Sparrow fits the duct round the back${this.fibred(v) ? ' (fibre patched)' : ': set a fibre spool there'}`, color: v.open ? '#7cf3ff' : '#c9a27a' });
    }
    return out;
  }

  dispose() {
    for (const v of this.list) {
      this.game.scene.remove(v.g);
      for (const c of v.colliders) if (c !== v.door.c || !v.open) { disown(c); phys.world.removeCollider(c, true); }
    }
    this.list = [];
  }
}

let _haz = null;
function hazardMat() {
  if (_haz) return _haz;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'); x.fillStyle = '#e8b81c'; x.fillRect(0, 0, 64, 64); x.fillStyle = '#151515';
  for (let i = -64; i < 128; i += 16) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + 8, 0); x.lineTo(i + 8 - 64, 64); x.lineTo(i - 64, 64); x.closePath(); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 1);
  _haz = new THREE.MeshStandardMaterial({ map: t, roughness: 0.8 });
  return _haz;
}
