/* Player profile: a character from the Greiye character maker (`greiye.character` JSON, see
   github.com/Greiye/character-designer) worn as the player's Falconer.
   - Where it comes from: a file imported in Prepare → Falconer, the in-game maker, or the web maker's
     own autosave. The web maker and the game are both on greiye.github.io, so they share localStorage
     and a character made there shows up here with no import.
   - What it does: name (the pilot name), an epithet from the top stat, and the face on the Field HUD,
     which changes expression with the fight. Stats are COSMETIC ONLY: flavor, never damage, speed or odds.
   - Hand-edited files (checksum mismatch) still load; they are only tagged.
   Pure: no DOM, no THREE. Storage is passed in (localStorage in the game, a stub in the tests). */
import { PartRegistry, importCharacter, serializeCharacter } from '@greiye/character-designer';
import { placeholderRegistry, placeholderStats, placeholderPersonality, PLACEHOLDER_EXPRESSIONS } from '@greiye/character-designer/content/placeholder';

export const PROFILE_KEY = 'skydrone.profile';
/** The web maker's autosave key (Designer's default). Same origin on GitHub Pages. */
export const MAKER_KEY = 'character-designer:current';
export const MAKER_URL = 'https://greiye.github.io/character-designer/';
/** Stored in PROFILE_KEY when the player cleared their profile: don't fall back to the maker draft. */
const NONE = 'none';

export const registry = new PartRegistry(placeholderRegistry);
export const STATS = placeholderStats;
export const EXPRESSIONS = PLACEHOLDER_EXPRESSIONS;
const OPTS = { stats: placeholderStats, personality: placeholderPersonality, expressions: PLACEHOLDER_EXPRESSIONS };

/** Reads character JSON (text or object). Throws CharacterFormatError on files that aren't characters. */
export function readProfile(input) {
  return importCharacter(input, registry, OPTS);
}

export const serializeProfile = (character) => serializeCharacter(character);

/**
 * The profile in use, or null. `source` is 'profile' (chosen in the game) or 'maker' (the web
 * maker's draft, used until one is chosen). A broken file is skipped, never thrown.
 */
export function loadProfile(storage = globalThis.localStorage) {
  const get = (k) => { try { return storage?.getItem(k) ?? null; } catch { return null; } };
  const own = get(PROFILE_KEY);
  if (own === NONE) return null;
  for (const [source, text] of [['profile', own], ['maker', own ? null : get(MAKER_KEY)]]) {
    if (!text) continue;
    try { return { ...readProfile(text), source, text }; } catch { /* broken file: try the next */ }
  }
  return null;
}

/** Stores the profile exactly as given, so its checksum (and integrity tag) survive. */
export function saveProfile(text, storage = globalThis.localStorage) {
  const r = readProfile(text); // throws on a bad file before anything is stored
  try { storage.setItem(PROFILE_KEY, typeof text === 'string' ? text : JSON.stringify(text)); } catch { /* private mode */ }
  return r;
}

/** Stop using a profile (the web maker's own draft is left alone). */
export function clearProfile(storage = globalThis.localStorage) {
  try { storage.setItem(PROFILE_KEY, NONE); } catch { /* private mode */ }
}

/** The pilot name the game shows (HUD, co-op, scoreboard): the character's name, max 16 chars. */
export function callsign(character) {
  return String(character?.name || '').replace(/\s+/g, ' ').trim().slice(0, 16) || 'Pilot';
}

// Epithet from the highest stat, if it stands out (base 5; needs 7+). Flavor only.
const EPITHETS = {
  str: 'the Strong', dex: 'Quickhand', con: 'the Unbowed', int: 'the Learned',
  wis: 'the Wary', cha: 'Silver-tongue', luck: 'the Lucky',
};
export function epithet(character) {
  const s = character?.stats;
  if (!s) return '';
  let best = null;
  for (const d of STATS.stats) if ((s[d.id] ?? 0) >= STATS.base + 2 && (!best || s[d.id] > s[best])) best = d.id;
  return best ? EPITHETS[best] || '' : '';
}

/** One line for menus: "STR 7 · DEX 5 · …". */
export const statLine = (character) => STATS.stats.map((d) => `${d.abbr} ${character?.stats?.[d.id] ?? STATS.base}`).join(' · ');

/**
 * The face on the HUD. Feed it the fight each frame; it returns the expression to show.
 * Getting hit: a shout (a big hit: surprised). A kill: smug (laugh with CHA 7+). Badly hurt: sad
 * (angry with CON 7+). Otherwise the character's own expression. Cosmetic: stats only pick faces.
 */
export class FaceMood {
  constructor(character) {
    this.base = character?.face?.expression || 'neutral';
    const s = character?.stats || {};
    this.killFace = (s.cha ?? 0) >= 7 ? 'laugh' : 'smug';
    this.hurtFace = (s.con ?? 0) >= 7 ? 'angry' : 'sad';
    this.flash = null; this.t = 0; this.hp = null; this.kills = null;
  }

  update(dt, { hp, maxHp = 100, kills = 0 }) {
    const f = Math.max(0, hp / (maxHp || 100));
    if (this.t > 0 && (this.t -= dt) <= 0) this.flash = null;
    if (this.hp !== null && hp < this.hp - 0.5) this.react(this.hp - hp >= 25 ? 'surprised' : 'shout', 0.8);
    if (this.kills !== null && kills > this.kills) this.react(this.killFace, 1.6);
    this.hp = hp; this.kills = kills;
    if (this.flash) return this.flash;
    return f > 0 && f < 0.35 ? this.hurtFace : this.base;
  }

  react(expression, secs) { this.flash = expression; this.t = secs; }
}
