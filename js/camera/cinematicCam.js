// Camera modes, cycled with C:
//   0  Tactical helm cam — the responsive sailing and aiming view (main.js).
//   1  Low-water bow cam — skimming the crests ahead of the stem, looking up
//      at the prow and the billowing canvas.
//   2  Cinematic battle cam — sweeping broadside angles while enemies are
//      close, and a 0.35× slow-motion shot that rides behind the cannonballs
//      of a full broadside (or watches a long-range kill) before cutting back.
import * as THREE from 'three';

export const CAM_MODES = ['Tactical helm cam', 'Low-water bow cam', 'Cinematic battle cam'];
export const SLOWMO = 0.35;

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();

export class CinematicCam {
  constructor() {
    this.mode = 0;
    this.track = null;      // { ball, t, kind: 'shot' | 'kill', ship }
    this.timeScale = 1;
    this.orbit = 0;
    this.pos = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this.fov = 55;
    this.blend = 0;         // eases in after a mode change
  }

  get name() { return CAM_MODES[this.mode]; }
  get tracking() { return !!this.track; }

  cycle() {
    this.mode = (this.mode + 1) % CAM_MODES.length;
    this.blend = 0;
    this.endTrack();
    return this.name;
  }

  set(mode) { this.mode = ((mode % 3) + 3) % 3; this.blend = 0; this.endTrack(); }

  /** A full broadside left the guns: follow the middle ball in slow motion. */
  onBroadside(balls) {
    if (this.mode !== 2 || !balls.length) return false;
    const ball = balls[Math.floor(balls.length / 2)];
    this.track = { kind: 'shot', ball, t: 0, from: this.pos.clone() };
    this.timeScale = SLOWMO;
    return true;
  }

  /** A long-range kill: a short slow-motion look at the stricken ship. */
  onKill(ship, distance) {
    if (this.mode !== 2 || this.track || distance < 140) return false;
    this.track = { kind: 'kill', ship, t: 0, from: this.pos.clone() };
    this.timeScale = SLOWMO;
    return true;
  }

  endTrack() { this.track = null; this.timeScale = 1; }

  /**
   * Compute the camera for modes 1 and 2. Returns false when the helm cam
   * (mode 0, handled by main) should be used this frame.
   * ctx: { player, enemies, waterAt(x, z), dt (real seconds), t }
   */
  update(ctx) {
    const { player: p, dt } = ctx;
    this.blend = Math.min(1, this.blend + dt * 1.5);
    if (this.track) return this.updateTrack(ctx);
    if (this.mode === 0) return false;
    const h = p.heading;
    const fx = Math.sin(h), fz = Math.cos(h);
    const px = Math.cos(h), pz = -Math.sin(h); // port
    if (this.mode === 1) {
      // Ahead and a little to leeward of the stem, a metre over the crests.
      const side = Math.sin(ctx.t * 0.05) > 0 ? 1 : -1;
      const ax = p.x + fx * (p.length * 0.5 + 26) + px * side * 13;
      const az = p.z + fz * (p.length * 0.5 + 26) + pz * side * 13;
      const ay = ctx.waterAt(ax, az) + 1.3;
      _a.set(ax, ay, az);
      // Look up at the stem and figurehead with the canvas towering behind.
      _b.set(p.x + fx * p.length * 0.3, p.y + 7, p.z + fz * p.length * 0.3);
      this.ease(_a, _b, 48, dt, 3.5);
      return true;
    }
    // Mode 2: sweep a low broadside arc; with enemies about, frame the duel.
    let foe = null, fd = 520;
    for (const e of ctx.enemies) {
      if (!e.alive) continue;
      const d = Math.hypot(e.x - p.x, e.z - p.z);
      if (d < fd) { fd = d; foe = e; }
    }
    this.orbit += dt * (foe ? 0.09 : 0.05);
    if (foe) {
      // Over our quarter, looking across our deck at the enemy.
      const mx = (p.x + foe.x) / 2, mz = (p.z + foe.z) / 2;
      const dx = foe.x - p.x, dz = foe.z - p.z, dl = Math.hypot(dx, dz) || 1;
      const nx = -dz / dl, nz = dx / dl;
      const swing = Math.sin(this.orbit) * 0.6;
      const back = 26 + p.length * 0.6;
      _a.set(p.x - (dx / dl) * back + nx * (18 + swing * 18), p.y + 9 + Math.sin(this.orbit * 1.3) * 3, p.z - (dz / dl) * back + nz * (18 + swing * 18));
      _a.y = Math.max(_a.y, ctx.waterAt(_a.x, _a.z) + 2);
      _b.set(mx, p.y + 8, mz);
      this.ease(_a, _b, 46, dt, 1.6);
    } else {
      const a = h + Math.PI / 2 + Math.sin(this.orbit) * 1.1;
      _a.set(p.x + Math.sin(a) * 52, 0, p.z + Math.cos(a) * 52);
      _a.y = ctx.waterAt(_a.x, _a.z) + 4 + Math.sin(this.orbit * 0.7) * 2;
      _b.set(p.x, p.y + 11, p.z);
      this.ease(_a, _b, 44, dt, 1.4);
    }
    return true;
  }

  updateTrack(ctx) {
    const tr = this.track;
    tr.t += ctx.dt;
    if (tr.kind === 'shot') {
      const b = tr.ball;
      const done = !b || b.done || tr.t > 2.4;
      if (done) { tr.after = (tr.after || 0) + ctx.dt; if (tr.after > 0.5 || tr.t > 3) { this.endTrack(); return this.mode !== 0 && this.update(ctx); } }
      if (b && !b.done) {
        const sp = Math.hypot(b.vx, b.vy, b.vz) || 1;
        // Ride just behind and above the ball, looking down its flight.
        _a.set(b.x - (b.vx / sp) * 7, b.y + 1.6, b.z - (b.vz / sp) * 7);
        _b.set(b.x + (b.vx / sp) * 30, b.y + (b.vy / sp) * 30 - 1, b.z + (b.vz / sp) * 30);
        this.ease(_a, _b, 40, ctx.dt, 10);
      }
      return true;
    }
    // Kill: hold on the stricken ship from low on the water.
    const s = tr.ship;
    if (!s || tr.t > 2.2) { this.endTrack(); return this.mode !== 0 && this.update(ctx); }
    const a = s.heading + Math.PI / 2;
    _a.set(s.x + Math.sin(a) * 40, 0, s.z + Math.cos(a) * 40);
    _a.y = ctx.waterAt(_a.x, _a.z) + 3;
    _b.set(s.x, s.y + 6, s.z);
    this.ease(_a, _b, 38, ctx.dt, 3);
    return true;
  }

  ease(pos, look, fov, dt, rate) {
    const k = this.blend < 1 ? Math.min(1, dt * rate * (0.3 + this.blend)) : Math.min(1, dt * rate);
    if (this.pos.lengthSq() === 0) { this.pos.copy(pos); this.look.copy(look); }
    this.pos.lerp(pos, k);
    this.look.lerp(look, k);
    this.fov += (fov - this.fov) * Math.min(1, dt * 3);
  }

  apply(camera) {
    camera.position.copy(this.pos);
    camera.lookAt(this.look);
    if (Math.abs(camera.fov - this.fov) > 0.01) { camera.fov = this.fov; camera.updateProjectionMatrix(); }
  }
}
