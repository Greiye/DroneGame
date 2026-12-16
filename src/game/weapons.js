/* The Falconer's weapons (and the machine side's): pure data, no three.js, so Node can load it
   (unit tests, deterministic replays). human.js re-exports it. Ids rifle/pistol/shotgun are kept
   for saves, the net and the gunsmith. */
export const HUMAN_WEAPONS = {
  // Ids rifle/pistol/shotgun are kept (saves, net, gunsmith); all three are magazine-fed crossbows (xbow).
  // spares: spare magazines carried, filled from `reserve` at issue (the rest are loose bolts; magazine.js).
  rifle: { name: 'Rattler', xbow: true, feed: 'box', mag: 30, spares: 4, reserve: 210, rate: 10, auto: true, dmg: 22, spread: 1.6, adsSpread: 0.35, recoil: 1.1, reload: 2.2, range: 400 },
  pistol: { name: 'Hand-bow', xbow: true, feed: 'clip', mag: 12, spares: 4, reserve: 72, rate: 5, auto: false, dmg: 30, spread: 1.2, adsSpread: 0.5, recoil: 1.6, reload: 1.4, range: 200 },
  // 9 pellets per shell; devastating up close, falls off with range.
  // Silent tool: one bolt at a time, recoverable, armour-limited (see crossbow.js).
  crossbow: { name: 'Crossbow', mag: 1, reserve: 14, rate: 0.9, auto: false, dmg: 60, spread: 0.5, adsSpread: 0.08, recoil: 1.4, reload: 1.5, range: 140, noise: 0.05, bolt: true },
  hack: { name: 'Hack deck', gadget: true, mag: 0, reserve: 0, rate: 1, auto: false, dmg: 0, spread: 0, adsSpread: 0, recoil: 0, reload: 0, range: 55 },
  // Building tool (key 4): build prompts only appear with the hammer in hand.
  hammer: { name: 'Hammer', gadget: true, tool: true, mag: 0, reserve: 0, rate: 1.6, auto: false, dmg: 0, spread: 0, adsSpread: 0, recoil: 0, reload: 0, range: 2.2, swap: 0.7 },
  // Machine side only.
  plasma: { name: 'Plasma rifle', mag: 40, reserve: 320, rate: 7, auto: true, dmg: 30, spread: 1.4, adsSpread: 0.3, recoil: 0.8, reload: 2.0, range: 400, tracer: 0xff3355 },
  // Captured Host weapons (torn from a machine's gun arm): no reloads, they fire until they burn out.
  wyrmfire: { name: 'Wyrmfire', mag: 36, reserve: 0, rate: 6, auto: true, dmg: 34, spread: 1.6, adsSpread: 0.4, recoil: 0.9, reload: 0, range: 300, tracer: 0xff3355, captured: true, vm: 'plasma', noise: 1.4, swap: 1.4 },
  hailgun: { name: 'Hailgun', mag: 90, reserve: 0, rate: 13, auto: true, dmg: 12, spread: 3, adsSpread: 1.6, recoil: 0.7, reload: 0, range: 160, tracer: 0xffb347, captured: true, vm: 'plasma', noise: 1.7, swap: 1.8 },
  shotgun: { name: 'Fanbow', xbow: true, feed: 'clip', mag: 6, spares: 4, reserve: 36, rate: 1.3, auto: false, dmg: 13, pellets: 9, cone: 4.5, spread: 1.0, adsSpread: 0.6, recoil: 5, reload: 2.8, range: 70 },
};
