// Verlet cloth for the sails. A small particle grid (w × h) pinned along the
// yard (top edge) and, for fore-and-aft sails, the mast (luff edge). Wind
// pushes along the sail normal, so a sail facing the wind billows and a sail
// edge-on to the wind luffs and flutters. Pure maths, unit-tested.

export class Cloth {
  /**
   * @param {number} w columns @param {number} h rows
   * @param {number} width metres @param {number} height metres
   * @param {(i:number, j:number) => boolean} pinned
   */
  constructor(w, h, width, height, pinned) {
    this.w = w; this.h = h;
    const n = w * h;
    this.pos = new Float32Array(n * 3);
    this.prev = new Float32Array(n * 3);
    this.rest = new Float32Array(n * 3);
    this.pin = new Uint8Array(n);
    this.tear = new Float32Array(n); // 0 intact … 1 shredded (chainshot holes)
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const k = j * w + i;
        const x = (i / (w - 1) - 0.5) * width;
        const y = -(j / (h - 1)) * height;
        this.rest[k * 3] = x; this.rest[k * 3 + 1] = y; this.rest[k * 3 + 2] = 0;
        this.pin[k] = pinned(i, j) ? 1 : 0;
      }
    }
    this.pos.set(this.rest); this.prev.set(this.rest);
    this.dx = width / (w - 1);
    this.dy = height / (h - 1);
    this.hLen = new Float32Array(h).fill(this.dx); // horizontal link length per row
    this.width = width; this.height = height;
  }

  /**
   * Step in the sail's local frame (x across, y up, z = sail normal / forward).
   * @param {number} wx wind across the sail (local x) @param {number} wz wind into the sail (local z)
   * @param {number} trim 0..1 how much canvas is set (furled sails hang slack and short)
   * @param {number} t time for gust flutter
   */
  step(dt, wx, wz, trim, t) {
    const { pos, prev, pin, w, h } = this;
    const n = w * h;
    const dt2 = Math.min(dt, 1 / 30) ** 2;
    const gust = 1 + 0.18 * Math.sin(t * 2.3) + 0.08 * Math.sin(t * 7.1);
    for (let k = 0; k < n; k++) {
      if (pin[k]) continue;
      const i = k % w, j = (k / w) | 0;
      const o = k * 3;
      const x = pos[o], y = pos[o + 1], z = pos[o + 2];
      // Pressure is strongest mid-sail, zero at pinned edges.
      const belly = Math.sin((i / (w - 1)) * Math.PI) * Math.sin(((j + 0.6) / h) * Math.PI);
      const flutter = Math.sin(t * 9 + i * 0.9 + j * 1.3) * 0.6 * (1 - Math.min(1, Math.abs(wz) / 6));
      const fz = (wz * 0.9 * gust * belly + flutter) * trim;
      const fx = wx * 0.15 * trim * belly;
      const fy = -9.81 * 0.35;
      const vx = (x - prev[o]) * 0.96, vy = (y - prev[o + 1]) * 0.96, vz = (z - prev[o + 2]) * 0.96;
      prev[o] = x; prev[o + 1] = y; prev[o + 2] = z;
      pos[o] = x + vx + fx * dt2;
      pos[o + 1] = y + vy + fy * dt2;
      pos[o + 2] = z + vz + fz * dt2;
    }
    const restY = this.dy * (0.25 + 0.75 * trim);
    for (let it = 0; it < 3; it++) {
      for (let j = 0; j < h; j++) {
        for (let i = 0; i < w; i++) {
          const k = j * w + i;
          if (i < w - 1) this.link(k, k + 1, this.hLen[j]);
          if (j < h - 1) this.link(k, k + w, restY);
        }
      }
    }
    // Keep a sanity bound: no particle wanders far from its rest spot.
    for (let k = 0; k < n; k++) {
      const o = k * 3;
      for (let c = 0; c < 3; c++) {
        const v = pos[o + c];
        if (!Number.isFinite(v)) { pos[o + c] = this.rest[o + c]; prev[o + c] = this.rest[o + c]; }
      }
      const dz = pos[o + 2];
      if (dz > this.height * 0.6) pos[o + 2] = this.height * 0.6;
      if (dz < -this.height * 0.6) pos[o + 2] = -this.height * 0.6;
    }
  }

  link(a, b, len) {
    const { pos, pin } = this;
    // Torn cloth stops carrying load across the hole.
    if (this.tear[a] > 0.7 || this.tear[b] > 0.7) return;
    const ao = a * 3, bo = b * 3;
    const dx = pos[bo] - pos[ao], dy = pos[bo + 1] - pos[ao + 1], dz = pos[bo + 2] - pos[ao + 2];
    const d = Math.hypot(dx, dy, dz) || 1e-6;
    const diff = (d - len) / d;
    const pa = pin[a] ? 0 : 1, pb = pin[b] ? 0 : 1;
    const s = pa + pb;
    if (!s) return;
    const ka = (pa / s) * diff, kb = (pb / s) * diff;
    pos[ao] += dx * ka; pos[ao + 1] += dy * ka; pos[ao + 2] += dz * ka;
    pos[bo] -= dx * kb; pos[bo + 1] -= dy * kb; pos[bo + 2] -= dz * kb;
  }

  /**
   * Reshape into a triangle (a jib): row j spans (j / (h − 1)) of the full
   * width from the luff, so the head is a point and the foot is the full width.
   */
  makeTriangle() {
    const { w, h } = this;
    for (let j = 0; j < h; j++) {
      const f = Math.max(0.02, j / (h - 1));
      this.hLen[j] = this.dx * f;
      for (let i = 0; i < w; i++) {
        const k = j * w + i;
        this.rest[k * 3] = -this.width / 2 + (i / (w - 1)) * this.width * f;
      }
    }
    this.pos.set(this.rest);
    this.prev.set(this.rest);
  }

  /** Tear a hole around local (x, y). */
  rip(x, y, radius) {
    const n = this.w * this.h;
    for (let k = 0; k < n; k++) {
      const d = Math.hypot(this.rest[k * 3] - x, this.rest[k * 3 + 1] - y);
      if (d < radius) this.tear[k] = Math.min(1, this.tear[k] + (1 - d / radius));
    }
  }

  /** Average billow depth (m): how full the sail is. */
  fullness() {
    let s = 0;
    const n = this.w * this.h;
    for (let k = 0; k < n; k++) s += this.pos[k * 3 + 2];
    return s / n;
  }

  /** Torn share of the sail (0..1). */
  damage() {
    let s = 0;
    for (let k = 0; k < this.tear.length; k++) s += this.tear[k];
    return s / this.tear.length;
  }

  mend() { this.tear.fill(0); }
}
