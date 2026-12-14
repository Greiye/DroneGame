/* Relics: the Order's books (bible §5, §14; BACKLOG L4 "relic loot and a codex unlocked by recovered books").
   One book lies somewhere in every ward, most often in a hollow building. Recover it and it joins your
   library for good (kept between sorties): the Codex in the main menu gains its page, and some books teach
   a trick that stays with you. A book you already hold is a copy: the Order pays for it, checked line by
   line by two Clerks. */

const KEY = 'skydrone.codex';
export const BOOKS = [
  { id: 'psalter', title: 'A Psalter, water-stained', kind: 'the Psalter (man pages)', perk: 'Recon on the slate runs a quarter faster.',
    text: 'Page after page of invocations, each with its flags and its warnings. The Clerks say a cunning-man who knows the Psalter never has to guess.' },
  { id: 'canons', title: 'The Canons, bound in tarp', kind: 'the Canons (RFCs)', perk: 'Hexes raise 15% less Trace.',
    text: 'How the Song is meant to be sung: the framing of a verse, the shape of a Claim. A forged verse sung by the Canons sounds like the Host itself.' },
  { id: 'herbal', title: 'A copied Herbal', kind: 'an herbal (the Great Copying)', perk: 'Physick kits heal 25% more.',
    text: 'Moss for wounds, honey for burns, willow for fever, boil everything. Most of the Burgh’s physick is in this book and its copies.' },
  { id: 'almanac', title: 'A salvager’s almanac', kind: 'an almanac', perk: 'You start every ward with 1 more scrap.',
    text: 'Tide tables for the canals, which wards flood in spring, which halls were stripped and when. Someone walked a long way to write it.' },
  { id: 'bestiary', title: 'A Bestiary fragment', kind: 'the Bestiary (a programming book)', perk: 'Hacks draw less from the deck battery (18 instead of 25).',
    text: 'Twelve pages of an original. The Order would trade a tower for the rest. The Clerks call it holy; the lords call it a deed.' },
  { id: 'hours', title: 'The Hours of a sense-table', kind: 'the Hours (datasheets)', perk: 'Sense-tables fetch 30% more silver.',
    text: 'Pin-outs, voltages, the lens tolerances of an Ember eye. The lens-grinders of Saltmarch pay double for a Falconer who reads it.' },
  { id: 'ledger', title: 'A page in Blue’s hand', kind: 'a war-era log', perk: null,
    text: 'Columns of unit numbers and the times they stopped answering. At the foot, a line in another hand: "hold the quays". Red or Blue? No one can say.' },
  { id: 'mill', title: 'A treatise on water-wheels', kind: 'a medieval treatise', perk: null,
    text: 'Undershot, overshot, the gearing of a fulling mill. Cold power, quiet power: the only kind the Vow allows.' },
];

const load = () => { try { return new Set(JSON.parse(localStorage.getItem(KEY)) || []); } catch { return new Set(); } };
export const codex = load();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify([...codex])); } catch { /* private mode */ } };
export const hasBook = (id) => codex.has(id);

// The main menu's Codex page for the books you hold.
export function renderCodex() {
  const el = typeof document !== 'undefined' && document.getElementById('wiki-books');
  if (!el) return;
  const got = BOOKS.filter((b) => codex.has(b.id));
  el.innerHTML = got.length
    ? got.map((b) => `<p><b>${b.title}</b> <small>· ${b.kind}</small><br>${b.text}${b.perk ? `<br><i>${b.perk}</i>` : ''}</p>`).join('') + `<p class="hint">${got.length} of ${BOOKS.length} books recovered.</p>`
    : '<p class="hint">No books yet. One lies somewhere in every ward, most often in a hollow hall.</p>';
}
renderCodex();

export class Relics {
  constructor(game, world, loot, rng) {
    this.game = game; this.applied = false;
    // Seeded per ward: which book lies here (the first you lack in a seeded order), and where.
    const order = BOOKS.map((b) => b.id);
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    this.book = order.find((id) => !codex.has(id)) || order[0];
    const spots = (world.interiorSpots || []).filter((p) => !(world.deepAt?.(p.x, p.z)));
    let pos = spots.length ? spots[Math.floor(rng() * spots.length)].clone() : null;
    for (let i = 0; !pos && i < 30; i++) { const p = world.randomGroundPoint(rng); if (p && !world.deepAt?.(p.x, p.z)) pos = p; }
    if (pos) { const it = loot.add('book0', 'book', pos, rng); if (it) it.book = this.book; }
  }

  update() {
    const h = this.game.human;
    if (this.applied || !h) return;
    this.applied = true;
    if (codex.has('almanac')) h.spareParts = (h.spareParts || 0) + 1;
  }

  // Local player recovers a book. Returns the toast text.
  recover(it) {
    const b = BOOKS.find((x) => x.id === (it.book || this.book)) || BOOKS[0];
    if (codex.has(b.id)) {
      const m = 40 + ((it.seed || 0) % 40);
      this.game.money += m;
      return `a copy of ${b.title.toLowerCase()} (the Order pays ${m} silver)`;
    }
    codex.add(b.id); save(); renderCodex();
    this.game.hud?.poster?.({ k: 'Recovered for the Codex', t: b.title, ascii: 'seraph', s: b.text, m: b.perk || `${b.kind} · ${codex.size} of ${BOOKS.length} books`, tone: 'win', ms: 3200 });
    return `${b.title} (to the Codex${b.perk ? `: ${b.perk.toLowerCase()}` : ''})`;
  }
}
