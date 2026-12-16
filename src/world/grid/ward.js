/* One call that makes a ward the way arena.js does, for the game, tests and tools. */
import { rng } from './rng.js';
import { generateGridWard } from './gridgen.js';

export const SIZES = { small: 600, medium: 800, large: 1100, huge: 1500 };

export function wardFor(seed, size = 'medium', { prefabs = [] } = {}) {
  const S = SIZES[size] || SIZES.medium, H = S / 2 - 55;
  const GATE_RES = [[-H + 16, 0], [-4, -H + 16], [-4, H - 16]];
  return generateGridWard({
    r: rng(seed + 7), propRng: rng(seed + 8), prefabRng: rng(seed + 9), prefabs, x0: -H, x1: -8, z0: -H, z1: H,
    gates: [{ x: -H + 16, z: 0 }, { x: -4, z: -H + 16 }, { x: -4, z: H - 16 }, { x: -8, z: 0 }],
    reserved: (x, z, p) => GATE_RES.some(([a, b]) => Math.hypot(x - a, z - b) < 22 + p),
  });
}
