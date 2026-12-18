// Screen wear: the Falconer's view is a salvaged field terminal, and the glass shows it.
// A small, curated set tied to game state (not a filter stack):
//   provenance  - salvaged part tag, one dead pixel column, dust under glass, faint burn-in
//   condition   - cracked glass that spreads as health drops, clears on respawn
//   risk        - glitch jolt + RGB split + text corruption on each hit, brownout flicker near death
// DOM/CSS only, pointer-events none. Uses its own seeded RNG: never Math.random (tests seed it for replays).

export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// One crack: a few jagged branches out of an impact point (viewBox 0..100 x 0..100 in screen %).
export function crackPath(r, x, y, size) {
  let d = '';
  const arms = 4 + ((r() * 4) | 0);
  for (let i = 0; i < arms; i++) {
    let a = (i / arms) * Math.PI * 2 + r() * 0.6, px = x, py = y;
    d += `M${px.toFixed(1)} ${py.toFixed(1)}`;
    const steps = 3 + ((r() * 4) | 0);
    for (let s = 0; s < steps; s++) {
      a += (r() - 0.5) * 0.9;
      const l = size * (0.25 + r() * 0.5) / (1 + s * 0.3);
      px += Math.cos(a) * l; py += Math.sin(a) * l * 1.6; // screen is wide: stretch y in %
      d += ` L${px.toFixed(1)} ${py.toFixed(1)}`;
    }
  }
  // a ring of short chips around the impact
  for (let i = 0; i < 6; i++) {
    const a = r() * Math.PI * 2, rr = size * 0.12;
    d += ` M${(x + Math.cos(a) * rr).toFixed(1)} ${(y + Math.sin(a) * rr * 1.6).toFixed(1)} l${(Math.cos(a + 1.4) * rr).toFixed(1)} ${(Math.sin(a + 1.4) * rr * 1.6).toFixed(1)}`;
  }
  return d;
}

const GLYPHS = '#%&@$*/\\|<>?▒░▓█¥§';
export function corrupt(text, r, k = 0.35) {
  return [...text].map((c) => (c !== ' ' && r() < k ? GLYPHS[(r() * GLYPHS.length) | 0] : c)).join('');
}

const PARTS = ['KESTREL-II OPTIC', 'MEWS LINK BOARD', 'TALON-7 DRIVER', 'HOODED LENS ASSY', 'CINDER PSU 12V'];

export class ScreenFx {
  constructor(seed) {
    this.r = rng(seed);
    const r = this.r;
    const el = this.el = document.createElement('div');
    el.id = 'screen-fx'; el.setAttribute('aria-hidden', 'true'); el.hidden = true;
    const col = 8 + r() * 84, dust = Array.from({ length: 7 }, () => `<i style="left:${(r() * 100).toFixed(1)}%;top:${(r() * 100).toFixed(1)}%;--s:${(1 + r() * 2.5).toFixed(1)}px"></i>`).join('');
    const sn = `${(1000 + r() * 9000) | 0}-${'ABCDEFH'[(r() * 7) | 0]}`;
    el.innerHTML = `<div class="sf-burn">IRON SPARROW</div><div class="sf-dead" style="left:${col.toFixed(2)}%"></div><div class="sf-dust">${dust}</div>`
      + `<svg class="sf-crack" viewBox="0 0 100 100" preserveAspectRatio="none"><path d=""/></svg>`
      + `<div class="sf-tag">SALVAGED · ${PARTS[(r() * PARTS.length) | 0]}<br>S/N ${sn} · DONOR UNIT</div>`;
    (document.getElementById('hud') || document.body).appendChild(el);
    this.crack = el.querySelector('.sf-crack path');
    this.cracks = []; this.lastHp = null; this.jolt = 0; this.corruptT = 0; this.saved = null;
  }

  reset() { this.cracks = []; this.crack.setAttribute('d', ''); this.lastHp = null; }

  // active: on foot, alive, field HUD showing.
  update(game, dt, active) {
    this.el.hidden = !active;
    document.body.classList.toggle('sf-on', active);
    if (!active) { if (!game.human?.alive) this.reset(); this.restore(); return; }
    const h = game.human, frac = h.hp / (h.maxHp || 100);
    if (this.lastHp != null && h.hp < this.lastHp - 4) this.hit(this.lastHp - h.hp);
    this.lastHp = h.hp;
    // Cracks spread as health drops (one per 20% lost below 70%); the glass is swapped on respawn.
    const want = frac < 0.7 ? Math.min(4, 1 + Math.floor((0.7 - frac) / 0.2)) : 0;
    if (want > this.cracks.length) {
      const r = this.r, corner = this.cracks.length % 4;
      // corners only: the centre of the view stays clear for aiming
      const x = corner % 2 ? 88 + r() * 9 : 3 + r() * 9, y = corner < 2 ? 80 + r() * 16 : 14 + r() * 14;
      this.cracks.push(crackPath(r, x, y, 5 + r() * 3));
      this.crack.setAttribute('d', this.cracks.join(' '));
    } else if (want === 0 && this.cracks.length && frac > 0.95) this.reset();
    document.body.classList.toggle('sf-brown', frac < 0.25);
    if (this.jolt > 0) { this.jolt -= dt; if (this.jolt <= 0) document.body.classList.remove('sf-jolt'); }
    if (this.corruptT > 0) {
      this.corruptT -= dt;
      const o = document.querySelector('#field-hud .fh-obj');
      if (o) { if (this.saved == null) this.saved = o.textContent; o.textContent = corrupt(this.saved, this.r, 0.3 * Math.min(1, this.corruptT * 4)); }
      if (this.corruptT <= 0) this.restore();
    }
  }

  hit(dmg) {
    this.jolt = 0.16 + Math.min(0.2, dmg / 150);
    this.corruptT = 0.35;
    document.body.classList.remove('sf-jolt'); void this.el.offsetWidth; document.body.classList.add('sf-jolt');
  }

  restore() {
    if (this.saved == null) return;
    const o = document.querySelector('#field-hud .fh-obj');
    if (o && /[#%&@$*/\\|<>?▒░▓█¥§]/.test(o.textContent)) o.textContent = this.saved;
    this.saved = null;
  }
}
