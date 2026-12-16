/* Counter-Hexes (HACKING.md §8.2): Falconer and Familiar upgrades, fitted before a sortie in slots.
   Tether ×2, Bird ×2, Squad ×1, Doctrine ×1. Each has a catch. Items marked † shade toward autonomy:
   the Eyrie frowns on them, so each ward flown with one spends Eyrie standing, and none can be fitted
   while standing is at 0 or below.
   Already in the game as their own systems, so not here: Mimic-Beacon (kit item), Listening Map (slate
   radar near a forge), Fibre Leash (Fibre controller part and spool), Own Wardstones (the wardstones).

   Eyrie standing (−100…+100, kept per device): +4 for each ward crossed, −5 per † fitted on entering a
   ward, −8 for each Hollowing you ride. */

export const SLOTS = { tether: 2, bird: 2, squad: 1, doctrine: 1 };
export const SLOT_NAMES = { tether: 'Tether', bird: 'Bird', squad: 'Squad', doctrine: 'Doctrine' };

export const COUNTER_HEXES = [
  { id: 'quiet', upg: 'UPG-01', slot: 'tether', name: 'Quiet Tether', desc: 'Half the chance a machine traces your link; machine hackers take twice as long to break in.', catch: 'Range −25%.' },
  { id: 'fovea', upg: 'UPG-04', slot: 'tether', name: 'Foveated Feed', desc: 'The feed holds together at the edge of range: half the static from weak signal.', catch: 'Peripheral vision gone: a dark ring round the feed.' },
  { id: 'sealed', upg: 'UPG-07', slot: 'tether', name: 'Sealed Tether', desc: 'Machine hackers cannot break into the link at all.', catch: 'Lose the bird near machines and they read the keys: Trace +20.' },
  { id: 'diversity', upg: 'UPG-09', slot: 'tether', name: 'Diversity Ears', desc: 'Second antenna: stone and halls eat 40% less signal.', catch: 'Louder bird: heard 25% further.' },
  { id: 'offset', upg: 'UPG-02', slot: 'tether', name: 'Offset Voice', desc: 'Your voice goes out through a Signal-Lantern: a traced link points at the nearest lantern, not at you.', catch: 'Only with a lantern down within 250 m, and the machines go and break it.' },
  { id: 'prophet', upg: 'UPG-05', slot: 'tether', name: "Prophet's Lag", desc: 'Predictive control: lanterns relay 30% further and the chain runs to 6 hops.', catch: 'Prediction error on surprises: a hit stutters control for a moment.' },
  { id: 'laser', upg: 'UPG-10', slot: 'tether', name: 'Laser Tether', desc: 'With a clear line from your hand to the bird: twice the range, no radio to trace or break into.', catch: 'Walls, canopy or smoke in the way: the fallback radio is 35% worse.' },
  { id: 'hardened', upg: 'UPG-08', slot: 'bird', name: 'Hardened Familiar', desc: 'Shielded boards: EMP and short-outs last half as long; break-ins take twice as long.', catch: 'Charges 30% slower in the aura.' },
  { id: 'perch', upg: 'UPG-15', slot: 'bird', name: 'Link-Loss Perch', desc: 'Lose the link and it settles and goes dark: hard to see, silent, sipping power.', catch: 'It never flies home: you walk to it.' },
  { id: 'windcraft', upg: 'UPG-16', slot: 'bird', name: 'Wind-Craft', desc: 'Capacitor bank and updraft routing: +25% endurance.', catch: 'Mass for payload: −10% hull.' },
  { id: 'quietwings', upg: 'UPG-17', slot: 'bird', name: 'Quiet Wings', desc: 'Slow wide props: heard 40% less far.', catch: 'Draws 10% more power.' },
  { id: 'coldbird', upg: 'UPG-18', slot: 'bird', name: 'Cold Bird', desc: 'EMP and short-outs throttle the feed instead of the motors: it keeps flying, half-blind.', catch: 'The throttled boards run warm: 15% easier to see.' },
  { id: 'tracker', upg: 'UPG-14', slot: 'bird', name: 'Tracker, Not Pilot', dagger: true, desc: 'The bird holds its crossbow on the machine nearest your aim (within 8°).', catch: 'The Eyrie calls it autopilot: −5 standing a ward.' },
  { id: 'sharedsight', upg: 'UPG-13', slot: 'squad', name: 'Shared Sight', desc: 'What the bird sees stays marked twice as long, and its eye takes a wider cone.', catch: 'More talk on the wire: each fresh mark adds a little Trace.' },
  { id: 'blackbox', upg: 'UPG-20', slot: 'squad', name: 'Black Box', desc: 'After-action record: how often you were seen, traced, broken into, and what the ward cost.', catch: 'A captured slate tells the Host your habits: the Shepherd learns 25% faster.' },
  { id: 'salvage', upg: 'UPG-19', slot: 'doctrine', name: 'Salvage Rite', desc: 'Reflash Host parts: +1 scrap from every machine part you pick up.', catch: '1 in 6 still reports home: Briars, Trace +12.' },
];
const byId = new Map(COUNTER_HEXES.map((c) => [c.id, c]));
export const counterHex = (id) => byId.get(id);

// Keep only known ids, at most SLOTS[slot] per slot, and no † while standing is spent.
export function normalizeCounterHexes(list, standing = getStanding()) {
  const used = {}, out = [];
  for (const id of Array.isArray(list) ? list : []) {
    const c = byId.get(id);
    if (!c || out.includes(id) || (c.dagger && standing <= 0 && !isUnbound(standing))) continue;
    if ((used[c.slot] = (used[c.slot] || 0) + 1) > SLOTS[c.slot]) continue;
    out.push(id);
  }
  return out;
}

const KEY = 'skydrone.eyrie';
export function getStanding() {
  try { const v = localStorage.getItem(KEY); return v === null ? 10 : Math.max(-100, Math.min(100, +v || 0)); } catch { return 10; }
}
export function addStanding(d) {
  const v = Math.max(-100, Math.min(100, getStanding() + d));
  try { localStorage.setItem(KEY, String(v)); } catch {}
  return v;
}
export const isUnbound = (v = getStanding()) => v <= -40; // the Eyrie has given you up: no † cost, the Host learns you faster
export function standingName(v) {
  return v >= 60 ? 'Honoured of the Eyrie' : v >= 30 ? 'Trusted · Eyrie bench' : v >= 0 ? 'In good standing · Lance' : v > -40 ? 'Under the Eyrie\'s eye · Pocket kit only' : 'Unbound';
}

// Black Box counters, per sortie.
export function blackBoxLines(bb) {
  if (!bb) return '';
  return `BLACK BOX · seen ${bb.seen} · traced ${bb.traced} · break-ins ${bb.intrusions} (${bb.hijacks} taken) · birds lost ${bb.lost} · link dropped ${bb.drops}× · peak Trace ${Math.round(bb.trace)}`;
}
