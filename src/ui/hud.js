/* In-game HUD: readouts, bars, tools, target brackets, scores, toasts. */
import * as THREE from 'three';

const $ = (s) => document.querySelector(s);

export class Hud {
  constructor() {
    this.readouts = [];
    this.tgtPool = [];
    this.frame = 0;
    this.toastTimer = 0;
  }

  setup(bot) {
    const box = $('#readouts');
    box.innerHTML = '';
    const names = ['SPD', 'ALT', 'BAT', 'SIG'];
    if (bot.type === 'wing' || bot.type === 'quad') names.splice(2, 0, 'THR');
    this.readouts = names.map(() => {
      const d = document.createElement('div');
      d.className = 'readout';
      d.innerHTML = '<span class="lbl"></span><span class="val"></span><span class="unit"></span>';
      box.appendChild(d);
      return d;
    });
    const tp = $('#tools-panel');
    tp.innerHTML = '';
    this.toolEls = bot.tools.map((t, i) => {
      const d = document.createElement('div');
      d.className = 'tool';
      d.innerHTML = `<span>${i === 0 ? '<kbd>F</kbd>' : '<kbd>G</kbd>'} ${t.part.name}</span><b></b>`;
      tp.appendChild(d);
      return d.querySelector('b');
    });
    const air = bot.type === 'quad' || bot.type === 'wing';
    $('#stick-l span').textContent = air ? 'THROTTLE / YAW' : 'STEER';
    $('#stick-r span').textContent = air ? 'PITCH / ROLL' : 'GAS / BRAKE';
    $('#btn-action').hidden = air;
    $('#btn-fire1').hidden = bot.tools.length < 1 || bot.tools[0].kind === 'target';
    $('#btn-fire2').hidden = bot.tools.length < 2 || bot.tools[1].kind === 'target';
    $('#pip-frame').hidden = !bot.mesh.pipMount;
  }

  update(game) {
    this.frame++;
    const bot = game.bot;
    if (bot && this.frame % 3 === 0) {
      const sp = Math.round(Math.hypot(bot.preVel.x, bot.preVel.y, bot.preVel.z) * 3.6);
      const vals = [['SPD', sp, 'km/h']];
      vals.push(['ALT', game.agl === null ? '—' : Math.max(0, Math.round(game.agl)), 'm']);
      if (bot.type === 'wing' || bot.type === 'quad') vals.push(['THR', Math.round((bot.loco.thr || 0) * 100), '%']);
      const bat = Math.round((bot.energy / bot.stats.energy) * 100);
      vals.push(['BAT', bat, bot.charging ? '⚡' : '%']);
      const sig = Math.max(0, Math.round((1 - bot.signalRatio) * 100));
      vals.push(['SIG', sig, '%']);
      vals.forEach(([l, v, u], i) => {
        const r = this.readouts[i];
        if (!r) return;
        r.children[0].textContent = l; r.children[1].textContent = v; r.children[2].textContent = u;
        r.classList.toggle('warn-r', (l === 'BAT' && v < 15) || (l === 'SIG' && v < 15));
      });
      $('#bar-hp').style.width = `${Math.max(0, (bot.hp / bot.maxHp) * 100)}%`;
      $('#bar-bat').style.width = `${Math.max(0, bat)}%`;
      bot.tools.forEach((t, i) => { if (this.toolEls[i]) this.toolEls[i].textContent = t.hud(); });
      const chip = $('#h-mode');
      const bits = [bot.design.name.toUpperCase(), game.camMode === 'fpv' ? 'FPV' : 'CHASE'];
      if (bot.type === 'quad') bits.push(game.flightMode.toUpperCase());
      if (game.heatOn) bits.push(game.blackHot ? 'BLACK-HOT' : 'WHITE-HOT');
      if (bot.pos.y < game.world.waterLevelAt(bot.pos.x, bot.pos.z) - 0.25) bits.push('UNDERWATER');
      if (!bot.powered && bot.alive) bits.push('BATTERY DEAD');
      chip.textContent = bits.join(' · ');
      $('#signal-lost').hidden = !bot.lost || !bot.alive;
      $('#reticle').hidden = game.camMode !== 'fpv';
    }
    this.targets(game);
  }

  targets(game) {
    const cam = game.camera, bot = game.bot;
    const w = innerWidth, h = innerHeight;
    const marks = [];
    const v = new THREE.Vector3();
    const camPos = cam.position;
    if (bot?.hasTargeting) {
      for (const e of game.enemies?.list || []) {
        const d = e.position.distanceTo(camPos);
        if (d > 300) continue;
        marks.push({ p: v.copy(e.position).setY(e.position.y + 1).clone(), label: `${Math.round(d)} m`, cls: '' });
      }
    }
    for (const r of game.net?.remotes.values() || []) {
      if (!r.alive) continue;
      marks.push({ p: r.position.clone().setY(r.position.y + 0.4), label: r.name, cls: 'player' });
    }
    let n = 0;
    for (const m of marks) {
      m.p.project(cam);
      if (m.p.z > 1 || m.p.z < -1 || Math.abs(m.p.x) > 1.05 || Math.abs(m.p.y) > 1.05) continue;
      const x = (m.p.x * 0.5 + 0.5) * w, y = (-m.p.y * 0.5 + 0.5) * h;
      let el = this.tgtPool[n];
      if (!el) { el = document.createElement('div'); el.innerHTML = '<span></span>'; $('#targets').appendChild(el); this.tgtPool.push(el); }
      el.className = 'tgt ' + m.cls + (!m.cls && Math.hypot(x - w / 2, y - h / 2) < 40 ? ' lock' : '');
      el.style.transform = `translate(${x}px, ${y}px)`;
      el.style.left = '0'; el.style.top = '0';
      el.firstChild.textContent = m.label;
      el.hidden = false;
      n++;
    }
    for (let i = n; i < this.tgtPool.length; i++) this.tgtPool[i].hidden = true;
  }

  scores(game) {
    const list = [...game.scores.entries()].sort((a, b) => b[1].kills - a[1].kills);
    $('#score').innerHTML = list.map(([id, s]) => `<div class="${id === game.selfId ? 'me' : ''}">${s.name} · ${s.kills}</div>`).join('')
      + (game.net ? `<div>ROOM ${game.net.code}</div>` : '');
  }

  toast(msg, ms = 1800) {
    const el = $('#toast');
    el.textContent = msg; el.hidden = false;
    clearTimeout(this.toastTimer);
    if (ms) this.toastTimer = setTimeout(() => { el.hidden = true; }, ms);
  }
}
