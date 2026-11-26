// The player's 18-gun brigantine: a Vessel with three-stage sail trim, stealth
// lanterns, rolling broadsides (45 ms bow-to-stern stagger), recoil roll,
// stern powder kegs, the boarding grapple, and live shipwright customisation.
import * as THREE from 'three';
import { Vessel } from './vessel.js';
import { buildShip, brigantineSpec } from './shipwright.js';
import { TRIM_LEVELS } from '../core/sailing.js';
import { shipStats, cosmetic } from '../core/economy.js';
import { broadsideSchedule } from '../core/ballistics.js';

/** Resolve a save's look ids into colours and parts for the shipwright. */
export function resolveLook(look) {
  const stain = cosmetic('stain', look.stain);
  return {
    hullColor: stain.color,
    trimColor: stain.trim,
    trimMetal: ['teak', 'sable', 'oak'].includes(stain.id) ? 0.85 : 0.1,
    frieze: stain.frieze || null,
    sailColor: cosmetic('sail', look.sail).color,
    sailTrim: cosmetic('sail', look.sail).trim || (stain.id === 'sable' || stain.id === 'teak' ? null : null),
    emblem: cosmetic('emblem', look.emblem).id,
    figurehead: cosmetic('figurehead', look.figurehead).id,
    flagColor: cosmetic('flag', look.flag).color,
  };
}

const _up = new THREE.Vector3(0, 1, 0);
const _d = new THREE.Vector3();

export class PlayerBrigantine extends Vessel {
  constructor(scene, save) {
    const stats = shipStats(save.upgrades);
    const model = buildShip(brigantineSpec(resolveLook(save.look)));
    super(model, {
      kind: 'brigantine', name: 'The Black Horizon', faction: 'pirate',
      hullMax: stats.hullMax, crewMax: stats.crewMax, maxSpeed: stats.maxSpeed, turnMult: stats.turnMult,
      armor: stats.armor, reload: stats.reload, caliber: stats.caliber, trim: 0.5, turnRate: 0.52,
    });
    this.scene = scene;
    this.stats = stats;
    this.trimIndex = 1;
    this.sail.trim = TRIM_LEVELS[this.trimIndex];
    this.lanternsOn = true;
    this.kegs = stats.kegs;
    this.pendingShots = [];
    this.fireCooldown = { port: 0, starboard: 0 };
    this.mortarT = 0;
    this.swivelT = 0;
    this.gold = save.gold;
    this.root.name = 'player';
    scene.add(this.root);
    this.makeLights();
    this.setLanterns(true);
  }

  makeLights() {
    // Two lights travel with the ship; they are never added or removed, only
    // dimmed, so no shader ever recompiles when the lanterns go dark.
    this.sternLight = new THREE.PointLight('#ffad55', 0, 26, 1.6);
    this.sternLight.position.set(0, this.model.shape.sheer(0) + 1.4, this.model.shape.zAt(0) + 1.2);
    this.deckLight = new THREE.PointLight('#ffb866', 0, 22, 1.7);
    this.deckLight.position.set(0, this.model.shape.freeboard + 2.6, this.length * 0.25);
    this.model.body.add(this.sternLight, this.deckLight);
  }

  setLanterns(on) {
    this.lanternsOn = on;
    this.model.lampMat.emissiveIntensity = on ? 5 : 0.04;
    this.model.winMat.emissiveIntensity = on ? 1.2 : 0.05;
    this.model.materials.hole.emissiveIntensity = on ? 0.25 : 0;
  }

  /** Night-time lantern brightness is applied every frame by main (lights fade by day). */
  lightLevel(night) {
    const k = this.lanternsOn ? 1 : 0;
    this.sternLight.intensity = k * (6 + 30 * night);
    this.deckLight.intensity = k * (4 + 22 * night);
  }

  trimUp() { this.trimIndex = Math.min(2, this.trimIndex + 1); this.sail.trim = TRIM_LEVELS[this.trimIndex]; }
  trimDown() { this.trimIndex = Math.max(0, this.trimIndex - 1); this.sail.trim = TRIM_LEVELS[this.trimIndex]; }

  /**
   * Fire a rolling broadside. Returns false if no gun on that side is loaded.
   * Shots are queued with a 45 ms stagger and released by update().
   */
  fireBroadside(side, now) {
    if (!this.alive || this.fireCooldown[side] > 0) return false;
    // 45 ms between guns, bow to stern: boom-boom-boom-boom.
    const n = this.queueBroadside(side, now, broadsideSchedule(2, 45)[1] / 1000);
    if (!n) return false;
    this.fireCooldown[side] = 0.35;
    return true;
  }

  tick(dt) {
    this.reloadStep(dt);
    this.fireCooldown.port = Math.max(0, this.fireCooldown.port - dt);
    this.fireCooldown.starboard = Math.max(0, this.fireCooldown.starboard - dt);
    this.mortarT = Math.max(0, this.mortarT - dt);
    this.swivelT = Math.max(0, this.swivelT - dt);
    // Sail health tracks the torn cloth (chainshot) as well as rigging hits.
    const cloth = this.clothDamage();
    this.sails = Math.min(this.sails, this.sailsMax * (1 - cloth * 1.6));
  }

  /** Reload progress for a side, 0..1 (HUD). */
  reloadProgress(side) {
    const guns = this.gunsOn(side);
    let p = 0;
    for (const g of guns) p += g.loaded ? 1 : 1 - Math.max(0, g.reloadT) / this.reload;
    return p / guns.length;
  }

  dropKeg() {
    if (this.kegs <= 0 || !this.alive) return null;
    this.kegs--;
    const h = this.heading;
    const back = this.length * 0.55;
    return { x: this.x - Math.sin(h) * back, z: this.z - Math.cos(h) * back, vx: this.velX * 0.3, vz: this.velZ * 0.3 };
  }

  /** Port repairs: full hull, mended canvas, a fresh crew and a restocked keg rack. */
  repairAll() {
    this.hull = this.hullMax;
    this.sails = this.sailsMax;
    this.crew = this.crewMax;
    this.kegs = this.stats.kegs;
    this.fires.length = 0;
    for (const s of this.model.sails) s.sail.mend();
  }

  /** Apply new upgrade stats without losing damage state proportionally. */
  applyStats(upgrades) {
    const frac = this.hull / this.hullMax;
    this.stats = shipStats(upgrades);
    this.hullMax = this.stats.hullMax;
    this.hull = this.hullMax * frac;
    this.crewMax = this.stats.crewMax;
    this.crew = Math.min(this.crew, this.crewMax);
    this.maxSpeed = this.stats.maxSpeed;
    this.turnMult = this.stats.turnMult;
    this.armor = this.stats.armor;
    this.reload = this.stats.reload;
    this.caliber = this.stats.caliber;
    this.kegs = Math.max(this.kegs, this.stats.kegs);
  }

  // ---------------------------------------------------------- Custom model

  /**
   * Show an imported model (see js/assets/assetHooks.js) in place of the
   * procedural ship. The procedural parts stay in the scene graph, invisible,
   * so guns, sails' physics and hit zones keep working.
   */
  setCustomVisual(object) {
    this.customVisual = object;
    this.attachCustomVisual();
  }

  attachCustomVisual() {
    const v = this.customVisual;
    if (!v) return;
    const body = this.model.body;
    for (const child of body.children) {
      if (child === v || child.isLight) continue;
      child.visible = false;
    }
    if (v.parent !== body) body.add(v);
    v.visible = true;
  }

  // ---------------------------------------------------------- Grappling hooks

  /** Throw four iron grapnels across to a broken ship; ropes run taut once they bite. */
  launchGrapples(target) {
    this.clearGrapples();
    const iron = new THREE.MeshStandardMaterial({ color: '#2a2b2d', metalness: 0.8, roughness: 0.45 });
    const ropeMat = new THREE.MeshStandardMaterial({ color: '#6b5636', roughness: 0.95 });
    const ropeGeo = new THREE.CylinderGeometry(0.045, 0.045, 1, 5, 1, true);
    ropeGeo.translate(0, 0.5, 0);
    const hooks = [];
    for (let i = 0; i < 4; i++) {
      const hook = new THREE.Group();
      const shank = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 6), iron);
      hook.add(shank);
      for (let k = 0; k < 3; k++) {
        const prong = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.04, 5, 10, Math.PI * 0.8), iron);
        prong.position.y = -0.35;
        prong.rotation.set(0, (k / 3) * Math.PI * 2, Math.PI * 1.1);
        hook.add(prong);
      }
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.025, 4, 10), iron);
      ring.position.y = 0.48;
      hook.add(ring);
      hook.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      const rope = new THREE.Mesh(ropeGeo, ropeMat);
      rope.frustumCulled = false;
      this.scene.add(hook, rope);
      hooks.push({ hook, rope, u: (i / 3 - 0.5) * 0.55, t: -i * 0.14, from: new THREE.Vector3(), to: new THREE.Vector3(), pos: new THREE.Vector3() });
    }
    this.grapples = { target, hooks, t: 0, mats: [iron, ropeMat], ropeGeo };
  }

  updateGrapples(dt) {
    const G = this.grapples;
    if (!G) return;
    G.t += dt;
    const e = G.target;
    // Which of our sides faces the prize, and which of hers faces us.
    const toLocal = (v, wx, wz) => { const dx = wx - v.x, dz = wz - v.z, h = v.heading; return dx * Math.cos(h) - dz * Math.sin(h); };
    const mySide = Math.sign(toLocal(this, e.x, e.z)) || 1;
    const herSide = Math.sign(toLocal(e, this.x, this.z)) || 1;
    const up = _up;
    for (const h of G.hooks) {
      h.t += dt;
      const u = h.u;
      h.from.set(mySide * this.model.shape.halfBeam(0.5 + u) * 0.98, this.model.shape.freeboard + 0.4, u * this.length);
      this.model.body.localToWorld(h.from);
      h.to.set(herSide * e.model.shape.halfBeam(0.5 + u * 0.8) * 0.98, e.model.shape.freeboard + 0.3, u * e.length * 0.8);
      e.model.body.localToWorld(h.to);
      const s = Math.max(0, Math.min(1, h.t / 0.65));
      h.pos.lerpVectors(h.from, h.to, s);
      h.pos.y += Math.sin(Math.PI * s) * 5;
      h.hook.visible = h.t > 0;
      h.rope.visible = h.t > 0;
      h.hook.position.copy(h.pos);
      if (s < 1) h.hook.rotation.set(h.t * 14, h.t * 9, 0);
      else h.hook.rotation.set(Math.PI, 0, 0);
      // Rope from our rail to the hook.
      _d.subVectors(h.pos, h.from);
      const len = _d.length() || 0.001;
      h.rope.position.copy(h.from);
      h.rope.scale.set(1, len, 1);
      h.rope.quaternion.setFromUnitVectors(up, _d.multiplyScalar(1 / len));
    }
  }

  clearGrapples() {
    const G = this.grapples;
    if (!G) return;
    for (const h of G.hooks) {
      this.scene.remove(h.hook, h.rope);
      h.hook.traverse((o) => o.geometry?.dispose());
    }
    G.ropeGeo.dispose();
    for (const m of G.mats) m.dispose();
    this.grapples = null;
  }

  /** Rebuild the model with a new look, keeping position and physics state. */
  applyLook(look) {
    const old = this.model;
    const model = buildShip(brigantineSpec(resolveLook(look)));
    this.scene.remove(old.root);
    old.root.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material && !o.isLight) {
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of ms) { if (m.map && !m.map.userData?.shared) m.map.dispose(); m.dispose(); }
      }
    });
    this.model = model;
    this.root = model.root;
    this.root.name = 'player';
    this.scene.add(this.root);
    old.body.remove(this.sternLight, this.deckLight);
    this.model.body.add(this.sternLight, this.deckLight);
    for (const side of ['port', 'starboard']) for (const g of model.guns[side]) { g.loaded = true; g.reloadT = 0; g.open = 1; }
    this.setLanterns(this.lanternsOn);
    this.attachCustomVisual();
  }
}
