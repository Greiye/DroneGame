/* One call that makes a ward the way arena.js does, for the game, tests and tools. */
import { rng } from './rng.js';
import { generateGridWard } from './gridgen.js';

export const SIZES = { small: 600, medium: 800, large: 1100, huge: 1500 };

/* The ward's footprint, gates and gate reserves for a half-extent H. The city fills the whole ward;
   `park: true` brings back the old layout (city on the west half, park, pond and runway on the east). */
export function wardLayout(H, { park = false } = {}) {
  const GATE_RES = [[-H + 16, 0], [-4, -H + 16], [-4, H - 16]];
  if (!park) GATE_RES.push([H - 16, 0]);
  return {
    park, GATE_RES, x0: -H, x1: park ? -8 : H, z0: -H, z1: H,
    gates: [{ x: -H + 16, z: 0 }, { x: -4, z: -H + 16 }, { x: -4, z: H - 16 }, park ? { x: -8, z: 0 } : { x: H - 16, z: 0 }],
    reserved: (x, z, p) => GATE_RES.some(([a, b]) => Math.hypot(x - a, z - b) < 22 + p),
  };
}

export function wardFor(seed, size = 'medium', { prefabs = [], park = false } = {}) {
  const S = SIZES[size] || SIZES.medium, H = S / 2 - 55;
  const L = wardLayout(H, { park });
  return generateGridWard({
    r: rng(seed + 7), propRng: rng(seed + 8), prefabRng: rng(seed + 9), prefabs,
    x0: L.x0, x1: L.x1, z0: L.z0, z1: L.z1, gates: L.gates, reserved: L.reserved, park,
  });
}
