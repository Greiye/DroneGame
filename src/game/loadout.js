/* Pre-game loadout: three weapon slots and armor you stack per body section. Every item has weight;
   past a comfortable load the operator slows down. Armor layers on the same section stack:
   protection combines (1 - (1-a)(1-b)), durability adds up. Armor soaks a share of each hit on its
   section until its durability is used up. */
import { getStanding, isUnbound } from './counterhex.js';
import { normalizeRole } from './roles.js';
// No guns among the Free Folk: every barrel is a crossbow fed from a magazine, clip or drum (ids kept for saves).
export const LOADOUT_WEAPONS = {
  primary: [
    { id: 'rifle', name: 'Rattler repeater', kg: 3.4, desc: 'Repeating crossbow. Peep sight, 30-bolt box magazine, full auto.' },
    { id: 'shotgun', name: 'Fanbow', kg: 3.6, desc: 'Volley crossbow. Bead sight, 9 darts a loose, 6-volley clip, close range.' },
  ],
  secondary: [
    { id: 'pistol', name: 'Hand-bow', kg: 0.9, desc: 'One-hand crossbow. Iron sights, 12-bolt clip in the grip.' },
    { id: 'shotgun', name: 'Fanbow', kg: 3.6, desc: 'Carry two long crossbows: heavy.' },
    { id: 'crossbow', name: 'Crossbow', kg: 2.2, desc: 'Silent. Blinds or lames up close; kills vermin and Hornets, not plate. Special tips; bolts recoverable.' },
    { id: 'none', name: 'None', kg: 0, desc: 'Travel light.' },
  ],
  gadget: [
    { id: 'hack', name: 'Hack deck', kg: 1.2, desc: 'Breach machines: scan, exploit, payload. Turn them, shut them down or tag them.' },
    { id: 'crossbow', name: 'Crossbow', kg: 2.2, desc: 'Silent tool in the gadget slot (no hack deck).' },
    { id: 'none', name: 'None', kg: 0, desc: 'Leave the deck at home.' },
  ],
};

export const ARMOR = {
  head: [
    { id: 'helmet', name: 'Combat helmet', kg: 1.3, protect: 0.3, dur: 60 },
    { id: 'visor', name: 'Ballistic visor', kg: 0.6, protect: 0.2, dur: 30 },
  ],
  torso: [
    { id: 'vest', name: 'Soft vest', kg: 2.4, protect: 0.3, dur: 100 },
    { id: 'plates', name: 'Steel plates', kg: 5.5, protect: 0.4, dur: 160 },
  ],
  arms: [
    { id: 'armguards', name: 'Arm guards', kg: 0.9, protect: 0.25, dur: 50 },
    { id: 'gloves', name: 'Armored gloves', kg: 0.3, protect: 0.1, dur: 20 },
  ],
  legs: [
    { id: 'kneepads', name: 'Knee & shin pads', kg: 0.6, protect: 0.15, dur: 40 },
    { id: 'legarmor', name: 'Leg armor', kg: 2.8, protect: 0.35, dur: 110 },
  ],
};
/* Smith-grafts: iron worked into the body. Fitted per body section like armor, and they stack.
   Each one adds Rust: the body takes physick (and heals on its own) a little worse per point. */
export const CYBER = {
  head: [
    { id: 'lantern-eye', name: 'Lantern-eye', kg: 0.1, rust: 1, desc: 'Marks any machine you look at within 90 m.' },
    { id: 'owl-ear', name: 'Owl-ear', kg: 0.1, rust: 1, desc: 'Hears machines within 25 m and marks them, even through walls.' },
  ],
  torso: [
    { id: 'heart-gov', name: 'Heart-governor', kg: 0.4, rust: 2, desc: 'Under 25 HP it applies a physick kit by itself (once per 90 s).' },
    { id: 'bone-lattice', name: 'Bone-lattice', kg: 1.2, rust: 1, desc: 'Ribcage of iron: +25% torso protection that never wears out.' },
  ],
  arms: [
    { id: 'grip-hands', name: 'Grip-hands', kg: 0.3, rust: 1, desc: 'Reload 35% faster, 40% less recoil.' },
    { id: 'steady-servos', name: 'Steady-servos', kg: 0.4, rust: 1, desc: 'Tighter spread; crippled arms no longer shake your aim.' },
  ],
  legs: [
    { id: 'spring-shanks', name: 'Spring-shanks', kg: 0.6, rust: 1, desc: 'Jump 45% higher; no fall damage.' },
    { id: 'hare-tendons', name: 'Hare-tendons', kg: 0.4, rust: 1, desc: 'Sprint 15% faster; crippled legs still carry you.' },
  ],
};
/* Cunning-man tools (HACKING.md §9): carried with the hack deck, each spends weight, power and/or
   signal-scent. Power drains the deck's wind-cell (slower recharge); scent widens how far machines
   notice you while the slate is up. No kit maxes all three. */
export const CUNNING = [
  { id: 'harp', tier: 'lance', name: 'Song-Harp', kg: 4.0, w: 45, scent: 3, desc: 'Transmit at R2: lies and claims past 30 m, and Witch-Static. Without it the slate only whispers close.' },
  { id: 'ear', name: 'Ear-Trumpet', kg: 1.5, w: 5, scent: 0, desc: 'SDR and Yagi: acquire machines to 85 m (from 55), sniff through walls to 45 m.' },
  { id: 'tapper', name: 'Joint-Tapper', kg: 0.5, w: 5, scent: 0, desc: 'CAN clips: the physical way into sealed T2 machines (4 m), and Bus-Off.' },
  { id: 'key', name: 'Skeleton Key', kg: 0.2, w: 2, scent: 0, desc: 'Knocks the Smallfolk doors open: their caches are yours, once each.' },
  { id: 'dazzler', name: 'Dazzler', kg: 0.6, w: 15, scent: 1, desc: 'IR strobe: Dazzle blinds the machine and any in a narrow cone where you look (5 s).' },
  { id: 'horn', tier: 'lance', name: 'Whisper Horn', kg: 1.0, w: 20, scent: 1, desc: 'Ultrasonic horn, close work: Whisper sends a T0-T1 walking off; Gyro-Song shakes flyers out of the air.' },
  { id: 'thumper', tier: 'lance', name: 'Tremor Thumper', kg: 2.5, w: 30, scent: 1, desc: 'Seismic actuator: Tremor-Lie walks false footfalls where you aim, for machines that feel the ground.' },
  { id: 'honey', tier: 'bench', name: 'Honey-Mast', kg: 6.0, w: 60, scent: 3, desc: 'Portable false mast: machines near the one you breach report to you (60 s) and idle a while.' },
];
export const SLATE_W = 8, POWER_OK = 40;
// Tool tiers by Eyrie standing (campaign layer): Pocket always; Lance at 0+ (or Unbound, through the
// Hollowers' black market); the Eyrie bench at 30+.
export const TIER_NAMES = { pocket: 'Pocket', lance: 'Lance', bench: 'Eyrie bench' };
export function tierOpen(tier, st = getStanding()) { return !tier || tier === 'pocket' || (tier === 'lance' ? st >= 0 || isUnbound(st) : st >= 30); }
export const RUST_HEAL = 0.08; // healing lost per point of Rust
export const SECTION_PARTS = { head: ['head'], torso: ['torso'], arms: ['armL', 'armR'], legs: ['legL', 'legR'] };
export const COMFORT_KG = 8;

export const DEFAULT_LOADOUT = { primary: 'rifle', secondary: 'pistol', gadget: 'hack', armor: { head: ['helmet'], torso: ['vest'], arms: [], legs: ['kneepads'] }, cyber: { head: [], torso: [], arms: [], legs: [] }, cunning: ['key'] };

const find = (list, id) => list.find((x) => x.id === id);
export function normalize(l) {
  const out = JSON.parse(JSON.stringify({ ...DEFAULT_LOADOUT, ...(l || {}) }));
  out.armor = { ...DEFAULT_LOADOUT.armor, ...(out.armor || {}) };
  out.cyber = { ...DEFAULT_LOADOUT.cyber, ...(out.cyber || {}) };
  for (const s of Object.keys(CYBER)) out.cyber[s] = (out.cyber[s] || []).filter((id) => find(CYBER[s], id));
  out.role = normalizeRole(out.role); // lance role (roles.js)
  out.upg = Array.isArray(out.upg) ? out.upg.filter((id, i, a) => typeof id === 'string' && a.indexOf(id) === i) : []; // Counter-Hexes (slot rules in counterhex.js)
  out.cunning = (Array.isArray(out.cunning) ? out.cunning : DEFAULT_LOADOUT.cunning).filter((id, i, a) => find(CUNNING, id) && a.indexOf(id) === i && tierOpen(find(CUNNING, id).tier));
  for (const k of ['primary', 'secondary', 'gadget']) if (!find(LOADOUT_WEAPONS[k], out[k])) out[k] = DEFAULT_LOADOUT[k];
  if (out.secondary === out.primary) out.secondary = 'none';
  // One crossbow: it can sit in the secondary or the gadget slot, not both (it would weigh and list twice).
  if (out.gadget !== 'none' && out.gadget === out.secondary) out.gadget = 'none';
  for (const s of Object.keys(ARMOR)) out.armor[s] = (out.armor[s] || []).filter((id) => find(ARMOR[s], id));
  return out;
}

// Derived stats: weapons carried, weight, speed factor, per-body-part armor.
export function loadoutStats(l) {
  l = normalize(l);
  const weapons = [l.primary, l.secondary, l.gadget].filter((w) => w !== 'none');
  let kg = 0;
  for (const k of ['primary', 'secondary', 'gadget']) kg += find(LOADOUT_WEAPONS[k], l[k])?.kg || 0;
  const parts = {};
  for (const [sec, ids] of Object.entries(l.armor)) {
    let keep = 1, dur = 0;
    for (const id of ids) { const a = find(ARMOR[sec], id); kg += a.kg * (sec === 'arms' || sec === 'legs' ? 1 : 1); keep *= 1 - a.protect; dur += a.dur; }
    for (const p of SECTION_PARTS[sec]) parts[p] = { protect: 1 - keep, dur, max: dur };
  }
  const cyber = new Set(), names = [];
  let rust = 0;
  for (const [sec, ids] of Object.entries(l.cyber)) for (const id of ids) { const c = find(CYBER[sec], id); kg += c.kg; rust += c.rust; cyber.add(id); names.push(c.name); }
  if (cyber.has('bone-lattice')) parts.torso = { ...parts.torso, lattice: 0.25 };
  // Cunning tools only travel with the deck.
  const deck = weapons.includes('hack'), cunning = new Set();
  let watts = deck ? SLATE_W : 0, scent = 0;
  if (deck) for (const id of l.cunning) { const c = find(CUNNING, id); kg += c.kg; watts += c.w; scent += c.scent; cunning.add(id); }
  const regenK = Math.max(0.35, Math.min(1, 1 - Math.max(0, watts - POWER_OK) / 80));
  const speedK = Math.max(0.55, 1 - Math.max(0, kg - COMFORT_KG) * 0.035);
  return { weapons, kg, speedK, parts, cyber, rust, cyberNames: names, healK: Math.max(0.4, 1 - rust * RUST_HEAL), cunning, watts, scent, regenK };
}
