import { mountSpin } from './asciiSpin.js';
/* Two short text sequences in the green-phosphor terminal style.
   - Prologue: the facts of the Burgh, shown once before the first menu (replayable from the menu).
   - Recall: at the start of a new run, the Falconer sits in the humvee and remembers what they are for.
   Typed a character at a time; any key, click or tap finishes the line, then skips. */
const $ = (s) => document.querySelector(s);

export const PROLOGUE = [
  '150 AU · 31ST YEAR OF THE SPARROWS · THE UNENDING BURGH',
  '',
  'The Iron Host holds the streets.',
  'Its Demon Forges still burn. No one knows who tends them.',
  'The low wards are flooded. The bare roads belong to the machines.',
  '',
  'Smallfolk farm the drowned lots and strip the ruins for silver.',
  'The Free Company sells its rifles to whoever pays.',
  'The Falconers go down on foot, their Sparrows on the tether.',
  '',
  'No one is coming. There is no camp to fall back to.',
  'The Free Folk do what they can to survive.',
];

export function recallLines(eyrie) {
  return [
    `> FALCONER OF ${eyrie.toUpperCase()}`,
    '',
    'You took the Vow: the Sparrow holds the wind, comes home, cries the alarm.',
    'It never chooses. You choose. That is the whole of the oath.',
    '',
    'The Eyrie paid for your bird in silver it did not have.',
    'One Falconer and a Sparrow are worth a squad of sellswords.',
    '',
    'Bring back the salvage. Bring back the bird. Bring back yourself.',
  ];
}

// Type `lines` into the overlay; resolves when done or skipped.
function play(el, lines, { cps = 55, hold = 1800 } = {}) {
  return new Promise((resolve) => {
    const pre = el.querySelector('.pl-text');
    pre.textContent = '';
    el.hidden = false;
    requestAnimationFrame(() => el.classList.add('on'));
    const full = lines.join('\n');
    let i = 0, done = false, timer = 0, last = performance.now();
    const finish = () => {
      if (done) return; done = true;
      cancelAnimationFrame(timer); removeEventListener('keydown', skip, true); el.removeEventListener('pointerdown', skip);
      el.classList.remove('on');
      setTimeout(() => { el.hidden = true; resolve(); }, 450);
    };
    const skip = (e) => {
      e?.preventDefault?.(); e?.stopPropagation?.();
      if (i < full.length) { i = full.length; pre.textContent = full; setTimeout(finish, 900); } else finish();
    };
    addEventListener('keydown', skip, true); el.addEventListener('pointerdown', skip);
    const tick = (now) => {
      if (done) return;
      const n = Math.floor(((now - last) / 1000) * cps);
      if (n > 0 && i < full.length) {
        last = now;
        // Pause a beat at blank lines.
        i = Math.min(full.length, i + n);
        pre.textContent = full.slice(0, i) + (i < full.length ? '█' : '');
        if (full[i - 1] === '\n' && full[i] === '\n') last += 380;
      }
      if (i >= full.length) { pre.textContent = full; setTimeout(finish, hold); return; }
      timer = requestAnimationFrame(tick);
    };
    timer = requestAnimationFrame(tick);
  });
}

export function showPrologue() { return play($('#prologue'), PROLOGUE, { cps: 48, hold: 2600 }); }
export function showRecall(eyrie) {
  const el = $('#recall');
  const stop = mountSpin(el.querySelector('.pl-spin'), { shapes: ['sparrow'], cols: 50, rows: 24 });
  return play(el, recallLines(eyrie), { cps: 60, hold: 1600 }).then((v) => { stop(); return v; });
}
