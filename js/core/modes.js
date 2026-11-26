// Ship classes, the three voyage modes, boss captains and bounty boards.
import { pick, range } from './rng.js';

export const SHIP_CLASSES = {
  sloop: {
    name: 'Smuggler sloop', faction: 'smuggler', hull: 70, sails: 60, crew: 28, speed: 14.5, guns: 4,
    length: 17, prefRange: 90, maxRange: 160, courage: 0.35, reload: 4.6, loot: 'Rum & contraband',
  },
  merchant: {
    name: 'Merchant galleon', faction: 'merchant', hull: 150, sails: 110, crew: 45, speed: 9.5, guns: 5,
    length: 30, prefRange: 120, maxRange: 170, courage: 0.25, reload: 5.5, loot: 'Spice, silk & silver',
  },
  frigate: {
    name: 'Royal Navy frigate', faction: 'navy', hull: 190, sails: 120, crew: 70, speed: 12.5, guns: 9,
    length: 34, prefRange: 120, maxRange: 210, courage: 0.85, reload: 4.2, loot: 'Admiralty payroll',
  },
  raider: {
    name: 'Cursed raider', faction: 'cursed', hull: 80, sails: 60, crew: 30, speed: 13.5, guns: 4,
    length: 18, prefRange: 80, maxRange: 160, courage: 1, reload: 4.4, loot: 'Drowned coin',
  },
  ghost: {
    name: 'Cursed ghost galleon', faction: 'cursed', hull: 300, sails: 160, crew: 110, speed: 11.5, guns: 9,
    length: 38, prefRange: 110, maxRange: 220, courage: 1, reload: 3.8, loot: 'Cursed doubloons',
  },
};

export const MODES = {
  voyage: {
    id: 'voyage', name: 'Open-Sea Voyage', lamp: 'amber',
    blurb: 'Roam the archipelago, hunt bounties, raise cursed relics, face the Kraken and refit at Port Tortuga.',
  },
  armada: {
    id: 'armada', name: 'Cursed Armada', lamp: 'emerald',
    blurb: 'Five named ghost captains, back to back, inside a storm ring that tightens around you.',
  },
  gauntlet: {
    id: 'gauntlet', name: 'Maelstrom Gauntlet', lamp: 'flame',
    blurb: 'Hold the rim of a vast whirlpool against endless cursed raiders as the hurricane worsens.',
  },
};

export const GHOST_CAPTAINS = [
  { name: 'Captain Morwenna Vane', ship: "The Widow's Lament", hull: 260, volley: 1, escorts: 0, fogPhase: false, ram: false, arena: 520 },
  { name: 'Ezekiel Thorne, the Drowned Bishop', ship: 'The Sunken Psalm', hull: 320, volley: 1, escorts: 0, fogPhase: true, ram: false, arena: 480 },
  { name: 'Old Barnacle Hesketh', ship: 'The Coral Maw', hull: 380, volley: 2, escorts: 1, fogPhase: false, ram: true, arena: 450 },
  { name: 'Isolde Grey of the Pale Lantern', ship: 'The Pale Lantern', hull: 430, volley: 2, escorts: 2, fogPhase: true, ram: false, arena: 420 },
  { name: 'Admiral Corvin Ashgrave', ship: 'The Black Horizon', hull: 620, volley: 3, escorts: 2, fogPhase: true, ram: true, arena: 400, maelstrom: true },
];

/** Composition of a gauntlet wave (1-based). */
export function gauntletWave(n) {
  const w = Math.max(1, Math.floor(n));
  const raiders = 2 + Math.floor(w * 0.8);
  const frigates = w >= 3 ? Math.floor((w - 1) / 3) : 0;
  const ghosts = w % 4 === 0 ? 1 + Math.floor(w / 8) : 0;
  return {
    raiders: Math.min(raiders, 9), frigates: Math.min(frigates, 3), ghosts: Math.min(ghosts, 2),
    storm: Math.min(1, 0.35 + w * 0.08),
    vortex: Math.min(1, 0.45 + w * 0.06),
    bonus: 120 + w * 40,
  };
}

/** Arena radius for the boss rush: closes in over the fight, never below a floor. */
export function arenaRadius(start, elapsed, floor = 190) {
  return Math.max(floor, start - elapsed * 1.6);
}

const SHIP_NAMES = ['Merry Jest', 'Saint Brendan', 'Gilded Gull', 'Black Pearl Oyster', 'Marigold', 'Lady Abigail', 'Sea Lark', 'Golden Hind Whelp', 'Hope of Bristol', 'Constant Wren'];
const NAVY_NAMES = ['HMS Resolute', 'HMS Vigilant', 'HMS Tempest', 'HMS Arbiter', 'HMS Sovereign Hawk', 'HMS Steadfast'];

/** Make one bounty for the voyage board. */
export function makeBounty(rng, ctx) {
  const roll = rng();
  if (ctx.relicsLeft > 0 && roll < 0.3) {
    return { kind: 'relic', title: 'Raise a cursed relic', detail: 'Follow the compass to a sunken relic buoy and sail over it.', reward: 160 };
  }
  if (ctx.krakenReady && roll < 0.45) {
    return { kind: 'kraken', title: 'Wake the Kraken', detail: 'Sail into the deep water past the reefs at night. Blast its glowing weak spots.', reward: 700 };
  }
  if (roll < 0.62) {
    const name = pick(rng, NAVY_NAMES);
    return { kind: 'sink', cls: 'frigate', shipName: name, title: `Sink the ${name}`, detail: 'A Royal Navy frigate hunts the trade routes. Douse your lanterns at night to slip close.', reward: Math.round(range(rng, 380, 460)) };
  }
  if (roll < 0.82) {
    const name = pick(rng, SHIP_NAMES);
    return { kind: 'board', cls: 'merchant', shipName: name, title: `Plunder the ${name}`, detail: 'Grapeshot the deck until her crew breaks, then pull alongside and press F to board.', reward: Math.round(range(rng, 300, 380)) };
  }
  const name = pick(rng, SHIP_NAMES);
  return { kind: 'sink', cls: 'sloop', shipName: name, title: `Run down the smuggler ${name}`, detail: 'A fast sloop running contraband. Chainshot her sails, then finish her.', reward: Math.round(range(rng, 220, 280)) };
}
