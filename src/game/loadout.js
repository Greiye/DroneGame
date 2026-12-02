/* Pre-game loadout: three weapon slots and armor you stack per body section. Every item has weight;
   past a comfortable load the operator slows down. Armor layers on the same section stack:
   protection combines (1 - (1-a)(1-b)), durability adds up. Armor soaks a share of each hit on its
   section until its durability is used up. */
export const LOADOUT_WEAPONS = {
  primary: [
    { id: 'rifle', name: 'Carbine', kg: 3.4, desc: 'Red dot, 30 rounds, full auto.' },
    { id: 'shotgun', name: 'Pump shotgun', kg: 3.6, desc: 'Bead sight, 9 pellets, close range.' },
  ],
  secondary: [
    { id: 'pistol', name: 'Pistol', kg: 0.9, desc: 'Iron sights, 12 rounds.' },
    { id: 'shotgun', name: 'Pump shotgun', kg: 3.6, desc: 'Carry two long guns: heavy.' },
    { id: 'none', name: 'None', kg: 0, desc: 'Travel light.' },
  ],
  gadget: [
    { id: 'hack', name: 'Hack deck', kg: 1.2, desc: 'Breach machines: scan, exploit, payload. Turn them, shut them down or tag them.' },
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
export const SECTION_PARTS = { head: ['head'], torso: ['torso'], arms: ['armL', 'armR'], legs: ['legL', 'legR'] };
export const COMFORT_KG = 8;

export const DEFAULT_LOADOUT = { primary: 'rifle', secondary: 'pistol', gadget: 'hack', armor: { head: ['helmet'], torso: ['vest'], arms: [], legs: ['kneepads'] } };

const find = (list, id) => list.find((x) => x.id === id);
export function normalize(l) {
  const out = JSON.parse(JSON.stringify({ ...DEFAULT_LOADOUT, ...(l || {}) }));
  out.armor = { ...DEFAULT_LOADOUT.armor, ...(out.armor || {}) };
  for (const k of ['primary', 'secondary', 'gadget']) if (!find(LOADOUT_WEAPONS[k], out[k])) out[k] = DEFAULT_LOADOUT[k];
  if (out.secondary === out.primary) out.secondary = 'none';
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
  const speedK = Math.max(0.55, 1 - Math.max(0, kg - COMFORT_KG) * 0.035);
  return { weapons, kg, speedK, parts };
}
