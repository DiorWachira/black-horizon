// Shot types, trajectories and damage rules. Pure and tested.

export const GRAVITY = 9.81;

export const AMMO = {
  round: {
    id: 'round', key: '1', name: 'Roundshot', speed: 74, pellets: 1, spread: 0.008,
    hull: 13, sails: 2, crew: 1.5, fireChance: 0.12, critChance: 0.05,
    blurb: 'Punches the hull. Starts deck fires and makes a wounded ship list.',
  },
  chain: {
    id: 'chain', key: '2', name: 'Chainshot', speed: 62, pellets: 1, spread: 0.016,
    hull: 3, sails: 15, crew: 1, fireChance: 0, critChance: 0,
    blurb: 'Spinning linked pairs. Shreds sails and cripples speed and turning.',
  },
  grape: {
    id: 'grape', key: '3', name: 'Grapeshot', speed: 58, pellets: 5, spread: 0.07,
    hull: 0.6, sails: 0.8, crew: 3.2, fireChance: 0, critChance: 0, falloff: 70,
    blurb: 'Close-range shrapnel. Sweeps the deck and breaks crew morale for boarding.',
  },
};
export const AMMO_ORDER = ['round', 'chain', 'grape'];

export const KEG = { damage: 55, radius: 13, armRange: 9, fuse: 45, crew: 8, sails: 10 };

/** Initial velocity for a gun on a ship's side. */
export function muzzleVelocity(ammo, sideX, sideZ, elevation, shipVX = 0, shipVZ = 0, out = { x: 0, y: 0, z: 0 }) {
  const c = Math.cos(elevation), s = Math.sin(elevation);
  out.x = sideX * ammo.speed * c + shipVX;
  out.y = ammo.speed * s;
  out.z = sideZ * ammo.speed * c + shipVZ;
  return out;
}

/** Flat-water range for an elevation (m). */
export function flatRange(speed, elevation, muzzleHeight = 3) {
  const vx = speed * Math.cos(elevation), vy = speed * Math.sin(elevation);
  const t = (vy + Math.sqrt(vy * vy + 2 * GRAVITY * muzzleHeight)) / GRAVITY;
  return vx * t;
}

/** Elevation that drops a shot at distance d on flat water (low arc), clamped to the gun's limits. */
export function elevationFor(speed, d, muzzleHeight = 3, maxElev = 0.26) {
  let lo = -0.05, hi = maxElev;
  for (let i = 0; i < 28; i++) {
    const mid = (lo + hi) / 2;
    if (flatRange(speed, mid, muzzleHeight) < d) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

/**
 * Sample a trajectory into an array of {x,y,z} until it falls below seaLevel(x,z).
 * Used for the aiming ribbon; seaLevel lets the ribbon land on the live waves.
 */
export function predictArc(px, py, pz, vx, vy, vz, seaLevel, maxPts = 48, dt = 0.07, out = []) {
  let n = 0;
  let x = px, y = py, z = pz, uy = vy;
  for (let i = 0; i < maxPts; i++) {
    const p = out[n] || (out[n] = { x: 0, y: 0, z: 0 });
    p.x = x; p.y = y; p.z = z; n++;
    x += vx * dt; z += vz * dt; uy -= GRAVITY * dt; y += uy * dt;
    if (y < seaLevel(x, z)) {
      const q = out[n] || (out[n] = { x: 0, y: 0, z: 0 });
      q.x = x; q.y = seaLevel(x, z); q.z = z; n++;
      break;
    }
  }
  out.length = n;
  return out;
}

/** Semi-implicit Euler step for a ball with light air drag. */
export function stepBall(b, dt) {
  const drag = 1 - 0.012 * dt;
  b.vx *= drag; b.vz *= drag;
  b.vy -= GRAVITY * dt;
  b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
  b.age += dt;
  return b;
}

/**
 * Damage a ship takes from one projectile.
 * @param {object} ship { hull, hullMax, sails, crew, crewMax, armor }
 * @param {object} ammo AMMO entry
 * @param {number} dist distance travelled (grapeshot falls off)
 * @param {number} mult caliber multiplier of the shooter
 * @param {() => number} rng
 * @returns {{hull:number, sails:number, crew:number, fire:boolean, crit:boolean}}
 */
export function resolveHit(ship, ammo, dist, mult, rng) {
  const armor = ship.armor ?? 0;
  const fall = ammo.falloff ? Math.max(0.15, 1 - Math.max(0, dist - 20) / ammo.falloff) : 1;
  const crit = rng() < (ammo.critChance || 0);
  const hull = ammo.hull * mult * fall * (1 - armor) * (crit ? 2.6 : 1);
  const sails = ammo.sails * mult * fall;
  const crew = ammo.crew * fall * mult;
  const fire = rng() < (ammo.fireChance || 0);
  ship.hull = Math.max(0, ship.hull - hull);
  ship.sails = Math.max(0, ship.sails - sails);
  ship.crew = Math.max(0, ship.crew - crew);
  return { hull, sails, crew, fire, crit };
}

/** Keg blast damage at distance d from the blast. 0 outside the radius. */
export function kegDamage(d) {
  if (d >= KEG.radius) return 0;
  const u = d / KEG.radius;
  return KEG.damage * (1 - u * u);
}

/** Listing (0..1): how low a flooding hull sits. Grows sharply below 45% hull. */
export function listingFor(hull, hullMax) {
  const f = hull / Math.max(1, hullMax);
  return f >= 0.45 ? 0 : Math.min(1, ((0.45 - f) / 0.45) ** 1.3);
}

/** A ship can be boarded once its crew's morale breaks. */
export function canBoard(ship) {
  const morale = ship.crew / Math.max(1, ship.crewMax);
  return ship.hull > 0 && (morale < 0.38 || ship.hull / ship.hullMax < 0.18);
}

/** The bow-to-stern ignition schedule for a broadside (ms offsets). */
export function broadsideSchedule(guns, stagger = 45) {
  const out = new Array(guns);
  for (let i = 0; i < guns; i++) out[i] = i * stagger;
  return out;
}
