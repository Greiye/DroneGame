/* Field-Blinds and Split-Watch (T3/T4/T5 core).
   A Falconer rigs a blind where they stand: a moss-netting shroud on poles and four
   Warden-Bane stakes on a ring around it. Under the shroud the body is hard to see and
   hard to hear. A machine that crosses the stake ring trips the claxon in the hood
   (PHYSICAL PROXIMITY BREACH) and the stake's arc-charge stuns it. Each stake fires once.
   One blind per Falconer; rigging a new one strikes the old. Local only.
   Roost choice: overhead stone and close walls make a better hide than open ground (vis ×0.15–0.4).
   Barricades: under your own shroud, hold Interact to raise rebar and furniture where you look
   (2 scrap, 2 per blind): blocks shots and machine paths; a blast breaks it.
   Generator heat: a Sparrow charging off the body under the shroud runs the generator hot and loud. */
import * as THREE from 'three';
import { sfx } from '../core/audio.js';
import { raycast, R, phys, GROUPS, own, disown } from '../core/physics.js';

export const RIG_TIME = 4, SHROUD_R = 2.6, STAKE_R = 9, STAKES = 4, BAR_TIME = 2.5, BAR_COST = 2, BAR_MAX = 2;

export class Blinds {
  constructor(game, hud) { this.game = game; this.hud = hud; this.blind = null; this.rigT = 0; this.alarmT = 0; this.t = 0; this.roostT = 0; this.here = null; }

  // Can the human rig one here?
  canRig(h) {
    return h?.alive && !h.vehicle && !h.swimNow && !(h.wetT > 5.5) && h.stance !== 'prone' && (h.moved || 0) < 0.3
      && h.weapon !== 'hack' && !(this.blind && this.blind.pos.distanceTo(h.pos) < STAKE_R);
  }

  // How good a roost is this spot? Overhead cover and close walls hide a body better.
  roost(pos, excludeBody) {
    const o = pos.clone().setY(pos.y + 1.2);
    const roof = !!raycast(o, new THREE.Vector3(0, 1, 0), 25, { excludeBody });
    let walls = 0;
    for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; if (raycast(o, new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), 4, { excludeBody })) walls++; }
    const vis = Math.max(0.15, 0.4 - (roof ? 0.13 : 0) - walls * 0.02);
    const grade = vis <= 0.2 ? 'Good' : vis <= 0.3 ? 'Fair' : 'Poor';
    return { roof, walls, vis, noise: roof ? 0.3 : 0.4, grade, label: `${grade} roost${roof ? ' · roofed' : ' · open sky'} · ${walls}/8 walls` };
  }

  // Hold to rig; returns progress 0..1, or -1 when finished this frame.
  rig(dt, h) {
    this.rigT += dt;
    if (Math.random() < dt * 6) sfx.rack?.();
    if (this.rigT < RIG_TIME) return this.rigT / RIG_TIME;
    this.rigT = 0;
    this.build(h.pos.clone(), h.yaw || 0, this.roost(h.pos, h.body));
    return -1;
  }

  build(pos, yaw, roost = { vis: 0.3, noise: 0.4, label: '' }) {
    this.strike();
    const w = this.game.world, g = new THREE.Group();
    pos.y = w.groundAt(pos.x, pos.z);
    const pole = new THREE.MeshStandardMaterial({ color: '#4a3a28', roughness: 0.9 });
    const net = new THREE.MeshStandardMaterial({ color: '#3b4a2c', roughness: 1, transparent: true, opacity: 0.88, side: THREE.DoubleSide });
    for (let k = 0; k < 4; k++) {
      const a = yaw + k * Math.PI / 2 + Math.PI / 4;
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.9, 5), pole);
      p.position.set(Math.cos(a) * 1.6, 0.95, Math.sin(a) * 1.6); g.add(p);
    }
    // Sagging net roof plus two hanging walls.
    const roof = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 3.4, 4, 4), net);
    const pa = roof.geometry.attributes.position;
    for (let i = 0; i < pa.count; i++) pa.setZ(i, -0.25 * (1 - Math.abs(pa.getX(i)) / 1.7) * (1 - Math.abs(pa.getY(i)) / 1.7));
    roof.rotation.x = -Math.PI / 2; roof.rotation.z = yaw; roof.position.y = 1.85; g.add(roof);
    for (const s of [-1, 1]) {
      const wall = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.5), net);
      wall.position.set(Math.cos(yaw) * 1.6 * s, 1.1, -Math.sin(yaw) * 1.6 * s); wall.rotation.y = yaw + Math.PI / 2; g.add(wall);
    }
    g.position.copy(pos);
    g.userData.noHeat = true;
    this.game.scene.add(g);
    const stakes = [];
    const sm = new THREE.MeshStandardMaterial({ color: '#2b2b2b', metalness: 0.6, roughness: 0.5 });
    for (let k = 0; k < STAKES; k++) {
      const a = yaw + k * Math.PI * 2 / STAKES;
      const sp = new THREE.Vector3(pos.x + Math.cos(a) * STAKE_R, 0, pos.z + Math.sin(a) * STAKE_R);
      sp.y = w.groundAt(sp.x, sp.z);
      const sg = new THREE.Group();
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.06, 0.7, 5), sm); st.position.y = 0.35; sg.add(st);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 4), new THREE.MeshStandardMaterial({ color: '#ffb020', emissive: '#ffb020', emissiveIntensity: 1.2 }));
      lamp.position.y = 0.72; sg.add(lamp);
      sg.position.copy(sp); this.game.scene.add(sg);
      stakes.push({ pos: sp, g: sg, lamp, live: true });
    }
    this.blind = { pos, g, stakes, inside: new Set(), roost, bars: [] };
    this.hud?.toast(`Field-Blind rigged · ${roost.label}`, 2200);
  }

  strike() {
    const b = this.blind; if (!b) return;
    this.game.scene.remove(b.g);
    for (const s of b.stakes) this.game.scene.remove(s.g);
    for (const bar of b.bars) this.unbar(bar);
    this.blind = null;
  }

  // ---------- barricades ----------
  canBar(h) {
    const b = this.blind;
    return !!b && h?.alive && !h.vehicle && !h.swimNow && h.weapon !== 'hack' && this.covers(h.pos) && b.bars.length < BAR_MAX;
  }
  barricade(dt, h) {
    if ((h.spareParts || 0) < BAR_COST) { this.barT = 0; return -2; }
    this.barT = (this.barT || 0) + dt;
    if (Math.random() < dt * 5) sfx.rack?.();
    if (this.barT < BAR_TIME) return this.barT / BAR_TIME;
    this.barT = 0;
    h.spareParts -= BAR_COST;
    // Facing: where the Falconer looks, flattened.
    const yaw = h.yaw || 0, fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    this.raise(this.blind, new THREE.Vector3(this.blind.pos.x + fx * 2.3, 0, this.blind.pos.z + fz * 2.3), Math.atan2(fx, fz));
    return -1;
  }
  raise(b, at, yaw) {
    const w = this.game.world, g = new THREE.Group();
    at.y = w.groundAt(at.x, at.z);
    const wood = new THREE.MeshStandardMaterial({ color: '#5a4430', roughness: 0.95 });
    const iron = new THREE.MeshStandardMaterial({ color: '#3a3a3c', metalness: 0.7, roughness: 0.5 });
    const add = (geo, m, x, y, z, rz = 0, ry = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(0, ry, rz); o.castShadow = o.receiveShadow = true; g.add(o); };
    add(new THREE.BoxGeometry(1.3, 0.9, 0.08), wood, -0.55, 0.45, 0, 0.05);          // a door off its hinges
    add(new THREE.BoxGeometry(1.0, 0.06, 0.7), wood, 0.7, 0.75, 0.1, 0.35);          // a table on its side
    for (const x of [0.35, 1.0]) add(new THREE.BoxGeometry(0.06, 0.75, 0.06), wood, x, 0.4, 0.35, 0.35);
    for (let i = 0; i < 5; i++) add(new THREE.CylinderGeometry(0.018, 0.018, 1.4, 5), iron, -1.1 + i * 0.55, 0.6, -0.08, 0.5 * (i % 2 ? 1 : -1));
    g.position.copy(at); g.rotation.y = yaw; g.userData.noHeat = true;
    this.game.scene.add(g);
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    const col = own(phys.world.createCollider(R.ColliderDesc.cuboid(1.3, 0.6, 0.25).setTranslation(at.x, at.y + 0.6, at.z).setRotation(q).setCollisionGroups(GROUPS.static)), 'barricade');
    // Machines path round it; the old nav costs come back when it goes.
    const nav = this.game.nav, before = nav?.cost?.slice?.(), changed = [];
    nav?.blockBox?.(at.x, at.z, 1.3, 0.3, Math.cos(yaw), Math.sin(yaw));
    if (before) for (let i = 0; i < before.length; i++) if (before[i] !== nav.cost[i]) changed.push(i, before[i]);
    b.bars.push({ pos: at, g, col, changed });
    this.hud?.toast(`Barricade raised (${b.bars.length}/${BAR_MAX})`, 1400);
  }
  unbar(bar) {
    this.game.scene.remove(bar.g);
    if (bar.col) { disown(bar.col); phys.world.removeCollider(bar.col, true); bar.col = null; }
    const nav = this.game.nav;
    if (nav?.cost) for (let i = 0; i < bar.changed.length; i += 2) nav.cost[bar.changed[i]] = bar.changed[i + 1];
  }
  // A blast close by throws the barricade down.
  blast(pos, radius, dmg) {
    const b = this.blind; if (!b || dmg < 40) return;
    for (const bar of [...b.bars]) if (bar.pos.distanceTo(pos) < radius * 0.7 + 1.3) { this.unbar(bar); b.bars.splice(b.bars.indexOf(bar), 1); this.hud?.toast('A barricade is down', 1200); }
  }

  // Is this point under the shroud?
  covers(p) { const b = this.blind; return !!b && Math.hypot(p.x - b.pos.x, p.z - b.pos.z) < SHROUD_R && Math.abs(p.y - b.pos.y) < 2.5; }

  // Shroud multipliers for a body at p: visibility and noise (1 = no blind).
  cover(p) {
    if (!this.covers(p)) return { vis: 1, noise: 1 };
    const r = this.blind.roost, hot = this.genHot ? 1 : 0;
    return { vis: Math.min(1, r.vis * (1 + hot * 0.8)), noise: hot ? 0.9 : r.noise, hot };
  }

  update(dt) {
    const b = this.blind; this.t += dt;
    if (this.alarmT > 0) this.alarmT -= dt;
    if (!b) return;
    // Generator: the body's aura charging a Sparrow under the shroud runs hot.
    const bot = this.game.bot, h = this.game.human;
    const hot = !!(bot?.charging && h?.alive && this.covers(h.pos) && bot.pos.distanceTo(h.pos) < 8);
    if (hot && !this.genHot) this.hud?.toast('Generator running: the blind glows hot and hums (machines notice)', 2000);
    this.genHot = hot;
    for (const s of b.stakes) if (s.live) s.lamp.material.emissiveIntensity = 0.4 + 0.8 * (Math.sin(this.t * 3 + s.pos.x) > 0.6 ? 1 : 0);
    const host = !this.game.net || this.game.net.isHost;
    const E = this.game.enemies?.list || [];
    for (const e of E) {
      if (!e.alive || e.proxy) continue;
      const d = Math.hypot(e.position.x - b.pos.x, e.position.z - b.pos.z);
      const was = b.inside.has(e);
      if (d < STAKE_R + 0.5 && !was) {
        b.inside.add(e);
        this.breach(e);
        // Nearest live stake discharges into it.
        const s = b.stakes.filter((x) => x.live).sort((p, q) => p.pos.distanceTo(e.position) - q.pos.distanceTo(e.position))[0];
        if (s && host && s.pos.distanceTo(e.position) < STAKE_R * 1.2) this.discharge(s, e);
      } else if (d > STAKE_R + 3 && was) b.inside.delete(e);
    }
  }

  breach(e) {
    if (this.alarmT > 0) return;
    this.alarmT = 6;
    const g = this.game;
    sfx.alarm(); setTimeout(() => sfx.alarm(), 450); setTimeout(() => sfx.alarm(), 900);
    this.hud?.poster({ k: 'Claxon', t: 'Proximity Breach', ascii: 'error', s: `${e.T?.name || 'A machine'} is at the blind.`, m: g.controlMode === 'drone' ? 'Cold-drop: pull the hood' : 'Stakes discharging', tone: 'lose', ms: 2200 });
    if (g.controlMode === 'drone') g.jolt = { t: 0.5, max: 0.5, k: 0.5, side: 0, head: false };
    // The blind's smoke charge: the first breach fills the room, so you pull the hood in a dark, smoky room.
    const b = this.blind;
    if (b && !b.smoked && g.gadgets) {
      b.smoked = true;
      const id = `${g.selfId}-bsmoke-${Math.floor(this.t * 10)}`, p = b.pos.clone().setY(b.pos.y + 0.6);
      g.gadgets.spawn({ k: 'smoke', id, p: p.toArray(), v: [0, -0.5, 0] });
      g.net?.fx({ t: 'kit', k: 'smoke', id, p: p.toArray().map((v) => +v.toFixed(2)), v: [0, -0.5, 0] });
    }
  }

  discharge(s, e) {
    s.live = false;
    s.lamp.material.emissiveIntensity = 0; s.lamp.material.color.set('#333');
    const c = this.game.combat;
    const mid = s.pos.clone().setY(s.pos.y + 0.7);
    c?.tracer?.(mid, e.position.clone().setY(e.position.y + 1), 0x8fd8ff, 0.15);
    c?.sparks?.(e.position.clone().setY(e.position.y + 1), new THREE.Vector3(0, 1, 0), 10);
    sfx.short?.();
    e.stunT = Math.max(e.stunT || 0, e.T?.boss ? 1.2 : 4);
    e.vel?.set?.(0, 0, 0);
  }

  markers(pos) {
    const b = this.blind;
    if (!b || this.game.diegetic || b.pos.distanceTo(pos) > 120) return [];
    return [{ pos: b.pos.clone().setY(b.pos.y + 2.2), label: '⛺', color: '#9fbf6a' }];
  }

  dispose() { this.strike(); }
}
