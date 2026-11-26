// Port Tortuga shipwright: upgrade tiers, cosmetics, stats and the save file.
// Pure and tested. The save is validated field by field so a corrupted or
// hand-edited localStorage entry can never put NaN into the physics.

export const UPGRADES = {
  hull: {
    name: 'Hull armour', blurb: 'Doubled oak strakes and iron knees. More hull, less damage per shot.',
    tiers: ['Pine planking', 'Oak strakes', 'Doubled oak', 'Iron-kneed oak', 'Copper-sheathed ironwood'],
    cost: [0, 300, 650, 1200, 2000],
  },
  cannons: {
    name: 'Cannons', blurb: 'Faster gun crews and heavier calibre. Shorter reload, harder hits.',
    tiers: ['6-pounders', '9-pounders', '12-pounders', '18-pounders', '24-pounder long guns'],
    cost: [0, 350, 700, 1300, 2200],
  },
  rigging: {
    name: 'Sail rigging', blurb: 'Lighter spars and better canvas. Higher top speed and quicker turns.',
    tiers: ['Patched canvas', 'Hemp rigging', 'Royal canvas', 'Studding sails', 'Silk-weave racing rig'],
    cost: [0, 250, 550, 1000, 1800],
  },
  specials: {
    name: 'Swivels & mortar', blurb: 'Rail swivel guns that fire on their own up close, then a bow mortar (R).',
    tiers: ['None', 'Rail swivel guns', 'Swivels + bow mortar'],
    cost: [0, 500, 1400],
  },
};
export const UPGRADE_ORDER = ['hull', 'cannons', 'rigging', 'specials'];

export const COSMETICS = {
  stain: {
    name: 'Hull stain',
    options: [
      { id: 'sable', name: 'Sable & gilt', color: '#2e2925', trim: '#b8964f' },
      { id: 'oak', name: 'Weathered oak', color: '#8a5f3a', trim: '#b8934e', frieze: [1.15, 0.42, 0.3] },
      { id: 'ebony', name: 'Charred ebony', color: '#211a17', trim: '#0e0b0a' },
      { id: 'crimson', name: 'Royal crimson', color: '#6e1f1c', trim: '#2a1310' },
      { id: 'teak', name: 'Gilded teak', color: '#8a5a2b', trim: '#c79a45' },
    ],
  },
  sail: {
    name: 'Sail cloth',
    options: [
      { id: 'sable', name: 'Sable, gilt-edged', color: '#3a3532', trim: '#c9a35a' },
      { id: 'bone', name: 'Bone canvas', color: '#efe4c8' },
      { id: 'tar', name: 'Tarred black', color: '#2b2826' },
      { id: 'blood', name: 'Blood red', color: '#8c2a22' },
      { id: 'ash', name: 'Ash grey', color: '#8f918b' },
    ],
  },
  emblem: {
    name: 'Sail emblem',
    options: [
      { id: 'none', name: 'Plain' },
      { id: 'skull', name: 'Skull & bones' },
      { id: 'sun', name: 'Black sun' },
      { id: 'eye', name: 'Kraken eye' },
      { id: 'rose', name: 'Compass rose' },
    ],
  },
  figurehead: {
    name: 'Figurehead',
    options: [
      { id: 'serpent', name: 'Golden serpent' },
      { id: 'kraken', name: 'Iron kraken' },
      { id: 'skull', name: 'Reaper skull' },
      { id: 'lion', name: 'Royal lion' },
    ],
  },
  flag: {
    name: 'Flag',
    options: [
      { id: 'black', name: 'Sable black', color: '#141414' },
      { id: 'crimson', name: 'Crimson', color: '#9c1f1a' },
      { id: 'emerald', name: 'Cursed emerald', color: '#1f7a55' },
      { id: 'gold', name: 'Gold', color: '#c99a2e' },
    ],
  },
};
export const COSMETIC_ORDER = ['stain', 'sail', 'emblem', 'figurehead', 'flag'];

/** Derived ship stats for an upgrade set. */
export function shipStats(up) {
  const h = clampTier('hull', up.hull), c = clampTier('cannons', up.cannons), r = clampTier('rigging', up.rigging), s = clampTier('specials', up.specials);
  return {
    hullMax: [100, 130, 165, 205, 250][h],
    armor: [0, 0.06, 0.12, 0.18, 0.25][h],
    reload: [4.0, 3.5, 3.0, 2.6, 2.2][c],
    caliber: [1, 1.15, 1.3, 1.5, 1.75][c],
    maxSpeed: [17, 18.5, 20, 21.5, 23][r],
    turnMult: [1, 1.06, 1.12, 1.2, 1.28][r],
    swivels: s >= 1,
    mortar: s >= 2,
    kegs: 4 + h,
    crewMax: 60 + 6 * h,
  };
}

export function clampTier(key, t) {
  const max = UPGRADES[key].tiers.length - 1;
  const n = Number.isFinite(t) ? Math.round(t) : 0;
  return Math.max(0, Math.min(max, n));
}

export function nextCost(key, tier) {
  const t = clampTier(key, tier);
  const list = UPGRADES[key].cost;
  return t + 1 < list.length ? list[t + 1] : null;
}

/** Buy the next tier. Returns { ok, reason } and mutates save on success. */
export function buyUpgrade(save, key) {
  const cost = nextCost(key, save.upgrades[key]);
  if (cost === null) return { ok: false, reason: 'max' };
  if (save.gold < cost) return { ok: false, reason: 'gold', short: cost - save.gold };
  save.gold -= cost;
  save.upgrades[key] = clampTier(key, save.upgrades[key] + 1);
  return { ok: true, cost };
}

export function defaultSave() {
  return {
    v: 1,
    gold: 250,
    relics: 0,
    bestGauntlet: 0,
    bossesBeaten: 0,
    upgrades: { hull: 0, cannons: 0, rigging: 0, specials: 0 },
    look: { stain: 'oak', sail: 'bone', emblem: 'skull', figurehead: 'serpent', flag: 'black' },
    settings: { volume: 0.8, music: 0.6, quality: 'high', shanties: true, minimalHud: false },
    stats: { plundered: 0, sunk: 0, boarded: 0, playtime: 0 },
  };
}

/** Accept anything; return a valid save. Unknown or broken fields fall back to defaults. */
export function sanitizeSave(raw) {
  const d = defaultSave();
  if (!raw || typeof raw !== 'object') return d;
  const num = (v, lo, hi, def) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : def);
  const out = d;
  out.gold = Math.floor(num(raw.gold, 0, 9_999_999, d.gold));
  out.relics = Math.floor(num(raw.relics, 0, 999, 0));
  out.bestGauntlet = Math.floor(num(raw.bestGauntlet, 0, 9999, 0));
  out.bossesBeaten = Math.floor(num(raw.bossesBeaten, 0, 99, 0));
  if (raw.upgrades && typeof raw.upgrades === 'object') {
    for (const k of UPGRADE_ORDER) out.upgrades[k] = clampTier(k, raw.upgrades[k]);
  }
  if (raw.look && typeof raw.look === 'object') {
    for (const k of COSMETIC_ORDER) {
      const ok = COSMETICS[k].options.some((o) => o.id === raw.look[k]);
      if (ok) out.look[k] = raw.look[k];
    }
  }
  if (raw.settings && typeof raw.settings === 'object') {
    out.settings.volume = num(raw.settings.volume, 0, 1, d.settings.volume);
    out.settings.music = num(raw.settings.music, 0, 1, d.settings.music);
    out.settings.quality = ['high', 'low'].includes(raw.settings.quality) ? raw.settings.quality : 'high';
    out.settings.shanties = raw.settings.shanties !== false;
    out.settings.minimalHud = raw.settings.minimalHud === true;
  }
  if (raw.stats && typeof raw.stats === 'object') {
    out.stats.plundered = Math.floor(num(raw.stats.plundered, 0, 1e9, 0));
    out.stats.sunk = Math.floor(num(raw.stats.sunk, 0, 1e6, 0));
    out.stats.boarded = Math.floor(num(raw.stats.boarded, 0, 1e6, 0));
    out.stats.playtime = num(raw.stats.playtime, 0, 1e9, 0);
  }
  return out;
}

export function cosmetic(key, id) {
  const list = COSMETICS[key].options;
  return list.find((o) => o.id === id) || list[0];
}

/** Gold paid for sinking or boarding a ship. Boarding pays double. */
export function plunderValue(kind, boarded, rng = Math.random) {
  const base = { sloop: 110, merchant: 220, frigate: 260, raider: 90, ghost: 650 }[kind] ?? 100;
  const roll = 0.85 + rng() * 0.3;
  return Math.round(base * roll * (boarded ? 2 : 1));
}
