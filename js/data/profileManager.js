// The Captain's Logbook: several captain profiles in one browser, each with
// its own save (gold, notoriety, refits, livery, relics, bosses, career stats
// and playtime), plus JSON export/import for backups and moving browsers.
// Pure logic over a storage adapter, so it is unit-tested in Node.
import { sanitizeSave, defaultSave } from '../core/economy.js';

export const STORE_KEY = 'bh.profiles';
export const LEGACY_KEY = 'bh.save';
export const SESSION_KEY = 'bh.session';
export const MAX_PROFILES = 8;

export const RANKS = [
  { name: 'Swab', at: 0 },
  { name: 'Deckhand', at: 1500 },
  { name: 'Privateer', at: 5000 },
  { name: 'Pirate Lord', at: 12000 },
  { name: 'Dread Sovereign', at: 25000 },
];

/** Starting flag crests: each sets the emblem flown on sail and flag. */
export const CRESTS = [
  { id: 'skull', name: 'Skull & bones', flag: 'black' },
  { id: 'sun', name: 'Black sun', flag: 'crimson' },
  { id: 'eye', name: 'Kraken eye', flag: 'emerald' },
  { id: 'rose', name: 'Compass rose', flag: 'gold' },
];

/** Notoriety: what the taverns say about you. */
export function notoriety(save) {
  const s = save.stats || {};
  return Math.round((s.plundered || 0) + (s.sunk || 0) * 150 + (s.boarded || 0) * 200 + (save.bossesBeaten || 0) * 1500 + (save.relics || 0) * 300);
}

export function rankFor(save) {
  const n = notoriety(save);
  let r = RANKS[0], next = null;
  for (let i = 0; i < RANKS.length; i++) {
    if (n >= RANKS[i].at) { r = RANKS[i]; next = RANKS[i + 1] || null; }
  }
  return { name: r.name, notoriety: n, next: next ? next.name : null, toNext: next ? next.at - n : 0, index: RANKS.indexOf(r) };
}

const clean = (s, max, fallback) => {
  const t = String(s ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, max);
  return t || fallback;
};

function newId(rng = Math.random) {
  return `cap-${Date.now().toString(36)}-${Math.floor(rng() * 1e9).toString(36)}`;
}

function sanitizeProfile(p) {
  if (!p || typeof p !== 'object') return null;
  const crest = CRESTS.some((c) => c.id === p.crest) ? p.crest : 'skull';
  return {
    id: typeof p.id === 'string' && /^[\w-]{3,64}$/.test(p.id) ? p.id : newId(),
    captain: clean(p.captain, 28, 'Nameless Captain'),
    ship: clean(p.ship, 32, 'The Black Horizon'),
    crest,
    createdAt: Number.isFinite(p.createdAt) ? p.createdAt : Date.now(),
    lastPlayed: Number.isFinite(p.lastPlayed) ? p.lastPlayed : 0,
    save: sanitizeSave(p.save),
  };
}

export function emptyStore() { return { v: 1, active: null, list: [] }; }

export function sanitizeStore(raw) {
  const s = emptyStore();
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.list)) return s;
  const seen = new Set();
  for (const p of raw.list.slice(0, MAX_PROFILES)) {
    const q = sanitizeProfile(p);
    if (!q || seen.has(q.id)) continue;
    seen.add(q.id);
    s.list.push(q);
  }
  s.active = s.list.some((p) => p.id === raw.active) ? raw.active : null;
  return s;
}

export class ProfileManager {
  /** storage: { getItem, setItem, removeItem } (localStorage in the browser). */
  constructor(storage, session = null) {
    this.storage = storage;
    this.session = session;
    this.store = this.load();
  }

  load() {
    let raw = null;
    try { raw = JSON.parse(this.storage.getItem(STORE_KEY) || 'null'); } catch { raw = null; }
    let store = sanitizeStore(raw);
    // Migrate a pre-logbook single save into a first captain.
    if (!store.list.length) {
      let legacy = null;
      try { legacy = JSON.parse(this.storage.getItem(LEGACY_KEY) || 'null'); } catch { legacy = null; }
      if (legacy) {
        const p = sanitizeProfile({ captain: 'Captain', ship: 'The Black Horizon', crest: 'skull', save: legacy });
        store.list.push(p);
        store.active = p.id;
      }
    }
    return store;
  }

  persist() {
    try { this.storage.setItem(STORE_KEY, JSON.stringify(this.store)); return true; } catch { return false; }
  }

  get list() { return this.store.list; }
  get active() { return this.store.list.find((p) => p.id === this.store.active) || null; }

  /** True when this browser tab already chose a captain (survives reloads, not new tabs). */
  sessionCaptain() {
    try { const id = this.session?.getItem(SESSION_KEY); return this.store.list.find((p) => p.id === id) || null; } catch { return null; }
  }

  create({ captain, ship, crest }) {
    if (this.store.list.length >= MAX_PROFILES) return { ok: false, reason: 'full' };
    const name = clean(captain, 28, '');
    if (!name) return { ok: false, reason: 'name' };
    const save = defaultSave();
    const c = CRESTS.find((x) => x.id === crest) || CRESTS[0];
    save.look.emblem = c.id;
    save.look.flag = c.flag;
    const p = sanitizeProfile({ captain: name, ship: clean(ship, 32, 'The Black Horizon'), crest: c.id, save });
    this.store.list.push(p);
    this.select(p.id);
    return { ok: true, profile: p };
  }

  select(id) {
    const p = this.store.list.find((x) => x.id === id);
    if (!p) return null;
    this.store.active = id;
    p.lastPlayed = Date.now();
    try { this.session?.setItem(SESSION_KEY, id); } catch { /* private mode */ }
    this.persist();
    return p;
  }

  remove(id) {
    const i = this.store.list.findIndex((x) => x.id === id);
    if (i < 0) return false;
    this.store.list.splice(i, 1);
    if (this.store.active === id) this.store.active = null;
    this.persist();
    return true;
  }

  /** Save the active captain's game state. */
  saveActive(save) {
    const p = this.active;
    if (!p) return false;
    p.save = sanitizeSave(save);
    p.lastPlayed = Date.now();
    return this.persist();
  }

  /** A backup file's text for one captain. */
  exportProfile(id) {
    const p = this.store.list.find((x) => x.id === id);
    if (!p) return null;
    return JSON.stringify({ kind: 'black-horizon-captain', v: 1, exportedAt: new Date().toISOString(), profile: p }, null, 2);
  }

  /** Import a backup. Same id replaces that captain; otherwise adds a new one. */
  importProfile(text) {
    let data;
    try { data = JSON.parse(text); } catch { return { ok: false, reason: 'json' }; }
    if (!data || data.kind !== 'black-horizon-captain' || !data.profile) return { ok: false, reason: 'kind' };
    const p = sanitizeProfile(data.profile);
    const i = this.store.list.findIndex((x) => x.id === p.id);
    if (i >= 0) this.store.list[i] = p;
    else {
      if (this.store.list.length >= MAX_PROFILES) return { ok: false, reason: 'full' };
      this.store.list.push(p);
    }
    this.persist();
    return { ok: true, profile: p, replaced: i >= 0 };
  }
}

export function formatPlaytime(seconds) {
  const m = Math.floor(seconds / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return `${h} h ${m % 60} min`;
}
