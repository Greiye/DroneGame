/* Morale for the Free Folk (rebel crews and squads). Machines don't have any: they close ranks
   and call for help instead (enemies.js kill()).

   A group starts at 1. Each death costs its share of the group (0.9 / size) and the leader's death
   costs 0.35 more. Below 0.5 the group breaks: it stops fighting, runs, and stays broken for at
   least BREAK_S. After QUIET_S with no new loss it recovers RALLY_PER_S, and rallies at 0.6.
   So a crew of three breaks when its leader dies or two of them fall; a squad of five breaks when
   its leader dies or three fall. Pure and clock-free: callers pass their own time. */
export const MORALE = { share: 0.9, leader: 0.35, breakBelow: 0.5, rallyAt: 0.6, BREAK_S: 15, QUIET_S: 10, RALLY_PER_S: 0.02 };

export class Morale {
  constructor(size) {
    this.size = Math.max(1, size);
    this.value = 1; this.broken = false; this.brokeAt = -Infinity; this.lastLoss = -Infinity; this.breaks = 0;
  }

  /* A member died. Returns true when this loss broke the group. */
  loss(now, { leader = false } = {}) {
    this.value = Math.max(0, this.value - MORALE.share / this.size - (leader ? MORALE.leader : 0));
    this.lastLoss = now;
    if (!this.broken && this.value < MORALE.breakBelow) { this.broken = true; this.brokeAt = now; this.breaks++; return true; }
    return false;
  }

  /* Advance to `now` (call once per tick with the step `dt`). Returns true on the tick it rallies. */
  tick(now, dt) {
    if (now - this.lastLoss >= MORALE.QUIET_S) this.value = Math.min(1, this.value + MORALE.RALLY_PER_S * dt);
    if (this.broken && now - this.brokeAt >= MORALE.BREAK_S && this.value >= MORALE.rallyAt) { this.broken = false; return true; }
    return false;
  }
}
