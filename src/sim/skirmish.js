/* Headless, seeded skirmish: Falconer, rebels and a Sparrow against the Host, on a fixed 60 Hz step.

   It plays a recorded input script against the game's own rules and numbers: HUMAN_WEAPONS, the
   loadout's armour (loadoutStats), wounds.js (which part a hit lands on, how armour soaks it),
   the magazine helpers, the crossbow's boltEffect, the machines' weak points and plates (weakpoints.js), the headshot multiplier, ENEMY_TYPES / ENEMY_WEAPONS
   / DIFFICULTY / AMMO and the machines' burst-and-pause firing loop, MERC_KITS with the rebels'
   hit chance and bolt damage, and the Sparrow's crossbow tools from parts.js.

   What it leaves out, on purpose: the city, line of sight, cover, pathfinding, Rapier physics and
   rendering. Everyone stands on open ground at the positions the script gives; machines whose only
   weapons are claws, talons or a kamikaze strike close the distance, others walk up to their longest
   range. Aim error is the game's own (the same spread, bloom, stance and ADS numbers, drawn from a
   seeded stream) tested against a simple body box. So a replay measures balance (damage, time to
   kill, ammo), not the AI or the level.

   No Math.random, no clock: the same script and seed give the same summary on every machine. */
import { HUMAN_WEAPONS } from '../game/weapons.js';
import { BODY_PARTS, partAtHeight, woundHit, freshWounds, woundRoll, bleedTick, limbsHurt, woundSummary } from '../game/wounds.js';
import { loadoutStats, normalize } from '../game/loadout.js';
import { loadMagazine, looseBolt, newAmmo, spareBolts, reloadPlan, swapMagazine, finishLegacy, thumbBolt, thumbTime } from '../game/magazine.js';
import { boltEffect, TIPS } from '../game/crossbow.js';
import { HEADSHOT_MULT } from '../game/combat.js';
import { ENEMY_TYPES, ENEMY_WEAPONS, DIFFICULTY, AMMO } from '../enemies/enemies.js';
import { MERC_KITS, MERC_AMMO, mercHitChance, mercBoltDamage } from '../game/mercs.js';
import { part, computeStats } from '../bots/parts.js';
import { stream } from './rng.js';
import { Morale } from '../ai/morale.js';
import { zoneAt, freshPlates, strike, exposed, PRY } from '../enemies/weakpoints.js';

export const HZ = 60;
export const DT = 1 / HZ;
const DEG = Math.PI / 180;
const STANCE_K = { stand: 1, crouch: 0.75, prone: 0.5 };
const MELEE_PARTS = ['torso', 'torso', 'armL', 'armR', 'head'];
const MERC_HP = 80; // mercs.js: every rebel starts at 80
const MAX_HIT_VS_MERC = 0.75; // enemies.js: machines hit human NPCs at most ~75% of the time
const CLOSE = new Set(['melee', 'talon', 'kamikaze']);

/* ---------- body geometry (metres, from the feet) ---------- */
// Humanoid machine: about 1.8 m tall, head above headY. Testudo: a low shell. Flyers: a ball.
function bodyOf(a) {
  if (a.kind === 'falconer' || a.kind === 'rebel') return { shape: 'box', hw: 0.3, top: 1.85, aim: 0.9, head: 1.47 };
  if (a.kind === 'sparrow') return { shape: 'ball', r: 0.35 * a.scale, aim: 0 };
  const T = a.T, s = T.scale || 1;
  if (T.kind === 'flyer') return { shape: 'ball', r: T.radius || 0.6, aim: 0 };
  if (T.kind === 'crawler') return { shape: 'box', hw: 0.9 * s, top: 1.2 * s, aim: 0.6 * s, head: Infinity };
  return { shape: 'box', hw: 0.3 * s, top: 1.85 * s, aim: 1.0 * s, headAim: 1.7 * s, head: 1.55 * s };
}

/* Where an aimed shot lands: offsets (radians, per axis) times distance, from the aim point.
   Returns { hit, y (height on the body), side (metres off the centre line), miss (metres from aim) }. */
function land(body, aimY, ox, oy, d) {
  const side = ox * d, y = aimY + oy * d;
  if (body.shape === 'ball') {
    const miss = Math.hypot(side, y - body.aim);
    return { hit: miss < body.r, y, side, miss };
  }
  return { hit: Math.abs(side) < body.hw && y > 0 && y < body.top, y, side, miss: Math.hypot(side, y - aimY) };
}

const r2 = (x) => (Number.isFinite(x) ? Math.round(x * 100) / 100 : x === Infinity ? 'inf' : x);
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/* ---------- actors ---------- */
function makeFalconer(spec, seed) {
  const l = normalize(spec.loadout);
  const L = loadoutStats(l);
  const armor = JSON.parse(JSON.stringify(L.parts)); // per-part { protect, dur, max, lattice? }
  const ammo = {};
  for (const w of L.weapons) { const W = HUMAN_WEAPONS[w]; if (W && !W.gadget) ammo[w] = newAmmo(W); }
  const slots = { primary: l.primary, secondary: l.secondary, gadget: l.gadget };
  const first = [l.primary, l.secondary, l.gadget].find((w) => ammo[w]) || l.primary;
  return {
    id: 'falconer', kind: 'falconer', side: 'folk', x: spec.at[0], z: spec.at[1], rand: stream(seed, 'falconer'),
    hp: 100, maxHp: 100, parts: Object.fromEntries(Object.entries(BODY_PARTS).map(([k, p]) => [k, p.max])), armor,
    wounds: freshWounds(), woundRand: stream(seed, 'falconer-wounds'), // own stream: wound rolls don't move the aim rolls
    slots, ammo, weapon: first, cool: 0, reloading: 0, swapT: 0, bloom: 0, ads: 0, adsWant: false,
    stance: spec.stance || 'stand', trigger: false, triggerPrev: false, target: spec.target ?? null, aim: spec.aim || 'body',
    tips: Object.fromEntries(Object.entries(TIPS).map(([k, v]) => [k, v.n])), tip: 'broad',
    stats: newStats(),
  };
}

function makeSparrow(spec, seed) {
  const design = { parts: spec.parts };
  const st = computeStats(design);
  const gun = (spec.parts.tools || []).map(part).find((p) => p?.kind === 'gun') || null;
  return {
    id: 'sparrow', kind: 'sparrow', side: 'folk', x: spec.at[0], z: spec.at[1], rand: stream(seed, 'sparrow'),
    hp: st.hp, maxHp: st.hp, armorK: st.armor, scale: part(spec.parts.frame)?.scale || 1,
    gun: gun && { p: gun, ammo: gun.ammo, cool: 0, reloading: 0, reloads: 0 }, trigger: false, target: spec.target ?? null, aim: spec.aim || 'body',
    stats: newStats(),
  };
}

function makeRebel(spec, i, seed) {
  const id = spec.id || `rebel-${i + 1}`, rand = stream(seed, id), K = MERC_KITS[spec.kit] || MERC_KITS.rifle;
  return {
    id, kind: 'rebel', side: 'folk', kit: spec.kit, K, x: spec.at[0], z: spec.at[1], rand,
    hp: MERC_HP, maxHp: MERC_HP, ammo: MERC_AMMO, cd: rand(), burst: K.burst || 0, target: null,
    stats: newStats(),
  };
}

function makeMachine(spec, i, seed) {
  const id = spec.id || `${spec.type}-${i + 1}`, rand = stream(seed, id), T = ENEMY_TYPES[spec.type];
  if (!T) throw new Error(`replay: unknown machine type "${spec.type}"`);
  // enemies.js pickWeapons (every weapon switched on): all of them, or one main weapon plus claws.
  let ids = spec.weapons;
  if (!ids) {
    ids = T.all ? T.weapons : [T.weapons[Math.floor(rand() * T.weapons.length)]];
    if (!T.all && T.kind === 'humanoid' && !ids.includes('melee')) ids = [...ids, 'melee'];
  }
  const weapons = ids.map((w) => ({ id: w, W: ENEMY_WEAPONS[w], left: ENEMY_WEAPONS[w].burst, cd: rand() * 2, charge: 0, ammo: AMMO[ENEMY_WEAPONS[w].proj] ?? Infinity }));
  return {
    id, kind: 'machine', side: 'host', type: spec.type, T, x: spec.at[0], z: spec.at[1], rand,
    hp: T.hp, maxHp: T.hp, weapons, plates: freshPlates(), knocked: [], reactT: 0, targetId: null, blindT: 0, lameT: 0, crouch: !!spec.crouch, speed: 0,
    stats: newStats(),
  };
}

function newStats() { return { shots: 0, hits: 0, headshots: 0, damageDealt: 0, damageTaken: 0, kills: 0, reloads: 0 }; }

/* ---------- the run ---------- */
export function runSkirmish(script) {
  const seed = script.seed >>> 0, diff = DIFFICULTY[script.difficulty || 'veteran'];
  const ticks = Math.round((script.duration ?? 60) * HZ);
  const actors = [];
  const F = script.falconer ? makeFalconer(script.falconer, seed) : null;
  const S = script.sparrow ? makeSparrow(script.sparrow, seed) : null;
  if (F) actors.push(F);
  if (S) actors.push(S);
  (script.rebels || []).forEach((r, i) => actors.push(makeRebel(r, i, seed)));
  (script.machines || []).forEach((m, i) => actors.push(makeMachine(m, i, seed)));
  // The rebels fight as one squad with shared morale (ai/morale.js): its leader is the one marked
  // `leader` in the script, else the first. A broken squad runs from the machines until it rallies.
  const rebels = actors.filter((a) => a.kind === 'rebel');
  const morale = rebels.length ? new Morale(rebels.length) : null;
  let rebelLeader = (rebels.find((r) => (script.rebels || []).find((x) => (x.id || '') === r.id)?.leader) || rebels[0])?.id;
  const byId = new Map(actors.map((a) => [a.id, a]));
  if (byId.size !== actors.length) throw new Error('replay: two actors share an id');
  const events = expandInputs(script.inputs || []);
  const pending = []; // projectiles in flight: { at (tick), fn }
  const kills = [], firstHit = new Map();
  let tick = 0, outcome = 'timeout';
  const rallies = [];

  const alive = (a) => a && a.hp > 0;
  const foes = (a) => actors.filter((o) => alive(o) && o.side !== a.side);
  const nearest = (a, list, max = Infinity) => {
    let best = null, bd = max;
    for (const o of list) { const d = dist(a, o); if (d < bd || (d === bd && best && o.id < best.id)) { bd = d; best = o; } }
    return best;
  };

  function hurt(victim, amount, by, opts = {}) {
    if (!alive(victim) || amount <= 0) return 0;
    let taken = amount;
    if (victim.kind === 'falconer') {
      const part = opts.part || 'torso';
      const { total, hits } = woundHit(amount, part, victim.armor, { cause: opts.cause, headCrippled: victim.parts.head <= 0 });
      for (const { k, dd } of hits) {
        victim.parts[k] = Math.max(0, victim.parts[k] - dd);
        woundRoll(victim.wounds, k, dd, victim.woundRand, { cause: opts.cause, crippled: victim.parts[k] <= 0 });
      }
      taken = total;
    } else if (victim.kind === 'sparrow') taken = amount * (1 - victim.armorK);
    return hurtRaw(victim, taken, by, opts);
  }
  /* An aimed hit on a machine: which weak-point zone it lands on (weakpoints.js). A machine faces its
     own target; a shot from someone it isn't facing lands on its back. */
  function machineZone(t, l, body, shooter) {
    if (t.kind !== 'machine') return null;
    if (t.T.kind === 'flyer') return zoneAt('flyer', { r: Math.hypot(l.side, l.y - body.aim) / body.r });
    const sc = t.T.kind === 'humanoid' ? t.T.scale || 1 : 1;
    let front = 1;
    const aim = t.targetId != null && t.targetId !== shooter.id ? byId.get(t.targetId) : null;
    if (aim) front = (aim.x - t.x) * (shooter.x - t.x) + (aim.z - t.z) * (shooter.z - t.z) < 0 ? -1 : 1;
    return zoneAt(t.T.kind, { h: l.y / sc, side: l.side / sc, front }, t.crouch);
  }
  function weakHit(t, zone, amount, pry = 0) {
    if (!zone) return amount;
    const res = strike(t.type, zone, amount, t.plates, { pry });
    if (res.knocked) t.knocked.push({ t: r2(tick * DT), plate: res.knocked });
    return res.dmg;
  }
  // HP loss after body parts and armour (also bleeding): stats, first hit, death.
  function hurtRaw(victim, taken, by, opts = {}) {
    if (!alive(victim) || taken <= 0) return 0;
    taken = Math.min(taken, victim.hp);
    victim.hp -= taken;
    victim.stats.damageTaken += taken;
    if (by) by.stats.damageDealt += taken;
    if (!firstHit.has(victim.id)) firstHit.set(victim.id, tick);
    if (victim.hp <= 1e-9) {
      victim.hp = 0;
      if (by && by !== victim) by.stats.kills++;
      kills.push({ t: r2(tick * DT), victim: victim.id, by: by && by !== victim ? by.id : opts.selfKill ? 'self' : null, ttk: r2((tick - firstHit.get(victim.id)) * DT) });
      if (victim.kind === 'rebel' && morale) {
        if (morale.loss(tick * DT, { leader: victim.id === rebelLeader })) kills.at(-1).broke = true;
        if (victim.id === rebelLeader) rebelLeader = rebels.find((r) => alive(r))?.id;
      }
    }
    return taken;
  }

  /* ---------- Falconer ---------- */
  function falconerStep(a) {
    a.bloom = Math.max(0, a.bloom - DT * 4);
    a.ads += ((a.adsWant && a.reloading <= 0 ? 1 : 0) - a.ads) * Math.min(1, 14 * DT);
    if (a.swapT > 0) a.swapT -= DT;
    a.cool -= DT;
    if (a.reloading > 0) {
      a.reloading -= DT;
      if (a.reloading <= 0) finishReload(a);
    }
    const pressed = a.trigger && !a.triggerPrev;
    a.triggerPrev = a.trigger;
    const W = HUMAN_WEAPONS[a.weapon], m = a.ammo[a.weapon];
    if (!W || W.gadget || !m) return;
    const want = W.auto ? a.trigger : pressed;
    // Thumbing loose bolts in: pulling the trigger stops it once there is a bolt to loose.
    if (want && a.plan?.kind === 'thumb' && m.mag > 0) { a.reloading = 0; a.plan = null; }
    if (!(want && a.cool <= 0 && a.reloading <= 0 && a.swapT <= 0)) return;
    if (m.mag <= 0) { startReload(a, W); return; }
    let t = byId.get(a.target);
    if (!alive(t)) { a.target = nearest(a, foes(a))?.id ?? null; t = byId.get(a.target); }
    m.mag--;
    a.cool = 1 / W.rate;
    a.stats.shots++;
    const armsHurt = limbsHurt(a.parts, a.wounds, 'arm');
    const spread = ((a.ads > 0.5 ? W.adsSpread : W.spread) + a.bloom) * STANCE_K[a.stance] * [1, 1.8, 2.5][armsHurt] + (a.parts.head <= 0 ? 0.6 : 0);
    const k = Math.tan(spread * DEG), R = a.rand;
    const ax = (R() - 0.5) * k * 2, ay = (R() - 0.5) * k * 2; R();
    const cone = Math.tan((W.cone || 0) * DEG);
    let tip = null;
    if (W.bolt) { tip = a.tip; if (Number.isFinite(a.tips[tip])) { a.tips[tip]--; if (a.tips[tip] <= 0) a.tip = 'broad'; } }
    let anyHit = false, head = false;
    for (let p = 0; p < (W.pellets || 1); p++) {
      let ox = ax, oy = ay;
      if (cone) { ox += (R() - 0.5) * cone * 2; oy += (R() - 0.5) * cone * 2; R(); }
      if (!t) continue;
      const d = dist(a, t);
      if (d > W.range) continue;
      const body = bodyOf(t), aimY = a.aim === 'head' && body.headAim ? body.headAim : body.aim;
      const l = land(body, aimY, ox, oy, d);
      if (!l.hit) continue;
      const headshot = t.T?.kind === 'humanoid' && l.y > (t.crouch ? 1.0 * (t.T.scale || 1) : body.head);
      const zone = machineZone(t, l, body, a);
      let kk = 1;
      if (W.bolt) {
        const bare = !!zone && exposed(t.type, zone, t.plates);
        const fx = boltEffect(t.type, { hpFrac: t.hp / t.maxHp, speed: t.speed, headshot, dist: d, flyer: t.T.kind === 'flyer', bare });
        kk = fx.k;
        if (fx.blind) t.blindT = 8; else if (fx.lame) t.lameT = 8;
      }
      anyHit = true; head ||= headshot;
      hurt(t, weakHit(t, zone, W.dmg * kk * (headshot ? HEADSHOT_MULT : 1), W.bolt ? W.dmg * PRY : 0), a);
    }
    if (anyHit) a.stats.hits++;
    if (head) a.stats.headshots++;
    a.bloom = Math.min(4, a.bloom + 0.35);
    if (m.mag === 0) startReload(a, W);
  }
  // The game's reload rules (magazine.js): magazine changes, thumbing loose bolts, the old reserve reload.
  const armsK = (a) => 1 + 0.3 * limbsHurt(a.parts, a.wounds, 'arm');
  // Open bleeds drain HP each tick (as in human.js); a death to bleeding has no killer.
  function bleedStep(a) {
    const rate = bleedTick(a.wounds, DT);
    if (rate > 0) hurtRaw(a, rate * DT, null, { cause: 'Bled out' });
  }
  function startReload(a, W, fast = false) {
    const plan = reloadPlan(a.ammo[a.weapon], W, W.mag, { fast });
    if (!plan) return;
    a.plan = plan;
    a.reloading = plan.time * armsK(a);
    a.stats.reloads++;
  }
  function finishReload(a) {
    const m = a.ammo[a.weapon], W = HUMAN_WEAPONS[a.weapon], plan = a.plan;
    a.plan = null;
    if (!plan || !m) return;
    if (plan.kind === 'legacy') finishLegacy(m, W.mag);
    else if (plan.kind === 'thumb') {
      thumbBolt(m, W.mag); // one bolt per step, after the handling time
      if (m.mag < W.mag && m.reserve > 0) { a.plan = plan; a.reloading = thumbTime(W) * armsK(a); }
    } else {
      const { dropped } = swapMagazine(m, plan.pick, plan.kind);
      if (dropped !== null) a.stats.dropped = (a.stats.dropped || 0) + dropped;
    }
  }

  /* ---------- Sparrow crossbow tool (bots/tools.js Gun) ---------- */
  function sparrowStep(a) {
    const g = a.gun;
    if (!g) return;
    g.cool -= DT;
    if (g.reloading > 0) { g.reloading -= DT; if (g.reloading <= 0) g.ammo = loadMagazine(g.ammo, g.p.ammo, Infinity).mag; return; }
    if (!a.trigger || g.cool > 0) return;
    if (g.ammo <= 0) { g.reloading = g.p.reload; a.stats.reloads++; return; }
    const shot = looseBolt(g.ammo);
    if (!shot.fired) return;
    g.ammo = shot.mag; g.cool = 1 / g.p.rate; a.stats.shots++;
    if (shot.reload) { g.reloading = g.p.reload; a.stats.reloads++; }
    const R = a.rand, ox = (R() - 0.5) * g.p.spread * 2, oy = (R() - 0.5) * g.p.spread * 2; R();
    let t = byId.get(a.target);
    if (!alive(t)) { a.target = nearest(a, foes(a))?.id ?? null; t = byId.get(a.target); }
    if (!t || dist(a, t) > 220) return;
    const body = bodyOf(t), aimY = a.aim === 'head' && body.headAim ? body.headAim : body.aim;
    const l = land(body, aimY, ox, oy, dist(a, t));
    if (!l.hit) return;
    const headshot = t.T?.kind === 'humanoid' && l.y > body.head;
    a.stats.hits++; if (headshot) a.stats.headshots++;
    hurt(t, weakHit(t, machineZone(t, l, body, a), g.p.damage * (headshot ? HEADSHOT_MULT : 1)), a);
  }

  /* ---------- rebels (mercs.js shoot) ---------- */
  function rebelStep(a) {
    const K = a.K;
    if (morale?.broken) {
      // Broken: run straight away from the nearest machine; shoot only one that is right on top of them.
      const n = nearest(a, foes(a));
      if (!n) return;
      const d = dist(a, n);
      if (d > 0.01) { a.x += ((a.x - n.x) / d) * 5 * DT; a.z += ((a.z - n.z) / d) * 5 * DT; }
      a.fledS = (a.fledS || 0) + DT;
      if (d > 8) { a.target = null; return; }
    }
    const t = nearest(a, foes(a), K.range);
    a.target = t?.id ?? null;
    if (!t) return;
    a.cd -= DT;
    if (a.cd > 0 || a.ammo <= 0 || !K.burst) return;
    const R = a.rand;
    a.burst--; a.cd = a.burst > 0 ? K.gap : K.rest + R(); if (a.burst <= 0) a.burst = K.burst;
    a.ammo--; a.stats.shots++;
    const d = dist(a, t), hitP = mercHitChance(K, d);
    const wide = R() > hitP ? 0.14 : 0.03;
    const ox = (R() - 0.5) * wide, oy = (R() - 0.5) * wide; R();
    const body = bodyOf(t), l = land(body, body.aim, ox, oy, d);
    if (!l.hit) return;
    const headshot = t.T?.kind === 'humanoid' && l.y > body.head;
    if (K.silent) { if (headshot) t.blindT = Math.max(t.blindT, 8); else if (t.T.kind !== 'flyer' && d < 25) t.lameT = Math.max(t.lameT, 8); }
    a.stats.hits++; if (headshot) a.stats.headshots++;
    hurt(t, weakHit(t, machineZone(t, l, body, a), mercBoltDamage(K, t.type, t.hp / t.maxHp)), a);
  }

  /* ---------- machines (enemies.js engage / fire) ---------- */
  function machineStep(a) {
    if (a.blindT > 0) a.blindT -= DT;
    if (a.lameT > 0) a.lameT -= DT;
    a.speed = 0;
    if (a.blindT > 0) return; // a bolt in the sense-table: it sees nothing
    const t = nearest(a, foes(a), a.T.detect);
    if (!t) { a.targetId = null; return; }
    if (a.targetId !== t.id) { a.reactT = diff.react; a.targetId = t.id; }
    // Close in: claw-and-strike machines to arm's length, the rest to their longest range.
    let d = dist(a, t);
    const close = a.weapons.every((w) => CLOSE.has(w.W.proj) || w.W.proj === 'emp');
    const want = close ? Math.min(...a.weapons.filter((w) => CLOSE.has(w.W.proj)).map((w) => w.W.range)) * 0.9 : Math.max(...a.weapons.map((w) => w.W.range));
    if (d > want) {
      const v = (a.T.kind === 'flyer' ? a.T.speed : close ? a.T.run : a.T.walk) * (a.lameT > 0 ? 0.5 : 1);
      const step = Math.min(d - want, v * DT), k = step / d;
      a.x += (t.x - a.x) * k; a.z += (t.z - a.z) * k; a.speed = v;
      d -= step;
    }
    if ((a.reactT -= DT) > 0) return;
    for (const w of a.weapons) {
      const W = w.W;
      w.cd -= DT;
      if (d > W.range * (W.proj === 'melee' || W.proj === 'kamikaze' ? 1 : 1.05)) { w.charge = 0; continue; }
      if (w.cd > 0 || w.ammo <= 0) continue;
      if (W.proj === 'rail' && w.charge < W.charge) { w.charge += DT; continue; }
      a.stats.shots++;
      machineFire(a, w, t, d);
      w.charge = 0;
      w.left--;
      w.ammo--;
      if (w.left <= 0) { w.left = W.burst; w.cd = W.pause * (0.8 + a.rand() * 0.4); } else w.cd = W.gap;
      break; // one weapon per tick
    }
  }

  function machineFire(a, w, t, d) {
    const W = w.W, R = a.rand, dmg = (W.dmg || 0) * diff.dmg;
    if (W.proj === 'melee') { a.stats.hits++; hurt(t, dmg, a, { part: MELEE_PARTS[Math.floor(R() * 5)], cause: 'Torn apart' }); return; }
    if (W.proj === 'kamikaze') {
      for (const o of foes(a)) { const od = dist(a, o); if (od < W.splash) { a.stats.hits++; hurt(o, dmg * Math.pow(1 - od / W.splash, 2) * 1.2, a, { part: 'blast', cause: 'Hornet' }); } }
      hurt(a, a.hp, null, { selfKill: true });
      return;
    }
    if (W.proj === 'emp') return; // hex-bursts stun drones and decks; they do not wound flesh
    const spread = (W.spread || 0) + diff.spread, k = Math.tan(spread * DEG);
    let ox = (R() - 0.5) * k * 2, oy = (R() - 0.5) * k * 2; R();
    if (t.kind === 'rebel' && R() > MAX_HIT_VS_MERC) { ox += (R() - 0.5) * 0.25; oy += R() * 0.3 * 0.25; R(); }
    const body = bodyOf(t), l = land(body, body.aim, ox, oy, d);
    const at = tick + (W.speed ? Math.max(1, Math.ceil(d / W.speed / DT)) : 0);
    if (W.proj === 'rocket') {
      if (l.miss >= W.splash) return;
      pending.push({ at, fn: () => { a.stats.hits++; hurt(t, dmg * Math.pow(1 - l.miss / W.splash, 2) * 1.2, a, { part: 'blast', cause: 'Fire-arrow' }); } });
      return;
    }
    if (!l.hit) return;
    const part = t.kind === 'falconer' ? partAtHeight(l.y, l.side, t.stance === 'crouch') : null;
    pending.push({ at, fn: () => { a.stats.hits++; hurt(t, dmg, a, { part, cause: W.name }); } });
  }

  /* ---------- inputs ---------- */
  function apply(ev) {
    const a = byId.get(ev.actor || 'falconer');
    if (!a) throw new Error(`replay: input for unknown actor "${ev.actor}"`);
    switch (ev.do) {
      case 'trigger': a.trigger = !!ev.down; break;
      case 'target': a.target = ev.id; break;
      case 'aim': a.aim = ev.at; break;
      case 'ads': a.adsWant = !!ev.on; break;
      case 'stance': a.stance = ev.to; break;
      case 'tip': if (a.tips?.[ev.tip] > 0) a.tip = ev.tip; break;
      case 'weapon': {
        const w = a.slots?.[ev.slot] ?? ev.slot;
        if (a.ammo?.[w] && w !== a.weapon) { a.weapon = w; a.reloading = 0; a.plan = null; a.swapT = 0.35 * (HUMAN_WEAPONS[w].swap || 1); }
        break;
      }
      case 'reload': {
        const W = HUMAN_WEAPONS[a.weapon], m = a.ammo?.[a.weapon];
        if (m && a.reloading <= 0) startReload(a, W, !!ev.fast); // { do: 'reload', fast: true } drops the magazine
        break;
      }
      default: throw new Error(`replay: unknown input "${ev.do}"`);
    }
  }

  // Order inside a tick is fixed: inputs, Falconer, Sparrow, rebels, machines, impacts, then the check.
  let ei = 0;
  for (tick = 0; tick < ticks; tick++) {
    while (ei < events.length && events[ei].tick <= tick) apply(events[ei++]);
    if (alive(F)) bleedStep(F);
    if (alive(F)) falconerStep(F);
    if (alive(S)) sparrowStep(S);
    if (morale && morale.tick(tick * DT, DT)) rallies.push(r2(tick * DT));
    for (const a of actors) if (a.kind === 'rebel' && alive(a)) rebelStep(a);
    for (const a of actors) if (a.kind === 'machine' && alive(a)) machineStep(a);
    for (let i = 0; i < pending.length;) { if (pending[i].at <= tick) { pending[i].fn(); pending.splice(i, 1); } else i++; }
    const host = actors.some((a) => a.side === 'host' && alive(a)), folk = actors.some((a) => a.side === 'folk' && alive(a));
    if (!host || !folk) { outcome = !host ? 'folk-won' : 'host-won'; tick++; break; }
  }

  const out = summarize(script, actors, kills, tick, outcome);
  if (morale) out.rebelMorale = { value: r2(morale.value), broken: morale.broken, breaks: morale.breaks, rallies };
  return out;
}

// Script inputs at seconds -> ticks. { do: 'fire', hold } is shorthand for trigger down, then up.
export function expandInputs(inputs) {
  const out = [];
  inputs.forEach((ev, i) => {
    const tick = Math.round(ev.t * HZ);
    if (ev.do === 'fire') {
      out.push({ ...ev, do: 'trigger', down: true, tick, i });
      out.push({ ...ev, do: 'trigger', down: false, tick: tick + Math.max(1, Math.round((ev.hold ?? 0) * HZ)), i: i + 0.5 });
    } else out.push({ ...ev, tick, i });
  });
  return out.sort((a, b) => a.tick - b.tick || a.i - b.i);
}

function summarize(script, actors, kills, tick, outcome) {
  const out = { name: script.name, seed: script.seed, outcome, seconds: r2(tick * DT), ticks: tick, kills, actors: {} };
  for (const a of actors) {
    const s = Object.fromEntries(Object.entries(a.stats).map(([k, v]) => [k, r2(v)]));
    const o = { kind: a.kind, alive: a.hp > 0, hp: r2(a.hp), ...s };
    if (a.kind === 'falconer') {
      o.parts = Object.fromEntries(Object.entries(a.parts).map(([k, v]) => [k, r2(v)]));
      o.wounds = woundSummary(a.wounds) || 'none';
      o.armour = Object.fromEntries(Object.entries(a.armor).filter(([, v]) => v.max > 0).map(([k, v]) => [k, r2(v.dur)]));
      o.ammo = Object.fromEntries(Object.entries(a.ammo).map(([k, v]) => [k, `${v.mag}/${spareBolts(v)}`]));
      o.ammoUsed = Object.fromEntries(Object.entries(a.ammo).map(([k, v]) => [k, HUMAN_WEAPONS[k].mag + HUMAN_WEAPONS[k].reserve - v.mag - spareBolts(v) - (a.stats.dropped || 0)]));
      o.tipsLeft = Object.fromEntries(Object.entries(a.tips).filter(([, n]) => Number.isFinite(n)).map(([k, n]) => [k, n]));
    }
    if (a.kind === 'sparrow' && a.gun) { o.gun = a.gun.p.id; o.ammo = `${a.gun.ammo}/${a.gun.p.ammo}`; }
    if (a.kind === 'rebel') { o.kit = a.kit; o.ammo = a.ammo; o.ammoUsed = MERC_AMMO - a.ammo; if (a.fledS) o.fledS = r2(a.fledS); }
    if (a.kind === 'machine') {
      o.type = a.type;
      o.ammo = Object.fromEntries(a.weapons.map((w) => [w.id, r2(w.ammo)]));
      o.at = [r2(a.x), r2(a.z)];
      if (a.knocked.length) o.knocked = a.knocked.map((k) => `${k.plate} @ ${k.t} s`);
    }
    out.actors[a.id] = o;
  }
  return out;
}
