/* The road between wards (campaign layer). At the postern the party picks one of three roads into the
   next ward: each sets the ward's trials (mission modifiers), its bounty and what the Eyrie thinks of
   the choice (standing). The Unbound path only shows to those the Eyrie already doubts. */
import { MODIFIERS } from './missions.js';
import { getStanding, isUnbound } from './counterhex.js';

const ROADS = [
  { id: 'eyrie', name: "The Eyrie's road", s: 'Marked by the Order’s falconers: a fair ward, and they see you keep to it.', mods: [], k: 1, st: 3 },
  { id: 'pilgrim', name: "Pilgrim's lane", s: 'Slow and poor: a quiet ward with little to earn, but the Eyrie hears of your patience.', mods: [], k: 0.75, st: 5 },
  { id: 'smuggler', name: "Smugglers' way", s: 'Through the cellars with the contraband: you arrive light, but the writ pays well.', mods: ['lowammo'], k: 1.5, st: 0 },
  { id: 'drowned', name: 'The drowned road', s: 'Along the canals, under witch-static: the tether frays, the writ pays more.', mods: ['interference'], k: 1.35, st: 0 },
  { id: 'iron', name: 'The iron road', s: 'Straight down the machine road. Black Knights walk it.', mods: ['elite'], k: 1.6, st: 1 },
  { id: 'hornet', name: 'Hornet season', s: 'Over the roofs, where the Hornets nest.', mods: ['swarm'], k: 1.4, st: 0 },
  { id: 'wyvern', name: 'Under the Wyverns', s: 'Open ground under the gunships’ patrol.', mods: ['air'], k: 1.45, st: 0 },
  { id: 'unbound', name: 'The Unbound path', s: 'A guide with no Eyrie: Hollowers’ roads, paid in silver the Order would not touch.', mods: ['reinforce'], k: 1.5, st: -10, unbound: true },
];

export const roadById = (id) => ROADS.find((r) => r.id === id) || null;
export function roadChoices(rnd = Math.random) {
  const st = getStanding();
  const pool = ROADS.filter((r) => (!r.unbound || st < 20) && r.id !== 'eyrie');
  const out = [ROADS[0]];
  while (out.length < 3 && pool.length) out.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
  return out;
}

// Shows the picker; resolves with the chosen road. Keys 1-3 or a click.
export function pickRoad(nextWard, ownMods = MODIFIERS) {
  const roads = roadChoices();
  return new Promise((resolve) => {
    const el = document.createElement('div'); el.id = 'roads';
    const st = getStanding();
    el.innerHTML = `<div class="panel"><h2>The road to Ward ${nextWard}</h2><p class="sub">Eyrie standing ${st}${isUnbound(st) ? ' · UNBOUND' : ''} · pick a road (1–3)</p><div class="road-list">${roads.map((r, i) => `<button type="button" class="road" data-i="${i}"><b>${i + 1} · ${r.name}</b><span>${r.s}</span><em>${r.mods.map((m) => ownMods[m]?.name).filter(Boolean).join(' · ') || 'no trials'} · bounty ×${r.k} · standing ${r.st > 0 ? '+' : ''}${r.st}</em></button>`).join('')}</div></div>`;
    document.body.appendChild(el);
    const done = (i) => { removeEventListener('keydown', key, true); el.remove(); resolve(roads[i]); };
    const key = (ev) => { const n = +ev.key; if (n >= 1 && n <= roads.length) { ev.preventDefault(); ev.stopPropagation(); done(n - 1); } };
    addEventListener('keydown', key, true);
    el.querySelectorAll('.road').forEach((b) => b.addEventListener('click', () => done(+b.dataset.i)));
  });
}
