/* The operator's drone kit: up to two carried drones plus spare parts, and the work you do on them.
   - Deploying takes a carried drone; picking your drone up puts it back (with its battery and damage).
   - A drone whose battery runs flat is dead weight: it drops, it doesn't explode. Recover it, or
     deploy your other one.
   - Carried drones recharge at a workbench or inside the base compound.
   - Refitting to a new design, or assembling a new drone from spare parts, is slow in the field and
     quick at a workbench. Work pauses while you have the goggles on. */
import * as THREE from 'three';
import { R, phys, GROUPS, own, disown } from '../core/physics.js';

export const MAX_DRONES = 2;
export const BUILD_PARTS = { bench: 2, field: 5 };
const TIMES = { refit: { bench: 4, field: 30 }, build: { bench: 8, field: 45 } };
const clone = (d) => JSON.parse(JSON.stringify(d));

export class Hangar {
  constructor(game, design) {
    this.game = game;
    this.drones = [this.fresh(design), this.fresh(design)];
    this.job = null;
  }
  fresh(design) { return { design: clone(design), energy: 1, hp: 1, motors: null, camera: 100 }; }
  get count() { return this.drones.length; }
  get ready() { return this.drones.find((d) => d.energy > 0.03) || null; }
  get busy() { return !!this.job; }

  take() {
    const d = this.ready;
    if (!d) return null;
    this.drones.splice(this.drones.indexOf(d), 1);
    return d;
  }
  store(bot) {
    if (this.drones.length >= MAX_DRONES) return false;
    this.drones.push({ design: clone(bot.design), energy: bot.energy / bot.stats.energy, hp: Math.max(0.05, bot.hp / bot.maxHp), motors: bot.parts.motors.slice(), camera: bot.parts.camera });
    return true;
  }
  chargeAll(k) { for (const d of this.drones) d.energy = Math.min(1, d.energy + k); }

  where(atBench) { return atBench ? 'bench' : 'field'; }
  startRefit(design, atBench) {
    if (!this.drones.length) return false;
    this.job = { kind: 'refit', design: clone(design), p: 0 };
    this.game.hud.toast(`Refitting ${this.drones.length} Sparrow${this.drones.length > 1 ? "s" : ""}: ${TIMES.refit[this.where(atBench)]} s ${atBench ? 'at the forge' : 'in the field (a forge is much faster)'}`, 2600);
    return true;
  }
  startBuild(atBench, h) {
    const need = BUILD_PARTS[this.where(atBench)];
    if (this.drones.length >= MAX_DRONES) { this.game.hud.toast(`You can carry ${MAX_DRONES} Familiars`, 1400); return false; }
    if (h.spareParts < need) { this.game.hud.toast(`Need ${need} scrap to build a Sparrow ${atBench ? 'here' : 'in the field'} (you have ${h.spareParts})`, 2000); return false; }
    h.spareParts -= need;
    this.job = { kind: 'build', design: clone(this.game.design), p: 0 };
    this.game.hud.toast(`Assembling a Sparrow: ${TIMES.build[this.where(atBench)]} s`, 1800);
    return true;
  }

  // atBench: operator is at a workbench. working: hands free (not wearing goggles).
  update(dt, atBench, inBase, working) {
    const j = this.job;
    if (j && working) {
      j.p += dt / TIMES[j.kind][this.where(atBench)];
      if (j.p >= 1) {
        if (j.kind === 'refit') { for (const d of this.drones) d.design = clone(j.design); this.game.hud.toast('Refit complete', 1400); }
        else { const d = this.fresh(j.design); d.energy = atBench ? 1 : 0.6; this.drones.push(d); this.game.hud.toast('New Sparrow assembled', 1400); }
        this.job = null;
      }
    }
    if (atBench || inBase) this.chargeAll(dt * (atBench ? 0.06 : 0.025));
  }

  status(atBench) {
    const j = this.job;
    if (j) return `${j.kind === 'refit' ? 'REFITTING' : 'BUILDING'} ${Math.round(j.p * 100)}%${atBench ? '' : ' · faster at a forge'}`;
    const list = this.drones.map((d) => `${Math.round(d.energy * 100)}%`).join(' ');
    return `SPARROWS ${this.drones.length}/${MAX_DRONES}${list ? ` [${list}]` : ''}`;
  }
}

/* Workbenches are deployable: each Falconer carries one folded bench, sets it down where they
   want (Interact with nothing else around), and packs it back up (Reload beside it). No fixed
   benches: there are no human camps in the Burgh. Placements are shared with the other peers. */
export class Workbenches {
  constructor(game, world) {
    this.game = game;
    this.world = world;
    this.list = [];
    this.kit = true; // the local player's folded bench
    this.root = new THREE.Group();
    world.root.add(this.root);
  }
  deploy(h) {
    if (!this.kit) return false;
    const f = new THREE.Vector3(-Math.sin(h.yaw), 0, -Math.cos(h.yaw));
    const p = h.pos.clone().addScaledVector(f, 1.6);
    p.y = Math.max(this.world.groundAt(p.x, p.z), h.pos.y - 0.2);
    if (h.swimNow || this.world.waterLevelAt(p.x, p.z) > p.y + 0.3) { this.game.hud.toast('Too wet to set a bench down here', 1200); return false; }
    const yaw = h.yaw;
    const id = `${this.game.selfId || 'solo'}`;
    this.place(id, p, yaw);
    this.kit = false;
    this.game.net?.send({ t: 'bench', id, p: p.toArray().map((v) => +v.toFixed(2)), yaw: +yaw.toFixed(2) });
    return true;
  }
  pack(w) {
    if (!w || w.id !== `${this.game.selfId || 'solo'}`) return false;
    this.remove(w.id); this.kit = true;
    this.game.net?.send({ t: 'bench', id: w.id, p: null });
    return true;
  }
  onMsg(m) { if (m.p) this.place(m.id, new THREE.Vector3(...m.p), m.yaw); else this.remove(m.id); }
  place(id, p, yaw) {
    this.remove(id);
    this.build(p, this.world, () => 0.5, id, yaw);
  }
  remove(id) {
    const w = this.list.find((x) => x.id === id);
    if (!w) return;
    disown(w.c); this.root.remove(w.g);
    w.g.traverse((o) => { o.geometry?.dispose(); });
    this.list = this.list.filter((x) => x !== w);
  }
  mine(w) { return w && w.id === `${this.game.selfId || 'solo'}`; }
  build(p, world, r, id, yaw) {
    p.y = world.groundAt(p.x, p.z);
    const g = new THREE.Group();
    const wood = new THREE.MeshStandardMaterial({ color: '#7a5a3a', roughness: 0.8 });
    const steel = new THREE.MeshStandardMaterial({ color: '#4a4f55', metalness: 0.7, roughness: 0.4 });
    const add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
    add(new THREE.BoxGeometry(2, 0.08, 0.9), wood, 0, 0.92, 0);
    for (const [x, z] of [[-0.9, -0.38], [0.9, -0.38], [-0.9, 0.38], [0.9, 0.38]]) add(new THREE.BoxGeometry(0.08, 0.9, 0.08), steel, x, 0.45, z);
    add(new THREE.BoxGeometry(1.9, 0.05, 0.8), wood, 0, 0.3, 0);
    add(new THREE.BoxGeometry(2, 1.1, 0.05), new THREE.MeshStandardMaterial({ color: '#5b6066', roughness: 0.9 }), 0, 1.5, 0.45);   // pegboard
    add(new THREE.BoxGeometry(0.18, 0.12, 0.14), steel, 0.75, 1.02, -0.2);  // vice
    add(new THREE.BoxGeometry(0.3, 0.05, 0.3), new THREE.MeshStandardMaterial({ color: '#23272e' }), -0.4, 0.98, 0);    // drone frame on the bench
    for (let i = 0; i < 4; i++) add(new THREE.BoxGeometry(0.18, 0.005, 0.02), new THREE.MeshStandardMaterial({ color: '#d6dbe2' }), -0.4 + (i % 2 - 0.5) * 0.3, 1.02, (Math.floor(i / 2) - 0.5) * 0.3);
    const lamp = new THREE.PointLight('#ffd9a0', 6, 6); lamp.position.set(0, 2.2, 0); g.add(lamp);
    add(new THREE.BoxGeometry(0.3, 0.06, 0.12), new THREE.MeshStandardMaterial({ color: '#ffd9a0', emissive: '#ffb860', emissiveIntensity: 1.2 }), 0, 2.1, 0.3);
    g.position.copy(p);
    g.rotation.y = yaw ?? r() * Math.PI * 2;
    this.root.add(g);
    const c = own(phys.world.createCollider(R.ColliderDesc.cuboid(1, 0.48, 0.46).setTranslation(p.x, p.y + 0.48, p.z).setRotation(g.quaternion).setCollisionGroups(GROUPS.static)), 'static', null);
    this.list.push({ id, pos: p.clone(), g, c });
  }
  near(pos, r = 2.6) { return this.list.find((w) => Math.hypot(w.pos.x - pos.x, w.pos.z - pos.z) < r) || null; }
  markers(pos) { return this.list.filter((w) => w.pos.distanceTo(pos) < 120).map((w) => ({ pos: w.pos.clone().setY(w.pos.y + 2.6), label: 'WORKBENCH', color: '#ffd9a0' })); }
  dispose() { for (const w of this.list) { disown(w.c); } this.root.parent?.remove(this.root); }
}
