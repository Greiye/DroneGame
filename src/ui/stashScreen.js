/* The stash screen: between wards (after the road pick) and from the main menu (pack for the next
   sortie). Two columns of counts, "Carry" and "Stash"; arrows move items between them. Carry is held
   to what a freshly issued operator has room for (stash.js room()); the stash has no limit.
   Resolves { pack, items } when closed (Done, Enter or Escape). Pure DOM; the counts logic is stash.js. */
import { ITEMS, ITEM_IDS, room, move, total, asMagazines } from '../game/stash.js';
import { HUMAN_WEAPONS } from '../game/weapons.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// One click moves a magazine's worth of bolts, or one of anything else; Shift-click moves all.
function step(id, ctx) {
  const k = ITEMS[id].weapon;
  return k ? (ctx?.magOf ? ctx.magOf(k) : HUMAN_WEAPONS[k].mag) : 1;
}

export function openStash({ title = 'The Eyrie stash', sub = '', pack = {}, items = {}, ctx = {}, doneLabel = 'Done' } = {}) {
  pack = { ...pack }; items = { ...items };
  return new Promise((resolve) => {
    const el = document.createElement('div'); el.id = 'stash';
    document.body.appendChild(el);
    const render = () => {
      const ids = ITEM_IDS.filter((id) => pack[id] || items[id]);
      let group = '';
      const rows = ids.map((id) => {
        const it = ITEMS[id], cap = room(id, ctx), p = pack[id] || 0, s = items[id] || 0;
        const head = it.group !== group ? `<div class="st-group">${esc((group = it.group))}</div>` : '';
        const mags = asMagazines(id, p, ctx);
        return `${head}<div class="st-row"><span class="st-name">${it.icon ? `${esc(it.icon)} ` : ''}${esc(it.name)}</span>`
          + `<span class="st-n" title="${esc(mags)}">${p}${Number.isFinite(cap) ? `<i>/${cap}</i>` : ''}</span>`
          + `<button type="button" class="st-mv" data-id="${id}" data-to="stash" ${p ? '' : 'disabled'} aria-label="Stash ${esc(it.name)}">▸</button>`
          + `<button type="button" class="st-mv" data-id="${id}" data-to="pack" ${s && p < cap ? '' : 'disabled'} aria-label="Carry ${esc(it.name)}">◂</button>`
          + `<span class="st-n">${s}</span></div>`;
      }).join('');
      el.innerHTML = `<div class="panel"><h2>${esc(title)}</h2>${sub ? `<p class="sub">${esc(sub)}</p>` : ''}`
        + `<div class="st-cols"><span>Item</span><span>Carry</span><span></span><span></span><span>Stash</span></div>`
        + `<div class="st-list">${rows || '<p class="st-empty">Nothing found yet. Loot you carry above the standard issue comes here.</p>'}</div>`
        + `<p class="hint">Click moves one (a magazine's worth of bolts); Shift-click moves all. Carried items go into the next ward on top of the issue. Nothing is lost when you fall.</p>`
        + `<div class="st-foot"><button type="button" class="ghost" data-all="stash">Stash all</button><button type="button" class="ghost" data-all="pack">Carry what fits</button><button type="button" class="st-done">${esc(doneLabel)} · carry ${total(pack)}</button></div></div>`;
    };
    const shift = (id, to, n) => (to === 'stash' ? move(pack, items, id, n) : move(items, pack, id, n, room(id, ctx)));
    const done = () => { removeEventListener('keydown', key, true); el.remove(); resolve({ pack, items }); };
    const key = (ev) => { if (ev.key === 'Enter' || ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); done(); } };
    addEventListener('keydown', key, true);
    el.addEventListener('click', (ev) => {
      const b = ev.target.closest('button'); if (!b) return;
      if (b.classList.contains('st-done')) { done(); return; }
      if (b.dataset.all) { for (const id of ITEM_IDS) shift(id, b.dataset.all, Infinity); render(); return; }
      if (b.dataset.id) { shift(b.dataset.id, b.dataset.to, ev.shiftKey ? Infinity : step(b.dataset.id, ctx)); render(); }
    });
    render();
    el.querySelector('.st-done')?.focus();
  });
}
