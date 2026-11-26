// Wind-angle sailing model for a square-rigged brigantine. Pure and tested.
//
// Conventions: a heading h points the bow along (sin h, cos h) in world xz.
// windAngle is the direction the wind blows TOWARD. The true wind angle (TWA)
// is the angle between the bow and where the wind comes FROM: 0 = in irons,
// π = dead running.

export const TAU = Math.PI * 2;

/** Wrap an angle to (−π, π]. */
export function wrapAngle(a) {
  a = ((a + Math.PI) % TAU + TAU) % TAU - Math.PI;
  return a === -Math.PI ? Math.PI : a;
}

/** True wind angle (0..π) for a heading. */
export function trueWindAngle(heading, windAngle) {
  return Math.abs(wrapAngle(heading - (windAngle + Math.PI)));
}

/** Signed TWA: negative when the wind comes over the starboard side, positive over port. */
export function signedWindAngle(heading, windAngle) {
  return wrapAngle((windAngle + Math.PI) - heading);
}

const DEG = Math.PI / 180;

/**
 * Sail efficiency polar: share of the wind's drive the rig can turn into
 * forward motion at a TWA. Square sails are poor close to the wind and best
 * on a broad reach; dead downwind the after sails blanket the fore sails.
 */
export function polar(twa) {
  const d = twa / DEG;
  // A forgiving, game-friendly rig: only an 18° wedge either side of the wind is dead.
  if (d < 18) return 0;
  const pts = [[18, 0], [24, 0.32], [32, 0.52], [45, 0.66], [70, 0.8], [95, 0.9], [125, 1.0], [150, 0.97], [180, 0.88]];
  for (let i = 1; i < pts.length; i++) {
    if (d <= pts[i][0]) {
      const [a0, v0] = pts[i - 1], [a1, v1] = pts[i];
      const u = (d - a0) / (a1 - a0);
      const s = u * u * (3 - 2 * u);
      return v0 + (v1 - v0) * s;
    }
  }
  return 0.86;
}

/** Name for the HUD wind rose. */
export function pointOfSail(twa) {
  const d = twa / DEG;
  if (d < 18) return 'In irons';
  if (d < 55) return 'Close-hauled';
  if (d < 110) return 'Beam reach';
  if (d < 155) return 'Broad reach';
  return 'Running';
}

export const TRIM_LEVELS = [0, 0.5, 1];
export const TRIM_NAMES = ['Furled', 'Half sail', 'Full billow'];

/** Turning-rate multiplier per trim stage: half sail turns tightest. */
export function trimTurnFactor(trim) {
  if (trim <= 0.01) return 0.55;
  if (trim < 0.75) return 1.35;
  return 0.85;
}

/**
 * Target speed through the water (m/s).
 * @param {object} o
 * @param {number} o.heading
 * @param {number} o.windAngle
 * @param {number} o.windSpeed m/s (≈ 4 calm … 22 hurricane)
 * @param {number} o.trim 0, 0.5 or 1
 * @param {number} o.maxSpeed hull top speed (m/s) from rigging upgrades
 * @param {number} [o.sailHealth] 0..1, torn sails catch less wind
 * @param {number} [o.listing] 0..1 flooding drag
 */
export function targetSpeed({ heading, windAngle, windSpeed, trim, maxSpeed, sailHealth = 1, listing = 0 }) {
  const twa = trueWindAngle(heading, windAngle);
  const eff = polar(twa);
  // A fresh breeze drives harder, with diminishing returns in a gale.
  const windFactor = Math.min(1.25, 0.35 + windSpeed / 14);
  const sails = 0.25 + 0.75 * Math.max(0, Math.min(1, sailHealth));
  let v = maxSpeed * eff * trim * windFactor * sails * (1 - 0.45 * listing);
  // In irons the sails are taken aback and push the ship astern.
  if (twa < 18 * DEG && trim > 0) v = -0.45 * trim;
  return v;
}

/**
 * Advance hull speed and heading one fixed tick.
 * state: { heading, speed, rudder (−1..1), trim, turnBoost }
 * returns the same state object (mutated) for zero-allocation loops.
 */
export function stepSailing(state, env, dt) {
  const tgt = targetSpeed({
    heading: state.heading, windAngle: env.windAngle, windSpeed: env.windSpeed,
    trim: state.trim, maxSpeed: env.maxSpeed, sailHealth: env.sailHealth, listing: env.listing,
  });
  // Momentum: heavy oak hull accelerates slowly, coasts a long way.
  const accel = tgt > state.speed ? 0.55 : 0.3;
  state.speed += (tgt - state.speed) * (1 - Math.exp(-accel * dt));
  // Steerage way: a ship needs water flowing past the rudder to turn.
  const steer = 0.18 + 0.82 * Math.min(1, Math.abs(state.speed) / 8);
  const rate = (env.turnRate ?? 0.42) * trimTurnFactor(state.trim) * steer * (env.turnMult ?? 1);
  state.heading = wrapAngle(state.heading - state.rudder * rate * dt * Math.sign(state.speed || 1));
  return state;
}
