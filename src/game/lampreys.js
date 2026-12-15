/* Lampreys (BACKLOG W5): iron eels the Host let loose in the drowned wards. Each keeps a lair in deep
   water and loops round it under the surface. A Falconer swimming within 22 m, or a Sparrow skimming
   under 2.5 m above the water within 16 m, draws it: a wake shows, it lunges, bites (or drags a
   Sparrow under, where the water shorts it) and backs off to come again. Bullets glance off the
   plates; blasts hurt (grenades, bombs, the canal mines): three good ones kill it, one sends it
   deep for a while.
   Each peer runs its own (seeded) lampreys against its own operator and Sparrow; a kill is shared. */
import * as THREE from 'three';
import { rng } from '../world/arena.js';
import { sfx } from '../core/audio.js';

const SEGS = 9, SEG_L = 0.42, HP = 150, SENSE_H = 22, SENSE_D = 16, SKIM = 2.5, BITE = 1.5;

export class Lampreys {
  constructor(game, world) {
    this.game = game; this.list = []; this.t = 0; this.warned = false;
    if (!world.deepAt || world.kind === 'google') return;
    const r = rng(((world.seed ?? 1) | 0) * 53 + 19);
    const B = (world.bounds || 245) - 15, want = 1 + Math.floor(r() * 3);
    const plate = new THREE.MeshStandardMaterial({ color: '#23272a', roughness: 0.45, metalness: 0.8 });
    const eye = new THREE.MeshStandardMaterial({ color: '#300', emissive: '#ff2010', emissiveIntensity: 2 });
    for (let t = 0; t < 4000 && this.list.length < want; t++) {
      const x = (r() * 2 - 1) * B, z = (r() * 2 - 1) * B;
      if (world.waterDepthAt(x, z) < 1.8) continue;
      // Enough deep water round it to swim a loop.
      let deep = 0; for (let k = 0; k < 8; k++) if (world.waterDepthAt(x + Math.cos(k * 0.785) * 9, z + Math.sin(k * 0.785) * 9) > 1.2) deep++;
      if (deep < 6 || this.list.some((l) => Math.hypot(l.lair.x - x, l.lair.z - z) < 70)) continue;
      const g = new THREE.Group(), segs = [];
      for (let i = 0; i < SEGS; i++) {
        const rad = 0.2 * (1 - i / SEGS * 0.6);
        const m = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad * 0.92, SEG_L * 1.15, 8), plate);
        m.rotation.x = Math.PI / 2; const s = new THREE.Group(); s.add(m);
        if (i === 0) { const e = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.05, 0.05), eye); e.position.set(0, 0.1, -0.22); s.add(e); }
        g.add(s); segs.push(s);
      }
      g.userData.heat = 0.35; g.userData.cullR = 90;
      game.scene.add(g);
      // The wake: a pale V-ring on the surface while it runs shallow.
      const wake = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.75, 20), new THREE.MeshBasicMaterial({ color: '#dfe8e4', transparent: true, opacity: 0, depthWrite: false }));
      wake.rotation.x = -Math.PI / 2; g.add(wake);
      const lair = new THREE.Vector3(x, world.floodY, z);
      const head = lair.clone().add(new THREE.Vector3(6, -1.2, 0));
      this.list.push({ id: this.list.length, lair, g, segs, wake, trail: Array.from({ length: SEGS * 6 }, () => head.clone()), head, dir: new THREE.Vector3(0, 0, 1), ph: r() * 6, hp: HP, alive: true, state: 'loop', T: 0, cool: 0, deepT: 0 });
    }
  }

  // The thing it is after: the local Falconer swimming, or the local Sparrow skimming low.
  prey(l) {
    const g = this.game, w = g.world, h = g.human, bot = g.bot;
    let best = null, bd = Infinity;
    if (h?.alive && !h.vehicle && h.swimNow) { const d = h.center.distanceTo(l.head); if (d < SENSE_H && d < bd) { bd = d; best = { kind: 'human', pos: h.center } }; }
    if (bot?.alive && !bot.lost) {
      const wl = w.waterLevelAt?.(bot.pos.x, bot.pos.z);
      if (Number.isFinite(wl) && bot.pos.y - wl < SKIM && w.waterDepthAt(bot.pos.x, bot.pos.z) > 1) { const d = bot.pos.distanceTo(l.head); if (d < SENSE_D && d < bd) { bd = d; best = { kind: 'bot', pos: bot.pos } }; }
    }
    return best;
  }

  update(dt) {
    this.t += dt;
    const w = this.game.world;
    for (const l of this.list) {
      if (!l.alive) continue;
      l.cool = Math.max(0, l.cool - dt); l.deepT = Math.max(0, l.deepT - dt);
      const p = l.deepT > 0 || l.cool > 0 ? null : this.prey(l);
      let goal, speed;
      if (p) {
        if (l.state !== 'hunt' && !this.warned) { this.warned = true; this.game.hud.toast('Something iron is moving under the water', 2200); }
        l.state = 'hunt'; goal = p.pos.clone(); speed = 7.5;
        const wl = w.floodY;
        if (p.kind === 'bot') goal.y = Math.min(goal.y, wl + 0.4); // breaches to snap at a skimming Sparrow
        if (l.head.distanceTo(p.pos) < BITE) this.bite(l, p);
      } else {
        l.state = 'loop';
        const a = this.t * 0.22 + l.ph, rr = 7 + Math.sin(this.t * 0.13 + l.ph) * 2;
        goal = new THREE.Vector3(l.lair.x + Math.cos(a) * rr, w.floodY - (l.deepT > 0 ? 2.2 : 1.1), l.lair.z + Math.sin(a) * rr);
        speed = l.cool > 0 ? 5 : 3;
      }
      // Stay in the water: never into the bank, never far up out of it.
      const want = goal.sub(l.head); if (want.lengthSq() > 1e-4) want.normalize();
      l.dir.lerp(want, Math.min(1, dt * 3)).normalize();
      const next = l.head.clone().addScaledVector(l.dir, speed * dt);
      const floor = w.floodY - w.waterDepthAt(next.x, next.z);
      if (w.waterDepthAt(next.x, next.z) < 0.7) { l.dir.multiplyScalar(-1); continue; }
      next.y = Math.min(Math.max(next.y, floor + 0.3), w.floodY + 0.5);
      l.head.copy(next);
      l.trail.unshift(l.head.clone()); l.trail.pop();
      // Body follows the head's path, with a sideways swim wave.
      for (let i = 0; i < SEGS; i++) {
        const a = l.trail[Math.min(l.trail.length - 1, i * 4)], b = l.trail[Math.min(l.trail.length - 1, i * 4 + 2)];
        const s = l.segs[i]; s.position.copy(a);
        s.position.x += Math.cos(this.t * 8 - i * 0.7) * 0.08 * i / SEGS;
        if (a.distanceToSquared(b) > 1e-5) s.lookAt(b);
      }
      // A wake when it runs near the top.
      const shallow = w.floodY - l.head.y < 0.9 && l.state === 'hunt';
      l.wake.material.opacity += ((shallow ? 0.55 : 0) - l.wake.material.opacity) * Math.min(1, dt * 4);
      l.wake.position.set(l.head.x, w.floodY + 0.03, l.head.z); l.wake.scale.setScalar(1 + ((this.t * 2) % 1) * 1.5);
    }
  }

  bite(l, p) {
    const g = this.game;
    l.cool = 3.5; l.state = 'loop';
    sfx.short?.();
    if (p.kind === 'human') { g.human.damage(18, 'Bitten by a lamprey', { part: 'legs', from: l.head.clone() }); g.hud.toast('A lamprey has you: get out of the water', 1600); }
    else {
      const bot = g.bot, wl = g.world.floodY;
      bot.damage(25, 'Dragged under by a lamprey');
      bot.body.setTranslation({ x: bot.pos.x, y: wl - 0.6, z: bot.pos.z }, true); bot.body.setLinvel({ x: 0, y: -1, z: 0 }, true);
      g.hud.toast('A lamprey drags the Sparrow under', 1600);
    }
  }

  // Grenades, bombs and mines: hurts it, and sends it deep.
  blast(pos, radius, dmg, remote = false) {
    for (const l of this.list) {
      if (!l.alive) continue;
      const d = l.head.distanceTo(pos);
      if (d > radius + 1.5) continue;
      l.deepT = 12; l.cool = 2;
      if (remote) continue; // the thrower's peer counts the damage and shares a kill
      l.hp -= Math.max(30, dmg * (1 - d / (radius + 1.5)));
      if (l.hp <= 0) { this.kill(l); this.game.net?.send({ t: 'lamprey', id: l.id }); this.game.hud.toast('Lamprey killed', 1600); this.game.money += 60; }
    }
  }

  kill(l) { if (!l.alive) return; l.alive = false; this.game.scene.remove(l.g); sfx.splash(1.4); }
  onMsg(m) { const l = this.list[m.id]; if (l) this.kill(l); }

  markers(pos) {
    if (this.game.diegetic) return [];
    return this.list.filter((l) => l.alive && l.state === 'hunt' && l.head.distanceTo(pos) < 30).map((l) => ({ pos: l.head.clone().setY(this.game.world.floodY + 0.6), label: '≈ LAMPREY', color: '#ff5040' }));
  }

  dispose() { for (const l of this.list) this.game.scene.remove(l.g); this.list = []; }
}
