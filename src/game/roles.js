// Lance roles (co-op): each Falconer in a lance takes one trade. The trades hand work to each other —
// the Falconer calls marks to the whole lance, the cunning-man opens what is marked and calls his
// hijacks back, the sapper breaks what is marked. Solo, a role is just how you were trained.
export const ROLES = [
  { id: 'falconer', name: 'Falconer', tag: 'FAL', desc: 'The Sparrow\'s eye. Marks last half again as long and are called to the whole lance.', hand: 'marks → lance', gear: 'Hood-glass', gearDesc: 'Aim down sights at a machine on foot for half a second: it is marked and called, no bird needed.' },
  { id: 'cunning', name: 'Cunning-man', tag: 'CUN', desc: 'The deck\'s hand. Probes cost less battery, trace climbs slower, and every hijack is called to the lance as a mark.', hand: 'hijack → mark', gear: 'Spare cell', gearDesc: 'The deck recharges twice as fast.' },
  { id: 'sapper', name: 'Sapper', tag: 'SAP', desc: 'The breaker. EMP bursts reach further and stun longer; marked machines take a little more from your hand.', hand: 'mark → break', gear: 'Satchel', gearDesc: 'Two more grenades, refilled at every crate.' },
];
export const role = (id) => ROLES.find((r) => r.id === id) || ROLES[0];
export const normalizeRole = (id) => role(id).id;

// Tunables, read where each effect lands.
export const ROLE_K = {
  falconer: { markTime: 1.5, glassT: 0.5, glassR: 120, glassCone: 3 },
  cunning: { battery: 0.7, trace: 0.75, callMark: 12 },
  sapper: { empSecs: 1.4, empR: 1.25, markedDmg: 1.15, grenades: 2 },
  handoff: 10, // silver each to the caller and the breaker when a called mark is killed by a lance-mate
};
