/* Canal mines: Host contact mines on short chains, bobbing at the flood line in deep water.
   Anything of the Free Folk that comes within 2.4 m sets one off: a swimmer, a Longship, a low
   Sparrow. The Host's own machines know where they lie. A shot or a blast sets one off from afar.
   Placement is seeded, so every peer has the same mines; a detonation is broadcast. */
import * as THREE from 'three';
import { rng } from '../world/arena.js';

const TRIGGER = 2.4, RADIUS = 7, DAMAGE = 140;

export class WaterMines {
  constructor(game, world) {
    this.game = game; this.list = []; this.t = 0;
    if (!world.deepAt) return;
    const r = rng(((world.seed ?? 1) | 0) * 31 + 5);
    const B = (world.bounds || 245) - 12;
    const want = Math.round(4 + r() * 8);
    const body = new THREE.MeshStandardMaterial({ color: '#2c2f2a', roughness: 0.6, metalness: 0.5 });
    const horn = new THREE.MeshStandardMaterial({ color: '#7a6a3a', roughness: 0.5, metalness: 0.6 });
    const chain = new THREE.MeshStandardMaterial({ color: '#3a2a1e', roughness: 0.9 });
    for (let t = 0; t < 4000 && this.list.length < want; t++) {
      const x = (r() * 2 - 1) * B, z = (r() * 2 - 1) * B;
      if (world.waterDepthAt(x, z) < 1.4) continue;
      if (this.list.some((m) => Math.hypot(m.pos.x - x, m.pos.z - z) < 25)) continue;
      const g = new THREE.Group();
      g.add(new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 8), body));
      for (let k = 0; k < 6; k++) {
        const h = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.22, 6), horn);
        const d = new THREE.Vector3(Math.cos(k * 1.05), k % 2 ? 0.55 : -0.1, Math.sin(k * 1.05)).normalize();
        h.position.copy(d).multiplyScalar(0.45); h.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d); g.add(h);
      }
      const depth = world.waterDepthAt(x, z);
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, depth, 4), chain); c.position.y = -depth / 2 - 0.3; g.add(c);
      g.userData.noHeat = true;
      const pos = new THREE.Vector3(x, world.floodY - 0.05, z);
      g.position.copy(pos); g.userData.cullR = 90;
      game.scene.add(g);
      this.list.push({ id: this.list.length, pos, g, ph: r() * 6, alive: true });
    }
  }

  // Free Folk things that can set one off.
  triggers() {
    const g = this.game, out = [];
    if (g.human?.alive && !g.human.vehicle) out.push(g.human.center);
    for (const v of g.vehicles?.list || []) if (v.kind === 'boat') out.push(v.pos);
    if (g.bot?.alive) out.push(g.bot.pos);
    for (const m of g.mercs?.list || []) if (m.alive && !m.inside) out.push(m.center);
    for (const [, rh] of g.net?.humans || []) if (rh.alive) out.push(rh.center);
    return out;
  }

  update(dt) {
    this.t += dt;
    const host = !this.game.net || this.game.net.isHost;
    for (const m of this.list) {
      if (!m.alive) continue;
      m.g.position.y = m.pos.y + Math.sin(this.t * 1.2 + m.ph) * 0.06;
      m.g.rotation.y += dt * 0.1;
      // Each peer checks its own things; the host also checks scavengers and remote boats.
      for (const p of this.triggers()) if (p.distanceTo(m.pos) < TRIGGER) { this.detonate(m, true); break; }
    }
    void host;
  }

  // Blasts and shots near a mine set it off too (called from combat).
  near(pos, r) { return this.list.find((m) => m.alive && m.pos.distanceTo(pos) < r); }

  detonate(m, local) {
    if (!m.alive) return;
    m.alive = false;
    this.game.scene.remove(m.g);
    const p = m.pos.clone().setY(m.pos.y + 0.3);
    if (local) {
      this.game.combat.explode(p, RADIUS, DAMAGE, 'mine');
      this.game.net?.send({ t: 'wmine', id: m.id });
      for (const v of this.game.vehicles?.list || []) if (v.kind === 'boat' && v.pos.distanceTo(p) < RADIUS) this.game.vehicles.damage(v, DAMAGE * 2 * (1 - v.pos.distanceTo(p) / RADIUS));
    } else this.game.combat.blast(p, RADIUS, DAMAGE);
    this.game.combat.splash?.(p);
  }
  onMsg(msg) { const m = this.list[msg.id]; if (m) this.detonate(m, false); }

  markers(pos) {
    if (this.game.diegetic) return [];
    return this.list.filter((m) => m.alive && m.pos.distanceTo(pos) < 25).map((m) => ({ pos: m.pos.clone().setY(m.pos.y + 0.9), label: '✹', color: '#e0a040' }));
  }

  dispose() { for (const m of this.list) this.game.scene.remove(m.g); this.list = []; }
}
