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

