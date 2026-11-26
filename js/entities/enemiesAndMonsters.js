// The opposition: smuggler sloops, merchant galleons, Royal Navy frigates with
// night searchlights, cursed raiders, Cursed Ghost Galleons that rise out of
// emerald fog (and the five named Ghost Captains), and the Abyssal Kraken —
// six FABRIK-driven tentacles with bioluminescent weak spots.
import * as THREE from 'three';
import { Vessel } from './vessel.js';
import { buildShip } from './shipwright.js';
import { SHIP_CLASSES } from '../core/modes.js';
import { decide, rudderToward, detectionRadius, inSearchlight, leadPoint, bearing } from '../core/ai.js';
import { elevationFor, AMMO } from '../core/ballistics.js';
import { wrapAngle } from '../core/sailing.js';
import { fabrik, taperedLengths } from '../core/ik.js';
import { heightAt } from '../core/waves.js';
import { createFogBank } from '../shaders/atmosphereShader.js';

const SPECS = {
  sloop: {
    length: 17, beam: 5.2, freeboard: 2.3, draft: 1.6, sternRise: 0.8, bowRise: 0.6, guns: 4, bowsprit: 7,
    hullColor: '#5e4b38', trimColor: '#2c2219', sailColor: '#cbbf9f', flagColor: '#5a4632', emblem: 'none', portLidColor: '#3a2a1d',
    masts: [{ z: 1.5, height: 17, sails: [{ kind: 'gaff', width: 8, height: 9.5, y: 11 }, { kind: 'square', width: 6.5, height: 3.6, y: 15, emblem: false }] }],
  },
  merchant: {
    length: 30, beam: 9.4, freeboard: 3.6, draft: 2.8, sternRise: 2.8, bowRise: 1.1, guns: 5, bowsprit: 10,
    hullColor: '#7b5a39', trimColor: '#3e2a19', sailColor: '#ddd1b8', flagColor: '#c9b98f', emblem: 'none', portLidColor: '#4b3220',
    masts: [
      { z: 8, height: 22, sails: [{ kind: 'square', width: 13, height: 6.5, y: 9 }, { kind: 'square', width: 10, height: 5, y: 15.2, emblem: false }] },
      { z: -1, height: 25, sails: [{ kind: 'square', width: 14, height: 7, y: 10 }, { kind: 'square', width: 11, height: 5.4, y: 17, emblem: false }] },
      { z: -9.5, height: 17, sails: [{ kind: 'gaff', width: 7, height: 8, y: 13 }] },
    ],
  },
  frigate: {
    length: 34, beam: 9.2, freeboard: 3.7, draft: 3.0, sternRise: 2.2, bowRise: 1.0, guns: 9, bowsprit: 12,
    hullColor: '#2b2724', trimColor: '#b8933a', trimMetal: 0.2, sailColor: '#ebe5d6', flagColor: '#1f3a6b', emblem: 'none', portLidColor: '#b8933a',
    masts: [
      { z: 9, height: 25, sails: [{ kind: 'square', width: 13.5, height: 6.8, y: 10 }, { kind: 'square', width: 10.5, height: 5.3, y: 16.6, emblem: false }, { kind: 'square', width: 7.5, height: 3.8, y: 21.5, emblem: false }] },
      { z: -1, height: 28, sails: [{ kind: 'square', width: 15, height: 7.4, y: 11 }, { kind: 'square', width: 11.5, height: 5.8, y: 18.2, emblem: false }, { kind: 'square', width: 8, height: 4, y: 23.6, emblem: false }] },
      { z: -10.5, height: 21, sails: [{ kind: 'gaff', width: 8, height: 9, y: 15 }, { kind: 'square', width: 7, height: 3.8, y: 19, emblem: false }] },
    ],
  },
  raider: {
    length: 18, beam: 5.6, freeboard: 2.4, draft: 1.7, sternRise: 1.0, bowRise: 0.8, guns: 4, bowsprit: 7,
    hullColor: '#1f1b18', trimColor: '#0f0d0c', sailColor: '#3b3733', flagColor: '#1f7a55', emblem: 'skull', portLidColor: '#1f7a55',
    masts: [{ z: 1.5, height: 17, sails: [{ kind: 'square', width: 9, height: 5.2, y: 9.5 }, { kind: 'square', width: 6.5, height: 3.6, y: 14.4, emblem: false }] }],
  },
  ghost: {
    length: 38, beam: 10.5, freeboard: 4.1, draft: 3.2, sternRise: 3.4, bowRise: 1.4, guns: 9, bowsprit: 13, ghost: true,
    hullColor: '#1a3a2e', trimColor: '#2fe09a', sailColor: '#a8dcc4', flagColor: '#0d1f18', emblem: 'skull', portLidColor: '#0f3a29', figurehead: 'skull', figureScale: 1.6,
    masts: [
      { z: 10, height: 27, sails: [{ kind: 'square', width: 14.5, height: 7.2, y: 10.5 }, { kind: 'square', width: 11, height: 5.6, y: 17.5, emblem: false }, { kind: 'square', width: 8, height: 4, y: 22.6, emblem: false }] },
      { z: -1, height: 30, sails: [{ kind: 'square', width: 16, height: 7.8, y: 11.5 }, { kind: 'square', width: 12.5, height: 6.2, y: 19, emblem: false }, { kind: 'square', width: 9, height: 4.4, y: 24.8, emblem: false }] },
      { z: -12, height: 22, sails: [{ kind: 'gaff', width: 9, height: 10, y: 16 }] },
    ],
  },
};

export class EnemyShip extends Vessel {
  constructor(scene, kind, o = {}) {
    const def = SHIP_CLASSES[kind];
    const spec = { ...SPECS[kind], cloth: false };
    const model = buildShip(spec);
    const hullMax = o.hull ?? def.hull;
    super(model, {
      kind, name: o.name || def.name, faction: def.faction, hullMax, sailsMax: def.sails, crewMax: def.crew,
      maxSpeed: def.speed, reload: def.reload, x: o.x, z: o.z, heading: o.heading ?? 0, trim: 0.5, turnRate: 0.4,
      caliber: o.caliber ?? 1,
    });
    this.def = def;
    this.scene = scene;
    this.aggro = !!o.aggro;
    this.alertT = 0;
    this.fireT = 2 + Math.random() * 2;
    this.patrol = o.patrol || null;
    this.patrolI = 0;
    this.bounty = o.bounty || null;
    this.boss = o.boss || null;
    this.loot = def.loot;
    this.accuracy = o.accuracy ?? 0.82;
    this.ghostly = kind === 'ghost';
    this.emerge = this.ghostly || kind === 'raider' && o.emerge ? 0 : 1;
    this.phase = 0; // boss fog-phase (0 visible … 1 vanished)
    this.phaseT = 18 + Math.random() * 8;
    this.ramT = 16 + Math.random() * 6;
    this.ramming = 0;
    this.volleyLeft = 0;
    this.root.name = `enemy:${kind}`;
    this.recoilScale = 0.7;
    scene.add(this.root);
    if (kind === 'frigate') this.makeSearchlight();
    if (this.ghostly) {
      this.fog = createFogBank({ radius: 46, height: 30, color: new THREE.Color(0.12, 0.72, 0.46), opacity: 0.55 });
      scene.add(this.fog.object);
    }
    this.emergeDepth = this.emerge < 1 ? 16 : 0;
  }

  makeSearchlight() {
    const len = 300;
    const geo = new THREE.ConeGeometry(Math.tan(0.16) * len, len, 28, 1, true);
    geo.translate(0, -len / 2, 0);
    geo.rotateX(-Math.PI / 2); // apex at origin, opening toward +z
    const mat = new THREE.ShaderMaterial({
      uniforms: { uOpacity: { value: 0 } },
      vertexShader: 'varying float vD; void main(){ vD = position.z; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform float uOpacity; varying float vD; void main(){ float f = 1.0 - smoothstep(0.0, 300.0, vD); gl_FragColor = vec4(vec3(0.82,0.9,1.0), f * uOpacity); }',
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
    });
    this.searchlight = new THREE.Mesh(geo, mat);
    this.searchlight.position.set(0, this.model.shape.freeboard + 6, this.length * 0.35);
    this.searchlight.rotation.x = 0.12; // aimed down at the water
    this.searchlight.name = 'searchlight';
    this.model.body.add(this.searchlight);
    this.beamHalf = 0.16;
    this.beamLen = len;
    this.beamSweep = 0;
  }

  /** Searchlight world heading (sweeps ±0.6 rad off the bow). */
  get beamHeading() { return this.heading + Math.sin(this.beamSweep) * 0.6; }

  /**
   * AI tick. ctx: { player, night, fog, t, colliders, playerFiredAt, now }
   * Returns a firing request { side, elevation, ammo } or null.
   */
  think(dt, ctx) {
    if (!this.alive || this.surrendered) { this.sail.rudder = 0; return null; }
    const p = ctx.player;
    const d = Math.hypot(p.x - this.x, p.z - this.z);
    // Emerging ghosts rise out of the fog before they act.
    if (this.emerge < 1) {
      this.emerge = Math.min(1, this.emerge + dt / 5);
      this.emergeDepth = 16 * (1 - this.emerge) ** 2;
      this.sinkDepth = this.emergeDepth;
      if (this.emerge >= 1) this.sinkDepth = 0;
    }
    // Lookouts and searchlights.
    if (this.searchlight) {
      this.beamSweep += dt * 0.55;
      this.searchlight.rotation.y = Math.sin(this.beamSweep) * 0.6;
      this.searchlight.material.uniforms.uOpacity.value = 0.22 * ctx.night;
      this.searchlight.visible = ctx.night > 0.3;
    }
    if (!this.aggro) {
      const r = detectionRadius({ night: ctx.night > 0.5, lanternsOn: p.lanternsOn, fog: ctx.fog, trim: p.sail.trim });
      const lit = this.searchlight && ctx.night > 0.3 && inSearchlight(this.x, this.z, this.beamHeading, this.beamHalf, this.beamLen, p.x, p.z);
      const heard = ctx.now - (ctx.playerFiredAt ?? -99) < 3 && d < 520;
      if (d < r || lit || heard || this.hull < this.hullMax) {
        this.alertT += dt;
        if (this.alertT > (lit ? 0.4 : 1.2) || heard || this.hull < this.hullMax) this.aggro = true;
      } else this.alertT = Math.max(0, this.alertT - dt);
    }
    let desired, trim = 0.5, fireSide = 0;
    if (this.aggro && p.alive) {
      const dec = decide({
        x: this.x, z: this.z, heading: this.heading, hull: this.hull, hullMax: this.hullMax,
        prefRange: this.def.prefRange, maxRange: this.def.maxRange, courage: this.def.courage,
      }, { x: p.x, z: p.z });
      desired = dec.heading;
      fireSide = dec.fireSide;
      trim = dec.mode === 'broadside' ? 0.5 : 1;
      if (this.def.faction === 'merchant' && dec.mode !== 'flee' && this.hullFrac < 0.9) { desired = wrapAngle(bearing(this.x, this.z, p.x, p.z) + Math.PI); trim = 1; }
      // Boss tricks.
      if (this.boss) {
        if (this.boss.ram && this.ramming <= 0) {
          this.ramT -= dt;
          if (this.ramT <= 0 && d < 260) { this.ramming = 6; this.ramT = 20 + Math.random() * 6; }
        }
        if (this.ramming > 0) {
          this.ramming -= dt;
          desired = bearing(this.x, this.z, p.x, p.z);
          trim = 1;
          fireSide = 0;
        }
      }
    } else if (this.patrol) {
      const wp = this.patrol[this.patrolI % this.patrol.length];
      if (Math.hypot(wp.x - this.x, wp.z - this.z) < 60) this.patrolI++;
      desired = bearing(this.x, this.z, wp.x, wp.z);
    } else {
      desired = this.heading + Math.sin(ctx.t * 0.05 + this.id) * 0.2;
    }
    // Keep off the rocks: look ahead and veer from any island in the way.
    const look = 90;
    const ax = this.x + Math.sin(this.heading) * look, az = this.z + Math.cos(this.heading) * look;
    for (const c of ctx.colliders) {
      const dd = Math.hypot(ax - c.x, az - c.z);
      if (dd < c.radius + 40) {
        const away = bearing(c.x, c.z, this.x, this.z);
        desired = wrapAngle(away + Math.sign(wrapAngle(this.heading - away) || 1) * 1.2);
        trim = 0.5;
        break;
      }
    }
    // Ships make way through the water only off the wind: tack if in irons.
    this.sail.rudder = rudderToward(this.heading, desired);
    this.sail.trim = this.emerge < 1 ? 0.5 : trim;
    if (this.boss && this.boss.speedMult) this.maxSpeed = this.def.speed * this.boss.speedMult;

    // Fog phase: the boss fades into its fog and reappears on your flank.
    if (this.boss?.fogPhase && this.emerge >= 1) {
      this.phaseT -= dt;
      if (this.phaseT <= 0 && this.phase === 0) { this.phase = 0.001; this.phaseDir = 1; }
      if (this.phase > 0) {
        this.phase = Math.min(1, Math.max(0, this.phase + this.phaseDir * dt / 1.5));
        if (this.phase >= 1 && this.phaseDir > 0) {
          const a = p.heading + (Math.random() < 0.5 ? 1 : -1) * Math.PI / 2;
          this.x = p.x + Math.sin(a) * 150; this.z = p.z + Math.cos(a) * 150;
          this.heading = p.heading;
          this.phaseDir = -1;
        } else if (this.phase <= 0 && this.phaseDir < 0) { this.phase = 0; this.phaseT = 22 + Math.random() * 8; }
      }
      this.setOpacity(1 - this.phase);
    }

    // Gunnery.
    this.fireT -= dt;
    if (fireSide !== 0 && this.fireT <= 0 && this.emerge >= 1 && this.phase === 0 && p.alive) {
      const side = fireSide > 0 ? 'starboard' : 'port';
      if (this.loadedCount(side) >= Math.ceil(this.model.guns[side].length * 0.6)) {
        const ammoId = this.pickAmmo(d, p);
        const ammo = AMMO[ammoId];
        const lead = leadPoint(this.x, this.z, p.x, p.z, p.velX ?? 0, p.velZ ?? 0, ammo.speed);
        const dist = Math.hypot(lead.x - this.x, lead.z - this.z);
        const elev = elevationFor(ammo.speed, dist, 3) + (Math.random() - 0.5) * 0.05 * (1 - this.accuracy) * 4;
        this.fireT = (this.boss ? 2.2 : 3.5) + Math.random() * 2;
        if (this.boss && this.boss.volley > 1) this.volleyLeft = this.boss.volley - 1;
        return { side, elevation: elev, ammo: ammoId };
      }
    }
    return null;
  }

  pickAmmo(d, p) {
    if (this.kind === 'raider' && d < 70) return 'grape';
    if (this.kind === 'sloop' && p.sailFrac > 0.5 && Math.random() < 0.5) return 'chain';
    if (this.kind === 'frigate' && d < 60) return 'grape';
    return 'round';
  }

  setOpacity(a) {
    this.hiddenByPhase = a <= 0.02;
    this.root.traverse((o) => {
      if (!o.material || o.isLine) return;
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of ms) {
        if (m.userData.baseOpacity === undefined) { m.userData.baseOpacity = m.opacity; m.userData.baseTransparent = m.transparent; }
        m.transparent = a < 0.999 || m.userData.baseTransparent;
        m.opacity = m.userData.baseOpacity * a;
      }
    });
  }

  animateExtras(t) {
    if (this.fog) {
      this.fog.object.position.set(this.x, 0, this.z);
      this.fog.update(t);
      this.fog.uniforms.uOpacity.value = (this.alive ? 0.55 : 0.55 * Math.max(0, 1 - this.sinkT / 6)) * (0.4 + 0.6 * (1 - this.emerge) + 0.4);
    }
  }

  surrender() {
    this.surrendered = true;
    this.aggro = false;
    this.sail.trim = 0;
    this.model.flag?.material.color.set('#f0ece2');
  }

  dispose() {
    if (this.fog) { this.scene.remove(this.fog.object); this.fog.object.geometry.dispose(); this.fog.object.material.dispose(); }
    super.dispose();
  }
}

// ---------------------------------------------------------------- Kraken

const JOINTS = 14;
const SIDES = 12;

class Tentacle {
  constructor(index, mat, weakMat) {
    this.index = index;
    this.lens = taperedLengths(JOINTS, 46, 0.6);
    this.pts = new Float32Array(JOINTS * 3);
    this.hp = 3;
    this.alive = true;
    this.state = 'submerged';
    this.t = 0;
    this.target = new THREE.Vector3();
    this.goal = new THREE.Vector3();
    this.root = new THREE.Vector3();
    this.angle = (index / 6) * Math.PI * 2 + 0.3;
    this.flash = 0;
    const n = JOINTS * SIDES;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const idx = [];
    for (let j = 0; j < JOINTS - 1; j++) for (let s = 0; s < SIDES; s++) {
      const a = j * SIDES + s, b = j * SIDES + ((s + 1) % SIDES);
      const c = (j + 1) * SIDES + s, d = (j + 1) * SIDES + ((s + 1) % SIDES);
      idx.push(a, c, b, b, c, d);
    }
    // Colour: mottled maroon back, pale sucker-studded underside.
    const back = new THREE.Color('#4a1e2c'), belly = new THREE.Color('#c89a8e'), sucker = new THREE.Color('#f0d2c2');
    for (let j = 0; j < JOINTS; j++) for (let s = 0; s < SIDES; s++) {
      const k = j * SIDES + s;
      const under = Math.cos((s / SIDES) * Math.PI * 2) < -0.35;
      const c = under ? ((j + s) % 2 === 0 ? sucker : belly) : back.clone().multiplyScalar(0.8 + 0.3 * Math.sin(j * 1.7 + s));
      col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(idx);
    this.geo = geo;
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.name = `tentacle${index}`;
    this.weak = new THREE.Mesh(new THREE.SphereGeometry(1.35, 16, 12), weakMat.clone());
    this.weak.name = 'krakenWeakSpot';
    this.weakJoint = 9;
  }

  radiusAt(j) { return 1.8 * Math.pow(1 - j / (JOINTS - 1), 0.85) + 0.16; }

  rebuild() {
    const p = this.geo.attributes.position.array;
    const pts = this.pts;
    const up = new THREE.Vector3(0, 1, 0);
    const T = new THREE.Vector3(), N = new THREE.Vector3(), Bv = new THREE.Vector3();
    let prevN = null;
    for (let j = 0; j < JOINTS; j++) {
      const a = Math.max(0, j - 1), b = Math.min(JOINTS - 1, j + 1);
      T.set(pts[b * 3] - pts[a * 3], pts[b * 3 + 1] - pts[a * 3 + 1], pts[b * 3 + 2] - pts[a * 3 + 2]).normalize();
      // Parallel transport keeps the ring frame from twisting.
      if (!prevN) { N.copy(up).cross(T); if (N.lengthSq() < 1e-4) N.set(1, 0, 0); N.normalize(); }
      else { N.copy(prevN).sub(T.clone().multiplyScalar(prevN.dot(T))).normalize(); }
      prevN = N.clone();
      Bv.copy(T).cross(N).normalize();
      const r = this.radiusAt(j);
      for (let s = 0; s < SIDES; s++) {
        const ang = (s / SIDES) * Math.PI * 2;
        const c = Math.cos(ang) * r, sn = Math.sin(ang) * r;
        const k = (j * SIDES + s) * 3;
        p[k] = pts[j * 3] + N.x * sn + Bv.x * c;
        p[k + 1] = pts[j * 3 + 1] + N.y * sn + Bv.y * c;
        p[k + 2] = pts[j * 3 + 2] + N.z * sn + Bv.z * c;
      }
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.computeVertexNormals();
    this.geo.computeBoundingSphere();
    const w = this.weakJoint;
    this.weak.position.set(pts[w * 3], pts[w * 3 + 1], pts[w * 3 + 2]);
  }

  weakPos(out) { const w = this.weakJoint; return out.set(this.pts[w * 3], this.pts[w * 3 + 1], this.pts[w * 3 + 2]); }
}

export class Kraken {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'kraken';
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.05 });
    const weakMat = new THREE.MeshStandardMaterial({ color: '#5ff2ff', emissive: new THREE.Color('#25d8ff'), emissiveIntensity: 3.2, roughness: 0.3 });
    this.tentacles = [];
    for (let i = 0; i < 6; i++) {
      const t = new Tentacle(i, mat, weakMat);
      this.tentacles.push(t);
      this.group.add(t.mesh, t.weak);
    }
    this.active = false;
    this.state = 'idle';
    this.t = 0;
    this.center = new THREE.Vector3();
    this.grips = 0;
    scene.add(this.group);
    this.group.visible = false;
  }

  /** Surface around the player. */
  rise(player) {
    this.active = true;
    this.state = 'fight';
    this.t = 0;
    this.group.visible = true;
    this.center.set(player.x, 0, player.z);
    this.tentacles.forEach((tn, i) => {
      tn.alive = true; tn.hp = 3; tn.state = 'rising'; tn.t = -i * 0.45;
      tn.mesh.visible = tn.weak.visible = true;
      this.placeRoot(tn, player);
      for (let j = 0; j < JOINTS; j++) {
        tn.pts[j * 3] = tn.root.x; tn.pts[j * 3 + 1] = tn.root.y - j * 0.5; tn.pts[j * 3 + 2] = tn.root.z;
      }
      tn.rebuild();
    });
  }

  placeRoot(tn, player) {
    const a = tn.angle + player.heading;
    const r = 23 + (tn.index % 2) * 5;
    tn.root.set(this.center.x + Math.sin(a) * r, -16, this.center.z + Math.cos(a) * r);
  }

  get aliveCount() { return this.tentacles.filter((t) => t.alive).length; }

  /**
   * Step the beast. events: { slam(tentacle, worldPoint), splash(x, z, size), grip(on) }
   */
  update(dt, t, player, waves, wt, events) {
    if (!this.active) return;
    this.t += dt;
    // The body shadows the ship: roots drift after the hull.
    this.center.x += (player.x - this.center.x) * Math.min(1, dt * 0.6);
    this.center.z += (player.z - this.center.z) * Math.min(1, dt * 0.6);
    let gripping = 0;
    for (const tn of this.tentacles) {
      if (!tn.alive && tn.state === 'gone') continue;
      tn.t += dt;
      tn.flash = Math.max(0, tn.flash - dt * 3);
      this.placeRoot(tn, player);
      const surf = heightAt(waves, tn.root.x, tn.root.z, wt);
      const deckL = { x: tn.root.x - player.x, z: tn.root.z - player.z };
      // Nearest rail point on the ship, on this tentacle's side.
      const h = player.heading;
      const side = (Math.cos(h) * deckL.x - Math.sin(h) * deckL.z) > 0 ? 1 : -1;
      const along = ((tn.index % 3) - 1) * player.length * 0.28;
      const railX = player.x + Math.sin(h) * along + Math.cos(h) * side * player.beam * 0.5;
      const railZ = player.z + Math.cos(h) * along - Math.sin(h) * side * player.beam * 0.5;
      const railY = player.y + player.model.shape.freeboard + 0.6;
      const sway = (k) => Math.sin(t * 1.3 + tn.index * 1.9 + k) * 3;
      switch (tn.state) {
        case 'rising': {
          if (tn.t > 0 && !tn.splashed) { tn.splashed = true; events.splash(tn.root.x, tn.root.z, 1.6); }
          tn.goal.set(tn.root.x + sway(0) * 0.4, surf + 22 * Math.min(1, Math.max(0, tn.t) / 1.6), tn.root.z + sway(1) * 0.4);
          if (tn.t > 2.2) { tn.state = 'idle'; tn.t = Math.random() * 2; }
          break;
        }
        case 'idle': {
          tn.goal.set(tn.root.x + sway(0), surf + 19 + sway(2) * 0.8, tn.root.z + sway(1));
          if (tn.t > 4 + (tn.index % 3)) {
            tn.t = 0;
            const r = Math.random();
            tn.state = r < 0.55 ? 'windup' : 'reach';
          }
          break;
        }
        case 'windup': {
          tn.goal.set((tn.root.x + railX) / 2, surf + 30, (tn.root.z + railZ) / 2);
          if (tn.t > 1.3) { tn.state = 'slam'; tn.t = 0; }
          break;
        }
        case 'slam': {
          const u = Math.min(1, tn.t / 0.32);
          tn.goal.set(railX + (player.x - railX) * 0.3 * u, railY + (30 - railY) * (1 - u) * (1 - u), railZ + (player.z - railZ) * 0.3 * u);
          if (u >= 1 && !tn.hit) {
            tn.hit = true;
            events.slam(tn, new THREE.Vector3(tn.goal.x, railY, tn.goal.z));
          }
          if (tn.t > 0.9) { tn.state = 'idle'; tn.t = 0; tn.hit = false; }
          break;
        }
        case 'reach': {
          tn.goal.set(railX, railY + 4 * (1 - Math.min(1, tn.t / 1.2)), railZ);
          if (tn.t > 1.2) { tn.state = 'grip'; tn.t = 0; events.grip(true); }
          break;
        }
        case 'grip': {
          // Wrap over the rail and hold the hull down.
          tn.goal.set(railX + (player.x - railX) * 0.45, railY - 0.4, railZ + (player.z - railZ) * 0.45);
          gripping++;
          if (tn.t > 6.5) { tn.state = 'idle'; tn.t = 0; events.grip(false); }
          break;
        }
        case 'hurt': {
          tn.goal.set(tn.root.x + sway(0) * 2, surf + 12, tn.root.z + sway(1) * 2);
          if (tn.t > 1.0) { tn.state = 'idle'; tn.t = 0; }
          break;
        }
        case 'dying': {
          tn.goal.set(tn.root.x, surf - 20 * Math.min(1, tn.t / 2.5), tn.root.z);
          if (tn.t > 2.6) { tn.state = 'gone'; tn.mesh.visible = false; tn.weak.visible = false; events.splash(tn.root.x, tn.root.z, 1.2); }
          break;
        }
        default: break;
      }
      // Ease the IK target toward the goal: fast on slams, slow and heavy otherwise.
      const k = tn.state === 'slam' ? 1 : Math.min(1, dt * (tn.state === 'reach' ? 3 : 1.8));
      tn.target.lerp(tn.goal, k);
      fabrik(tn.pts, tn.lens, tn.root.x, tn.root.y, tn.root.z, tn.target.x, tn.target.y, tn.target.z, 6);
      // Living muscle: an S-curve rippling up the arm and a hook at the tip toward the hull.
      const tx = player.x - tn.root.x, tz = player.z - tn.root.z;
      const tl = Math.hypot(tx, tz) || 1;
      const curlK = tn.state === 'slam' || tn.state === 'grip' ? 0.35 : 1;
      for (let j = 1; j < JOINTS; j++) {
        const u = j / (JOINTS - 1);
        const wave = Math.sin(u * Math.PI * 2.2 - t * 2.4 + tn.index) * 1.6 * u * curlK;
        const hook = Math.pow(u, 3) * 4.5 * curlK;
        tn.pts[j * 3] += (-tz / tl) * wave + (tx / tl) * hook;
        tn.pts[j * 3 + 2] += (tx / tl) * wave + (tz / tl) * hook;
        tn.pts[j * 3 + 1] -= Math.pow(u, 4) * 2.5 * curlK;
      }
      tn.rebuild();
      const pulse = 2.4 + Math.sin(t * 5 + tn.index) * 1.2 + tn.flash * 10;
      tn.weak.material.emissiveIntensity = tn.alive ? pulse : 0;
      tn.weak.scale.setScalar(1 + Math.sin(t * 5 + tn.index) * 0.12 + tn.flash * 0.3);
    }
    this.grips = gripping;
    if (this.aliveCount === 0 && this.tentacles.every((tn) => tn.state === 'gone')) {
      this.active = false;
      this.state = 'defeated';
      this.group.visible = false;
    }
  }

  /** Cannonball test. Returns { tentacle, weak } or null. */
  hitTest(x, y, z) {
    if (!this.active) return null;
    const v = new THREE.Vector3();
    for (const tn of this.tentacles) {
      if (!tn.alive) continue;
      tn.weakPos(v);
      if (Math.hypot(v.x - x, v.y - y, v.z - z) < 2.8) return { tentacle: tn, weak: true };
      for (let j = 0; j < JOINTS; j += 2) {
        const r = tn.radiusAt(j) + 0.8;
        if (Math.hypot(tn.pts[j * 3] - x, tn.pts[j * 3 + 1] - y, tn.pts[j * 3 + 2] - z) < r) return { tentacle: tn, weak: false };
      }
    }
    return null;
  }

  /** Damage a tentacle. Weak-spot hits count fully; body hits chip at it. Returns true if it died. */
  damage(tn, amount, weak) {
    if (!tn.alive) return false;
    tn.hp -= weak ? amount : amount * 0.15;
    tn.flash = 1;
    if (tn.state === 'grip' || tn.state === 'reach') this.releasedGrip = true;
    if (tn.hp <= 0) {
      tn.alive = false;
      tn.state = 'dying';
      tn.t = 0;
      return true;
    }
    if (weak) { tn.state = 'hurt'; tn.t = 0; }
    return false;
  }

  dismiss() {
    this.active = false;
    this.group.visible = false;
    for (const tn of this.tentacles) { tn.alive = false; tn.state = 'gone'; }
  }
}
