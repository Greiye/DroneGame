/* Storm drains (BACKLOG W7): box culverts that carried the Burgh's rain down to the canals, now
   running into the flood. 0.9 m wide and 0.55 m tall inside: too low for a Falconer even prone, so
   drone-only by physics. Each drain starts at a broken street grate and slopes down to an outfall
   in the water; the concrete hides a Sparrow from machine eyes (and costs it signal). A smuggler's
   tin lies halfway down: the Sparrow hooks it and the haul goes to the operator.
   Built from seeded street samples, the same on every peer. Terrain cells are ~3 m, too coarse to
   cut a pipe trench, so the culvert sits on the street like a low covered gutter. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { R, phys, GROUPS, own, disown, raycast } from '../core/physics.js';
import { rng } from './arena.js';

const IW = 0.9, IH = 0.55, T = 0.22, SEG = 3, LID = 0.16;

export class Drains {
  constructor(game, world) {
    this.game = game; this.list = []; this.colliders = []; this.meshes = [];
    if (world.kind === 'google' || !world.isStreet || !world.waterDepthAt) return;
    const r = rng(((world.seed ?? 1) | 0) * 31 + 7);
    const want = 1 + Math.floor(r() * 2);
    const blocked = (x, z) => (world.buildings || []).some((b) => (b.ax !== undefined ? x > b.ax - 1.5 && x < b.bx + 1.5 && z > b.az - 1.5 && z < b.bz + 1.5 : Math.hypot(x - b.cx, z - b.cz) < Math.max(b.hx, b.hz) + 1.5))
      || (world.tunnels || []).some((t) => Math.hypot(x - t.cx, z - t.cz) < 45)
      || (game.vaults?.list || []).some((v) => Math.hypot(x - v.pos.x, z - v.pos.z) < 10)
      || (world.gates || []).some?.((g) => Math.hypot(x - g.pos.x, z - g.pos.z) < 25);
    for (let tries = 0; tries < 1500 && this.list.length < want; tries++) {
      const p = world.randomGroundPoint(r);
      if (!p || !world.isStreet(p.x, p.z) || world.waterDepthAt(p.x, p.z) > 0 || blocked(p.x, p.z)) continue;
      if (this.list.some((d) => Math.hypot(d.inlet.x - p.x, d.inlet.z - p.z) < 90)) continue;
      const a0 = r() * Math.PI * 2;
      for (let k = 0; k < 12; k++) {
        const a = a0 + k * Math.PI / 6, ux = Math.cos(a), uz = Math.sin(a);
        const pts = [];
        let ok = false;
        for (let t = 0; t <= 96; t += SEG) {
          const x = p.x + ux * t, z = p.z + uz * t;
          const wet = world.waterDepthAt(x, z);
          if (wet > 0.35) { if (t >= 15) { pts.push({ x, z, g: world.groundAt(x, z), wet }); ok = true; } break; }
          if (blocked(x, z) || (wet <= 0 && !world.isStreet(x, z))) break;
          if (t > 0 && this.clutter(x - ux * SEG, z - uz * SEG, ux, uz, world)) break; // barricades, wrecks, props
          pts.push({ x, z, g: world.groundAt(x, z), wet });
        }
        if (!ok) continue;
        // Floor rides the street, never under it; it must also fall (or stay level) toward the outfall.
        const f = pts.map((q) => Math.max(q.g, (world.groundAt(q.x + uz * 0.6, q.z - ux * 0.6) + world.groundAt(q.x - uz * 0.6, q.z + ux * 0.6)) / 2) + 0.06);
        // The outfall sits in the water; keep its mouth no more than half drowned so a Sparrow can fly in.
        const fl = world.waterLevelAt?.(pts.at(-1).x, pts.at(-1).z);
        if (Number.isFinite(fl)) f[f.length - 1] = Math.max(f[f.length - 1], fl - IH * 0.45);
        for (let i = f.length - 2; i >= 0; i--) f[i] = Math.max(f[i], f[i + 1]);
        if (pts.some((q, i) => f[i] - q.g > 0.9)) continue;
        this.list.push(this.build(this.list.length, pts, f, ux, uz, r));
        break;
      }
    }
    for (const d of this.list) for (let i = 0; i < d.pts.length - 1; i++) {
      const q = d.pts[i], q1 = d.pts[i + 1], cx = (q.x + q1.x) / 2, cz = (q.z + q1.z) / 2;
      game.nav?.blockBox?.(cx, cz, SEG / 2 + 0.2, IW / 2 + T + 0.3, d.ux, d.uz);
    }
  }

  // Anything solid but the ground along the next 3 m, low or chest high, across the culvert's width.
  clutter(x, z, ux, uz, world) {
    const dir = { x: ux, y: 0, z: uz };
    for (const l of [-0.7, 0, 0.7]) for (const hy of [0.25, 0.9]) {
      const o = { x: x + uz * l, z: z - ux * l }; o.y = world.groundAt(o.x, o.z) + hy;
      const hit = raycast(o, dir, SEG + 0.4);
      if (hit && hit.owner?.type !== 'terrain') return true;
    }
    return false;
  }

  build(id, pts, f, ux, uz, r) {
    const yaw = Math.atan2(-uz, ux), qy = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    const conc = [], dark = [];
    const W = IW + 2 * T;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], dy = f[i + 1] - f[i], len = Math.hypot(SEG, dy) + 0.12;
      const qp = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.atan2(dy, SEG));
      const q = qy.clone().multiply(qp);
      const c = new THREE.Vector3((a.x + b.x) / 2, (f[i] + f[i + 1]) / 2, (a.z + b.z) / 2);
      const piece = (w, h, dd, lx, ly, lz, list, solid = true) => {
        const off = new THREE.Vector3(lx, ly, lz).applyQuaternion(q).add(c);
        const geo = new THREE.BoxGeometry(w, h, dd); geo.applyQuaternion(q); geo.translate(off.x, off.y, off.z); list.push(geo);
        if (solid) this.colliders.push(own(phys.world.createCollider(R.ColliderDesc.cuboid(w / 2, h / 2, dd / 2).setTranslation(off.x, off.y, off.z).setRotation(q).setCollisionGroups(GROUPS.static)), 'static'));
      };
      piece(len, 0.12, W, 0, -0.06, 0, dark);
      for (const s of [-1, 1]) piece(len, IH + 0.7, T, 0, (IH - 0.7) / 2, s * (IW / 2 + T / 2), conc);
      // The inlet: the first slab is gone, a grate lies tipped against the kerb.
      if (i > 0) piece(len, LID, W, 0, IH + LID / 2, 0, conc);
    }
    // Back wall behind the inlet hole, so the drop-in is the only way in at the top.
    const a = pts[0];
    const back = new THREE.Vector3(a.x - ux * (T / 2 - 0.06), f[0] + IH / 2 + 0.05, a.z - uz * (T / 2 - 0.06));
    const bgeo = new THREE.BoxGeometry(T, IH + 0.7, W); bgeo.applyQuaternion(qy); bgeo.translate(back.x, back.y - 0.35, back.z); conc.push(bgeo);
    this.colliders.push(own(phys.world.createCollider(R.ColliderDesc.cuboid(T / 2, (IH + 0.7) / 2, W / 2).setTranslation(back.x, back.y - 0.35, back.z).setRotation(qy).setCollisionGroups(GROUPS.static)), 'static'));
    const grate = new THREE.BoxGeometry(1.1, 0.05, 0.9); grate.rotateZ(0.5); grate.applyQuaternion(qy);
    const gp = new THREE.Vector3(a.x - ux * 1.1, f[0] + IH + 0.3, a.z - uz * 1.1); grate.translate(gp.x, gp.y, gp.z); dark.push(grate);
    const meshC = new THREE.Mesh(mergeGeometries(conc), Drains.mat('conc'));
    const meshD = new THREE.Mesh(mergeGeometries(dark), Drains.mat('dark'));
    for (const m of [meshC, meshD]) { m.castShadow = m.receiveShadow = true; m.userData.heat = 0.2; this.game.scene.add(m); this.meshes.push(m); }
    conc.forEach((g) => g.dispose()); dark.forEach((g) => g.dispose());
    const inlet = new THREE.Vector3(a.x + ux * SEG / 2, f[0] + 0.3, a.z + uz * SEG / 2);
    const z = pts.at(-1), outfall = new THREE.Vector3(z.x, f.at(-1) + 0.3, z.z);
    // The smuggler's tin, halfway down, out of reach of anyone on foot.
    const mi = Math.floor(pts.length / 2), m = pts[mi];
    const it = this.game.loot?.add(`drain${id}`, r() < 0.5 ? 'sunken' : 'salvage', new THREE.Vector3(m.x, f[mi] + 0.02, m.z), r);
    if (it) { it.droneOnly = true; it.g.scale.setScalar(0.75); }
    return { id, pts, f, ux, uz, inlet, outfall, tin: it?.id };
  }

  static mat(k) {
    Drains._m ||= { conc: new THREE.MeshStandardMaterial({ color: '#6f6c64', roughness: 0.95 }), dark: new THREE.MeshStandardMaterial({ color: '#26282a', roughness: 0.7, metalness: 0.4 }) };
    return Drains._m[k];
  }

  // The drain a point is inside, if any (local frame: along, across, height over the floor).
  inside(p) {
    for (const d of this.list) {
      const a = d.pts[0], t = (p.x - a.x) * d.ux + (p.z - a.z) * d.uz, l = (p.x - a.x) * d.uz - (p.z - a.z) * d.ux;
      if (t < 0 || t > (d.pts.length - 1) * SEG || Math.abs(l) > IW / 2 + 0.05) continue;
      const i = Math.min(d.f.length - 2, Math.floor(t / SEG)), k = t / SEG - i, fy = d.f[i] + (d.f[i + 1] - d.f[i]) * k;
      if (p.y > fy - 0.2 && p.y < fy + IH + 0.1) return d;
    }
    return null;
  }

  update() {
    const bot = this.game.bot, h = this.game.human;
    if (!bot?.alive || !h) return;
    for (const d of this.list) {
      const it = d.tin && this.game.loot?.items.get(d.tin);
      if (it && bot.pos.distanceTo(it.pos) < 1.2) { if (this.game.loot.take(it, h)) this.game.hud.toast('The Sparrow hooks the smuggler\'s tin and hauls it home', 2200); d.tin = null; }
    }
  }

  markers(pos, drone) {
    const out = [];
    for (const d of this.list) {
      const di = d.inlet.distanceTo(pos), dout = d.outfall.distanceTo(pos);
      if (drone && di < 40) out.push({ pos: d.inlet.clone().setY(d.inlet.y + 0.9), label: `STORM DRAIN · DRONE ONLY${d.tin ? ' · TIN INSIDE' : ''}`, color: '#f2c230' });
      if (drone && dout < 40) out.push({ pos: d.outfall.clone().setY(d.outfall.y + 0.9), label: 'DRAIN OUTFALL', color: '#f2c230' });
      if (!drone && Math.min(di, dout) < 20) out.push({ pos: d.inlet.clone().setY(d.inlet.y + 1.4), label: 'Storm drain: too low for you; a Sparrow fits', color: '#c9a27a' });
    }
    return out;
  }

  dispose() {
    for (const m of this.meshes) { this.game.scene.remove(m); m.geometry.dispose(); }
    for (const c of this.colliders) { disown(c); phys.world.removeCollider(c, true); }
    this.meshes = []; this.colliders = []; this.list = [];
  }
}
