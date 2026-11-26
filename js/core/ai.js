// Captain brains and detection rules. Pure steering decisions, tested in Node.
import { wrapAngle } from './sailing.js';

/** How far away an enemy lookout spots the player (m). */
export function detectionRadius({ night, lanternsOn, fog = 0, trim = 1 }) {
  let r = night ? (lanternsOn ? 230 : 85) : 270;
  r *= 1 - 0.45 * Math.max(0, Math.min(1, fog));
  r *= 0.85 + 0.15 * trim; // full billow is a big pale target
  return r;
}

/** Is the point inside a searchlight cone (apex, heading, half-angle, length)? */
export function inSearchlight(ax, az, heading, half, len, px, pz) {
  const dx = px - ax, dz = pz - az;
  const d = Math.hypot(dx, dz);
  if (d > len || d < 1e-3) return false;
  const ang = Math.atan2(dx, dz);
  return Math.abs(wrapAngle(ang - heading)) <= half;
}

/** Bearing from (ax, az) to (bx, bz) using the heading convention (0 = +z). */
export function bearing(ax, az, bx, bz) {
  return Math.atan2(bx - ax, bz - az);
}

/** Which beam faces the target: +1 starboard, −1 port, and the off-beam error (rad). */
export function beamTo(heading, ax, az, bx, bz) {
  const rel = wrapAngle(bearing(ax, az, bx, bz) - heading);
  // Starboard is the right side: relative bearing −π/2 with our heading convention.
  const side = rel < 0 ? 1 : -1;
  const err = Math.abs(Math.abs(rel) - Math.PI / 2);
  return { side, err, rel };
}

/**
 * Decide a desired heading and whether to fire.
 * self: { x, z, heading, hull, hullMax, prefRange, maxRange, courage }
 * target: { x, z, heading, speed }
 * returns { heading, fireSide (0 / ±1), mode }
 */
export function decide(self, target) {
  const d = Math.hypot(target.x - self.x, target.z - self.z);
  const toT = bearing(self.x, self.z, target.x, target.z);
  const hpFrac = self.hull / Math.max(1, self.hullMax);
  // Wounded and timid captains run with the wind at their backs.
  if (hpFrac < 0.22 && (self.courage ?? 0.5) < 0.6) {
    return { heading: wrapAngle(toT + Math.PI), fireSide: 0, mode: 'flee' };
  }
  const pref = self.prefRange ?? 110;
  let mode, heading;
  if (d > pref * 1.6) {
    mode = 'close';
    heading = toT;
  } else {
    // Hold the target on the beam: steer perpendicular to the line between us,
    // choosing the side we are already turned toward, and bend in or out to
    // hold the preferred range.
    mode = 'broadside';
    const { side } = beamTo(self.heading, self.x, self.z, target.x, target.z);
    const bend = Math.max(-0.5, Math.min(0.5, (d - pref) / pref)) * 0.9;
    // Target on starboard (side +1) → keep it at relative bearing −π/2.
    heading = wrapAngle(toT + (side > 0 ? Math.PI / 2 : -Math.PI / 2) - (side > 0 ? bend : -bend));
  }
  let fireSide = 0;
  if (d < (self.maxRange ?? 200)) {
    const b = beamTo(self.heading, self.x, self.z, target.x, target.z);
    if (b.err < 0.3) fireSide = b.side;
  }
  return { heading, fireSide, mode };
}

/** Rudder command (−1..1) to swing from heading toward desired. Positive turns to starboard. */
export function rudderToward(heading, desired, gain = 2.2) {
  const e = wrapAngle(desired - heading);
  // Our sailing model turns starboard when rudder > 0 (heading decreases).
  return Math.max(-1, Math.min(1, -e * gain));
}

/** Lead the target: where to aim so a shot of speed v meets a target moving at (vx, vz). */
export function leadPoint(sx, sz, tx, tz, tvx, tvz, v) {
  let t = Math.hypot(tx - sx, tz - sz) / v;
  for (let i = 0; i < 3; i++) {
    const px = tx + tvx * t, pz = tz + tvz * t;
    t = Math.hypot(px - sx, pz - sz) / v;
  }
  return { x: tx + tvx * t, z: tz + tvz * t, t };
}
