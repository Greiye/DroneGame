/* The crossbow: a silent tool, not a main weapon (BACKLOG X, lore fixes 11-12).
   Kills vermin, perched Hornets and damaged crawlers. It does not get through an Ironclad's chest
   plate or stop a Siegebreaker. Aimed close, it disables: a bolt in the sense-table blinds a machine,
   a bolt in a joint seal lames it. Special tips: hex-burst (a short local EMP), flare (marks the
   machine through walls), Mimic-Beacon (lands and sings fake telemetry that draws the Host).
   Bolts that miss stick where they land and can be picked up again. */
import * as THREE from 'three';
import { sfx } from '../core/audio.js';
import { EXPOSED_K, exposed } from '../enemies/weakpoints.js';

export const TIPS = {
  broad: { name: 'Broadhead', n: Infinity },
  hex: { name: 'Hex-burst', n: 2 },
  flare: { name: 'Flare', n: 3 },
  mimic: { name: 'Mimic-Beacon', n: 2 },
};
// How much a bolt does to each machine, before tip and placement.
export const ARMOUR = { walker: 0.15, heavy: 0.08, commander: 0.04, sniper: 0.5, infiltrator: 0.5, runner: 0.7, crawler: 0.35, hk: 2.5, swarmer: 3, diver: 2, scout: 2.5, artillery: 0.1 };

/* What a bolt does to a machine: the damage multiplier, and whether it blinds (sense-table) or lames
   (joint seal). Pure, so the replays use the same rule as Crossbow.onEnemy.
   hpFrac: machine HP / max; speed: its speed (m/s); dist: metres from the shooter; flyer: T.kind === 'flyer';
   bare: the bolt lands on a bare power core or where a plate was pried off (weakpoints.js exposed). */
export function boltEffect(type, { hpFrac = 1, speed = 0, headshot = false, dist = 0, flyer = false, bare = false } = {}) {
  let k = ARMOUR[type] ?? 0.4, blind = false, lame = false;
  if (type === 'crawler' && hpFrac < 0.5) k = 1.4; // exposed internals
  if (bare) k = Math.max(k, EXPOSED_K[type] ?? k);
  if ((type === 'hk' || type === 'swarmer') && speed < 1.5) k *= 1.5; // perched
  if (headshot && dist < 35) { blind = true; k = Math.max(k, 0.3); }
  else if (dist < 25 && !flyer) lame = true;
  return { k, blind, lame };
}

export class Crossbow {
  constructor(game, hud) {
    this.game = game; this.hud = hud;
    this.tip = 'broad'; this.left = Object.fromEntries(Object.entries(TIPS).map(([k, v]) => [k, v.n]));
    this.stuck = []; this.beacons = []; this.t = 0;
    this.boltGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.42, 5); this.boltGeo.rotateX(Math.PI / 2);
    this.boltMat = new THREE.MeshStandardMaterial({ color: '#5a4530', roughness: 0.8 });
  }

  label() { const n = this.left[this.tip]; return `${TIPS[this.tip].name}${Number.isFinite(n) ? ` ×${n}` : ''}`; }

  cycle() {
    const keys = Object.keys(TIPS);
    for (let i = 1; i <= keys.length; i++) { const k = keys[(keys.indexOf(this.tip) + i) % keys.length]; if (this.left[k] > 0) { this.tip = k; break; } }
    sfx.rack?.();
    this.hud?.toast(`Bolt: ${this.label()}`, 900);
  }

  // Called by combat.hitscan for an enemy hit: returns the damage multiplier and applies effects.
  onEnemy(e, hit, headshot, from) {
    const d = hit.point.distanceTo(from);
    const zone = this.game.enemies?.weakZone?.(e, hit.point);
    const bare = !!zone && exposed(e.type, zone, e.plates);
    const { k, blind, lame } = boltEffect(e.type, { hpFrac: e.hp / e.maxHp, speed: e.vel?.length?.() || 0, headshot, dist: d, flyer: e.T.kind === 'flyer', bare });
    if (blind) { e.blindT = 8; this.hud?.toast(`${e.T.name}: sense-table pierced · blind`, 1100); }
    else if (lame) { e.lameT = 8; this.hud?.toast(`${e.T.name}: joint seal cut · lamed`, 1100); }
    const tip = this.firedTip;
    if (tip === 'flare') e.beaconT = Math.max(e.beaconT || 0, 40);
    return k;
  }

  // After the shot: place what the bolt left behind.
  landed(res, origin, dir) {
    const tip = this.firedTip, g = this.game;
    const hit = res?.hit, p = hit ? hit.point.clone() : origin.clone().addScaledVector(dir, 60);
    if (tip === 'hex') { g.enemies?.emp?.(p, 4, 4, g.selfId); g.combat?.sparks?.(p, new THREE.Vector3(0, 1, 0), 14); sfx.short?.(); }
    if (tip === 'mimic') {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 4), new THREE.MeshStandardMaterial({ color: '#7dff9a', emissive: '#7dff9a', emissiveIntensity: 1.5 }));
      m.position.copy(p); g.scene.add(m);
      this.beacons.push({ pos: p, m, t: 25, ping: 0 });
      this.hud?.toast('Mimic-Beacon singing: false telemetry for 25 s', 1200);
    }
    const owner = hit?.owner?.type;
    if (!hit || owner === 'enemy' || tip !== 'broad') return; // bolts in machines are lost; special tips spend themselves
    const b = new THREE.Mesh(this.boltGeo, this.boltMat);
    b.position.copy(p).addScaledVector(dir, -0.12);
    b.lookAt(p.clone().add(dir));
    g.scene.add(b);
    this.stuck.push({ pos: p, m: b });
    if (this.stuck.length > 24) { const o = this.stuck.shift(); g.scene.remove(o.m); }
  }

  fire() {
    this.firedTip = this.tip;
    if (Number.isFinite(this.left[this.tip])) { this.left[this.tip]--; if (this.left[this.tip] <= 0) this.tip = 'broad'; }
    sfx.twang?.();
  }

  update(dt) {
    this.t += dt;
    const g = this.game, h = g.human;
    // Walk over a spent bolt to pick it up.
    if (h?.alive && h.ammo?.crossbow) for (let i = this.stuck.length - 1; i >= 0; i--) {
      const s = this.stuck[i];
      if (Math.hypot(s.pos.x - h.pos.x, s.pos.z - h.pos.z) < 1.4 && Math.abs(s.pos.y - h.pos.y) < 2.2) {
        g.scene.remove(s.m); this.stuck.splice(i, 1); h.ammo.crossbow.reserve++; sfx.pickup?.();
      }
    }
    // Mimic-Beacons: every few seconds they sing, and idle machines within 60 m walk over to look.
    const host = !g.net || g.net.isHost;
    for (let i = this.beacons.length - 1; i >= 0; i--) {
      const b = this.beacons[i];
      b.t -= dt;
      b.m.material.emissiveIntensity = Math.sin(this.t * 8) > 0 ? 2 : 0.2;
      if (host && (b.ping -= dt) <= 0) {
        b.ping = 2.5;
        for (const e of g.enemies?.list || []) if (e.alive && !e.proxy && !(e.visible && e.target) && e.position.distanceTo(b.pos) < 60) { e.heard = b.pos.clone(); e.heardT = 0; }
      }
      if (b.t <= 0) { g.scene.remove(b.m); this.beacons.splice(i, 1); }
    }
  }

  dispose() { for (const s of [...this.stuck, ...this.beacons]) this.game.scene.remove(s.m); this.stuck = []; this.beacons = []; }
}
