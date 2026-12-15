// Lance roles (co-op): each Falconer in a lance takes one trade. The trades hand work to each other —
// the Falconer calls marks to the whole lance, the cunning-man opens what is marked and calls his
// hijacks back, the sapper breaks what is marked. Solo, a role is just how you were trained.
export const ROLES = [
  { id: 'falconer', name: 'Falconer', tag: 'FAL', desc: 'The Sparrow\'s eye. Marks last half again as long and are called to the whole lance.', hand: 'marks → lance' },
  { id: 'cunning', name: 'Cunning-man', tag: 'CUN', desc: 'The deck\'s hand. Probes cost less battery, trace climbs slower, and every hijack is called to the lance as a mark.', hand: 'hijack → mark' },
  { id: 'sapper', name: 'Sapper', tag: 'SAP', desc: 'The breaker. EMP bursts reach further and stun longer; marked machines take a little more from your hand.', hand: 'mark → break' },
];
export const role = (id) => ROLES.find((r) => r.id === id) || ROLES[0];
export const normalizeRole = (id) => role(id).id;

// Tunables, read where each effect lands.
export const ROLE_K = {
  falconer: { markTime: 1.5 },
  cunning: { battery: 0.7, trace: 0.75, callMark: 12 },
  sapper: { empSecs: 1.4, empR: 1.25, markedDmg: 1.15 },
};
