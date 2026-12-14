/* Underwater sabotage (BACKLOG water item 6): the Host's own cables run along the canal beds between its
   masts and the ward's machines. Two or three junction pods sit in deep water (dive to reach them). Hold
   Interact at one, head under, for 3 s to cut it: the block around the cut (45 m) is deaf to the Song for the
   rest of the ward — machines there cannot pass gossip on, and Trace raised there reaches the mast late.
   Cutting is loud in the wire (Trace +6). */
import * as THREE from 'three';
import { sfx } from '../core/audio.js';

const CUT_T = 3, CUT_R = 45;

export class Cables {
  constructor(game, hud, rnd = Math.random) {
    this.game = game; this.hud = hud; this.list = []; this.t = 0;
    const w = game.world, B = (w.bounds || 245) - 20, want = 2 + Math.floor(rnd() * 2);
    const cable = new THREE.MeshStandardMaterial({ color: '#141414', roughness: 0.7 });
    const pod = new THREE.MeshStandardMaterial({ color: '#3b2a24', roughness: 0.5, metalness: 0.6 });
    this.lit = new THREE.MeshBasicMaterial({ color: '#ff3020' });
    this.dark = new THREE.MeshBasicMaterial({ color: '#200806' });
    for (let i = 0; i < 400 && this.list.length < want; i++) {
      const x = (rnd() * 2 - 1) * B, z = (rnd() * 2 - 1) * B;
      if ((w.waterDepthAt?.(x, z) ?? 0) < 1.9) continue;
      if (this.list.some((c) => Math.hypot(c.pos.x - x, c.pos.z - z) < 60)) continue;
      const y = w.groundAt(x, z), yaw = rnd() * Math.PI;
      const g = new THREE.Group();
      const run = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 14, 6), cable);
      run.rotation.z = Math.PI / 2; run.position.y = 0.1; g.add(run);
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.5, 0.55), pod); box.position.y = 0.3; g.add(box);
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.04), this.lit); eye.position.set(0, 0.42, 0.29); g.add(eye);
      g.position.set(x, y, z); g.rotation.y = yaw;
      game.scene.add(g);
      this.list.push({ pos: new THREE.Vector3(x, y + 0.3, z), group: g, eye, cut: false });
    }
  }

  near(h) {
    if (!h?.alive || !h.under) return null;
    return this.list.find((c) => !c.cut && c.pos.distanceTo(h.center || h.pos) < 2.6) || null;
  }

  work(dt, h, c) {
    this.t += dt;
    if (Math.random() < dt * 6) sfx.key?.();
    if (this.t < CUT_T) return this.t / CUT_T;
    this.t = 0; c.cut = true; c.eye.material = this.dark;
    const s = this.game.song;
    s?.cut(c.pos, CUT_R);
    s?.raiseTrace(6, c.pos);
    sfx.ok?.();
    this.hud?.toast(`Host cable cut · ${CUT_R} m around it is deaf to the Song for this ward`, 2400);
    return 1;
  }

  markers(pos) { if (this.game.diegetic) return []; return this.list.filter((c) => !c.cut && c.pos.distanceTo(pos) < 18).map((c) => ({ pos: c.pos, label: '≈ Host cable pod (dive)', color: '#ff6a4a' })); }

  dispose() { for (const c of this.list) this.game.scene.remove(c.group); this.list.length = 0; }
}
