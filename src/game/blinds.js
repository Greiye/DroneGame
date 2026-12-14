/* Field-Blinds and Split-Watch (T3/T4/T5 core).
   A Falconer rigs a blind where they stand: a moss-netting shroud on poles and four
   Warden-Bane stakes on a ring around it. Under the shroud the body is hard to see and
   hard to hear. A machine that crosses the stake ring trips the claxon in the hood
   (PHYSICAL PROXIMITY BREACH) and the stake's arc-charge stuns it. Each stake fires once.
   One blind per Falconer; rigging a new one strikes the old. Local only. */
import * as THREE from 'three';
import { sfx } from '../core/audio.js';

export const RIG_TIME = 4, SHROUD_R = 2.6, STAKE_R = 9, STAKES = 4;

export class Blinds {
  constructor(game, hud) { this.game = game; this.hud = hud; this.blind = null; this.rigT = 0; this.alarmT = 0; this.t = 0; }

  // Can the human rig one here?
  canRig(h) {
    return h?.alive && !h.vehicle && !h.swimNow && !(h.wetT > 5.5) && h.stance !== 'prone' && (h.moved || 0) < 0.3
      && h.weapon !== 'hack' && !(this.blind && this.blind.pos.distanceTo(h.pos) < STAKE_R);
  }

  // Hold to rig; returns progress 0..1, or -1 when finished this frame.
  rig(dt, h) {
    this.rigT += dt;
    if (Math.random() < dt * 6) sfx.rack?.();
    if (this.rigT < RIG_TIME) return this.rigT / RIG_TIME;
    this.rigT = 0;
    this.build(h.pos.clone(), h.yaw || 0);
    return -1;
  }

  build(pos, yaw) {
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
    this.blind = { pos, g, stakes, inside: new Set() };
    this.hud?.toast('Field-Blind rigged · shroud up, stakes armed', 1600);
  }

  strike() {
    const b = this.blind; if (!b) return;
    this.game.scene.remove(b.g);
    for (const s of b.stakes) this.game.scene.remove(s.g);
    this.blind = null;
  }

  // Is this point under the shroud?
  covers(p) { const b = this.blind; return !!b && Math.hypot(p.x - b.pos.x, p.z - b.pos.z) < SHROUD_R && Math.abs(p.y - b.pos.y) < 2.5; }

  update(dt) {
    const b = this.blind; this.t += dt;
    if (this.alarmT > 0) this.alarmT -= dt;
    if (!b) return;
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
