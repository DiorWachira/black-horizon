// The sea surface as pure maths: six directional Gerstner swells plus an
// optional maelstrom vortex. The GPU shader (js/shaders/oceanShader.js) reads
// the exact same packed parameters that these CPU functions use, so a hull
// sampled here sits on the very crest the player sees.
//
// Gerstner (Finch, GPU Gems ch. 1):
//   P.xz = x0 + Σ Qi Ai Di cos(φi)       P.y = Σ Ai sin(φi)
//   φi   = ki (Di · x0) − ωi t + ψi,     ki = 2π / Li,  ωi = √(g ki)

export const G = 9.81;
export const WAVE_COUNT = 8;

/** Base swell set, relative to the wind: wavelength (m), amplitude (m) at storm 0, direction offset (rad). */
export const BASE_WAVES = [
  // Long ocean swell from a distant storm: what keeps the far sea moving.
  { L: 190, A: 0.2, off: -0.35, psi: 2.4 },
  { L: 120, A: 0.16, off: 0.5, psi: 0.7 },
  { L: 64, A: 0.62, off: 0.0, psi: 0.0 },
  { L: 37, A: 0.36, off: 0.38, psi: 1.7 },
  { L: 23, A: 0.22, off: -0.52, psi: 3.1 },
  { L: 14, A: 0.13, off: 0.95, psi: 4.4 },
  { L: 8.5, A: 0.075, off: -1.25, psi: 5.3 },
  { L: 5.2, A: 0.04, off: 1.7, psi: 0.9 },
];

/**
 * Pack the swell set for a sea state.
 * @param {number} windAngle direction the wind blows toward (rad, 0 = +z)
 * @param {number} amp amplitude multiplier (0.6 calm … 3.2 hurricane)
 * @param {number} choppy 0..1 steepness (sharper crests in storms)
 * @returns {{dirX:Float32Array, dirZ:Float32Array, k:Float32Array, A:Float32Array, Q:Float32Array, w:Float32Array, psi:Float32Array}}
 */
export function packWaves(windAngle, amp, choppy, out = null) {
  const o = out || {
    dirX: new Float32Array(WAVE_COUNT), dirZ: new Float32Array(WAVE_COUNT), k: new Float32Array(WAVE_COUNT),
    A: new Float32Array(WAVE_COUNT), Q: new Float32Array(WAVE_COUNT), w: new Float32Array(WAVE_COUNT), psi: new Float32Array(WAVE_COUNT),
  };
  const a = Math.max(0, amp);
  // Longer swells grow faster than ripples in a storm (fully developed sea).
  for (let i = 0; i < WAVE_COUNT; i++) {
    const b = BASE_WAVES[i];
    const ang = windAngle + b.off;
    const k = (2 * Math.PI) / b.L;
    const growth = 1 + Math.max(0, a - 1) * 0.3 * (1 - i / WAVE_COUNT);
    const A = b.A * a * growth;
    o.dirX[i] = Math.sin(ang);
    o.dirZ[i] = Math.cos(ang);
    o.k[i] = k;
    o.A[i] = A;
    o.w[i] = Math.sqrt(G * k);
    o.psi[i] = b.psi;
  }
  // Steepness: keep Σ Qi ki Ai ≤ 0.95 so crests never fold into loops.
  let sum = 0;
  for (let i = 0; i < WAVE_COUNT; i++) sum += o.k[i] * o.A[i];
  const qTotal = 0.35 + 0.6 * Math.min(1, Math.max(0, choppy));
  for (let i = 0; i < WAVE_COUNT; i++) o.Q[i] = sum > 0 ? Math.min(1, (qTotal * 0.95) / sum) : 0;
  return o;
}

/** Vortex (maelstrom) description. strength 0 disables it. */
export function makeVortex() {
  return { x: 0, z: 0, radius: 260, depth: 0, strength: 0 };
}

/** Funnel depth of the vortex at horizontal distance r. */
export function vortexHeight(v, r, angle, t) {
  if (!v || v.strength <= 0) return 0;
  const u = r / v.radius;
  const funnel = -v.depth * Math.exp(-u * u * 3.0);
  const spiral = 0.9 * v.strength * Math.sin(r * 0.11 - t * 1.6 + angle * 3.0) * Math.exp(-u * u * 1.2);
  return funnel + spiral;
}

/** Horizontal Gerstner displacement and height at an undisplaced point (x0, z0). */
export function gerstnerAt(p, x0, z0, t, out) {
  let dx = 0, dz = 0, y = 0;
  for (let i = 0; i < WAVE_COUNT; i++) {
    const ph = p.k[i] * (p.dirX[i] * x0 + p.dirZ[i] * z0) - p.w[i] * t + p.psi[i];
    const c = Math.cos(ph), s = Math.sin(ph);
    const qa = p.Q[i] * p.A[i];
    dx += qa * p.dirX[i] * c;
    dz += qa * p.dirZ[i] * c;
    y += p.A[i] * s;
  }
  out.x = dx; out.z = dz; out.y = y;
  return out;
}

const _g = { x: 0, y: 0, z: 0 };

/**
 * Height of the displaced surface directly above world point (x, z). Gerstner
 * moves points sideways, so we iterate x0 = x − D(x0) a few times to find the
 * source point whose displaced position lands on (x, z).
 */
export function heightAt(p, x, z, t, vortex = null) {
  let x0 = x, z0 = z;
  for (let it = 0; it < 4; it++) {
    gerstnerAt(p, x0, z0, t, _g);
    x0 = x - _g.x;
    z0 = z - _g.z;
  }
  gerstnerAt(p, x0, z0, t, _g);
  let h = _g.y;
  if (vortex && vortex.strength > 0) {
    const ddx = x - vortex.x, ddz = z - vortex.z;
    h += vortexHeight(vortex, Math.hypot(ddx, ddz), Math.atan2(ddz, ddx), t);
  }
  return h;
}

/** Surface normal at (x, z) by central differences of heightAt (CPU use only: buoyancy, splashes). */
export function normalAt(p, x, z, t, vortex, out) {
  const e = 0.6;
  const hl = heightAt(p, x - e, z, t, vortex), hr = heightAt(p, x + e, z, t, vortex);
  const hd = heightAt(p, x, z - e, t, vortex), hu = heightAt(p, x, z + e, t, vortex);
  let nx = hl - hr, ny = 2 * e, nz = hd - hu;
  const len = Math.hypot(nx, ny, nz) || 1;
  out.x = nx / len; out.y = ny / len; out.z = nz / len;
  return out;
}

/** Crest-to-trough height of the tallest possible stacked swell (for HUD / tests). */
export function maxCrestToTrough(p) {
  let s = 0;
  for (let i = 0; i < WAVE_COUNT; i++) s += p.A[i];
  return 2 * s;
}

/**
 * Pull of the maelstrom on a ship at (x, z): inward plus tangential (counter-
 * clockwise seen from above). Returns acceleration (m/s²).
 */
export function vortexPull(v, x, z, out) {
  out.x = 0; out.z = 0;
  if (!v || v.strength <= 0) return out;
  const dx = x - v.x, dz = z - v.z;
  const r = Math.hypot(dx, dz) || 1e-3;
  const nx = dx / r, nz = dz / r;
  const fall = Math.exp(-((r / (v.radius * 1.7)) ** 2));
  const inward = 2.2 * v.strength * fall;
  const swirl = 4.5 * v.strength * fall;
  out.x = -nx * inward + -nz * swirl;
  out.z = -nz * inward + nx * swirl;
  return out;
}
