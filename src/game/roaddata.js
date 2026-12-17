// The roads between wards, as data (no DOM, no game imports): roads.js shows the picker, route.js chalks the map.
export const ROADS = [
  { id: 'eyrie', name: "The Eyrie's road", s: 'Marked by the Order’s falconers: a fair ward, and they see you keep to it.', mods: [], k: 1, st: 3 },
  { id: 'pilgrim', name: "Pilgrim's lane", s: 'Slow and poor: a quiet ward with little to earn, but the Eyrie hears of your patience.', mods: [], k: 0.75, st: 5 },
  { id: 'smuggler', name: "Smugglers' way", s: 'Through the cellars with the contraband: you arrive light, but the writ pays well.', mods: ['lowammo'], k: 1.5, st: 0 },
  { id: 'drowned', name: 'The drowned road', s: 'Along the canals, under witch-static: the tether frays, the writ pays more.', mods: ['interference'], k: 1.35, st: 0 },
  { id: 'iron', name: 'The iron road', s: 'Straight down the machine road. Black Knights walk it.', mods: ['elite'], k: 1.6, st: 1 },
  { id: 'hornet', name: 'Hornet season', s: 'Over the roofs, where the Hornets nest.', mods: ['swarm'], k: 1.4, st: 0 },
  { id: 'wyvern', name: 'Under the Wyverns', s: 'Open ground under the gunships’ patrol.', mods: ['air'], k: 1.45, st: 0 },
  { id: 'unbound', name: 'The Unbound path', s: 'A guide with no Eyrie: Hollowers’ roads, paid in silver the Order would not touch.', mods: ['reinforce'], k: 1.5, st: -10, unbound: true },
];
