// Back to the hub (Mike 2026-12-16). Tales of Artheria's game portals open Iron Sparrow with
// ?from=artheria&return=<hub address>. When both are there, the menu shows a "Back to Artheria" link.
// Only an https address on greiye.github.io is accepted, so the link can't be pointed anywhere else.
export const HUB_HOST = 'greiye.github.io';
const KEY = 'ironsparrow.hubReturn';

// Pure: the link to show for this page's query string, or null.
export function hubReturn(search) {
  let q;
  try { q = new URLSearchParams(search || ''); } catch { return null; }
  if (q.get('from') !== 'artheria') return null;
  const raw = q.get('return');
  if (!raw) return null;
  let u;
  try { u = new URL(raw); } catch { return null; }
  if (u.protocol !== 'https:' || u.hostname !== HUB_HOST || u.port || u.username || u.password) return null;
  return { href: u.href, label: 'Back to Artheria' };
}

// Adds the link to the main menu. Kept for the tab's session, so a reload still shows it.
export function mountHubReturn(doc = document, search = location.search, store = globalThis.sessionStorage) {
  let hub = hubReturn(search);
  try {
    if (hub) store?.setItem(KEY, hub.href);
    else { const saved = store?.getItem(KEY); hub = saved ? hubReturn('?from=artheria&return=' + encodeURIComponent(saved)) : null; }
  } catch { /* storage blocked */ }
  // The menu's own slot under the title choices (index.html #hub-slot).
  const spot = doc.getElementById('hub-slot');
  if (!hub || !spot || doc.getElementById('hub-back')) return null;
  const a = doc.createElement('a');
  a.id = 'hub-back';
  a.className = 'ms-item hub-back';
  a.dataset.item = 'hub';
  a.href = hub.href;
  a.rel = 'noopener';
  const t = doc.createElement('span'); t.className = 'ms-t'; t.textContent = '‹ ' + hub.label;
  const sub = doc.createElement('small'); sub.textContent = 'Through the ring, back to the hub';
  a.append(t, sub);
  spot.replaceWith(a);
  return a;
}
