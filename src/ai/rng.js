/* One random source for the machine AI. The game uses Math.random; the headless AI replays swap in a
   seeded stream (setAiRand) so the same seed gives the same squad decisions on every run. */
let gen = () => Math.random();
export const rand = () => gen();
export function setAiRand(fn) { gen = fn || (() => Math.random()); }
