/* Compass strip maths for the field HUD (pure, unit tested). */
export const DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
export const SPAN = 150; // degrees shown across the strip
export const STRIP_W = 520; // px

// Bearing in degrees (0 = north = -Z, clockwise toward +X), 0..360.
export const bearingOf = (dx, dz) => ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360;
// Signed difference a - b folded into -180..180.
export const angDiff = (a, b) => ((a - b + 540) % 360) - 180;
// Where a bearing sits on the strip (px from its centre), or null when it is off the strip.
export function stripX(bearing, heading, width = STRIP_W, span = SPAN) {
  const d = angDiff(bearing, heading);
  return Math.abs(d) > span / 2 ? null : (d / span) * width;
}


/* The HUD is white where it used to be blue or green: any marker colour with a green-to-blue hue
   (and real saturation) becomes HUD white. Warm colours (objectives, threats) keep their colour. */
export const HUD_WHITE = '#f2efe8';
export function whiteIfCool(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return hex;
  const n = parseInt(m[1], 16), r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (d < 0.12) return hex; // greys stay
  const h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  const deg = h * 60;
  return deg >= 75 && deg <= 265 ? HUD_WHITE : hex;
}
