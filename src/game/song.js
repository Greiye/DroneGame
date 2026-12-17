/* The Song: a ward's machine mesh, as the cunning-man meets it (HACKING.md §14 MVP).
   - Gossip: news travels hop by hop between machines within HOP metres, HOP_T seconds a hop.
     Killing the machines in between, or jamming them, slows or stops the news.
   - Ward Trace: every loud hack is gossip that must reach the muster-mast. When it arrives the
     ward's Trace rises. At 50 the ward stirs; at 100 the mast musters hunters to the last trace.
   - Witch-Static (the Song-Harp): jams a radius. Jammed machines keep the Drill and their own
     Claim but lose the Choir (no gossip, no shared sightings, no flush calls) and keep their
     Last Word. It cuts both ways: the cunning-man's slate and a Sparrow's tether are deaf in it,
     and a second jam in the same ward is weaker.
   - Tiers: T0 machines run old catechisms (fast to breach, slow to trace); T1 are hardened; T2 are
     sealed (signed firmware, secure element): only a stolen seal, an exact-version flaw from the
     catechism library, or a Joint-Tapper on the service port gets in. T3 (the Margrave) is air-gapped.
   - Seals: stolen with a Signal Coffin; good until the ward rotates them (Trace 75, or every 6 min).
   Host-side simulation; clients only see its effects. */
import * as THREE from 'three';
import { sfx } from '../core/audio.js';
import { phys, R, GROUPS, own, disown } from '../core/physics.js';
import { rng } from '../world/arena.js';

export const TIER = { diver: 0, swarmer: 0, scout: 0, artillery: 2, hk: 0, runner: 0, crawler: 0, walker: 1, sniper: 1, heavy: 2, infiltrator: 2, commander: 3 };
export const tierOf = (e) => (e.rollback && (TIER[e.type] ?? 1) <= 1 ? 0 : TIER[e.type] ?? 1);
export const catechism = (e) => { const t = tierOf(e); return t === 3 ? 'none (air-gap)' : `${[2, 4, 6][t]}.${(e.id * 7) % 9}.${(e.id * 3) % 5}`; };
const ROTATE_T = 360;
// The catechism library: every version you have breached or coffined, kept between sorties.
const LIB_KEY = 'skydrone.catechisms';
export const library = (() => { try { return new Set(JSON.parse(localStorage.getItem(LIB_KEY)) || []); } catch { return new Set(); } })();
export function learn(v) { if (library.has(v)) return false; library.add(v); try { localStorage.setItem(LIB_KEY, JSON.stringify([...library])); } catch { /* private mode */ } return true; }
const HOP = 60, HOP_T = 1.2;

export class Song {
  constructor(game, hud) {
    this.game = game; this.hud = hud;
    this.t = 0; this.trace = 0; this.floor = 0; this.waves = []; this.pend = []; this.jams = []; this.fx = [];
    this.harps = 2; this.jamUses = 0; this.stirred = false; this.taskT = 0;
    this.epoch = 1; this.seals = 0; this.rotateT = ROTATE_T;
    this.buildMast();
  }

  /* The ward's muster-mast: a lattice pole that brokers the Song. Gossip must reach it to count.
     Shoot it down and the ward goes deaf; stand at its foot with the slate and post false tasking. */
  buildMast() {
    const w = this.game.world; if (!w?.randomGroundPoint) return;
    const r = rng(((w.seed ?? 1) | 0) * 13 + 7);
    let pos = null;
    for (let i = 0; i < 40 && !pos; i++) { const p = w.randomGroundPoint(r); if (p && Math.hypot(p.x, p.z) < (w.bounds || 245) * 0.7) pos = p; }
    if (!pos) return;
    pos.y = w.groundAt(pos.x, pos.z);
    const g = new THREE.Group();
    const iron = new THREE.MeshStandardMaterial({ color: '#3a3532', metalness: 0.7, roughness: 0.5 });
    for (const [x, z] of [[-0.35, -0.35], [0.35, -0.35], [0, 0.4]]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 11, 5), iron); leg.position.set(x * (1 - 0), 5.5, z); g.add(leg);
    }
    for (let k = 1; k < 6; k++) { const bar = new THREE.Mesh(new THREE.BoxGeometry(1.6 - k * 0.15, 0.07, 0.07), iron); bar.position.y = k * 1.9; bar.rotation.y = k * 0.9; g.add(bar); }
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.2, 0.25, 10, 1, true), iron); dish.position.y = 10.4; dish.rotation.z = 0.5; g.add(dish);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), new THREE.MeshStandardMaterial({ color: '#ff3020', emissive: '#ff3020', emissiveIntensity: 2 }));
    lamp.position.y = 11.2; g.add(lamp);
    g.position.copy(pos); this.game.scene.add(g);
    const col = own(phys.world.createCollider(R.ColliderDesc.cuboid(0.45, 5.5, 0.45).setTranslation(pos.x, pos.y + 5.5, pos.z).setCollisionGroups(GROUPS.prop)), 'mast', this);
    this.m = { pos, g, lamp, col, hp: 260, down: false, tasked: false };
  }

  mast() {
    if (this.m && !this.m.down) return this.m.pos;
    const c = this.game.mission?.cores?.find((x) => x.hp > 0);
    return c?.pos || new THREE.Vector3();
  }

  hitMast(d) {
    const m = this.m; if (!m || m.down) return;
    m.hp -= d;
    this.game.combat?.sparks?.(m.pos.clone().setY(m.pos.y + 3 + Math.random() * 6), new THREE.Vector3(0, 1, 0), 4);
    if (m.hp > 0) return;
    m.down = true;
    disown(m.col); phys.world.removeCollider(m.col, true); m.col = null;
    m.g.rotation.z = 1.35; m.g.position.y += 0.3; m.lamp.material.emissiveIntensity = 0;
    sfx.explosion?.(this.game.camera?.position.distanceTo(m.pos) || 0);
    this.pend = []; this.waves = [];
    this.game.enemies?.alert(m.pos, m.pos, 80);
    this.game.alert?.raise?.(m.pos, 0.4);
    this.hud?.poster?.({ k: 'The muster-mast', t: 'Mast Felled', ascii: 'seraph', s: 'The ward is deaf. Trace can no longer reach the broker.', m: 'Gossip dies at the next hop', tone: 'win', ms: 2400 });
  }

  // Stand at its foot with the slate: post false tasking. Every machine within 180 m walks to a decoy.
  task(dt, h) {
    const m = this.m; if (!m || m.down || m.tasked) return -1;
    this.taskT += dt;
    if (Math.random() < dt * 12) sfx.key?.();
    if (this.taskT < 3) return this.taskT / 3;
    this.taskT = 0; m.tasked = true;
    const away = m.pos.clone().sub(h.pos).setY(0); if (away.lengthSq() < 0.01) away.set(1, 0, 0);
    const B = (this.game.world.bounds || 245) - 15;
    const decoy = m.pos.clone().addScaledVector(away.normalize(), 90);
    decoy.x = THREE.MathUtils.clamp(decoy.x, -B, B); decoy.z = THREE.MathUtils.clamp(decoy.z, -B, B);
    decoy.y = this.game.world.groundAt(decoy.x, decoy.z);
    let n = 0;
    for (const e of this.game.enemies?.list || []) {
      if (!e.alive || e.proxy || e.position.distanceTo(m.pos) > 180 || (e.visible && e.target)) continue;
      e.forget?.(); e.heard = decoy.clone(); e.heardT = 0; e.standT = 20; n++;
    }
    this.bump(20, m.pos);
    sfx.ok?.();
    this.hud?.toast(`False tasking posted: ${n} machines sent to muster ${Math.round(decoy.distanceTo(h.pos))} m away`, 2400);
    return 1;
  }

  markers(pos, slate) {
    const m = this.m;
    if (!m || m.down || this.game.diegetic) return [];
    const d = m.pos.distanceTo(pos);
    if (d > (slate ? 220 : 45)) return [];
    return [{ pos: m.pos.clone().setY(m.pos.y + 12), label: 'Ψ MAST', color: '#ff6a5a' }];
  }

  // Seconds a hop: a Shepherd ward relays twice as fast.
  // Song density dial: Close Ward ratifies fast, The Long Dark barely carries. Held = 1.
  get density() { return this.game.wardMode?.song || 1; }
  get hopT() { return (this.game.shepherd?.active ? HOP_T / 2 : HOP_T) / this.density; }

  // Cut Host cables (cables.js): the block around the cut is deaf to the Song for the rest of the ward.
  cutAt(p) { if (!p) return false; for (const c of this.cuts || []) if (Math.hypot(p.x - c.pos.x, p.z - c.pos.z) < c.r) return true; return false; }
  cut(pos, r) { (this.cuts ||= []).push({ pos: pos.clone(), r }); }
  jammed(p) { if (!p) return false; for (const j of this.jams) if (j.t > 0 && Math.hypot(p.x - j.pos.x, p.z - j.pos.z) < j.r) return true; return false; }

  // A machine raises the alarm: neighbours hear it a hop at a time.
  gossip(from, pos, radius) {
    const src = (from.position || from).clone();
    if (this.jammed(src) || this.cutAt(src)) return; // its Last Word stays with it (or the wire is cut)
    this.game.shepherd?.hear(pos, 'gossip');
    this.waves.push({ at: this.t + this.hopT, pos: pos.clone(), nodes: [src], seen: new Set([from]), origin: src, r: radius * 1.6 * (0.55 + 0.45 * this.density) });
  }

  // Trace news travels to the mast; it only counts when it gets there.
  raiseTrace(amount, pos) {
    if (!amount || (this.m && this.m.down)) return; // a felled mast hears nothing
    const m = this.mast(), hops = Math.max(1, Math.ceil(Math.hypot(pos.x - m.x, pos.z - m.z) / HOP));
    // Gossip needs machines to carry it: fewer machines alive, slower news.
    const alive = (this.game.enemies?.list || []).filter((e) => e.alive).length;
    const delay = hops * this.hopT * (alive < 6 ? 2 : 1) + (this.jammed(pos) || this.cutAt(pos) ? 12 : 0);
    this.pend.push({ at: this.t + delay, amount, pos: pos.clone() });
  }

  harp(h) {
    if (this.harps <= 0) { this.hud?.toast('Song-Harp spent: no witch-static left this ward', 1600); return false; }
    this.harps--;
    const weak = this.jamUses++ > 0;
    const j = { pos: h.pos.clone(), r: (weak ? 16 : 26) * (this.game.shepherd?.countered('static') ? 0.8 : 1), t: weak ? 7 : 12 };
    this.game.shepherd?.noteHex('static');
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

  // Seal rotation: the ward re-keys; every stolen seal goes void.
  rotate(why) {
    this.epoch++; this.rotateT = ROTATE_T;
    const lost = this.seals; this.seals = 0;
    if (lost) this.hud?.toast(`Seal rotation (${why}): the ward re-keyed · ${lost} stolen seal${lost > 1 ? 's' : ''} void`, 2600);
  }
  steal(n) { this.seals += n; }

  update(dt) {
    this.t += dt;
    if ((this.rotateT -= dt) <= 0) this.rotate('schedule');
    if (this.m && !this.m.down) this.m.lamp.material.emissiveIntensity = Math.sin(this.t * 2.5) > 0.3 ? 2.2 : 0.2;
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
          if (!e.alive || e.proxy || w.seen.has(e) || e.skewT > 0) continue; // Bell-Skew: its seals look stale, it drops the gossip
          const p = e.position;
          if (Math.hypot(p.x - w.origin.x, p.z - w.origin.z) > w.r || this.jammed(p)) continue;
          if (!w.nodes.some((n) => Math.hypot(p.x - n.x, p.z - n.z) < HOP)) continue;
          w.seen.add(e); next.push(p.clone());
          mgr.wake?.(e, w.pos); // the Song reaching a sleeper wakes it
          if (!e.target && !(e.standT > 0)) { e.heard = w.pos.clone(); e.heardT = 0; }
        }
        if (!next.length) this.waves.splice(i, 1); else { w.nodes = next; w.at = this.t + this.hopT; }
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
    if (before < 75 && this.trace >= 75) this.rotate('Trace 75');
    if (before < 50 && this.trace >= 50) {
      this.hud?.toast('The mast has heard of you. The ward stirs.', 2000);
      this.game.alert?.raise?.(pos, 0.3);
    }
    if (this.trace >= 100 && this.game.rites?.leaderlessT > 0) {
      // A forged courier writ: the Margrave thinks the muster is called elsewhere. No one calls the raid.
      this.hud?.toast('Trace 100, but no raid is called: the Margrave is chasing a forged writ', 2200);
      this.trace = 80;
    } else if (this.trace >= 100) {
      // Muster: the nearest machines are sent to where the trace came from.
      const mgr = this.game.enemies;
      const hunters = (mgr?.list || []).filter((e) => e.alive && !e.proxy && !e.target && !(e.hackedT > 0))
        .sort((a, b) => a.position.distanceTo(pos) - b.position.distanceTo(pos)).slice(0, 4);
      for (const e of hunters) { e.heard = pos.clone(); e.heardT = 0; e.aggroT = Math.max(e.aggroT || 0, 20); }
      this.hud?.poster?.({ k: 'The muster-mast', t: 'Hunters Sent', ascii: 'hound', s: `${hunters.length} machines walk to where you were heard.`, m: 'Ward Trace 100 · move', tone: 'lose', ms: 2400 });
      sfx.alarm?.();
      this.floor = Math.min(60, this.floor + 30); // the ward stays jumpy
      this.trace = 60;
    }
  }

  dispose() {
    for (const f of this.fx) this.game.scene.remove(f.ring); this.fx = [];
    if (this.m) { this.game.scene.remove(this.m.g); if (this.m.col) { disown(this.m.col); phys.world.removeCollider(this.m.col, true); } this.m = null; }
  }
}
