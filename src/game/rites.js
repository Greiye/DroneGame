/* Phase 3 (HACKING.md §14 / SHEPHERD.md §9, first cut): the deep work a lance does by hand.
   - Hard link (the Iron Margrave): it has no Song radio. Get behind it (or catch it stunned) with the Hand
     Case (Joint-Tapper or Skeleton Key) and hold the service port: a forged courier writ sends the ward to
     a false muster, the Margrave stands, and for two minutes no one calls the raid (Trace 100 musters no
     hunters). If it turns to you mid-link, the link breaks.
   - The Shepherd's core: stand at its forge with the slate and pull the core (6 s; it hears you working
     unless it is Blind). The Shepherd dies quietly; you keep its seals and its map of the ward.
   - Wolf-Mast: a Honey-Mast with that core in it. Not a louder signal but a rival planner: T0-T1 machines in
     50 m take its writs and turn on their own host (45 s). The core burns out.
   - Hollowing (the forbidden ride): ride a T0-T1 machine's senses and motors through the Joint-Tapper
     (direct link, 12 m). It fights its own for 25 s and you see what it sees. The ward learns your signal
     (Trace +30, it stays jumpy), you come back wrong for a while, and if the machine dies under you the ride
     snaps back into you.
   Host-side effects go through applyHack; the prompts run on the local operator. */
import * as THREE from 'three';
import { sfx } from '../core/audio.js';

const LINK_T = 4, CORE_T = 6;

export class Rites {
  constructor(game, hud) { this.game = game; this.hud = hud; this.linkT = 0; this.coreT = 0; this.leaderlessT = 0; this.afterT = 0; }

  // ---------- the Margrave hard link ----------
  margrave(h) {
    if (!h || !(h.cunning?.has('tapper') || h.cunning?.has('key'))) return null;
    for (const e of this.game.enemies?.list || []) {
      if (!e.alive || e.proxy || e.type !== 'commander' || e.linked) continue;
      if (e.position.distanceTo(h.pos) > 2.4) continue;
      const to = h.pos.clone().sub(e.position).setY(0).normalize();
      const behind = e.forward ? e.forward.clone().setY(0).normalize().dot(to) < -0.2 : true;
      if (e.stunT > 0 || behind) return e;
    }
    return null;
  }
  hardLink(dt, h, e) {
    this.linkT += dt;
    if (Math.random() < dt * 10) sfx.key?.();
    if (this.linkT < LINK_T) return this.linkT / LINK_T;
    this.linkT = 0; e.linked = true;
    this.game.applyHack(e, `hardlink:${h.pos.x.toFixed(1)}:${h.pos.z.toFixed(1)}`);
    sfx.ok?.();
    this.hud?.poster?.({ k: 'The Iron Margrave', t: 'Hard Link', ascii: 'seraph', s: 'A forged courier writ: the ward walks to a false muster.', m: 'No raid will be called for two minutes', tone: 'win', ms: 2600 });
    return 1;
  }
  // Host side: called from applyHack.
  courier(e, from) {
    const mgr = this.game.enemies, w = this.game.world, B = (w.bounds || 245) - 15;
    const away = e.position.clone().sub(from).setY(0); if (away.lengthSq() < 0.01) away.set(1, 0, 0);
    const decoy = e.position.clone().addScaledVector(away.normalize(), 100);
    decoy.x = THREE.MathUtils.clamp(decoy.x, -B, B); decoy.z = THREE.MathUtils.clamp(decoy.z, -B, B); decoy.y = w.groundAt(decoy.x, decoy.z);
    let n = 0;
    for (const o of mgr.list) {
      if (!o.alive || o.proxy || o === e || o.position.distanceTo(e.position) > 120 || (o.visible && o.target)) continue;
      o.forget?.(); o.heard = decoy.clone(); o.heardT = 0; o.standT = 20; n++;
    }
    e.forget?.(); e.standT = 30;
    this.leaderlessT = 120;
    this.game.song?.raiseTrace(25, e.position);
    return n;
  }

  // ---------- the Shepherd's core ----------
  forge(h) {
    const sh = this.game.shepherd, f = sh?.forge;
    if (!h || h.weapon !== 'hack' || !sh?.active || !f || f.core || f.dead) return null;
    return f.pos.distanceTo(h.pos) < 3.5 ? sh : null;
  }
  pullCore(dt, h, sh) {
    this.coreT += dt;
    if (Math.random() < dt * 8) sfx.key?.();
    if (!sh.blind()) this.game.song?.raiseTrace((sh.forge.drowned ? 1.5 : 4) * dt, sh.forge.pos); // it hears the work (water muffles a drowned forge)
    if (this.coreT < CORE_T) return this.coreT / CORE_T;
    this.coreT = 0;
    sh.quench(true);
    h.shepherdCore = true;
    this.game.song?.steal(2);
    for (const e of this.game.enemies?.list || []) if (e.alive) e.spottedT = Math.max(e.spottedT || 0, 30); // its map of the ward
    sfx.ok?.();
    this.hud?.poster?.({ k: 'The Shepherd', t: 'Core Taken', ascii: 'seraph', s: 'Its seals and its map come with you. The ward falls to the Choir.', m: 'A Honey-Mast with this core becomes a Wolf-Mast', tone: 'win', ms: 2800 });
    return 1;
  }

  // ---------- Wolf-Mast (host side, from applyHack 'honey' when the core is carried) ----------
  wolf(e) {
    let n = 0;
    for (const o of this.game.enemies.near(e, 50)) {
      const t = o.rollback ? 0 : ({ commander: 3, heavy: 2, infiltrator: 2 }[o.type] ?? 1);
      if (t >= 2) continue; // seal-checked: they refuse a planner without the ward's seal
      o.hackedT = Math.max(o.hackedT || 0, 45); o.target = null; o.targetKey = null; o.releaseCover?.(); n++;
    }
    return n;
  }

  // ---------- Hollowing (host side, from applyHack 'hollow') ----------
  hollow(e) {
    e.hollowT = 25; this.ridden = e; this.snapped = false; e.hackedT = Math.max(e.hackedT || 0, 25); e.target = null; e.targetKey = null; e.releaseCover?.();
    const s = this.game.song;
    s?.raiseTrace(30, e.position);
    if (s) s.floor = Math.min(70, s.floor + 15); // the ward knows that signal now
    this.game.shepherd?.noteHex('hollow');
  }

  update(dt) {
    this.leaderlessT = Math.max(0, this.leaderlessT - dt);
    const g = this.game, h = g.human;
    if (this.afterT > 0) {
      this.afterT -= dt;
      if (this.afterT <= 0) this.hud?.toast('The Song goes quiet in your head again', 1800);
    }
    // A machine dying under the rider: the ride snaps back. Either way you come back wrong.
    const e = this.ridden;
    if (e) {
      e.hollowT -= dt;
      if (!e.alive && !this.snapped) {
        this.snapped = true; e.hollowT = 0;
        if (g.hackCam?.e === e) g.hackCam = null;
        h?.damage?.(15, 'the ride snapped back');
        if (h) h.flash = 1;
        this.hud?.toast('It died with you inside it. The ride snaps back.', 2200);
      }
      if (e.hollowT <= 0) { this.ridden = null; this.afterT = 30; this.hud?.toast('You come back wrong: the Song hums in the silence', 2400); }
    }
  }
}
