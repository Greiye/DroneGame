/* Sortie replay: a whole run of wards played as a ledger, through the real stash rules (stash.js),
   the real issue (magazine.js, wounds.js, kit.js) and the real magazine handling. No world, no
   physics: each ward is a script of what the Falconer does (loot, shoot, dress wounds, fall), with
   loot rolled from a seeded stream. The outcome is what was carried, stashed and spent per ward,
   and a ledger check that no item was ever created or lost by the pack and stash.

   Script: { seed, stash?: counts already kept, outbound?: counts packed from the menu,
     wards: [{ events: [...], postern?: { stash?: [ids] | 'all', take?: { id: n } } }], end?: 'freed' | 'abandoned' }
   Events: { loot: n }        n searched bodies (bolts, dressings, grenades, scrap, kit) like loot.js
           { shoot: { weapon, n } }  loose n bolts, reloading from spare magazines when empty
           { dress: { item, n } }    use n dressings ('bandage', 'tourniquet', 'splint', 'physick')
           { fall: true }            the Falconer goes down and respawns (fresh issue + the pack)
           { scrap: n }              spend n scrap (crafting, repairs) */
import { stream } from './rng.js';
import { looseBolt, reloadPlan, swapMagazine, finishLegacy, thumbBolt } from '../game/magazine.js';
import { HUMAN_WEAPONS } from '../game/weapons.js';
import { MEDS, MEDKIT_MAX } from '../game/wounds.js';
import { KIT, KIT_MAX } from '../game/kit.js';
import { issue, surplus, apply, fit, room, add, move, clean, total, boltsHeld, GRENADE_MAX, BOLT_WEAPONS, ITEM_IDS } from '../game/stash.js';

// Everything the operator holds, as stash counts (issue included): for the ledger.
function holding(op) {
  const c = {};
  for (const k of BOLT_WEAPONS) c[`bolts:${k}`] = boltsHeld(op.ammo[k]);
  for (const k of ['tourniquet', 'bandage', 'splint']) c[`med:${k}`] = op.meds[k];
  c['med:physick'] = op.medkits; c.grenade = op.grenades; c.scrap = op.spareParts;
  for (const k of Object.keys(KIT)) c[`kit:${k}`] = op.kit[k];
  return clean(c);
}

// A searched body, rolled like loot.js take() for 'body': capped the same way.
function lootBody(op, r, got) {
  const bolts = (k, n) => { const a = op.ammo[k], cap = HUMAN_WEAPONS[k].reserve * 2, before = a.reserve; a.reserve = Math.min(cap, a.reserve + n); got[`bolts:${k}`] = (got[`bolts:${k}`] || 0) + a.reserve - before; };
  const inc = (id, have, max, set) => { if (have < max) { set(have + 1); got[id] = (got[id] || 0) + 1; } };
  bolts('rifle', 30 + Math.floor(r() * 60));
  if (r() < 0.6) bolts('shotgun', 6 + Math.floor(r() * 10));
  if (r() < 0.6) bolts('pistol', 12 + Math.floor(r() * 24));
  if (r() < 0.3) bolts('crossbow', 2 + Math.floor(r() * 4));
  if (r() < 0.5) inc('grenade', op.grenades, GRENADE_MAX, (v) => { op.grenades = v; });
  if (r() < 0.4) inc('med:physick', op.medkits, MEDKIT_MAX, (v) => { op.medkits = v; });
  if (r() < 0.5) { const n = 1 + Math.floor(r() * 2); op.spareParts += n; got.scrap = (got.scrap || 0) + n; }
  for (const [k, p] of [['bandage', 0.45], ['tourniquet', 0.2], ['splint', 0.15]]) if (r() < p) inc(`med:${k}`, op.meds[k], MEDS[k].max, (v) => { op.meds[k] = v; });
  if (r() < 0.25) { const ks = Object.keys(KIT), k = ks[Math.floor(r() * ks.length)]; inc(`kit:${k}`, op.kit[k], KIT_MAX, (v) => { op.kit[k] = v; }); }
}

// Loose n bolts with the real magazine rules: swap in spares, thumb loose bolts in when they run out.
function shoot(op, k, n) {
  const W = HUMAN_WEAPONS[k], a = op.ammo[k];
  let fired = 0;
  for (let i = 0; i < n; i++) {
    if (a.mag <= 0) {
      const plan = reloadPlan(a, W);
      if (!plan) break;
      if (plan.kind === 'legacy') finishLegacy(a, W.mag);
      else if (plan.kind === 'thumb') { while (thumbBolt(a, W.mag)); }
      else swapMagazine(a, plan.pick, plan.kind); // a tactical swap stows the empty magazine in its pouch
      if (a.mag <= 0) break;
    }
    const s = looseBolt(a.mag, a.reserve);
    if (!s.fired) break;
    a.mag = s.mag; fired++;
  }
  return fired;
}

const DRESS = { bandage: 'med:bandage', tourniquet: 'med:tourniquet', splint: 'med:splint', physick: 'med:physick' };
function dress(op, item, n) {
  let used = 0;
  for (let i = 0; i < n; i++) {
    if (item === 'physick') { if (op.medkits > 0) { op.medkits--; used++; } } else if (op.meds[item] > 0) { op.meds[item]--; used++; }
  }
  return used;
}

export function runSortie(script) {
  const ctx = {};
  let stash = clean(script.stash), pack = clean(script.outbound);
  const ledger = { issued: {}, looted: {}, spent: {}, returned: {} };
  const tally = (book, c) => { for (const [id, n] of Object.entries(c)) if (n) book[id] = (book[id] || 0) + n; };
  const wards = [];
  let op = null, falls = 0;
  const spawn = () => {
    op = issue(ctx); tally(ledger.issued, holding(op));
    const left = apply(op, pack, ctx);
    stash = add(stash, left); pack = {};
    return left;
  };

  (script.wards || []).forEach((ward, wi) => {
    const r = stream(script.seed, `ward${wi}`);
    const overflow = spawn();
    const startPack = surplus(op, ctx);
    const got = {}, spent = {};
    for (const ev of ward.events || []) {
      if (ev.loot) for (let i = 0; i < ev.loot; i++) lootBody(op, r, got);
      if (ev.shoot) { const n = shoot(op, ev.shoot.weapon, ev.shoot.n); spent[`bolts:${ev.shoot.weapon}`] = (spent[`bolts:${ev.shoot.weapon}`] || 0) + n; }
      if (ev.dress) { const n = dress(op, ev.dress.item, ev.dress.n); spent[DRESS[ev.dress.item]] = (spent[DRESS[ev.dress.item]] || 0) + n; }
      if (ev.scrap) { const n = Math.min(op.spareParts, ev.scrap); op.spareParts -= n; spent.scrap = (spent.scrap || 0) + n; }
      if (ev.fall) {
        // The issue on the fallen body is gone (re-issued at respawn); the pack above it is kept.
        falls++;
        const held = holding(op), kept = surplus(op, ctx);
        tally(ledger.returned, Object.fromEntries(Object.entries(held).map(([id, n]) => [id, n - (kept[id] || 0)])));
        pack = kept;
        spawn();
      }
    }
    tally(ledger.looted, got); tally(ledger.spent, spent);
    // The postern: the operator's surplus becomes the pack; the screen moves items both ways.
    const out = fit(surplus(op, ctx), ctx);
    pack = out.pack; stash = add(stash, out.over);
    const p = ward.postern || {};
    const ids = p.stash === 'all' ? ITEM_IDS : p.stash || [];
    for (const id of ids) move(pack, stash, id);
    for (const [id, n] of Object.entries(p.take || {})) move(stash, pack, id, n, room(id, ctx));
    // What stays on the body at the postern is the issue (handed back to the Eyrie at the next ward).
    const held = holding(op), kept = surplus(op, ctx);
    tally(ledger.returned, Object.fromEntries(Object.entries(held).map(([id, n]) => [id, n - (kept[id] || 0)])));
    wards.push({ ward: wi + 1, startPack, overflow, looted: clean(got), spent: clean(spent), pack: { ...pack }, stash: { ...stash } });
  });
  // The run ends: the pack goes into the stash.
  stash = add(stash, pack); pack = {};

  // Ledger: every item in the stash now came from the starting stash, the menu pack, the issue or loot,
  // less what was spent (fired or used) or handed back with the issue (on a fall, at each postern). Nothing appears or vanishes.
  const start = add(clean(script.stash), clean(script.outbound));
  const balance = {};
  for (const id of ITEM_IDS) {
    const n = (start[id] || 0) + (ledger.issued[id] || 0) + (ledger.looted[id] || 0) - (ledger.spent[id] || 0) - (ledger.returned[id] || 0) - (stash[id] || 0);
    if (n) balance[id] = n;
  }
  return { name: script.name, wards, falls, finalStash: stash, kept: total(stash), balance };
}
