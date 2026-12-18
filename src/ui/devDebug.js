/* Developer debug mode (F9, ?debug, or Settings → Developer debug mode).
   A small terminal panel for testing a ward without playing it straight:
   - God mode: the Falconer takes no damage and the flying Sparrow never runs out of wind.
   - Spawn: any machine kind, a few metres ahead of whoever you are controlling.
   - Navigation: teleport ahead, back home, or to a random street; clear every machine; the F8 AI overlay.
   - A readout of position, ward seed, machine count and frame time.
   The panel only calls the hooks main.js gives it, so it holds no game state of its own. */
import { ENEMY_TYPES, TYPE_IDS } from '../enemies/enemies.js';

const CSS = `
#dev-debug{position:fixed;top:8px;left:8px;z-index:60;width:230px;padding:8px 10px;font:12px/1.35 ui-monospace,Menlo,Consolas,monospace;
  color:#e8f0e8;background:rgba(10,12,10,.82);border:1px solid rgba(232,240,232,.35);border-radius:4px;user-select:none}
#dev-debug h4{margin:0 0 6px;font-size:11px;letter-spacing:.12em;opacity:.8}
#dev-debug button,#dev-debug select{font:inherit;color:inherit;background:rgba(255,255,255,.06);border:1px solid rgba(232,240,232,.3);
  border-radius:3px;padding:2px 6px;margin:2px 2px 2px 0;cursor:pointer}
#dev-debug button:hover{background:rgba(255,255,255,.16)}
#dev-debug label{display:block;margin:2px 0;cursor:pointer}
#dev-debug .row{margin:4px 0}
#dev-debug pre{margin:6px 0 0;white-space:pre;opacity:.85}`;

export class DevDebug {
  /* hooks: { spawn(type), teleport(where), clear(), toggleAi(), aiOn(), readout() → string, onToggle(on) } */
  constructor(hooks = {}) {
    this.hooks = hooks;
    this.on = false;
    this.god = false;
    this.el = null;
    this.t = 0;
    if (typeof addEventListener === 'function') addEventListener('keydown', (ev) => { if (ev.code === 'F9') { ev.preventDefault?.(); this.toggle(); } });
    if (typeof location !== 'undefined' && new URLSearchParams(location.search).has('debug')) this.toggle(true, true);
  }

  toggle(on = !this.on, quiet = false) {
    this.on = !!on;
    if (!this.on) this.god = false;
    if (this.on) this.ensure();
    if (this.el) { this.el.style.display = this.on ? 'block' : 'none'; this.sync(); }
    if (!quiet) this.hooks.onToggle?.(this.on);
  }

  ensure() {
    if (this.el || typeof document === 'undefined' || !document.body?.appendChild) return;
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    const el = document.createElement('div'); el.id = 'dev-debug';
    const opts = TYPE_IDS.map((k) => `<option value="${k}">${ENEMY_TYPES[k].name}</option>`).join('');
    el.innerHTML = `<h4>DEBUG MODE · F9</h4>
      <label><input type="checkbox" data-k="god"> God mode (no damage, full wind)</label>
      <label><input type="checkbox" data-k="ai"> AI overlay (F8)</label>
      <div class="row"><select data-k="type">${opts}</select><button data-a="spawn">Spawn</button></div>
      <div class="row"><button data-a="ahead">Jump 30 m</button><button data-a="home">Home</button><button data-a="random">Random street</button></div>
      <div class="row"><button data-a="clear">Clear machines</button></div>
      <pre data-k="out"></pre>`;
    // Keep game keys from firing while the panel has focus.
    el.addEventListener('keydown', (ev) => { if (ev.code !== 'F9') ev.stopPropagation(); });
    el.addEventListener('change', (ev) => {
      const k = ev.target.dataset.k;
      if (k === 'god') this.god = ev.target.checked;
      if (k === 'ai') this.hooks.toggleAi?.();
    });
    el.addEventListener('click', (ev) => {
      const a = ev.target.dataset?.a; if (!a) return;
      if (a === 'spawn') this.hooks.spawn?.(el.querySelector('[data-k=type]').value);
      else if (a === 'clear') this.hooks.clear?.();
      else this.hooks.teleport?.(a);
      ev.target.blur();
    });
    document.body.appendChild(el);
    this.el = el;
  }

  sync() {
    if (!this.el) return;
    this.el.querySelector('[data-k=god]').checked = this.god;
    this.el.querySelector('[data-k=ai]').checked = !!this.hooks.aiOn?.();
  }

  // Called once a frame; refreshes the readout four times a second.
  update(dt) {
    if (!this.on || !this.el) return;
    this.t -= dt;
    if (this.t > 0) return;
    this.t = 0.25;
    this.el.querySelector('[data-k=out]').textContent = this.hooks.readout?.() || '';
    this.el.querySelector('[data-k=ai]').checked = !!this.hooks.aiOn?.();
  }
}
