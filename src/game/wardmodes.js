// Ward modes: the four ward sizes as lore, not a size dial. Internal keys and sizes are unchanged
// (small/medium/large/huge = 600/800/1100/1500) so saved settings and seeded wards keep working;
// each mode instead turns three dials — Song density (writ ratification / alarm carry), Demon Forge
// count, and dormancy fraction (machines that start asleep until Song, noise or proximity wakes
// them). Loot density rises as Song density falls: a quiet ward is a rich one. Held Ward is the
// baseline every dial reads 1 / 0 against, so its gameplay is exactly what it was.
export const WARD_MODES = {
  small: {
    key: 'small', name: 'Close Ward', size: 600,
    song: 1.6, forges: 1, dormancy: 0, loot: 0.7, patrols: 1.25, street: 1,
    blurb: 'One Demon Forge, the Song loud in every street. Dense patrols, writs ratified fast.',
  },
  medium: {
    key: 'medium', name: 'Held Ward', size: 800,
    song: 1, forges: 1, dormancy: 0, loot: 1, patrols: 1, street: 1,
    blurb: 'The ward as held: one forge, the Song at full strength, every machine awake.',
  },
  large: {
    key: 'large', name: 'Sundered Ward', size: 1100,
    song: 0.55, forges: 2, dormancy: 0.35, loot: 1.35, patrols: 1, street: 1.6,
    blurb: 'Forges far apart, stale-writ dead zones between them. Streets are reckoned; interiors are not.',
  },
  huge: {
    key: 'huge', name: 'The Long Dark', size: 1500,
    song: 0.3, forges: 1, dormancy: 0.65, loot: 1.8, patrols: 1, street: 2,
    blurb: 'One forge in a sea of dark. Most machines sleep until the Song, a shot, or your boots wake them.',
  },
};

// Old saved values, display names and ids all map back to the internal key.
const ALIASES = {
  small: 'small', close: 'small', 'close ward': 'small',
  medium: 'medium', held: 'medium', 'held ward': 'medium',
  large: 'large', sundered: 'large', 'sundered ward': 'large',
  huge: 'huge', 'long dark': 'huge', 'the long dark': 'huge', dark: 'huge',
};
export function normalizeWardSize(value) {
  return ALIASES[String(value ?? '').trim().toLowerCase()] || 'medium';
}
export function wardMode(value) {
  return WARD_MODES[normalizeWardSize(value)];
}
