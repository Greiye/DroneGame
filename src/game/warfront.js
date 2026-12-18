/* The human-vs-machine front: a machine factory (where machines rearm and reinforcements roll out)
   and rebel camps (where squads resupply, heal and replace their dead). Positions are seeded from
   the map so every peer agrees. Neither side ever runs out of people. */
import * as THREE from 'three';
import { R, phys, GROUPS, own, disown } from '../core/physics.js';
import { rng } from '../world/arena.js';

export class Warfront {
  constructor(game, world) {
    this.game = game;
    this.root = new THREE.Group();
    world.root.add(this.root);
    this.colliders = [];
    const r = rng(((world.seed ?? 1) | 0) * 41 + 13);
    const home = world.home || new THREE.Vector3();
    // Factory: far from the player's insertion, out on open ground.
    let best = null, bd = -1;
    for (let i = 0; i < 60; i++) {
      const p = world.randomGroundPoint(r);
      if (!p || world.buildings?.some((b) => p.x > b.ax - 14 && p.x < b.bx + 14 && p.z > b.az - 14 && p.z < b.bz + 14)) continue;
      const d = p.distanceTo(home);
      if (d > bd) { bd = d; best = p; }
    }
    this.factory = best || world.randomGroundPoint(r);
    this.forges = [this.factory];
    this.forgeDoors = [];
    this.buildFactory(this.factory, world);
    // Forge-count dial: a Sundered Ward's second Demon Forge stands as far from the first as
    // the ward allows; the dead ground between them is where writs go stale.
    const wantForges = (world.span || 800) < 700 ? 1 : game.wardMode?.forges || 1; // a shrunk ward has room for one forge
    for (let k = 1; k < wantForges; k++) {
      let fb = null, fd = -1;
      for (let i = 0; i < 60; i++) {
        const p = world.randomGroundPoint(r);
        if (!p || world.buildings?.some((b) => p.x > b.ax - 14 && p.x < b.bx + 14 && p.z > b.az - 14 && p.z < b.bz + 14)) continue;
        const d = Math.min(...this.forges.map((f) => f.distanceTo(p)));
        if (d > fd) { fd = d; fb = p; }
      }
      if (fb) { this.forges.push(fb); this.buildFactory(fb, world); }
    }
    this.camps = [];
    // Rebel camps sit inside the gates the squads come through (same rule as Mercs.spawnSquads),
    // built here so every peer has them.
    const npc = game.enemyCfg?.npc;
    const G = world.campGates?.length ? world.campGates : world.gates;
    if (npc?.on !== false && G?.length) for (let s = 0; s < (npc?.squads ?? 2); s++) {
      const gate = G[(s + 1) % G.length];
      this.addCamp(gate.pos.clone().addScaledVector(gate.inward, 25), world);
    }
  }

  buildFactory(p, world) {
    p.y = world.groundAt(p.x, p.z);
    const dark = new THREE.MeshStandardMaterial({ color: '#23262b', metalness: 0.8, roughness: 0.45 });
    const red = new THREE.MeshStandardMaterial({ color: '#ff2020', emissive: '#ff0000', emissiveIntensity: 3 });
    const g = new THREE.Group(); g.position.copy(p);
    const add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; g.add(o); return o; };
    add(new THREE.BoxGeometry(10, 5, 8), dark, 0, 2.5, 0);
    add(new THREE.CylinderGeometry(1.2, 2, 16, 8), dark, 3, 8, 0);
    add(new THREE.CylinderGeometry(0.15, 0.15, 6, 6), dark, 3, 19, 0);
    for (const y of [5.2, 10, 16.2, 22]) add(new THREE.BoxGeometry(0.5, 0.25, 0.5), red, 3, y, 1.4);
    add(new THREE.BoxGeometry(4, 3, 0.2), red, -2, 2, 4.05).scale.set(1, 0.1, 1); // light strip over the bay door
    this.root.add(g);
    this.colliders.push(own(phys.world.createCollider(R.ColliderDesc.cuboid(5, 2.5, 4).setTranslation(p.x, p.y + 2.5, p.z).setCollisionGroups(GROUPS.static)), 'building', null));
    this.colliders.push(own(phys.world.createCollider(R.ColliderDesc.cylinder(8, 1.6).setTranslation(p.x + 3, p.y + 8, p.z).setCollisionGroups(GROUPS.static)), 'building', null));
    // Spawn / rearm point in front of the bay door.
    this.factoryDoor = p.clone().add(new THREE.Vector3(0, 0, 9));
    (this.forgeDoors ||= []).push(this.factoryDoor);
  }

  addCamp(p, world) {
    p = p.clone(); p.y = world.groundAt(p.x, p.z);
    if (this.camps.some((c) => c.distanceTo(p) < 15)) return;
    // No human camps in the Burgh: everyone is out salvaging. This is just the rally point inside the
    // map exit where a squad regroups before heading back out; nothing is built there.
    this.camps.push(p);
  }

  markers(pos) {
    const out = [];
    for (const f of this.forges || [this.factory]) {
      if (f.distanceTo(pos) < 400) out.push({ pos: f.clone().setY(f.y + 24), label: `DEMON FORGE ${Math.round(f.distanceTo(pos))}m`, color: '#ff4d5e', edge: false });
    }
    return out;
  }

  dispose() { for (const c of this.colliders) disown(c); this.root.parent?.remove(this.root); }
}
