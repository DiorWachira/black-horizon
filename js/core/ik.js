// FABRIK inverse kinematics for the Kraken's tentacles (Aristidou & Lasenby,
// 2011). Each tentacle is a chain of joints pinned at its root under the sea;
// the solver drags the tip toward a target while keeping segment lengths.

/**
 * @param {Float32Array} pts joint positions, xyz interleaved (n joints)
 * @param {Float32Array} lens segment lengths (n − 1)
 * @param {number} rx root x  @param {number} ry  @param {number} rz
 * @param {number} tx target x @param {number} ty @param {number} tz
 * @param {number} iters
 * @returns {number} remaining tip error (m)
 */
export function fabrik(pts, lens, rx, ry, rz, tx, ty, tz, iters = 8) {
  const n = lens.length + 1;
  let total = 0;
  for (let i = 0; i < lens.length; i++) total += lens[i];
  const dRoot = Math.hypot(tx - rx, ty - ry, tz - rz);
  if (dRoot >= total) {
    // Out of reach: stretch straight toward the target.
    const ux = (tx - rx) / dRoot, uy = (ty - ry) / dRoot, uz = (tz - rz) / dRoot;
    pts[0] = rx; pts[1] = ry; pts[2] = rz;
    for (let i = 1; i < n; i++) {
      pts[i * 3] = pts[(i - 1) * 3] + ux * lens[i - 1];
      pts[i * 3 + 1] = pts[(i - 1) * 3 + 1] + uy * lens[i - 1];
      pts[i * 3 + 2] = pts[(i - 1) * 3 + 2] + uz * lens[i - 1];
    }
    return dRoot - total;
  }
  let err = Infinity;
  for (let it = 0; it < iters; it++) {
    // Backward: tip to target, walk to root.
    pts[(n - 1) * 3] = tx; pts[(n - 1) * 3 + 1] = ty; pts[(n - 1) * 3 + 2] = tz;
    for (let i = n - 2; i >= 0; i--) place(pts, i, i + 1, lens[i]);
    // Forward: root back to its anchor, walk to tip.
    pts[0] = rx; pts[1] = ry; pts[2] = rz;
    for (let i = 1; i < n; i++) place(pts, i, i - 1, lens[i - 1]);
    const k = (n - 1) * 3;
    err = Math.hypot(pts[k] - tx, pts[k + 1] - ty, pts[k + 2] - tz);
    if (err < 0.01) break;
  }
  return err;
}

/** Move joint a onto the line toward joint b at distance len from b. */
function place(pts, a, b, len) {
  const ax = pts[a * 3], ay = pts[a * 3 + 1], az = pts[a * 3 + 2];
  const bx = pts[b * 3], by = pts[b * 3 + 1], bz = pts[b * 3 + 2];
  const d = Math.hypot(ax - bx, ay - by, az - bz) || 1e-6;
  const l = len / d;
  pts[a * 3] = bx + (ax - bx) * l;
  pts[a * 3 + 1] = by + (ay - by) * l;
  pts[a * 3 + 2] = bz + (az - bz) * l;
}

/** Tapered segment lengths: thick and long at the root, fine at the tip. */
export function taperedLengths(n, total, taper = 0.55) {
  const lens = new Float32Array(n - 1);
  let s = 0;
  for (let i = 0; i < n - 1; i++) { lens[i] = 1 - taper * (i / (n - 2)); s += lens[i]; }
  for (let i = 0; i < n - 1; i++) lens[i] *= total / s;
  return lens;
}
