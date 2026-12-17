/* Pacing director (the Left 4 Dead idea): it tracks how hard the player is being pushed and holds
   back machine hunt waves while they recover, so fights come in waves with breathing room between.

   Stress (0..1) rises with damage taken, with machines hunting the player and with kills (each
   firefight wears on you), and falls slowly once things go quiet. Low health and low ammo hold it
   up. Three phases:
     build  — hunt waves may come, sooner as stress stays low;
     peak   — stress went over PEAK: no new waves for PEAK_S while the current fight plays out;
     relax  — no waves for at least RELAX_S and until stress drops under CALM, then build again.
   A player left alone for a long time in build gets a bigger wave.
   Pure and clock-free: the game feeds it once per frame; the alert map asks it before sending. */
export const PACING = { PEAK: 0.8, CALM: 0.3, PEAK_S: 8, RELAX_S: 30, QUIET_S: 60, DECAY_PER_S: 0.025 };

const clamp01 = (v) => (v > 1 ? 1 : v < 0 ? 0 : v || 0);

export class Director {
  constructor() { this.stress = 0; this.phase = 'build'; this.phaseT = 0; this.quietT = 0; this.level = 0; this.waves = 0; }

  /* One frame. s: { health 0..1, ammo 0..1, hurt (hp fraction lost this frame), hunters (machines
     hunting the player now), kills (machines the player killed this frame) }. */
  update(dt, s = {}) {
    const hunted = (s.hunters || 0) > 0;
    this.stress = clamp01(this.stress + (s.hurt || 0) * 2.5 + (s.kills || 0) * 0.06 + (hunted ? Math.min(3, s.hunters) * 0.01 * dt : 0));
    if (!hunted && !(s.hurt > 0)) this.stress = Math.max(0, this.stress - PACING.DECAY_PER_S * dt);
    // Hurt and short of bolts: the floor under the stress level.
    this.level = Math.max(this.stress, clamp01(1 - (s.health ?? 1)) * 0.8, clamp01(1 - (s.ammo ?? 1)) * 0.5);
    this.quietT = hunted ? 0 : this.quietT + dt;
    this.phaseT += dt;
    if (this.phase === 'build' && this.level >= PACING.PEAK) this.go('peak');
    else if (this.phase === 'peak' && this.phaseT >= PACING.PEAK_S) this.go('relax');
    else if (this.phase === 'relax' && this.phaseT >= PACING.RELAX_S && this.level < PACING.CALM) this.go('build');
    return this.phase;
  }
  go(phase) { this.phase = phase; this.phaseT = 0; }

  // May a hunt wave go out now?
  allowWave() { return this.phase === 'build'; }
  // Seconds until the next wave, from the alert map's own delay: sooner while the player is fresh.
  delay(base) { return base * (0.6 + 0.8 * this.level); }
  // How many machines in the wave: one more after a long quiet spell, one fewer when already strained.
  size(n) { return Math.max(1, n + (this.quietT >= PACING.QUIET_S ? 1 : 0) - (this.level > 0.6 ? 1 : 0)); }
  sent() { this.waves++; this.quietT = 0; }
}

/* The director's inputs from the local Falconer (`human`), tolerant of missing fields. */
export function playerStress(human, prevHp, hunters, kills, weapons) {
  if (!human?.alive) return { health: 1, ammo: 1, hurt: 0, hunters: 0, kills: 0 };
  const max = human.maxHp || 100;
  let ammo = 1;
  const a = human.ammo?.[human.weapon], W = weapons?.[human.weapon];
  if (a && W && Number.isFinite(a.mag) && Number.isFinite(a.reserve) && W.mag + W.reserve > 0) ammo = (a.mag + a.reserve) / (W.mag + W.reserve);
  return { health: human.hp / max, ammo, hurt: prevHp > human.hp ? (prevHp - human.hp) / max : 0, hunters, kills };
}
