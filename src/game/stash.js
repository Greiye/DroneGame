/* The Eyrie stash: what a Falconer has found and keeps between wards and between runs.

   Every operator is issued the same kit at each ward and at each respawn (bolts, field dressings,
   grenades, scrap, field kit). Anything carried ABOVE that issue is the operator's own: the "pack".
   - Through the postern the pack goes with you into the next ward, on top of the new issue.
   - Between wards (the stash screen after the road pick) you move pack items into the stash and
     take stash items into the pack. From the main menu you can pack for the next sortie.
   - Falling never loses the pack: the next operator you respawn as carries it.
   - When a run ends, the pack goes into the stash.
   Nothing is ever thrown away: what will not fit on the operator stays in the stash.

   Items are plain counts keyed by id ('bolts:rifle', 'med:bandage', 'grenade', 'scrap', 'kit:smoke').
   Bolts for a magazine-fed crossbow are counted loose; the screen shows them as full magazines.
   Pure: no DOM, no THREE. The storage is passed in (localStorage in the game, a stub in the tests). */
import { HUMAN_WEAPONS } from './weapons.js';
import { newAmmo, spareBolts } from './magazine.js';
import { MEDS, MEDKIT_MAX } from './wounds.js';
import { KIT, KIT_MAX } from './kit.js';

export const STASH_KEY = 'skydrone.stash';
// The standard issue a fresh operator gets beside the weapons' own bolts and the field dressings.
export const ISSUE = { grenades: 4, scrap: 4, physick: 1 };
export const GRENADE_MAX = 6;
// Crossbows whose bolts the stash keeps (captured Host weapons burn out and are never stashed).
export const BOLT_WEAPONS = ['rifle', 'pistol', 'shotgun', 'crossbow'];
const DRESSINGS = ['tourniquet', 'bandage', 'splint'];

// Every item the stash knows, in display order: id -> { name, group }.
export const ITEMS = Object.freeze(Object.fromEntries([
  ...BOLT_WEAPONS.map((k) => [`bolts:${k}`, { name: `${HUMAN_WEAPONS[k].name} bolts`, group: 'Bolts', weapon: k }]),
  ...DRESSINGS.map((k) => [`med:${k}`, { name: MEDS[k].name, group: 'Physick' }]),
  ['med:physick', { name: MEDS.physick.name, group: 'Physick' }],
  ['grenade', { name: 'Grenade', group: 'Kit' }],
  ...Object.entries(KIT).map(([k, v]) => [`kit:${k}`, { name: v.name, group: 'Kit', icon: v.icon }]),
  ['scrap', { name: 'Scrap', group: 'Salvage' }],
]));
export const ITEM_IDS = Object.keys(ITEMS);

/* ---------- counts ---------- */

// Known ids with whole, positive counts only (anything read back from storage goes through here).
export function clean(c) {
  const out = {};
  if (!c || typeof c !== 'object') return out;
  for (const id of ITEM_IDS) { const n = Math.floor(+c[id]); if (n > 0 && Number.isFinite(n)) out[id] = n; }
  return out;
}
export const total = (c) => Object.values(c || {}).reduce((s, n) => s + n, 0);
export const isEmpty = (c) => total(c) === 0;
export function add(a, b) {
  const out = { ...clean(a) };
  for (const [id, n] of Object.entries(clean(b))) out[id] = (out[id] || 0) + n;
  return out;
}

// Move up to n of an item from one count map to the other (in place). Returns how many moved.
export function move(from, to, id, n = Infinity, room = Infinity) {
  const k = Math.max(0, Math.min(from[id] || 0, n, room - (to[id] || 0)));
  if (!k) return 0;
  from[id] -= k; if (!from[id]) delete from[id];
  to[id] = (to[id] || 0) + k;
  return k;
}

/* ---------- the operator ----------
   An operator here is any object shaped like Human: { ammo, meds, medkits, grenades, spareParts, kit }.
   ctx: { magOf(k) -> magazine size after gunsmith mods (default the base size), maxGrenades }. */

const magOf = (ctx, k) => (ctx?.magOf ? ctx.magOf(k) : HUMAN_WEAPONS[k].mag);
const maxGrenades = (ctx) => ctx?.maxGrenades ?? ISSUE.grenades;
// Every bolt a crossbow's ammo state holds: in the crossbow, in the spare magazines and loose.
export const boltsHeld = (a) => (a ? (a.mag || 0) + spareBolts(a) : 0);
// Bolts in a fresh issue: a full magazine in the crossbow plus the weapon's reserve.
export const issuedBolts = (k, ctx) => magOf(ctx, k) + HUMAN_WEAPONS[k].reserve;
// Loose bolts you can carry for a crossbow (the same cap as looting).
export const boltCap = (k) => HUMAN_WEAPONS[k].reserve * 2;

// A fresh operator's carried items (what Human's constructor issues), for the sims and the tests.
export function issue(ctx = {}) {
  return {
    ammo: Object.fromEntries(BOLT_WEAPONS.map((k) => [k, newAmmo(HUMAN_WEAPONS[k], magOf(ctx, k))])),
    meds: Object.fromEntries(DRESSINGS.map((k) => [k, MEDS[k].start])),
    medkits: ISSUE.physick, grenades: maxGrenades(ctx), spareParts: ISSUE.scrap,
    kit: Object.fromEntries(Object.entries(KIT).map(([k, v]) => [k, v.start])),
  };
}

// What the operator carries above the issue: the pack it takes through the postern.
export function surplus(op, ctx = {}) {
  const out = {};
  const put = (id, n) => { n = Math.floor(n); if (n > 0) out[id] = n; };
  for (const k of BOLT_WEAPONS) if (op.ammo?.[k]) put(`bolts:${k}`, boltsHeld(op.ammo[k]) - issuedBolts(k, ctx));
  for (const k of DRESSINGS) put(`med:${k}`, (op.meds?.[k] || 0) - MEDS[k].start);
  put('med:physick', (op.medkits || 0) - ISSUE.physick);
  put('grenade', (op.grenades || 0) - maxGrenades(ctx));
  put('scrap', (op.spareParts || 0) - ISSUE.scrap);
  for (const [k, v] of Object.entries(KIT)) put(`kit:${k}`, (op.kit?.[k] || 0) - v.start);
  return out;
}

// How many of an item a freshly issued operator still has room for.
export function room(id, ctx = {}) {
  const [kind, k] = id.split(':');
  if (kind === 'bolts') return Math.max(0, boltCap(k) - newAmmo(HUMAN_WEAPONS[k], magOf(ctx, k)).reserve);
  if (kind === 'med') return k === 'physick' ? MEDKIT_MAX - ISSUE.physick : MEDS[k].max - MEDS[k].start;
  if (kind === 'grenade') return Math.max(0, GRENADE_MAX - maxGrenades(ctx));
  if (kind === 'kit') return Math.max(0, KIT_MAX - KIT[k].start);
  if (kind === 'scrap') return Infinity;
  return 0;
}

// Split a pack into what a fresh operator can carry and what is left over (for the stash).
export function fit(pack, ctx = {}) {
  const keep = {}, over = clean(pack);
  for (const id of Object.keys(over)) move(over, keep, id, Infinity, room(id, ctx));
  return { pack: keep, over };
}

/* Put a pack onto an operator (in place), as far as its carry limits allow. Bolts go loose into the
   bag; the spare magazines are already full from the issue. Returns what did not fit. */
export function apply(op, pack, ctx = {}) {
  const left = clean(pack);
  const take = (id, have, cap) => { const n = Math.max(0, Math.min(left[id] || 0, cap - have)); if (n) { left[id] -= n; if (!left[id]) delete left[id]; } return n; };
  for (const k of BOLT_WEAPONS) { const a = op.ammo?.[k]; if (a) a.reserve += take(`bolts:${k}`, a.reserve, boltCap(k)); }
  if (op.meds) for (const k of DRESSINGS) op.meds[k] = (op.meds[k] || 0) + take(`med:${k}`, op.meds[k] || 0, MEDS[k].max);
  op.medkits = (op.medkits || 0) + take('med:physick', op.medkits || 0, MEDKIT_MAX);
  op.grenades = (op.grenades || 0) + take('grenade', op.grenades || 0, GRENADE_MAX);
  op.spareParts = (op.spareParts || 0) + take('scrap', 0, Infinity);
  if (op.kit) for (const k of Object.keys(KIT)) op.kit[k] = (op.kit[k] || 0) + take(`kit:${k}`, op.kit[k] || 0, KIT_MAX);
  return left;
}

/* ---------- the stash itself ----------
   { v: 1, items: counts kept at the Eyrie, pack: counts packed for the next sortie from the menu } */

export const emptyStash = () => ({ v: 1, items: {}, pack: {} });
export function loadStash(storage = globalThis.localStorage) {
  try {
    const s = JSON.parse(storage?.getItem(STASH_KEY) || 'null');
    return s?.v === 1 ? { v: 1, items: clean(s.items), pack: clean(s.pack) } : emptyStash();
  } catch { return emptyStash(); }
}
export function saveStash(s, storage = globalThis.localStorage) {
  try { storage?.setItem(STASH_KEY, JSON.stringify({ v: 1, items: clean(s.items), pack: clean(s.pack) })); return true; } catch { return false; /* private mode / storage full */ }
}
// Put a pack into the stash and save. Returns the stash.
export function deposit(pack, storage) {
  const s = loadStash(storage);
  s.items = add(s.items, pack);
  saveStash(s, storage);
  return s;
}
// Take the pack laid out from the menu for the next sortie (it leaves the stash file).
export function takeOutbound(storage) {
  const s = loadStash(storage), p = s.pack;
  if (isEmpty(p)) return {};
  s.pack = {};
  saveStash(s, storage);
  return p;
}

// One-line summary for toasts: "95 Rattler bolts, 2 Bandage, 3 Scrap".
export function describe(c, max = 4) {
  const parts = ITEM_IDS.filter((id) => c?.[id]).map((id) => `${c[id]} ${ITEMS[id].name}`);
  return parts.length > max ? `${parts.slice(0, max).join(', ')} and ${parts.length - max} more` : parts.join(', ');
}
// Bolts shown as magazines for a magazine-fed crossbow: "3 magazines + 5" (or "" for the rest).
export function asMagazines(id, n, ctx = {}) {
  const W = ITEMS[id]?.weapon && HUMAN_WEAPONS[ITEMS[id].weapon];
  if (!W?.spares || !n) return '';
  const cap = magOf(ctx, ITEMS[id].weapon), m = Math.floor(n / cap), r = n % cap;
  return `${m} magazine${m === 1 ? '' : 's'}${r ? ` + ${r}` : ''}`;
}
