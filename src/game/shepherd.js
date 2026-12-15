/* The Shepherd (SHEPHERD.md, first cut): a ward planner living in a forge at the foot of the muster-mast
   (or in the mission's first Demon Forge). It guides; it does not command.
   - Guider tier per ward, seeded: G0 (stale writ: Drill and Last Word), G1 (the Choir), G2 (a Shepherd),
     G3 (a Shepherd and the Iron Margrave). Only G2/G3 run this planner.
   - It sees verses, not eyes: beliefs come from gossip and reach it a hop at a time. A Forged Verse is a
     belief like any other, so lies steer its writs.
   - Every PLAN_T it scores its beliefs and proposes writs: send the nearest idle machines to search the
     strongest contact, and close the patrol gap it has watched longest. States follow the ward's Trace.
   - Blind while the mast is down or under Witch-static; Quenched when its forge is destroyed (the ward
     drops to G1 and forgets what it learned). Forked for a while after a Sundering; Starved by a
     Forge-Queue Lie.
   - Adaptation: per-Hex counters, capped, shown as toasts and on the marker. Three Forged Verses and it
     wants a second report before it believes a lone contact (never immune: half of them still land).
   Host-side simulation; clients only see machines move. */
import { isUnbound } from './counterhex.js';
import * as THREE from 'three';
import { sfx } from '../core/audio.js';
import { phys, R, GROUPS, own, disown } from '../core/physics.js';
import { rng } from '../world/arena.js';

const PLAN_T = 5;
const STATES = ['Tending', 'Suspicion', 'Alert', 'Rotation', 'Response'];
const COUNTERS = {
  verse: { n: 3, line: 'forged contacts now need a second report' },
  static: { n: 2, line: 'witch-static: the flock pre-positions for the Drill (jams 20% smaller)' },
  dazzle: { n: 3, line: 'sensor weighting shifts to Ember and hearing (dazzle halved)' },
  claim: { n: 3, line: 'claims must sing heartbeats (False Claim shortened)' },
};
const SECT = 4; // the ward cut into SECT x SECT patrol sectors

export class Shepherd {
  constructor(game, hud) {
    this.game = game; this.hud = hud;
    const w = game.world, r = rng(((w?.seed ?? 1) | 0) * 29 + 11);
    this.roll = r(); this.t = 0; this.planT = 2; this.ready = false;
    this.tier = 1; this.state = 'Tending'; this.beliefs = []; this.inbox = [];
    this.uses = {}; this.learned = new Set(); this.forkT = 0; this.starveT = 0; this.writs = 0;
    this.seen = new Float32Array(SECT * SECT).fill(0);
  }

  // Once the ward's machines, mission and mast exist.
  init() {
    this.ready = true;
    const g = this.game, mgr = g.enemies;
    if (mgr?.staleWrit) this.tier = 0;
    else if (this.roll < 0.35) this.tier = (mgr?.list || []).some((e) => e.type === 'commander') ? 3 : 2;
    else this.tier = 1;
    // Memory across visits (stored in its forge flash, kept per ward seed): what it learned, or that it died.
    const mem = this.memory();
    if (this.tier >= 2 && mem?.quenched) { this.tier = 1; this.remembered = 'quenched'; }
    if (this.tier >= 2) this.buildForge();
    if (this.tier >= 2 && mem?.learned?.length) { for (const k of mem.learned) if (COUNTERS[k]) this.learned.add(k); this.remembered = 'learned'; }
    this.failover = this.tier >= 2 && ((this.roll * 3571) % 1) < 0.4;
    const mlore = this.remembered === 'quenched' ? 'Its forge is still cold from your last visit.' : this.remembered === 'learned' ? `It remembers you: ${this.learned.size} counter${this.learned.size > 1 ? 's' : ''} kept from your last visit.` : '';
    const flore = this.tier >= 2 ? (this.failover ? 'A secondary mast stands ready: quench the forge and it fails over in two minutes, slower and unlearning.' : 'No failover: quench it and it stays dead.') : '';
    const g2 = this.tier >= 2 ? (this.drowned ? 'A Shepherd plans this ward from a forge in a drowned hall, its vents under the canal water' : 'A Shepherd plans this ward from a forge by the mast') + ': lie to it, blind it, or quench it.' : '';
    g.wardLore = [g.wardLore, `Guider ${this.label}.`, g2, flore, mlore].filter(Boolean).join(' ');
  }
  memKey() { return `skydrone.shep.${(this.game.world?.seed ?? 0) | 0}`; }
  memory() { try { return JSON.parse(localStorage.getItem(this.memKey()) || 'null'); } catch { return null; } }
  remember(o) { try { localStorage.setItem(this.memKey(), JSON.stringify({ ...(this.memory() || {}), ...o })); } catch { /* private mode */ } }
  get active() { return this.tier >= 2 && this.forge && !this.forge.dead; }
  get label() { return this.half ? 'G1.5 · a failed-over Shepherd' : ['G0 · Drill and Last Word', 'G1 · the Choir', 'G2 · a Shepherd', 'G3 · Shepherd and Margrave'][this.tier]; }

  buildForge(site) {
    const g = this.game, core = site ? null : g.mission?.cores?.find((c) => c.hp > 0);
    if (core) { this.forge = { core, pos: core.pos, dead: false }; return; }
    const m = site ? { pos: site } : g.song?.m; if (!m) { this.tier = 1; return; }
    // A squat forge shed beside the mast: warm vents, a humming door.
    const w = g.world; this.drowned = false;
    let a = (this.roll * 97) % (Math.PI * 2);
    let x = m.pos.x + Math.cos(a) * 4.5, z = m.pos.z + Math.sin(a) * 4.5, y = w.groundAt(x, z);
    // Some wards keep their forge in a drowned hall: the ground floor of a flooded building, vents under the
    // canal water. It runs cold and quiet there (pulling its core is muffled), and the wading is slow.
    const room = site ? null : (w.floodRooms || [])[Math.floor(((this.roll * 7919) % 1) * 4)];
    if (room && ((this.roll * 131) % 1) < 0.6) {
      const p = room.b.toWorld(-room.hx * 0.35, room.hz * 0.3, 0);
      x = p.x; z = p.z; y = room.b.y0; a = -room.b.yaw; this.drowned = true;
    }
    const pos = new THREE.Vector3(x, y, z);
    const grp = new THREE.Group(); grp.position.copy(pos); grp.rotation.y = -a;
    const iron = new THREE.MeshStandardMaterial({ color: '#2d2926', metalness: 0.6, roughness: 0.6 });
    const shed = new THREE.Mesh(new THREE.BoxGeometry(3, 2.4, 2.6), iron); shed.position.y = 1.2; grp.add(shed);
    const vent = new THREE.MeshStandardMaterial({ color: '#ff5a1a', emissive: '#ff5a1a', emissiveIntensity: 1.4 });
    for (let k = 0; k < 3; k++) { const v = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 1.8), vent); v.position.set(1.52, 0.6 + k * 0.35, 0); grp.add(v); }
    const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 1.6, 8), iron); stack.position.set(-0.8, 3, 0.6); grp.add(stack);
    grp.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    g.scene.add(grp);
    const col = own(phys.world.createCollider(R.ColliderDesc.cuboid(1.5, 1.2, 1.3).setTranslation(x, y + 1.2, z).setRotation(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -a, 0))).setCollisionGroups(GROUPS.prop)), 'shepherd', this);
    this.forge = { pos, grp, vent, col, hp: 420, max: 420, dead: false, drowned: !!this.drowned };
  }

  hit(d) {
    const f = this.forge; if (!f || f.dead || f.core) return;
    f.hp -= d;
    this.game.combat?.sparks?.(f.pos.clone().setY(f.pos.y + 1 + Math.random() * 1.5), new THREE.Vector3(0, 1, 0), 4);
    if (f.hp <= 0) this.quench();
  }

  quench(quiet = false) {
    const f = this.forge; if (!f || f.dead) return;
    f.dead = true;
    if (f.col) { disown(f.col); phys.world.removeCollider(f.col, true); f.col = null; }
    if (f.vent) { f.vent.emissiveIntensity = 0; f.grp.rotation.z = 0.12; }
    if (!f.core && !quiet) { sfx.explosion?.(this.game.camera?.position.distanceTo(f.pos) || 0); this.game.combat?.explode?.(f.pos.clone().setY(f.pos.y + 1), 4, 0, null, true); }
    this.tier = 1; this.state = 'Quenched'; this.beliefs = []; this.inbox = []; this.uses = {}; this.learned.clear();
    const fail = !quiet && this.failover && !this.half;
    if (fail) this.failT = 120;
    else this.remember({ quenched: true, learned: [] });
    this.half = false;
    if (!quiet) this.hud?.poster?.({ k: 'The Shepherd', t: 'Quenched', ascii: 'seraph', s: 'The ward forgets how to think ahead. The Choir is all that is left.', m: fail ? 'Guider G2 → G1 · a secondary mast will take over in two minutes' : 'Guider G2 → G1 · what it learned of you is gone', tone: 'win', ms: 2600 });
  }

  // Failover: the secondary mast takes the ward back at reduced capability (planning tick halved, no adaptation).
  failOver() {
    const g = this.game, w = g.world, f0 = this.forge.pos, B = (w.bounds || 245) - 20;
    let site = null;
    for (let i = 0; i < 40 && !site; i++) {
      const q = w.randomGroundPoint?.();
      if (!q || Math.hypot(q.x - f0.x, q.z - f0.z) < 120 || Math.abs(q.x) > B || Math.abs(q.z) > B) continue;
      site = new THREE.Vector3(q.x, w.groundAt(q.x, q.z), q.z);
    }
    if (!site) return;
    this.oldForge = this.forge;
    this.buildForge(site);
    this.tier = 2; this.half = true; this.state = 'Tending'; this.planT = 4;
    this.hud?.poster?.({ k: 'The Shepherd', t: 'Failover', ascii: 'seraph', s: 'A secondary mast wakes. The ward thinks again, slower, and has forgotten you.', m: 'Guider G1 → G1.5 · its new forge is far from the old one', tone: 'lose', ms: 2600 });
  }

  // A rumour on the Song. It reaches the forge a hop at a time.
  hear(pos, kind = 'gossip') {
    if (!this.active) return;
    const s = this.game.song, f = this.forge.pos;
    const hops = Math.max(1, Math.ceil(Math.hypot(pos.x - f.x, pos.z - f.z) / 60));
    this.inbox.push({ at: this.t + hops * (s?.hopT ?? 1.2), pos: pos.clone(), kind });
  }

  // Every Hex it can read in the Briars logs. Counters are capped and visible.
  noteHex(id) {
    if (!this.active) return;
    if (this.half) { const k0 = id.split(':')[0]; if (k0 === 'sunder') this.forkT = 80; if (k0 === 'forgeq') this.starveT = 30; return; } // no adaptation after failover
    const k = id.split(':')[0];
    if (k === 'sunder') this.forkT = 80;
    if (k === 'forgeq') this.starveT = 30;
    const c = COUNTERS[k]; if (!c) return;
    this.uses[k] = (this.uses[k] || 0) + (this.game.upg?.has('blackbox') ? 1.34 : 1); // a Black Box's habits leak
    // It shows its hand a little before it adapts: one use short, the wire says it is listening.
    const name = { verse: 'Forged Verses', static: 'Witch-Static', dazzle: 'Dazzles', claim: 'False Claims' }[k];
    const need = c.n - (isUnbound() ? 1 : 0); // an Unbound signal is learned faster
    if (!this.learned.has(k) && this.uses[k] >= need - 1 && this.uses[k] < need && !this.warned?.[k]) {
      (this.warned ||= {})[k] = true;
      this.game.telemetry?.push(`SHEP NOTING ${name.toUpperCase()} ${this.uses[k].toFixed(0)}/${need} · ONE MORE AND IT ADAPTS`, 'warn');
      this.hud?.toast(`# shepherd: it has noticed your ${name}`, 1800); sfx.shepNote();
    }
    if (this.uses[k] >= need && !this.learned.has(k)) {
      this.game.telemetry?.push(`SHEP LEARNED ${name.toUpperCase()} · ${c.line.toUpperCase()}`, 'warn'); sfx.shepLearn();
      this.learned.add(k);
      this.remember({ learned: [...this.learned] });
      this.hud?.toast(`# shepherd: ${c.line}`, 2600);
      sfx.alarm?.();
    }
  }
  countered(k) { return this.active && this.learned.has(k); }

  blind() {
    const s = this.game.song;
    return !s?.m || s.m.down || s.jammed(s.m.pos) || s.jammed(this.forge.pos);
  }

  update(dt) {
    this.t += dt;
    if (!this.ready) { if (this.t > 1) this.init(); return; }
    if (this.forge?.core && !this.forge.dead && this.forge.core.hp <= 0) this.quench();
    if (this.failT > 0 && (this.failT -= dt) <= 0) this.failOver();
    if (!this.active) return;
    if (this.forge.vent) this.forge.vent.emissiveIntensity = 1 + 0.6 * Math.sin(this.t * (this.state === 'Tending' ? 1.5 : 5));
    this.forkT = Math.max(0, this.forkT - dt); this.starveT = Math.max(0, this.starveT - dt);
    if (this.game.net && !this.game.net.isHost) return;
    const mgr = this.game.enemies; if (!mgr) return;
    // Watch which sectors the flock has walked lately.
    const B = this.game.world.bounds || 245;
    for (const e of mgr.list) {
      if (!e.alive || e.proxy) continue;
      const i = this.sector(e.position, B); if (i >= 0) this.seen[i] = this.t;
    }
    if (this.blind()) { this.state = 'Blind'; return; }
    // Gossip arriving at the forge.
    for (let i = this.inbox.length - 1; i >= 0; i--) {
      const m = this.inbox[i]; if (m.at > this.t) continue;
      this.inbox.splice(i, 1);
      this.beliefs.push({ pos: m.pos, t: this.t, kind: m.kind });
    }
    this.beliefs = this.beliefs.filter((b) => this.t - b.t < 40);
    const tr = this.game.song?.trace || 0;
    this.state = STATES[tr >= 100 ? 4 : tr >= 75 ? 3 : tr >= 50 ? 2 : tr >= 25 ? 1 : 0];
    if (this.starveT > 0) this.state = 'Starved';
    else if (this.forkT > 0) this.state = this.forkT > 60 ? 'Forked' : 'Merging';
    const tick = PLAN_T * (this.starveT > 0 ? 2.5 : 1) * (this.forkT > 0 ? 2 : 1) * (this.half ? 2 : 1);
    if ((this.planT -= dt) > 0) return;
    this.planT = tick;
    this.plan(mgr, B);
  }

  sector(p, B) {
    const i = Math.floor(((p.x + B) / (2 * B)) * SECT), j = Math.floor(((p.z + B) / (2 * B)) * SECT);
    return i < 0 || j < 0 || i >= SECT || j >= SECT ? -1 : i * SECT + j;
  }

  idle(mgr) { return mgr.list.filter((e) => e.alive && !e.proxy && !e.target && !(e.hackedT > 0) && !(e.standT > 0) && !(e.stunT > 0)); }

  plan(mgr, B) {
    const idle = this.idle(mgr);
    if (!idle.length) return;
    // 1. Search the strongest contact it believes in. A lone forged contact needs corroboration once it
    //    has learned forged verses (half still get through: never immune).
    let best = null, bestW = 0;
    for (const b of this.beliefs) {
      let w = 1 - (this.t - b.t) / 40;
      const support = this.beliefs.filter((o) => o !== b && o.pos.distanceTo(b.pos) < 25).length;
      w *= 1 + support * 0.5;
      if (b.kind === 'forged' && !support && this.countered('verse') && ((Math.sin(b.pos.x * 12.9898 + b.pos.z * 78.233) * 43758.5453) % 1 + 1) % 1 < 0.5) continue;
      if (w > bestW) { bestW = w; best = b; }
    }
    const used = new Set();
    if (best) {
      const k = this.state === 'Tending' || this.state === 'Suspicion' ? 2 : 4;
      const sq = idle.slice().sort((a, b) => a.position.distanceTo(best.pos) - b.position.distanceTo(best.pos)).slice(0, k);
      for (const e of sq) { e.heard = best.pos.clone(); e.heardT = 0; used.add(e); }
      this.writs++;
      this.beliefs = this.beliefs.filter((b) => b.pos.distanceTo(best.pos) > 25); // sector tasked
    }
    // 2. Close the patrol gap it has watched longest.
    let gap = -1, oldest = Infinity;
    for (let i = 0; i < this.seen.length; i++) if (this.seen[i] < oldest) { oldest = this.seen[i]; gap = i; }
    if (gap >= 0 && this.t - oldest > 20) {
      const cx = -B + ((Math.floor(gap / SECT) + 0.5) / SECT) * 2 * B, cz = -B + (((gap % SECT) + 0.5) / SECT) * 2 * B;
      const w = this.game.world, p = new THREE.Vector3(cx, w.groundAt(cx, cz), cz);
      if (!w.deepAt?.(cx, cz)) {
        const e = idle.filter((o) => !used.has(o) && o.T.kind !== 'flyer').sort((a, b) => a.position.distanceTo(p) - b.position.distanceTo(p))[0];
        if (e) { e.wp = p; e.idle = 0; this.seen[gap] = this.t; this.writs++; this.gapP = p; this.gapT = this.t; }
      }
    }
  }

  markers(pos, slate) {
    const f = this.forge;
    if (!f || f.dead || f.core || this.tier < 2 || this.game.diegetic) return [];
    if (f.pos.distanceTo(pos) > (slate ? 220 : 40)) return [];
    const learned = [...this.learned].length;
    const out = [{ pos: f.pos.clone().setY(f.pos.y + 3.2), label: `Ϟ SHEPHERD${this.half ? ' (FAILOVER)' : ''} · ${this.state.toUpperCase()}${learned ? ` · ${learned} COUNTER${learned > 1 ? 'S' : ''}` : ''}`, color: '#ff9a4a' }];
    // The Listening Map: with the slate up and its forge in earshot you hear what it believes and where it
    // is closing a patrol gap.
    if (slate) for (const m of this.listening(pos)) if (m.ch !== 'Ϟ') out.push({ pos: m.pos.clone().setY(m.pos.y + 1.5), label: m.label, color: '#ffbf6a' });
    return out;
  }
  // What the slate hears of its thinking while the forge is within 160 m (drawn on the slate radar too).
  listening(pos) {
    const f = this.forge;
    if (!this.active || !f || f.pos.distanceTo(pos) > 160) return [];
    const out = [{ pos: f.pos, ch: 'Ϟ', label: 'SHEPHERD' }];
    for (const b of this.beliefs.slice(-4)) out.push({ pos: b.pos, ch: 'o', label: `◌ IT BELIEVES${b.kind === 'forged' ? ' (your verse)' : ''}` });
    if (this.gapP && this.t - this.gapT < 30) out.push({ pos: this.gapP, ch: '□', label: '▢ CLOSING GAP' });
    return out;
  }

  dispose() {
    const f = this.forge;
    if (this.oldForge?.grp) this.game.scene.remove(this.oldForge.grp);
    if (f?.grp) this.game.scene.remove(f.grp);
    if (f?.col) { disown(f.col); phys.world.removeCollider(f.col, true); }
    this.forge = null;
  }
}
