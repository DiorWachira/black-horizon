// A sailing hull in the world: four-point hydrostatic buoyancy on the live
// Gerstner surface, wind-angle sailing, heel and recoil roll, gun crews and
// reloads, deck fires, flooding list, sinking, and hit-zone tests. Shared by
// the player's brigantine and every enemy.
import * as THREE from 'three';
import { heightAt, vortexPull } from '../core/waves.js';
import { stepSailing, signedWindAngle, wrapAngle } from '../core/sailing.js';
import { listingFor } from '../core/ballistics.js';
import { flutter } from './shipwright.js';

const _v = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _pull = { x: 0, z: 0 };

let NEXT_ID = 1;

export class Vessel {
  /**
   * @param {object} model from buildShip()
   * @param {object} o { kind, name, hullMax, sailsMax, crewMax, maxSpeed, turnRate, armor, reload, caliber }
   */
  constructor(model, o) {
    this.id = NEXT_ID++;
    this.model = model;
    this.root = model.root;
    this.kind = o.kind;
    this.name = o.name || '';
    this.faction = o.faction || 'pirate';
    this.length = model.shape.L;
    this.beam = model.shape.B;
    this.hullMax = o.hullMax; this.hull = o.hullMax;
    this.sailsMax = o.sailsMax ?? 100; this.sails = this.sailsMax;
    this.crewMax = o.crewMax ?? 60; this.crew = this.crewMax;
    this.armor = o.armor ?? 0;
    this.maxSpeed = o.maxSpeed ?? 13;
    this.turnRate = o.turnRate ?? 0.42;
    this.turnMult = o.turnMult ?? 1;
    this.reload = o.reload ?? 4;
    this.caliber = o.caliber ?? 1;
    this.sail = { heading: o.heading ?? 0, speed: o.speed ?? 0, rudder: 0, trim: o.trim ?? 1 };
    this.x = o.x ?? 0; this.z = o.z ?? 0;
    this.vx = 0; this.vz = 0;
    this.y = 0; this.vy = 0;
    this.pitch = 0; this.pitchV = 0;
    this.roll = 0; this.rollV = 0;
    this.heel = 0;
    this.listing = 0;
    this.listSide = 1;
    this.alive = true;
    this.sinkT = 0;
    this.removed = false;
    this.fires = [];
    this.surrendered = false;
    this.lastSlam = 0;
    this.slamEvents = 0;
    this.sinkDepth = 0;
    this.root.position.set(this.x, 0, this.z);
    this.root.rotation.y = this.sail.heading;
    for (const side of ['port', 'starboard']) for (const g of model.guns[side]) { g.loaded = true; g.reloadT = 0; g.open = 1; }
  }

  get heading() { return this.sail.heading; }
  set heading(h) { this.sail.heading = h; }
  get speed() { return this.sail.speed; }
  get hullFrac() { return this.hull / this.hullMax; }
  get sailFrac() { return this.sails / this.sailsMax; }
  get morale() { return this.crew / this.crewMax; }

  /** One fixed physics tick. world: { waves, t, vortex, windAngle, windSpeed, colliders, dt } */
  physicsStep(dt, world, onSlam) {
    const L = this.length, B = this.beam;
    const h = this.sail.heading;
    const fx = Math.sin(h), fz = Math.cos(h);
    const rx = -Math.cos(h), rz = Math.sin(h); // starboard
    this.listing = listingFor(this.hull, this.hullMax);
    if (this.alive) {
      stepSailing(this.sail, {
        windAngle: world.windAngle, windSpeed: world.windSpeed, maxSpeed: this.maxSpeed,
        sailHealth: this.sailFrac, listing: this.listing, turnRate: this.turnRate, turnMult: this.turnMult * (0.45 + 0.55 * this.sailFrac),
      }, dt);
    } else {
      this.sail.speed *= 1 - dt * 0.6;
    }
    // Velocity: along the heading, plus the maelstrom's pull and a little leeway.
    vortexPull(world.vortex, this.x, this.z, _pull);
    const leeway = 0.06 * world.windSpeed * this.sail.trim;
    this.vx += (_pull.x) * dt; this.vz += (_pull.z) * dt;
    this.vx *= 1 - dt * 0.35; this.vz *= 1 - dt * 0.35;
    const wx = Math.sin(world.windAngle), wz = Math.cos(world.windAngle);
    const lat = wx * rx + wz * rz; // wind component across the hull
    const mx = fx * this.sail.speed + rx * lat * leeway * 0.1 + this.vx;
    const mz = fz * this.sail.speed + rz * lat * leeway * 0.1 + this.vz;
    this.x += mx * dt; this.z += mz * dt;
    this.velX = mx; this.velZ = mz;

    // Land: push out of island circles and grind the hull.
    for (const c of world.colliders) {
      const dx = this.x - c.x, dz = this.z - c.z;
      const d = Math.hypot(dx, dz);
      const min = c.radius + B * 0.6;
      if (d < min && d > 1e-3) {
        const push = min - d;
        this.x += (dx / d) * push; this.z += (dz / d) * push;
        const impact = Math.abs(this.sail.speed);
        if (impact > 2.5 && this.alive) this.hull = Math.max(0, this.hull - impact * 0.6 * dt * 10);
        this.sail.speed *= 0.5;
        this.grounded = 0.5;
      }
    }

    // Four-point hydrostatics: bow, stern, port and starboard beam.
    const t = world.t, W = world.waves, V = world.vortex;
    const hb = heightAt(W, this.x + fx * L * 0.4, this.z + fz * L * 0.4, t, V);
    const hs = heightAt(W, this.x - fx * L * 0.4, this.z - fz * L * 0.4, t, V);
    const hp = heightAt(W, this.x - rx * B * 0.5, this.z - rz * B * 0.5, t, V);
    const hsb = heightAt(W, this.x + rx * B * 0.5, this.z + rz * B * 0.5, t, V);
    this.waterY = (hb + hs + hp + hsb) / 4;
    const sinkOffset = -0.35 - this.listing * 1.4 - this.sinkDepth;
    const targetY = this.waterY + sinkOffset;
    const targetPitch = Math.atan2(hb - hs, L * 0.8) * 0.9;
    const targetRoll = Math.atan2(hp - hsb, B) * 0.8;
    // Spring-dampers: an oak hull has inertia, so it lags the waves a little.
    const prevVy = this.vy;
    this.vy += ((targetY - this.y) * 9 - this.vy * 3.2) * dt;
    this.y += this.vy * dt;
    this.pitchV += ((targetPitch - this.pitch) * 7 - this.pitchV * 2.6) * dt;
    this.pitch += this.pitchV * dt;
    // Heel: the wind leans the rig over, and turning throws the hull outward.
    const sw = signedWindAngle(h, world.windAngle);
    const heelWind = Math.sign(sw) * Math.min(1, Math.abs(Math.sin(sw))) * (world.windSpeed / 22) * 0.12 * this.sail.trim;
    const heelTurn = -this.sail.rudder * Math.min(1, Math.abs(this.sail.speed) / 10) * 0.07;
    const listRoll = this.listing * 0.32 * this.listSide;
    this.heel += (heelWind + heelTurn + listRoll - this.heel) * Math.min(1, dt * 1.5);
    this.rollV += ((targetRoll + this.heel - this.roll) * 6.5 - this.rollV * 2.2) * dt;
    this.roll += this.rollV * dt;
    // Bow slams into a trough: report for spray.
    if (prevVy < -2.2 && this.vy > prevVy + 0.6 && t - this.lastSlam > 0.9 && Math.abs(this.sail.speed) > 3) {
      this.lastSlam = t;
      this.slamEvents++;
      onSlam?.(this, Math.min(1, -prevVy / 6));
    }

    // Deck fires burn the hull until they gutter out.
    for (let i = this.fires.length - 1; i >= 0; i--) {
      const f = this.fires[i];
      f.t -= dt * (1 + (world.rain || 0) * 2);
      if (this.alive) this.hull = Math.max(0, this.hull - 1.1 * dt);
      if (f.t <= 0) this.fires.splice(i, 1);
    }

    if (this.alive && this.hull <= 0) this.sink();
    if (!this.alive) {
      this.sinkT += dt;
      this.sinkDepth += dt * (0.45 + this.sinkT * 0.12);
      this.heel += this.listSide * dt * 0.05;
      this.pitch += dt * 0.03;
      if (this.sinkT > 11) this.removed = true;
    }
  }

  sink() {
    this.alive = false;
    this.sinkT = 0;
    this.sail.trim = 0;
  }

  /** Visual sync: transforms, sails, flags, gunport lids and recoiling guns. */
  animate(dt, t, world) {
    this.root.position.set(this.x, this.y, this.z);
    this.root.rotation.y = this.sail.heading;
    this.model.body.rotation.set(-this.pitch, 0, this.roll, 'YXZ');
    // Distance detail: far ships are only a hull and canvas in the haze; very far ones are not drawn.
    const lod = this.lod ?? 0;
    const wantVisible = lod < 2 && !this.hiddenByPhase;
    if (this.root.visible !== wantVisible) this.root.visible = wantVisible;
    if (lod >= 2) return;
    if (this.model.detail && this.model.detail.visible !== (lod === 0)) this.model.detail.visible = lod === 0;
    this._frame = (this._frame || 0) + 1;
    const sailStep = lod === 0 || this._frame % 3 === 0;
    // Apparent wind in the ship frame (x port, z forward).
    const h = this.sail.heading;
    const ws = world.windSpeed;
    // Game ships sail faster than the wind, so the canvas reads the true wind plus a
    // share of the ship's own motion; sails stay full instead of being taken aback.
    const awx = Math.sin(world.windAngle) * Math.max(ws, 9) - (this.velX ?? 0) * 0.25;
    const awz = Math.cos(world.windAngle) * Math.max(ws, 9) - (this.velZ ?? 0) * 0.25;
    const c = Math.cos(-h), s = Math.sin(-h);
    const lx = awx * c + awz * s;
    const lz = -awx * s + awz * c;
    const rel = Math.atan2(lx, lz);
    const awSpeed = Math.hypot(lx, lz);
    const brace = Math.max(-0.55, Math.min(0.55, rel * 0.7));
    const boomMag = 0.18 + 1.0 * (1 - Math.abs(rel) / Math.PI);
    const boom = -Math.sign(lx || 1) * boomMag;
    const trim = this.alive ? this.sail.trim : 0;
    for (const m of this.model.masts) {
      m.yards.rotation.y += (brace - m.yards.rotation.y) * Math.min(1, dt * 1.2);
      m.boom.rotation.y += (boom - m.boom.rotation.y) * Math.min(1, dt * 1.0);
    }
    for (const s2 of this.model.sails) {
      const sail = s2.sail;
      // Wind in this sail's own frame.
      sail.mesh.updateWorldMatrix(true, false);
      _m.copy(sail.mesh.matrixWorld);
      _q.setFromRotationMatrix(_m).invert();
      _v.set(awx, 0, awz).applyQuaternion(_q);
      if (s2.holder) s2.holder.rotation.y += (boom * 0.4 - s2.holder.rotation.y) * Math.min(1, dt);
      if (sailStep) sail.update(lod === 0 ? dt : dt * 3, _v.x, _v.z, trim, t + this.id);
    }
    const flap = Math.min(1, awSpeed / 14);
    const fa = Math.atan2(lz, -lx);
    flutter(this.model.flag, t + this.id, fa, flap);
    for (const pn of this.model.pennants || [this.model.pennant]) flutter(pn, t * 1.3 + this.id + pn.id, fa, flap);
    flutter(this.model.ensign, t * 1.1 + this.id, fa, flap);
    // Helm wheel and rudder follow the helm.
    this.rudderVis = (this.rudderVis ?? 0) + ((this.sail.rudder || 0) - (this.rudderVis ?? 0)) * Math.min(1, dt * 4);
    if (this.model.wheel) this.model.wheel.rotation.z = -this.rudderVis * 2.4;
    if (this.model.rudder) this.model.rudder.rotation.y = this.rudderVis * 0.55;
    if (lod === 0 && this.model.crew?.length) this.animateCrew(dt, t);
    // Guns: lids hinge open when loaded; barrels kick back on firing then run out.
    for (const side of ['port', 'starboard']) {
      for (const g of this.model.guns[side]) {
        const targetOpen = g.loaded ? 1 : 0;
        g.open += (targetOpen - g.open) * Math.min(1, dt * (g.loaded ? 4 : 9));
        g.hinge.rotation.z = g.side * g.open * 1.35;
        g.recoil = Math.max(0, g.recoil - dt * 1.6);
        const out = g.loaded ? 0.55 : -0.2;
        g.barrel.position.x = g.x - g.side * (0.5 - out - 0.4 * (1 - g.open)) - g.side * g.recoil;
      }
    }
  }

  /** Crew brace against the roll, lean into the pitch, and gun crews jump back on recoil. */
  animateCrew(dt, t) {
    const roll = this.roll, pitch = this.pitch;
    const heave = Math.max(-1, Math.min(1, -(this.vy ?? 0) * 0.25));
    for (const c of this.model.crew) {
      const { hips, torso, legs, head } = c.group.userData;
      // Counter-lean keeps heads over feet: the body stays near vertical while the deck tilts.
      c.group.rotation.z = -roll * 0.75;
      c.group.rotation.x = pitch * 0.6;
      const sway = Math.sin(t * 1.7 + c.phase) * 0.04;
      const bend = 0.12 + Math.abs(roll) * 1.4 + Math.max(0, heave) * 0.25;
      if (c.role !== 'gunner' && c.role !== 'rigger') {
        for (const l of legs) { l.knee.rotation.x = bend; l.leg.rotation.x = -bend * 0.5; }
        hips.position.y = 0.88 - bend * 0.12;
      }
      torso.rotation.z = sway + roll * 0.25;
      head.rotation.y = Math.sin(t * 0.4 + c.phase) * 0.35;
      if (c.role === 'helm') torso.rotation.y = -(this.rudderVis ?? 0) * 0.25;
      if (c.role === 'gunner' && c.gun) {
        const r = c.gun.recoil || 0;
        c.group.position.x = c.base.x - c.gun.side * r * 1.2;
        torso.rotation.x = 0.35 + (c.gun.loaded ? 0 : 0.25 * Math.sin(t * 6 + c.phase));
      }
      if (c.role === 'rigger') c.group.position.y = c.base.y + Math.sin(t * 0.8 + c.phase) * 0.25;
      if (c.role === 'hauler') torso.rotation.x = -0.25 - 0.25 * Math.max(0, Math.sin(t * 2.2 + c.phase));
    }
  }

  /**
   * Queue a rolling broadside: every loaded gun on a side, bow to stern, with
   * a stagger between ignitions. Returns the number of guns queued.
   */
  queueBroadside(side, now, stagger = 0.045) {
    if (!this.alive) return 0;
    this.pendingShots ??= [];
    const ready = this.model.guns[side].filter((g) => g.loaded && !g.queued);
    if (!ready.length) return 0;
    ready.sort((a, b) => b.u - a.u);
    ready.forEach((g, i) => { g.queued = true; this.pendingShots.push({ g, side, at: now + i * stagger, index: i }); });
    return ready.length;
  }

  /** Release queued shots whose time has come. emit(vessel, gun, side, index) fires one. */
  releaseShots(now, emit) {
    if (!this.pendingShots) return;
    for (let i = this.pendingShots.length - 1; i >= 0; i--) {
      const s = this.pendingShots[i];
      if (now < s.at) continue;
      this.pendingShots.splice(i, 1);
      s.g.queued = false;
      if (!s.g.loaded || !this.alive) continue;
      this.startReload(s.g, s.index);
      // Recoil kicks the hull away from the side that fired.
      this.rollV += (s.side === 'port' ? 1 : -1) * 0.016 * (this.recoilScale ?? 1);
      emit(this, s.g, s.side, s.index);
    }
  }

  /** Guns on a side ('port' | 'starboard'). */
  gunsOn(side) { return this.model.guns[side]; }

  /** Count loaded guns on a side. */
  loadedCount(side) { return this.model.guns[side].reduce((n, g) => n + (g.loaded ? 1 : 0), 0); }

  /** Advance reload timers. Gun crews finish one after another, stern to bow. */
  reloadStep(dt) {
    for (const side of ['port', 'starboard']) {
      for (const g of this.model.guns[side]) {
        if (g.loaded) continue;
        g.reloadT -= dt;
        if (g.reloadT <= 0) g.loaded = true;
      }
    }
  }

  /** Begin reloading a fired gun. */
  startReload(g, index) {
    g.loaded = false;
    g.recoil = 0.55;
    g.reloadT = this.reload * (0.92 + 0.016 * index) * (this.crewMax ? Math.max(0.6, 1.4 - 0.4 * this.morale - 0) : 1);
  }

  /** World position of a gun muzzle. */
  muzzleWorld(g, out) {
    out.set(g.x + g.side * 0.9, g.y, g.z);
    this.model.body.localToWorld(out);
    return out;
  }

  /** World direction a side's guns point (unit, horizontal). +1 port, −1 starboard. */
  sideDir(sideSign, out) {
    const h = this.sail.heading;
    // Port (+x local) in world: (cos h, −sin h).
    out.x = Math.cos(h) * sideSign;
    out.z = -Math.sin(h) * sideSign;
    return out;
  }

  /** World → ship-local (heading frame, ignoring pitch and roll). */
  toLocal(wx, wy, wz, out) {
    const dx = wx - this.x, dz = wz - this.z;
    const h = this.sail.heading;
    const c = Math.cos(h), s = Math.sin(h);
    out.x = dx * c - dz * s;
    out.z = dx * s + dz * c;
    out.y = wy - this.y;
    return out;
  }

  /** Which part of the ship a local point is in: 'hull', 'sail' or null. */
  hitZone(l) {
    const sh = this.model.shape;
    const u = l.z / sh.L + 0.5;
    if (u >= -0.02 && u <= 1.02) {
      const uu = Math.max(0, Math.min(1, u));
      const hb = sh.halfBeam(uu) + 0.45;
      if (Math.abs(l.x) < hb && l.y < sh.sheer(uu) + 0.8 && l.y > sh.keel(uu) - 0.3) return 'hull';
    }
    for (const m of this.model.masts) {
      const top = m.group.position.y + m.top;
      const base = sh.freeboard + 1.5;
      for (const sd of m.def.sails) {
        const w = sd.width * 0.55;
        const zc = m.def.z + (sd.kind === 'gaff' ? -sd.width / 2 : 0);
        const y0 = m.group.position.y + sd.y - sd.height, y1 = m.group.position.y + sd.y;
        if (sd.kind === 'square' && Math.abs(l.x) < w && Math.abs(l.z - zc) < 3.2 && l.y > y0 && l.y < y1) return 'sail';
        if (sd.kind === 'gaff' && Math.abs(l.x) < 3.2 && Math.abs(l.z - zc) < w && l.y > y0 && l.y < y1) return 'sail';
      }
      if (Math.abs(l.x) < 1.2 && Math.abs(l.z - m.def.z) < 1.2 && l.y > base && l.y < top) return 'sail';
    }
    return null;
  }

  /** Tear the sail nearest a local hit point. */
  ripSailAt(l, radius = 2.2) {
    let best = null, bd = Infinity;
    for (const s of this.model.sails) {
      const m = s.sail.mesh;
      m.updateWorldMatrix(true, false);
      _v.set(0, 0, 0).applyMatrix4(m.matrixWorld);
      const lw = this.toLocal(_v.x, _v.y, _v.z, { x: 0, y: 0, z: 0 });
      const d = Math.hypot(lw.x - l.x, lw.y - l.y, lw.z - l.z);
      if (d < bd) { bd = d; best = s; }
    }
    if (best) {
      const sail = best.sail;
      // Rough local spot on the sail cloth.
      const lx = (Math.random() - 0.5) * sail.width * 0.7;
      const ly = -Math.random() * sail.height * 0.8;
      sail.rip(lx, ly, radius);
    }
  }

  /** Average cloth damage across all sails (0..1). */
  clothDamage() {
    const s = this.model.sails;
    let d = 0;
    for (const x of s) d += x.sail.damage();
    return s.length ? d / s.length : 0;
  }

  igniteAt(l) {
    if (this.fires.length >= 4) return;
    this.fires.push({ x: l.x * 0.6, y: this.model.shape.freeboard - 0.6, z: Math.max(-this.length * 0.4, Math.min(this.length * 0.4, l.z)), t: 7 + Math.random() * 5 });
  }

  /** Remove everything from the scene and free GPU memory. */
  dispose() {
    this.removed = true;
    this.alive = false;
    this.root.parent?.remove(this.root);
    this.root.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of ms) { if (m.map && !m.map.userData?.shared) m.map.dispose?.(); m.dispose(); }
      }
    });
  }
}

export { wrapAngle };
