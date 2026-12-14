/* Field kit: throwables and placeables carried beside the grenades (BACKLOG: Gadgets).
   Smoke pot: a cloud that machines cannot see through. Rattler: a clockwork noisemaker that draws
   idle machines to it. Snap-jaw: a leg trap that stuns, lames and shears a walker's legs.
   Pavise: a standing shield of scrap plate; blocks sight and fire until shot apart.
   Mimic-Beacon: a stolen link-whistle that sings an operator's carrier for half a minute; machines
   hunting you without sight go to it instead, and a link trace resolves to it.
   Signal Coffin: an RF-shielded case; shut a stunned or halted hardened machine (or its fresh wreck)
   in it to steal its ward seals before the core can scream (Seal-Theft) and file its catechism.
   Fibre spool: set at a vault's duct, it pays a glass tail inside so a Sparrow keeps its link there.
   Grapnel: aimed up or level it reels you to the hook and over the ledge (the hook comes back);
   aimed well below you it strings a zipline you ride at once and anyone can ride for two minutes.
   K tap uses the selected item, K hold cycles; hold U to make one from scrap anywhere.
   Every peer runs every gadget; gameplay effects that touch machines run on the host. */
import * as THREE from 'three';
import { R, phys, GROUPS, own, removeBody, raycast } from '../core/physics.js';
import { sfx } from '../core/audio.js';
import { tierOf, catechism, learn } from './song.js';

export const KIT = {
  smoke: { name: 'Smoke pot', icon: '☁', cost: 1, start: 2 },
  rattler: { name: 'Rattler', icon: '♪', cost: 1, start: 1 },
  snapjaw: { name: 'Snap-jaw', icon: '⋀', cost: 2, start: 1 },
  pavise: { name: 'Pavise', icon: '▮', cost: 3, start: 1 },
  grapnel: { name: 'Grapnel', icon: '⚓', cost: 2, start: 2 },
  mimic: { name: 'Mimic-Beacon', icon: '⌁', cost: 2, start: 1 },
  fibre: { name: 'Fibre spool', icon: '∿', cost: 1, start: 1 },
  coffin: { name: 'Signal Coffin', icon: '⚰', cost: 3, start: 1 },
};
export const KIT_MAX = 3;
const HOOK_RANGE = 34, ZIP_LIFE = 120;
const SMOKE_R = 5.5, SMOKE_LIFE = 18, RATTLE_LIFE = 14, RATTLE_R = 45, MIMIC_LIFE = 30, MIMIC_R = 70, CRAFT_T = 1.6, HOLD_CYCLE = 0.35;
const tmp = new THREE.Vector3();

function smokeTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 2, 32, 32, 31);
  g.addColorStop(0, 'rgba(178,172,160,0.95)'); g.addColorStop(0.55, 'rgba(156,150,140,0.6)'); g.addColorStop(1, 'rgba(140,134,126,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const segDist2 = (a, b, p) => {
  const ab = tmp.copy(b).sub(a), l2 = ab.lengthSq() || 1e-6;
  const k = THREE.MathUtils.clamp((p.x - a.x) * ab.x / l2 + (p.y - a.y) * ab.y / l2 + (p.z - a.z) * ab.z / l2, 0, 1);
  const x = a.x + ab.x * k - p.x, y = a.y + ab.y * k - p.y, z = a.z + ab.z * k - p.z;
  return x * x + y * y + z * z;
};

export class Gadgets {
  constructor(game, hud) {
    this.game = game; this.hud = hud;
    this.list = []; this.n = 0;
    this.sel = 'smoke'; this.holdT = 0; this.craftT = 0;
    this.tex = smokeTexture();
    this.mats = {
      pot: new THREE.MeshStandardMaterial({ color: '#4a4136', roughness: 0.9 }),
      brass: new THREE.MeshStandardMaterial({ color: '#8a6a32', roughness: 0.5, metalness: 0.6 }),
      iron: new THREE.MeshStandardMaterial({ color: '#3a3a38', roughness: 0.6, metalness: 0.7 }),
      plate: new THREE.MeshStandardMaterial({ color: '#5b5249', roughness: 0.85, metalness: 0.35 }),
    };
  }
  get h() { return this.game.human; }
  get host() { return !this.game.net || this.game.net.isHost; }

  // Fresh kit for a new operator.
  issue(h) { h.kit = Object.fromEntries(Object.entries(KIT).map(([k, v]) => [k, v.start])); }
  label(h = this.h) { const k = KIT[this.sel]; return `${k.icon} ${k.name} ×${h?.kit?.[this.sel] ?? 0}`; }

  // Per frame from main: K tap uses, K hold cycles, U hold crafts.
  input(dt, inp, h) {
    if (h && !h.kit && !h.machine) this.issue(h);
    if (h?.kit) for (const k in KIT) if (!(k in h.kit)) h.kit[k] = KIT[k].start;
    if ((this.zipT = (this.zipT || 0) - dt) <= 0 && h?.alive && !h.rope) { this.zipT = 0.5; const z = this.zipNear(h); if (z && !this.zipSaid) { this.hud?.toast(this.sel === 'grapnel' ? 'A strung line: K to ride it' : 'A strung line: select the Grapnel (hold K) and tap K to ride', 1400); } this.zipSaid = !!z; }
    if (!h?.alive || !h.kit || h.vehicle || h.machine) { this.holdT = 0; this.craftT = 0; return; }
    if (inp.kit) {
      this.holdT += dt;
      if (this.holdT >= HOLD_CYCLE && !this.cycled) { this.cycle(h); this.cycled = true; }
    } else {
      if (this.holdT > 0 && !this.cycled) this.use(h);
      this.holdT = 0; this.cycled = false;
    }
    if (inp.craft) {
      const K = KIT[this.sel];
      if (this.craftT === 0) {
        if ((h.kit[this.sel] || 0) >= KIT_MAX) { this.hud?.toast(`${K.name}: carrying all you can (${KIT_MAX})`, 1000); this.craftT = -1; return; }
        if ((h.spareParts || 0) < K.cost) { this.hud?.toast(`${K.name} needs ${K.cost} scrap (you have ${h.spareParts || 0})`, 1200); this.craftT = -1; return; }
        this.hud?.toast(`Making a ${K.name}…`, CRAFT_T * 1000); sfx.clamp();
      }
      if (this.craftT < 0) return;
      this.craftT += dt;
      if (this.craftT >= CRAFT_T) {
        h.spareParts -= K.cost; h.kit[this.sel] = (h.kit[this.sel] || 0) + 1; this.craftT = -1;
        sfx.rack(); this.hud?.toast(`${K.name} made: −${K.cost} scrap · ${this.label(h)}`, 1400);
      }
    } else this.craftT = 0;
  }

  cycle(h = this.h) {
    const keys = Object.keys(KIT);
    this.sel = keys[(keys.indexOf(this.sel) + 1) % keys.length];
    sfx.swap(); this.hud?.toast(`Kit: ${this.label(h)}`, 900);
  }

  use(h = this.h) {
    const k = this.sel;
    if (k === 'grapnel' && h.rope) return;
    if (k === 'grapnel') { const z = this.zipNear(h); if (z) { h.startRope('zip', z.a, z.b); this.hud?.toast('Riding the line · Space lets go', 1000); return; } }
    if (!(h.kit[k] > 0)) { sfx.dry(); this.hud?.toast(`No ${KIT[k].name} left · hold U to make one (${KIT[k].cost} scrap)`, 1300); return; }
    if ((h.cool || 0) > 0) return;
    h.cool = 0.5;
    const id = `${this.game.selfId}-${++this.n}`, dir = h.forward;
    if (k === 'grapnel') return this.grapnel(h, id, dir);
    if (k === 'coffin') return this.coffin(h);
    if (k === 'fibre') {
      const at = h.pos.clone().addScaledVector(tmp.set(dir.x, 0, dir.z).normalize(), 0.8);
      at.y = this.game.world.groundAt(at.x, at.z);
      h.kit[k]--;
      this.spawn({ k, id, p: at.toArray(), yaw: h.yaw });
      this.game.net?.fx({ t: 'kit', k, id, p: at.toArray().map((v) => +v.toFixed(2)), yaw: +h.yaw.toFixed(3) });
      sfx.clamp();
      const v = this.game.vaults?.list.find((x) => Math.hypot(x.duct.x - at.x, x.duct.z - at.z) < 4);
      this.hud?.toast(v ? 'Fibre patched through the duct: a Sparrow keeps its link inside the vault' : 'Fibre spool set · it only helps by a vault duct (within 4 m)', 1800);
      return;
    }
    if (k === 'pavise') {
      const at = h.pos.clone().addScaledVector(tmp.set(dir.x, 0, dir.z).normalize(), 1.4);
      const hit = raycast(at.clone().add(new THREE.Vector3(0, 1.5, 0)), new THREE.Vector3(0, -1, 0), 4, { excludeBody: h.body });
      if (!hit) { this.hud?.toast('No footing for the pavise here', 1000); return; }
      at.y = hit.point.y;
      h.kit[k]--;
      this.spawn({ k, id, p: at.toArray(), yaw: h.yaw });
      this.game.net?.fx({ t: 'kit', k, id, p: at.toArray().map((v) => +v.toFixed(2)), yaw: +h.yaw.toFixed(3) });
      sfx.thud(0.7); this.hud?.toast('Pavise planted', 900);
      return;
    }
    h.kit[k]--;
    sfx.whoosh(0.5);
    const p = h.eye.addScaledVector(dir, 0.5);
    const v = dir.clone().multiplyScalar(k === 'snapjaw' ? 8 : 15).add(new THREE.Vector3(0, k === 'snapjaw' ? 1.5 : 3, 0)).add(h.vel);
    this.spawn({ k, id, p: p.toArray(), v: v.toArray() });
    this.game.net?.fx({ t: 'kit', k, id, p: p.toArray().map((x) => +x.toFixed(2)), v: v.toArray().map((x) => +x.toFixed(2)) });
  }

  // Seal-Theft: coffin a stunned/halted T1-T2 machine in reach, or a hardened wreck.
  coffin(h) {
    const E = this.game.enemies, song = this.game.song, L = this.game.loot;
    const tier = (e) => tierOf(e);
    let e = null;
    for (const x of E?.list || []) if (x.alive && tier(x) >= 1 && tier(x) <= 2 && (x.stunT || 0) > 0 && x.position.distanceTo(h.pos) < 3.2) { e = x; break; }
    let wreck = null;
    if (!e) for (const it of L?.items?.values?.() || []) if (it.tier >= 1 && it.pos.distanceTo(h.pos) < 2.6) { wreck = it; break; }
    if (!e && !wreck) { sfx.dry(); this.hud?.toast('Signal Coffin: needs a stunned or halted hardened machine (T1/T2) within 3 m, or its wreck', 1800); return; }
    h.kit.coffin--; h.cool = 1;
    const t = e ? tier(e) : wreck.tier, ver = e ? catechism(e) : wreck.cat;
    if (e) E.damage(e, 1e5, null, e.position.clone(), this.game.selfId);
    else L.take?.(wreck, h);
    const n = t === 2 ? 2 : 1;
    song?.steal(n);
    const filed = ver && learn(ver);
    sfx.clamp(); sfx.thud(0.8);
    this.hud?.toast(`Seal-Theft: core coffined · +${n} ward seal${n > 1 ? 's' : ''} (${song?.seals || n} held, void on rotation)${filed ? ` · catechism ${ver} filed` : ''}`, 2600);
  }

  // Fire the hook along the aim. Up or level: reel in. Well below and far enough: string a zipline.
  grapnel(h, id, dir) {
    const from = h.eye, hit = raycast(from, dir, HOOK_RANGE, { excludeBody: h.body });
    if (!hit) { sfx.twang?.(); this.hud?.toast(`The hook found nothing to bite (${HOOK_RANGE} m)`, 1000); h.cool = 0.3; return; }
    const o = hit.owner?.type;
    if (o === 'enemy' || o === 'merc' || o === 'remote' || o === 'rhuman' || o === 'kit') { sfx.twang?.(); this.hud?.toast('The hook skates off: it needs stone or timber', 1000); return; }
    const p = hit.point.clone().addScaledVector(hit.normal || dir.clone().negate(), 0.05);
    const drop = from.y - p.y, flat = Math.hypot(p.x - from.x, p.z - from.z);
    sfx.twang?.(); sfx.clamp();
    if (drop > 3 && flat > 8 && flat > drop * 1.2) {
      // A downhill line: anchor at the hand, hook end at the point (lifted so the body clears the ground).
      const a = from.clone().setY(h.pos.y + 1.9 + 0.3), b = p.clone().setY(p.y + 2.1);
      h.kit.grapnel--;
      this.spawn({ k: 'zipline', id, a: a.toArray(), b: b.toArray() });
      this.game.net?.fx({ t: 'kit', k: 'zipline', id, a: a.toArray().map((v) => +v.toFixed(2)), b: b.toArray().map((v) => +v.toFixed(2)) });
      h.startRope('zip', a, b);
      this.hud?.toast(`Line strung (${Math.round(flat)} m) · it stays for anyone to ride · Space lets go`, 1600);
      return;
    }
    h.startRope('reel', h.pos, p);
    this.reel = this.reel || this.lineMesh(0x3a3226);
    this.reel.visible = true;
  }

  lineMesh(color) {
    const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 1, 0)]);
    const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color }));
    l.frustumCulled = false; l.userData.noHeat = true; this.game.scene.add(l); return l;
  }
  setLine(l, a, b) { const p = l.geometry.attributes.position; p.setXYZ(0, a.x, a.y, a.z); p.setXYZ(1, b.x, b.y, b.z); p.needsUpdate = true; }
  ropeDone() { if (this.reel) this.reel.visible = false; }
  // The top end of a standing zipline within reach.
  zipNear(h) {
    for (const g of this.list) if (g.k === 'zipline' && !g.done && Math.hypot(h.pos.x - g.a.x, h.pos.z - g.a.z) < 2.4 && Math.abs(h.pos.y + 1.9 - g.a.y) < 1.6) return g;
    return null;
  }

  // Create a gadget from a local use or a peer's fx.
  spawn(m) {
    const g = { k: m.k, id: m.id, t: 0, live: false, done: false };
    if (m.k === 'zipline') {
      g.a = new THREE.Vector3(...m.a); g.b = new THREE.Vector3(...m.b); g.live = true; g.life = ZIP_LIFE;
      g.mesh = new THREE.Group();
      const line = this.lineMesh(0x2e2820); this.setLine(line, g.a, g.b); this.game.scene.remove(line); g.mesh.add(line);
      for (const p of [g.a, g.b]) { const s = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.3, 5), this.mats.iron); s.position.copy(p); g.mesh.add(s); }
      this.game.scene.add(g.mesh); this.list.push(g);
      return g;
    }
    const mesh = this.model(m.k);
    this.game.scene.add(mesh); g.mesh = mesh;
    if (m.k === 'fibre') {
      mesh.position.fromArray(m.p); mesh.rotation.y = m.yaw; g.live = true;
    } else if (m.k === 'pavise') {
      mesh.position.fromArray(m.p); mesh.rotation.y = m.yaw;
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), m.yaw);
      const body = phys.world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(m.p[0], m.p[1] + 0.55, m.p[2]).setRotation(q));
      own(phys.world.createCollider(R.ColliderDesc.cuboid(0.85, 0.55, 0.05).setCollisionGroups(GROUPS.static), body), 'pavise', g);
      g.body = body; g.hp = 420; g.live = true; g.life = 240;
    } else {
      const body = phys.world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(...m.p).setLinvel(...m.v)
        .setCcdEnabled(true).setAngularDamping(2).setLinearDamping(0.15));
      own(phys.world.createCollider((m.k === 'snapjaw' ? R.ColliderDesc.cuboid(0.16, 0.04, 0.16) : R.ColliderDesc.ball(0.08))
        .setMass(0.5).setRestitution(0.2).setFriction(1).setCollisionGroups(GROUPS.proj), body), 'kit', g);
      g.body = body;
    }
    this.game.thermal?.add(mesh, m.k === 'rattler' || m.k === 'mimic' ? 0.5 : 0.25);
    this.list.push(g);
    return g;
  }

  model(k) {
    const M = this.mats, grp = new THREE.Group();
    if (k === 'smoke') { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.16, 8), M.pot); grp.add(c); const l = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 6), M.brass); l.position.y = 0.09; grp.add(l); }
    if (k === 'rattler') { const b = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.09, 0.12), M.brass); grp.add(b); const w = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.012, 4, 8), M.iron); w.position.y = 0.07; w.name = 'wind'; grp.add(w); }
    if (k === 'fibre') {
      const d = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.12, 10), M.iron); d.rotation.x = Math.PI / 2; d.position.y = 0.17; grp.add(d);
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.125, 10), new THREE.MeshStandardMaterial({ color: '#c8d8c0', roughness: 0.3, emissive: '#1a3a1a' })); w.rotation.x = Math.PI / 2; w.position.y = 0.17; grp.add(w);
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.2, 0.2), M.iron); st.position.y = 0.08; grp.add(st);
    }
    if (k === 'mimic') {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.14, 8), M.iron); grp.add(b);
      const a = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.4, 4), M.brass); a.position.y = 0.27; grp.add(a);
      const l = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), new THREE.MeshStandardMaterial({ color: '#103a18', emissive: '#4dff7a', emissiveIntensity: 0.2 }));
      l.position.y = 0.48; l.name = 'lamp'; grp.add(l);
    }
    if (k === 'snapjaw') {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.02, 12), M.iron); grp.add(base);
      for (const s of [-1, 1]) { const j = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.012, 3, 12, Math.PI), M.iron); j.rotation.x = Math.PI / 2 * s * 0.15; j.rotation.y = s > 0 ? 0 : Math.PI; j.name = 'jaw'; grp.add(j); }
    }
    if (k === 'pavise') {
      const p = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.1, 0.08), M.plate); p.position.y = 0.55; grp.add(p);
      for (const x of [-0.6, 0, 0.6]) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.15, 0.1), M.iron); r.position.set(x, 0.55, -0.02); grp.add(r); }
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.9, 0.05), M.iron); leg.position.set(0, 0.4, 0.35); leg.rotation.x = -0.5; grp.add(leg);
    }
    grp.traverse((o) => { if (o.isMesh) { o.castShadow = true; } });
    return grp;
  }

  // A singing Mimic-Beacon near a position (a link trace lands there instead).
  mimicNear(pos, r = 150) {
    let best = null, bd = r;
    for (const g of this.list) if (g.k === 'mimic' && g.live && !g.done) { const d = g.mesh.position.distanceTo(pos); if (d < bd) { bd = d; best = g; } }
    return best?.mesh.position.clone() ?? null;
  }

  // Are machines' eyes on the segment a→b blocked by smoke?
  smoked(a, b) {
    for (const g of this.list) if (g.cloud && g.cloud.r > 1.5 && segDist2(a, b, g.cloud.c) < (g.cloud.r * 0.85) ** 2) return true;
    return false;
  }

  // Machine fire or a blast reached a pavise (host decides when it breaks).
  damage(g, d) {
    if (!this.host || g.done) return;
    g.hp -= d;
    if (g.hp <= 0) { this.remove(g, true); this.game.net?.fx({ t: 'kitx', id: g.id }); }
  }
  blast(pos, radius, dmg) { for (const g of this.list) if (g.k === 'pavise' && !g.done && g.mesh.position.distanceTo(pos) < radius + 1) this.damage(g, dmg * 1.5); }
  onRemove(id) { const g = this.list.find((x) => x.id === id); if (g) this.remove(g, true); }

  remove(g, fx = false) {
    if (g.done) return;
    g.done = true;
    if (fx) {
      const c = this.game.combat;
      if (g.k === 'pavise') { c?.sparks(g.mesh.position.clone().add(new THREE.Vector3(0, 0.6, 0)), new THREE.Vector3(0, 1, 0), 18); sfx.crash(); }
      if (g.k === 'snapjaw') sfx.clamp();
    }
  }

  dispose(g) {
    this.game.thermal?.remove(g.mesh); this.game.scene.remove(g.mesh);
    g.mesh.traverse((o) => o.geometry?.dispose());
    if (g.body) removeBody(g.body);
    if (g.cloud) for (const s of g.cloud.sprites) { this.game.scene.remove(s); s.material.dispose(); }
  }

  update(dt) {
    const cam = this.game.camera.position, E = this.game.enemies, h = this.h;
    if (this.reel?.visible) { if (h?.rope?.mode === 'reel') this.setLine(this.reel, h.pos.clone().setY(h.pos.y + 1.35), h.rope.b); else this.reel.visible = false; }
    for (let i = this.list.length - 1; i >= 0; i--) {
      const g = this.list[i];
      g.t += dt;
      if (g.body && g.k !== 'pavise' && !g.done) {
        const t = g.body.translation(), r = g.body.rotation();
        g.mesh.position.set(t.x, t.y, t.z); g.mesh.quaternion.set(r.x, r.y, r.z, r.w);
        const sp = Math.hypot(...Object.values(g.body.linvel()));
        if (!g.live && (g.t > 3 || (g.t > 0.5 && sp < 0.6))) this.activate(g);
      }
      if (g.live && !g.done) this.tick(g, dt, cam, E);
      if ((g.k === 'pavise' || g.k === 'zipline') && !g.done && (g.life -= dt) <= 0) g.done = true;
      if (g.cloud) this.smoke(g, dt);
      if (g.done && (!g.cloud || g.cloud.gone)) { this.dispose(g); this.list.splice(i, 1); }
    }
  }

  activate(g) {
    g.live = true; g.lt = 0;
    const p = g.mesh.position;
    if (g.k === 'snapjaw') {
      removeBody(g.body); g.body = null; // set on the ground: no longer kicked around
      g.mesh.quaternion.identity();
      g.armT = 0.8;
    }
    if (g.k === 'smoke') {
      sfx.whoosh(1.2 / (1 + this.game.camera.position.distanceTo(p) / 30));
      const sprites = Array.from({ length: 16 }, () => {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex, transparent: true, depthWrite: false, opacity: 0, fog: true }));
        s.userData.noHeat = true; s.userData.off = new THREE.Vector3((Math.random() - 0.5) * 2, Math.random() * 0.9 + 0.1, (Math.random() - 0.5) * 2);
        s.userData.spin = (Math.random() - 0.5) * 0.4; s.userData.sz = 0.8 + Math.random() * 0.5;
        this.game.scene.add(s); return s;
      });
      g.cloud = { c: p.clone().add(new THREE.Vector3(0, 1.2, 0)), r: 0, t: 0, sprites, gone: false };
    }
  }

  tick(g, dt, cam, E) {
    const p = g.mesh.position;
    g.lt += dt;
    if (g.k === 'smoke' && g.lt > SMOKE_LIFE) g.done = true;
    if (g.k === 'rattler') {
      const w = g.mesh.getObjectByName('wind'); if (w) w.rotation.z += dt * 9;
      g.mesh.position.y += Math.sin(g.lt * 40) * 0.002;
      if ((g.ping = (g.ping ?? 0) - dt) <= 0) {
        g.ping = 1.2;
        E?.noise(p.clone(), RATTLE_R);
        // Idle machines in earshot turn and come to look, even if they heard nothing else.
        if (this.host) for (const e of E?.list || []) if (e.alive && !e.proxy && !e.target && e.T.kind !== 'flyer' && e.position.distanceTo(p) < RATTLE_R) { e.heard = p.clone(); e.heardT = 0; }
        const d = cam.distanceTo(p);
        if (d < 40) { sfx.key(); if (d < 20) sfx.ladder(); }
      }
      if (g.lt > RATTLE_LIFE) { g.done = true; sfx.dry(); }
    }
    if (g.k === 'mimic') {
      const l = g.mesh.getObjectByName('lamp'); if (l) l.material.emissiveIntensity = Math.sin(g.lt * 9) > 0.3 ? 2.2 : 0.15;
      if (g.lt < 0.4) g.mesh.quaternion.slerp(new THREE.Quaternion(), 0.3); // stands itself up
      if ((g.ping = (g.ping ?? 0.3) - dt) <= 0) {
        g.ping = 2.5;
        // Machines chasing an operator they can no longer see re-acquire the false carrier.
        if (this.host) for (const e of E?.list || []) {
          if (!e.alive || e.proxy || e.visible || e.position.distanceTo(p) > MIMIC_R) continue;
          if (e.target && e.lastSeen) { e.lastSeen = p.clone(); e.seenT = Math.min(e.seenT, 1); e.searchPts = null; }
          else if (!e.target) { e.heard = p.clone(); e.heardT = 0; }
        }
        if (cam.distanceTo(p) < 30) sfx.key();
      }
      if (g.lt > MIMIC_LIFE) { g.done = true; sfx.dry(); }
    }
    if (g.k === 'snapjaw' && this.host && (g.armT -= dt) <= 0) {
      for (const e of E?.list || []) {
        if (!e.alive || e.proxy || e.T.kind === 'flyer') continue;
        const dx = e.position.x - p.x, dz = e.position.z - p.z;
        if (dx * dx + dz * dz < 1.2 * 1.2 && Math.abs(e.position.y - p.y) < 1.4) { this.spring(g, e); break; }
      }
    }
  }

  spring(g, e) {
    const E = this.game.enemies, p = g.mesh.position;
    for (const j of g.mesh.children) if (j.name === 'jaw') j.rotation.x = 0;
    E.damage(e, 45, null, p.clone(), this.game.selfId);
    e.stunT = Math.max(e.stunT || 0, 3.5); e.lameT = Math.max(e.lameT || 0, 14); e.vel?.set?.(0, 0, 0);
    if (e.T.kind === 'humanoid' && !(e.broken & 8)) E.breakPart?.(e, 'legs', p.clone());
    this.game.combat?.sparks(p.clone().add(new THREE.Vector3(0, 0.2, 0)), new THREE.Vector3(0, 1, 0), 12);
    sfx.clamp(); sfx.thud(0.6);
    if (this.game.camera.position.distanceTo(p) < 90) this.hud?.toast(`Snap-jaw took a ${e.T.name}: stunned and lamed`, 1500);
    this.remove(g); this.game.net?.fx({ t: 'kitx', id: g.id });
  }

  smoke(g, dt) {
    const C = g.cloud, life = g.lt ?? 0;
    C.t += dt;
    C.r = SMOKE_R * Math.min(1, C.t / 2.2);
    const fade = g.done ? Math.max(0, 1 - (C.t - (C.endT ??= C.t)) / 3) : Math.min(1, C.t / 0.8);
    if (g.done && fade <= 0) { C.gone = true; C.r = 0; }
    if (g.done) C.r *= fade;
    for (const s of C.sprites) {
      const o = s.userData.off;
      s.position.copy(C.c).addScaledVector(o, C.r * 0.75).add(tmp.set(Math.sin(life * 0.3 + o.x * 3) * 0.4, Math.min(life, 18) * 0.04, Math.cos(life * 0.25 + o.z * 3) * 0.4));
      const sz = C.r * 1.4 * s.userData.sz + 0.5; s.scale.set(sz, sz, 1);
      s.material.rotation += s.userData.spin * dt;
      s.material.opacity = 0.85 * fade;
    }
  }

  clear() { for (const g of this.list) this.dispose(g); this.list = []; if (this.reel) { this.game.scene.remove(this.reel); this.reel.geometry.dispose(); this.reel = null; } }
}
