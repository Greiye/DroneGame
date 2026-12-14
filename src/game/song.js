/* The Song: a ward's machine mesh, as the cunning-man meets it (HACKING.md §14 MVP).
   - Gossip: news travels hop by hop between machines within HOP metres, HOP_T seconds a hop.
     Killing the machines in between, or jamming them, slows or stops the news.
   - Ward Trace: every loud hack is gossip that must reach the muster-mast. When it arrives the
     ward's Trace rises. At 50 the ward stirs; at 100 the mast musters hunters to the last trace.
   - Witch-Static (the Song-Harp): jams a radius. Jammed machines keep the Drill and their own
     Claim but lose the Choir (no gossip, no shared sightings, no flush calls) and keep their
     Last Word. It cuts both ways: the cunning-man's slate and a Sparrow's tether are deaf in it,
     and a second jam in the same ward is weaker.
   - Tiers: T0 machines run old catechisms (fast to breach, slow to trace); T1 are hardened.
   Host-side simulation; clients only see its effects. */
import * as THREE from 'three';
import { sfx } from '../core/audio.js';

export const TIER = { swarmer: 0, hk: 0, runner: 0, crawler: 0, walker: 1, sniper: 1, heavy: 1, infiltrator: 1, commander: 2 };
export const tierOf = (e) => TIER[e.type] ?? 1;
export const catechism = (e) => { const t = tierOf(e); return t === 2 ? 'none (air-gap)' : `${t ? 4 : 2}.${(e.id * 7) % 9}.${(e.id * 3) % 5}`; };
const HOP = 60, HOP_T = 1.2;

export class Song {
  constructor(game, hud) {
    this.game = game; this.hud = hud;
    this.t = 0; this.trace = 0; this.floor = 0; this.waves = []; this.pend = []; this.jams = []; this.fx = [];
    this.harps = 2; this.jamUses = 0; this.stirred = false;
  }

  mast() {
    const c = this.game.mission?.cores?.find((x) => x.hp > 0);
    return c?.pos || new THREE.Vector3();
  }

  jammed(p) { if (!p) return false; for (const j of this.jams) if (j.t > 0 && Math.hypot(p.x - j.pos.x, p.z - j.pos.z) < j.r) return true; return false; }

  // A machine raises the alarm: neighbours hear it a hop at a time.
  gossip(from, pos, radius) {
    const src = (from.position || from).clone();
    if (this.jammed(src)) return; // its Last Word stays with it
    this.waves.push({ at: this.t + HOP_T, pos: pos.clone(), nodes: [src], seen: new Set([from]), origin: src, r: radius * 1.6 });
  }

  // Trace news travels to the mast; it only counts when it gets there.
  raiseTrace(amount, pos) {
    if (!amount) return;
    const m = this.mast(), hops = Math.max(1, Math.ceil(Math.hypot(pos.x - m.x, pos.z - m.z) / HOP));
    // Gossip needs machines to carry it: fewer machines alive, slower news.
    const alive = (this.game.enemies?.list || []).filter((e) => e.alive).length;
    const delay = hops * HOP_T * (alive < 6 ? 2 : 1) + (this.jammed(pos) ? 12 : 0);
    this.pend.push({ at: this.t + delay, amount, pos: pos.clone() });
  }

  harp(h) {
    if (this.harps <= 0) { this.hud?.toast('Song-Harp spent: no witch-static left this ward', 1600); return false; }
    this.harps--;
    const weak = this.jamUses++ > 0;
    const j = { pos: h.pos.clone(), r: weak ? 16 : 26, t: weak ? 7 : 12 };
    this.jams.push(j);
    sfx.short?.(); sfx.alarm?.();
    // A shimmering ring on the ground shows the edge.
    const ring = new THREE.Mesh(new THREE.RingGeometry(j.r - 0.3, j.r, 48), new THREE.MeshBasicMaterial({ color: '#8fd8ff', transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.copy(j.pos).setY(this.game.world.groundAt(j.pos.x, j.pos.z) + 0.15);
    this.game.scene.add(ring); this.fx.push({ ring, j });
    this.raiseTrace(10, j.pos);
    this.hud?.toast(`Witch-static ${weak ? '(weaker: the Host has heard it before) ' : ''}· ${j.r} m for ${j.t} s · your slate is deaf inside`, 2200);
    return true;
  }

  update(dt) {
    this.t += dt;
    for (const j of this.jams) j.t -= dt;
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i];
      f.ring.material.opacity = f.j.t > 0 ? 0.2 + 0.15 * Math.sin(this.t * 9) : 0;
      if (f.j.t <= 0) { this.game.scene.remove(f.ring); f.ring.geometry.dispose(); this.fx.splice(i, 1); }
    }
    this.jams = this.jams.filter((j) => j.t > -1);
    const mgr = this.game.enemies;
    if (mgr && (!this.game.net || this.game.net.isHost)) {
      for (let i = this.waves.length - 1; i >= 0; i--) {
        const w = this.waves[i];
        if (w.at > this.t) continue;
        const next = [];
        for (const e of mgr.list) {
          if (!e.alive || e.proxy || w.seen.has(e)) continue;
          const p = e.position;
          if (Math.hypot(p.x - w.origin.x, p.z - w.origin.z) > w.r || this.jammed(p)) continue;
          if (!w.nodes.some((n) => Math.hypot(p.x - n.x, p.z - n.z) < HOP)) continue;
          w.seen.add(e); next.push(p.clone());
          if (!e.target && !(e.standT > 0)) { e.heard = w.pos.clone(); e.heardT = 0; }
        }
        if (!next.length) this.waves.splice(i, 1); else { w.nodes = next; w.at = this.t + HOP_T; }
      }
    }
    for (let i = this.pend.length - 1; i >= 0; i--) {
      const p = this.pend[i];
      if (p.at > this.t) continue;
      this.pend.splice(i, 1);
      this.bump(p.amount, p.pos);
    }
    this.trace = Math.max(this.floor, this.trace - 0.35 * dt);
  }

  bump(amount, pos) {
    const before = this.trace;
    this.trace = Math.min(100, this.trace + amount);
    if (before < 50 && this.trace >= 50) {
      this.hud?.toast('The mast has heard of you. The ward stirs.', 2000);
      this.game.alert?.raise?.(pos, 0.3);
    }
    if (this.trace >= 100) {
      // Muster: the nearest machines are sent to where the trace came from.
      const mgr = this.game.enemies;
      const hunters = (mgr?.list || []).filter((e) => e.alive && !e.proxy && !e.target && !(e.hackedT > 0))
        .sort((a, b) => a.position.distanceTo(pos) - b.position.distanceTo(pos)).slice(0, 4);
      for (const e of hunters) { e.heard = pos.clone(); e.heardT = 0; e.aggroT = Math.max(e.aggroT || 0, 20); }
      this.hud?.poster?.({ k: 'The muster-mast', t: 'Hunters Sent', s: `${hunters.length} machines walk to where you were heard.`, m: 'Ward Trace 100 · move', tone: 'lose', ms: 2400 });
      sfx.alarm?.();
      this.floor = Math.min(60, this.floor + 30); // the ward stays jumpy
      this.trace = 60;
    }
  }

  dispose() { for (const f of this.fx) this.game.scene.remove(f.ring); this.fx = []; }
}
