/* Action wheel maths (pure, unit tested): which slice a stick or drag direction points at. */
// x right, y down (screen and stick axes). Slice 0 is straight up, counting clockwise.
export function wheelIndex(x, y, n, dead = 0.35) {
  if (!(Math.hypot(x, y) >= dead) || n <= 0) return -1;
  const a = (Math.atan2(x, -y) + Math.PI * 2) % (Math.PI * 2);
  return Math.round(a / ((Math.PI * 2) / n)) % n;
}
// Where slice i of n sits on a wheel of radius r (centre-relative, screen axes).
export function slicePos(i, n, r) {
  const a = (i / n) * Math.PI * 2;
  return { x: Math.sin(a) * r, y: -Math.cos(a) * r };
}
