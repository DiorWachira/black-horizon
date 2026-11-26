// Gunnery and spectacle: cannonball, chainshot and grapeshot flight, floating
// powder kegs, muzzle flashes with real light bursts, drifting powder smoke,
// splinter bursts, towering water plumes, shockwave rings, deck fires,
// directional camera shake, impact hit-stop, and the aiming-arc ribbon.
import * as THREE from 'three';
import { AMMO, KEG, stepBall, resolveHit, kegDamage, predictArc } from '../core/ballistics.js';
import { heightAt } from '../core/waves.js';

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _l = { x: 0, y: 0, z: 0 };
const _m4 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3(1, 1, 1);
const UP = new THREE.Vector3(0, 1, 0);

// ------------------------------------------------------------ Particles

const P_STRIDE = 20;
// x y z vx vy vz life max size grow rot rotV kind r g b drag grav alpha spare

class Particles {
  constructor(capacity, blending, sky) {
    this.cap = capacity;
    this.n = 0;
    this.data = new Float32Array(capacity * P_STRIDE);
    const quad = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = quad.index;
    geo.setAttribute('position', quad.attributes.position);
    geo.setAttribute('uv', quad.attributes.uv);
    this.iPos = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.iMisc = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage); // size, alpha, rot, kind
    this.iCol = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iPos', this.iPos);
    geo.setAttribute('iMisc', this.iMisc);
    geo.setAttribute('iCol', this.iCol);
    geo.instanceCount = 0;
    this.geo = geo;
    const additive = blending === THREE.AdditiveBlending;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uFogColor: sky.uFogColor, uFogDensity: sky.uFogDensity, uTime: sky.uTime, uNight: sky.uNight, uAmbient: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute vec3 iPos; attribute vec4 iMisc; attribute vec3 iCol;
        varying vec2 vUv; varying vec4 vMisc; varying vec3 vCol; varying float vDist;
        void main() {
          vUv = uv; vMisc = iMisc; vCol = iCol;
          vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
          vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
          float c = cos(iMisc.z), s = sin(iMisc.z);
          vec2 p = vec2(position.x * c - position.y * s, position.x * s + position.y * c) * iMisc.x;
          vec3 w = iPos + right * p.x + up * p.y;
          vec4 mv = viewMatrix * vec4(w, 1.0);
          vDist = -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uFogColor; uniform float uFogDensity; uniform float uTime; uniform float uNight; uniform float uAmbient;
        varying vec2 vUv; varying vec4 vMisc; varying vec3 vCol; varying float vDist;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
        float n(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.0-2.0*f);
          return mix(mix(h(i),h(i+vec2(1,0)),u.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),u.x), u.y); }
        void main() {
          vec2 q = vUv - 0.5;
          float r = length(q) * 2.0;
          float kind = vMisc.w;
          float a; vec3 c = vCol;
          if (kind < 0.5) {            // powder smoke: billowing, noisy edge
            float nn = n(q * 5.0 + vMisc.z * 3.0) * 0.6 + n(q * 11.0 - vMisc.z) * 0.4;
            a = smoothstep(1.0, 0.35, r + (nn - 0.5) * 0.6);
            c *= 0.75 + 0.35 * nn;
            c *= mix(1.0, 0.35, uNight) * uAmbient;
          } else if (kind < 1.5) {     // spray: dense centre, broken droplets at the rim
            float nn = n(q * 9.0 + vMisc.z * 5.0);
            a = smoothstep(1.0, 0.2, r) * (0.55 + 0.45 * nn);
            c *= mix(1.0, 0.4, uNight) * uAmbient;
          } else if (kind < 2.5) {     // fire: hot core
            float nn = n(q * 6.0 + vec2(0.0, -uTime * 3.0) + vMisc.z);
            a = smoothstep(1.0, 0.0, r + (nn - 0.5) * 0.5);
            c = mix(c, vec3(1.0, 0.95, 0.75), smoothstep(0.5, 0.0, r)) * 2.2;
          } else if (kind < 3.5) {     // muzzle flash: star burst
            float ang = atan(q.y, q.x);
            float star = 0.6 + 0.4 * sin(ang * 7.0 + vMisc.z * 10.0);
            a = smoothstep(1.0, 0.0, r / star);
            c = mix(c, vec3(1.0, 0.98, 0.9), smoothstep(0.45, 0.0, r)) * 3.5;
          } else {                     // spark / ember
            a = smoothstep(1.0, 0.0, r);
            c *= 3.0;
          }
          a *= vMisc.y;
          float fd = vDist * uFogDensity;
          float fog = exp(-fd * fd);
          ${additive ? 'c *= fog;' : 'c = mix(uFogColor, c, fog);'}
          if (a < 0.003) discard;
          gl_FragColor = vec4(c, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      blending,
      fog: false,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = additive ? 7 : 6;
  }

  spawn(x, y, z, vx, vy, vz, life, size, grow, kind, r, g, b, drag = 0.5, grav = 0, alpha = 1) {
    if (this.n >= this.cap) {
      // Recycle the oldest-looking slot (random) rather than dropping new effects.
      const k = Math.floor(Math.random() * this.cap);
      this.write(k, x, y, z, vx, vy, vz, life, size, grow, kind, r, g, b, drag, grav, alpha);
      return;
    }
    this.write(this.n++, x, y, z, vx, vy, vz, life, size, grow, kind, r, g, b, drag, grav, alpha);
  }

  write(k, x, y, z, vx, vy, vz, life, size, grow, kind, r, g, b, drag, grav, alpha) {
    const d = this.data, o = k * P_STRIDE;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = vx; d[o + 4] = vy; d[o + 5] = vz;
    d[o + 6] = 0; d[o + 7] = life; d[o + 8] = size; d[o + 9] = grow; d[o + 10] = Math.random() * 6.28; d[o + 11] = (Math.random() - 0.5) * 0.8;
    d[o + 12] = kind; d[o + 13] = r; d[o + 14] = g; d[o + 15] = b; d[o + 16] = drag; d[o + 17] = grav; d[o + 18] = alpha;
  }

  update(dt, windX, windZ, floorAt) {
    const d = this.data;
    let i = 0;
    while (i < this.n) {
      const o = i * P_STRIDE;
      d[o + 6] += dt;
      if (d[o + 6] >= d[o + 7]) {
        // Swap-remove.
        const last = (this.n - 1) * P_STRIDE;
        for (let k = 0; k < P_STRIDE; k++) d[o + k] = d[last + k];
        this.n--;
        continue;
      }
      const drag = Math.exp(-d[o + 16] * dt);
      const kind = d[o + 12];
      // Smoke and spray drift downwind.
      const windK = kind < 1.5 ? (kind < 0.5 ? 0.9 : 0.35) : 0.15;
      d[o + 3] = d[o + 3] * drag + windX * windK * (1 - drag);
      d[o + 5] = d[o + 5] * drag + windZ * windK * (1 - drag);
      d[o + 4] = d[o + 4] * drag - d[o + 17] * dt;
      d[o] += d[o + 3] * dt; d[o + 1] += d[o + 4] * dt; d[o + 2] += d[o + 5] * dt;
      if (kind > 0.5 && kind < 1.5 && floorAt && d[o + 4] < 0) {
        const f = floorAt(d[o], d[o + 2]);
        if (d[o + 1] < f) { d[o + 6] = d[o + 7]; }
      }
      d[o + 8] += d[o + 9] * dt;
      d[o + 10] += d[o + 11] * dt;
      i++;
    }
    const pos = this.iPos.array, misc = this.iMisc.array, col = this.iCol.array;
    for (let k = 0; k < this.n; k++) {
      const o = k * P_STRIDE;
      const u = d[o + 6] / d[o + 7];
      const kind = d[o + 12];
      // Alpha envelope per kind: smoke swells in then fades slowly; flashes die fast.
      let a;
      if (kind < 0.5) a = Math.min(1, u * 8) * (1 - u) ** 1.4;
      else if (kind < 1.5) a = Math.min(1, u * 10) * (1 - u);
      else if (kind < 3.5) a = (1 - u) ** 2;
      else a = 1 - u;
      pos[k * 3] = d[o]; pos[k * 3 + 1] = d[o + 1]; pos[k * 3 + 2] = d[o + 2];
      misc[k * 4] = d[o + 8]; misc[k * 4 + 1] = a * d[o + 18]; misc[k * 4 + 2] = d[o + 10]; misc[k * 4 + 3] = kind;
      col[k * 3] = d[o + 13]; col[k * 3 + 1] = d[o + 14]; col[k * 3 + 2] = d[o + 15];
    }
    this.geo.instanceCount = this.n;
    this.iPos.needsUpdate = this.iMisc.needsUpdate = this.iCol.needsUpdate = true;
    this.iPos.clearUpdateRanges?.(); this.iMisc.clearUpdateRanges?.(); this.iCol.clearUpdateRanges?.();
  }
}

// ------------------------------------------------------------ Combat

export class Combat {
  constructor(scene, sky, { lowfx = false, rng = Math.random } = {}) {
    this.scene = scene;
    this.rng = rng;
    this.lowfx = lowfx;
    this.smoke = new Particles(lowfx ? 900 : 2400, THREE.NormalBlending, sky);
    this.fire = new Particles(lowfx ? 400 : 1100, THREE.AdditiveBlending, sky);
    scene.add(this.smoke.mesh, this.fire.mesh);
    this.balls = [];
    this.kegs = [];
    this.shake = { trauma: 0, dirX: 0, dirZ: 0 };
    this.hitStop = 0;
    this.stats = { fired: 0, hits: 0, splashes: 0, kegBlasts: 0, crits: 0 };

    // Projectile meshes (instanced).
    const iron = new THREE.MeshStandardMaterial({ color: '#202224', roughness: 0.4, metalness: 0.8 });
    const ghostMat = new THREE.MeshStandardMaterial({ color: '#7dffc4', emissive: new THREE.Color('#2fe09a'), emissiveIntensity: 3 });
    const chainGeo = (() => {
      const a = new THREE.SphereGeometry(0.18, 8, 6); a.translate(-0.55, 0, 0);
      const b = new THREE.SphereGeometry(0.18, 8, 6); b.translate(0.55, 0, 0);
      const bar = new THREE.CylinderGeometry(0.035, 0.035, 1.1, 4); bar.rotateZ(Math.PI / 2);
      return mergeGeos([a, b, bar]);
    })();
    this.meshes = {
      round: new THREE.InstancedMesh(new THREE.SphereGeometry(0.2, 10, 8), iron, 260),
      chain: new THREE.InstancedMesh(chainGeo, iron, 120),
      grape: new THREE.InstancedMesh(new THREE.SphereGeometry(0.08, 6, 4), iron, 500),
      ghost: new THREE.InstancedMesh(new THREE.SphereGeometry(0.32, 10, 8), ghostMat, 200),
    };
    for (const [k, m] of Object.entries(this.meshes)) { m.count = 0; m.frustumCulled = false; m.name = `shots:${k}`; scene.add(m); }

    // Splinters.
    this.splinters = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 0.12, 0.9), new THREE.MeshStandardMaterial({ color: '#7a5a3a', roughness: 0.9 }), lowfx ? 160 : 360);
    this.splinters.count = 0;
    this.splinters.frustumCulled = false;
    this.splinterData = [];
    scene.add(this.splinters);

    // Shockwave rings on the water.
    this.rings = [];
    const ringGeo = new THREE.RingGeometry(0.55, 1, 64);
    ringGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(ringGeo, new THREE.ShaderMaterial({
        uniforms: { uOpacity: { value: 0 }, uSeed: { value: i * 7.3 } },
        vertexShader: 'varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: 'uniform float uOpacity; uniform float uSeed; varying vec2 vP; float h(float x){ return fract(sin(x) * 43758.5); } void main(){ float r = length(vP); float a = atan(vP.y, vP.x); float band = smoothstep(0.62, 0.86, r) * smoothstep(1.0, 0.9, r); float broken = 0.55 + 0.45 * sin(a * 23.0 + uSeed) * sin(a * 9.0 - uSeed); gl_FragColor = vec4(vec3(0.93, 0.95, 0.96), band * broken * uOpacity); }',
        transparent: true, depthWrite: false, fog: false,
      }));
      m.visible = false;
      m.renderOrder = 3;
      scene.add(m);
      this.rings.push({ mesh: m, t: 1, life: 1, size: 1 });
    }

    // A fixed pool of flash lights (never added or removed: no shader recompiles).
    this.lights = [];
    for (let i = 0; i < 4; i++) {
      const l = new THREE.PointLight('#ffb35a', 0, 60, 1.8);
      scene.add(l);
      this.lights.push({ light: l, t: 0 });
    }
    this.lightI = 0;

    // Powder kegs.
    this.kegGeo = (() => {
      const pts = [];
      for (let i = 0; i <= 10; i++) { const y = i / 10; pts.push(new THREE.Vector2(0.42 + Math.sin(y * Math.PI) * 0.09, (y - 0.5) * 1.1)); }
      return new THREE.LatheGeometry(pts, 14);
    })();
    this.kegMat = new THREE.MeshStandardMaterial({ color: '#6a4728', roughness: 0.85 });
    this.bandMat = new THREE.MeshStandardMaterial({ color: '#2a2a2a', metalness: 0.7, roughness: 0.5 });

    // Aiming ribbon.
    this.ribbonPts = [];
    const RN = 48;
    this.ribbonN = RN;
    const rgeo = new THREE.BufferGeometry();
    rgeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(RN * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage));
    rgeo.setAttribute('aU', new THREE.BufferAttribute(new Float32Array(RN * 2), 1));
    const ridx = [];
    for (let i = 0; i < RN - 1; i++) { const a = i * 2; ridx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    rgeo.setIndex(ridx);
    this.ribbonUniforms = { uTime: sky.uTime, uColor: { value: new THREE.Color('#f2a33a') }, uAlpha: { value: 0.5 }, uLen: { value: 1 } };
    this.ribbon = new THREE.Mesh(rgeo, new THREE.ShaderMaterial({
      uniforms: this.ribbonUniforms,
      vertexShader: 'attribute float aU; varying float vU; void main(){ vU = aU; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: /* glsl */ `
        uniform float uTime; uniform vec3 uColor; uniform float uAlpha; uniform float uLen; varying float vU;
        void main(){
          // Travelling dashes, like a slow-match fuse spark running the arc.
          float dash = step(0.45, fract(vU * uLen * 0.25 - uTime * 1.6));
          float edge = smoothstep(0.0, 0.08, vU) * smoothstep(1.0, 0.85, vU);
          gl_FragColor = vec4(uColor * 1.4, uAlpha * edge * (0.35 + 0.65 * dash));
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    }));
    this.ribbon.frustumCulled = false;
    this.ribbon.renderOrder = 8;
    this.ribbon.name = 'aimRibbon';
    scene.add(this.ribbon);
    // Landing zone strip (bow gun landing → stern gun landing).
    const zgeo = new THREE.BufferGeometry();
    zgeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(4 * 3), 3).setUsage(THREE.DynamicDrawUsage));
    zgeo.setIndex([0, 1, 2, 1, 3, 2]);
    this.zone = new THREE.Mesh(zgeo, new THREE.MeshBasicMaterial({ color: '#f2a33a', transparent: true, opacity: 0.25, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    this.zone.frustumCulled = false;
    this.zone.renderOrder = 8;
    scene.add(this.zone);
  }

  // -------------------------------------------------- Firing

  /**
   * Fire one gun. vessel: shooter; g: gun entry; side 'port'|'starboard';
   * elevation (rad) before roll; ammoId; ghost: spectral green shot.
   */
  fireGun(vessel, g, side, elevation, ammoId, { ghost = false, isPlayer = false } = {}) {
    const ammo = AMMO[ammoId] || AMMO.round;
    const sign = side === 'port' ? 1 : -1;
    vessel.muzzleWorld(g, _v);
    // The roll of the hull tilts the guns: port guns rise when the ship rolls to starboard.
    const eff = elevation + vessel.roll * sign * 0.9;
    const h = vessel.heading;
    const sx = Math.cos(h) * sign, sz = -Math.sin(h) * sign;
    for (let p = 0; p < ammo.pellets; p++) {
      const yaw = (this.rng() - 0.5) * 2 * ammo.spread;
      const el = eff + (this.rng() - 0.5) * 2 * ammo.spread * 0.6;
      const c = Math.cos(yaw), s = Math.sin(yaw);
      const dx = sx * c - sz * s, dz = sx * s + sz * c;
      const sp = ammo.speed * (1 + (this.rng() - 0.5) * 0.04);
      this.balls.push({
        x: _v.x, y: _v.y, z: _v.z,
        vx: dx * sp * Math.cos(el) + (vessel.velX ?? 0), vy: sp * Math.sin(el), vz: dz * sp * Math.cos(el) + (vessel.velZ ?? 0),
        age: 0, ammo: ammo.id, owner: vessel, mult: vessel.caliber ?? 1, ghost, isPlayer, spin: this.rng() * 6, startX: _v.x, startZ: _v.z, alive: true,
      });
    }
    this.stats.fired++;
    this.muzzleFlash(_v, sx, sz, ghost, vessel);
    return _v;
  }

  muzzleFlash(p, sx, sz, ghost, vessel) {
    const col = ghost ? [0.35, 1, 0.65] : [1, 0.62, 0.22];
    const ox = p.x + sx * 0.8, oz = p.z + sz * 0.8;
    this.fire.spawn(ox, p.y, oz, sx * 6, 0.5, sz * 6, 0.09, 4.5, 14, 3, ...col, 2, 0, 1);
    for (let i = 0; i < (this.lowfx ? 4 : 9); i++) {
      const sp = 10 + this.rng() * 20;
      this.fire.spawn(ox, p.y, oz, sx * sp + (this.rng() - 0.5) * 6, (this.rng() - 0.3) * 6, sz * sp + (this.rng() - 0.5) * 6, 0.25 + this.rng() * 0.3, 0.18, 0, 4, ...col, 2.5, 6, 1);
    }
    // Thick powder smoke rolling out of the port, then drifting downwind.
    const smokeCol = ghost ? [0.55, 0.8, 0.68] : [0.78, 0.76, 0.72];
    const puffs = this.lowfx ? 4 : 9;
    for (let i = 0; i < puffs; i++) {
      const sp = 3 + this.rng() * 11;
      this.smoke.spawn(ox + sx * i * 0.6, p.y + this.rng() * 0.6, oz + sz * i * 0.6,
        sx * sp + (vessel.velX ?? 0) * 0.5, 0.6 + this.rng() * 1.5, sz * sp + (vessel.velZ ?? 0) * 0.5,
        3.5 + this.rng() * 3, 1.8 + this.rng() * 1.2, 1.7 + this.rng() * 0.9, 0, ...smokeCol, 0.9, -0.15, 0.55);
    }
    this.ring(ox, oz, 6, 0.35, 0.35);
    this.flashLight(ox, p.y, oz, ghost ? '#5dffb0' : '#ffb35a', 30, 0.12);
  }

  flashLight(x, y, z, color, intensity, life) {
    const L = this.lights[this.lightI++ % this.lights.length];
    L.light.position.set(x, y, z);
    L.light.color.set(color);
    L.light.intensity = intensity;
    L.t = life;
    L.life = life;
    L.peak = intensity;
  }

  addShake(amount, dirX = 0, dirZ = 0) {
    this.shake.trauma = Math.min(1, this.shake.trauma + amount);
    this.shake.dirX = dirX; this.shake.dirZ = dirZ;
  }

  freeze(ms) { this.hitStop = Math.max(this.hitStop, ms / 1000); }

  // -------------------------------------------------- Kegs

  dropKeg(k) {
    const g = new THREE.Group();
    const barrel = new THREE.Mesh(this.kegGeo, this.kegMat);
    barrel.castShadow = true;
    g.add(barrel);
    for (const y of [-0.38, 0, 0.38]) {
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.03, 4, 16), this.bandMat);
      band.rotation.x = Math.PI / 2; band.position.y = y;
      g.add(band);
    }
    g.rotation.z = Math.PI / 2;
    g.name = 'powderKeg';
    this.scene.add(g);
    this.kegs.push({ ...k, y: 0, t: 0, group: g, alive: true, armed: false });
    this.splash(k.x, k.z, 0.35);
  }

  // -------------------------------------------------- Effects

  splash(x, z, size = 1, y = null) {
    const base = y ?? 0;
    const n = Math.round((this.lowfx ? 10 : 22) * Math.min(2, size));
    for (let i = 0; i < n; i++) {
      const a = this.rng() * 6.28, r = this.rng() * 1.5 * size;
      const up = (8 + this.rng() * 14) * Math.sqrt(size);
      this.smoke.spawn(x + Math.cos(a) * r, base, z + Math.sin(a) * r, Math.cos(a) * 2.5 * size, up, Math.sin(a) * 2.5 * size,
        1.1 + this.rng() * 0.9, 1.2 * size + this.rng(), 2.2 * size, 1, 0.9, 0.95, 1.0, 0.25, 14, 0.95);
    }
    // Mist hanging after the column collapses.
    for (let i = 0; i < 4; i++) this.smoke.spawn(x, base + 1 + i * 2 * size, z, 0, 0.5, 0, 2.2, 2.5 * size, 2.5, 1, 0.85, 0.9, 0.95, 0.6, 0, 0.45);
    this.ring(x, z, 9 * size, 0.9, 0.5);
    this.stats.splashes++;
  }

  ring(x, z, size, life, alpha) {
    const r = this.rings.find((o) => o.t >= o.life) || this.rings[0];
    r.t = 0; r.life = life; r.size = size; r.alpha = alpha;
    r.mesh.position.set(x, 0.25, z);
    r.mesh.visible = true;
  }

  splinterBurst(x, y, z, n, dirX = 0, dirZ = 0, color = null) {
    const d = this.splinterData;
    for (let i = 0; i < n; i++) {
      if (d.length >= this.splinters.instanceMatrix.count) d.shift();
      d.push({
        x, y, z,
        vx: dirX * 8 + (this.rng() - 0.5) * 16, vy: 4 + this.rng() * 10, vz: dirZ * 8 + (this.rng() - 0.5) * 16,
        rx: this.rng() * 6, ry: this.rng() * 6, sx: (this.rng() - 0.5) * 20, sy: (this.rng() - 0.5) * 20, t: 0, life: 3 + this.rng() * 2, s: 0.5 + this.rng(),
      });
    }
    if (color) this.splinters.material.color.set(color);
  }

  explosion(x, y, z, scale = 1, ghost = false) {
    const col = ghost ? [0.3, 1, 0.6] : [1, 0.55, 0.18];
    this.fire.spawn(x, y, z, 0, 2, 0, 0.35, 6 * scale, 18 * scale, 3, ...col, 1, 0, 1);
    for (let i = 0; i < (this.lowfx ? 10 : 24) * scale; i++) {
      const a = this.rng() * 6.28, e = this.rng() * 1.4;
      const sp = 6 + this.rng() * 12;
      this.fire.spawn(x, y, z, Math.cos(a) * Math.cos(e) * sp, Math.sin(e) * sp + 3, Math.sin(a) * Math.cos(e) * sp, 0.5 + this.rng() * 0.5, 2.2 * scale, 3, 2, ...col, 2, -2, 1);
    }
    for (let i = 0; i < 10 * scale; i++) {
      this.smoke.spawn(x + (this.rng() - 0.5) * 3, y + this.rng() * 2, z + (this.rng() - 0.5) * 3, (this.rng() - 0.5) * 6, 2 + this.rng() * 4, (this.rng() - 0.5) * 6,
        4 + this.rng() * 3, 3 * scale, 3, 0, 0.22, 0.2, 0.19, 0.6, -0.3, 0.9);
    }
    this.flashLight(x, y + 2, z, ghost ? '#5dffb0' : '#ff9a40', 90 * scale, 0.35);
  }

  /** Bow slamming into a trough: spray thrown off both bows. */
  bowSpray(v, strength) {
    const h = v.heading;
    const bx = v.x + Math.sin(h) * v.length * 0.45, bz = v.z + Math.cos(h) * v.length * 0.45;
    const n = Math.round((this.lowfx ? 10 : 26) * strength);
    for (let i = 0; i < n; i++) {
      const side = i % 2 ? 1 : -1;
      const sx = Math.cos(h) * side, sz = -Math.sin(h) * side;
      const sp = 4 + this.rng() * 8;
      this.smoke.spawn(bx + sx * 2, v.y + 0.5, bz + sz * 2,
        sx * sp + Math.sin(h) * 4, 5 + this.rng() * 8 * strength, sz * sp + Math.cos(h) * 4,
        1 + this.rng() * 0.6, 1 + this.rng(), 2, 1, 0.92, 0.96, 1, 0.3, 12, 0.85);
    }
  }

  /** Flames licking a burning deck (called each frame per fire). */
  deckFire(x, y, z) {
    if (this.rng() < 0.7) this.fire.spawn(x + (this.rng() - 0.5), y, z + (this.rng() - 0.5), (this.rng() - 0.5), 3 + this.rng() * 2, (this.rng() - 0.5), 0.5 + this.rng() * 0.4, 1.4, -1.2, 2, 1, 0.45, 0.12, 1, -2, 1);
    if (this.rng() < 0.25) this.smoke.spawn(x, y + 2, z, 0, 2.5, 0, 4, 1.6, 2.6, 0, 0.16, 0.14, 0.13, 0.5, -0.2, 0.7);
  }

  // -------------------------------------------------- Aiming ribbon

  /**
   * Draw the predicted arc for one side of the player's ship, landing on the
   * live waves. elevation is before roll (roll is added like a real gun).
   */
  updateAim(player, side, elevation, ammoId, seaLevel, ready, visible) {
    this.ribbon.visible = this.zone.visible = visible && player.alive;
    if (!this.ribbon.visible) return null;
    const ammo = AMMO[ammoId];
    const sign = side === 'port' ? 1 : -1;
    const guns = player.gunsOn(side);
    const mid = guns[Math.floor(guns.length / 2)];
    const eff = elevation + player.roll * sign * 0.9;
    const h = player.heading;
    const sx = Math.cos(h) * sign, sz = -Math.sin(h) * sign;
    const arc = (g, out) => {
      player.muzzleWorld(g, _v2);
      return predictArc(_v2.x, _v2.y, _v2.z,
        sx * ammo.speed * Math.cos(eff) + (player.velX ?? 0), ammo.speed * Math.sin(eff), sz * ammo.speed * Math.cos(eff) + (player.velZ ?? 0),
        seaLevel, this.ribbonN, 0.08, out);
    };
    const pts = arc(mid, this.ribbonPts);
    const pos = this.ribbon.geometry.attributes.position.array;
    const au = this.ribbon.geometry.attributes.aU.array;
    const n = pts.length;
    // Ribbon lies flat-ish: widen across the ship's length axis.
    const wx = Math.sin(h) * 0.35, wz = Math.cos(h) * 0.35;
    for (let i = 0; i < this.ribbonN; i++) {
      const p = pts[Math.min(i, n - 1)];
      pos[i * 6] = p.x - wx; pos[i * 6 + 1] = p.y; pos[i * 6 + 2] = p.z - wz;
      pos[i * 6 + 3] = p.x + wx; pos[i * 6 + 4] = p.y; pos[i * 6 + 5] = p.z + wz;
      au[i * 2] = au[i * 2 + 1] = Math.min(1, i / Math.max(1, n - 1));
    }
    this.ribbon.geometry.attributes.position.needsUpdate = true;
    this.ribbon.geometry.attributes.aU.needsUpdate = true;
    this.ribbonUniforms.uLen.value = n;
    this.ribbonUniforms.uAlpha.value = ready ? 0.5 : 0.2;
    this.ribbonUniforms.uColor.value.set(ready ? '#f2a33a' : '#9fb0bb');
    // Landing strip from the bow gun's splash to the stern gun's.
    const land = pts[n - 1];
    const bowArc = arc(guns[guns.length - 1], []);
    const sternArc = arc(guns[0], []);
    const a = bowArc[bowArc.length - 1], b = sternArc[sternArc.length - 1];
    const zp = this.zone.geometry.attributes.position.array;
    const ox = sx * 2.5, oz = sz * 2.5;
    zp.set([a.x - ox, a.y + 0.3, a.z - oz, a.x + ox, a.y + 0.3, a.z + oz, b.x - ox, b.y + 0.3, b.z - oz, b.x + ox, b.y + 0.3, b.z + oz]);
    this.zone.geometry.attributes.position.needsUpdate = true;
    this.zone.material.opacity = ready ? 0.22 : 0.08;
    this.zone.material.color.set(ready ? '#f2a33a' : '#9fb0bb');
    return { x: land.x, z: land.z, range: Math.hypot(land.x - player.x, land.z - player.z) };
  }

  // -------------------------------------------------- Simulation

  /**
   * ctx: { ships, player, kraken, waves, wt, vortex, windX, windZ, t,
   *        onShipHit(ship, res, ball, zone), onKrakenHit(tentacle, weak, died),
   *        onKeg(x, z), onSplash(x, z, near) }
   */
  update(dt, ctx) {
    const { waves, wt, vortex } = ctx;
    const sea = (x, z) => heightAt(waves, x, z, wt, vortex);
    // Projectiles.
    for (let i = this.balls.length - 1; i >= 0; i--) {
      const b = this.balls[i];
      stepBall(b, dt);
      if (b.ammo === 'chain') b.spin += dt * 25;
      if (b.ghost && this.rng() < 0.6) this.fire.spawn(b.x, b.y, b.z, 0, 0, 0, 0.35, 0.8, -1, 2, 0.3, 1, 0.6, 1, 0, 0.8);
      let done = false;
      // Ships.
      for (const s of ctx.ships) {
        if (s === b.owner || !s.alive || s.removed) continue;
        if (s.phase > 0.5) continue;
        const dx = b.x - s.x, dz = b.z - s.z;
        if (dx * dx + dz * dz > (s.length * 0.7 + 6) ** 2) continue;
        s.toLocal(b.x, b.y, b.z, _l);
        const zone = s.hitZone(_l);
        if (!zone) continue;
        const ammo = AMMO[b.ammo];
        const dist = Math.hypot(b.x - b.startX, b.z - b.startZ);
        let res;
        if (zone === 'sail') {
          res = resolveHit(s, { ...ammo, hull: ammo.hull * 0.15, sails: ammo.sails * 1.8 }, dist, b.mult, this.rng);
          s.ripSailAt(_l, b.ammo === 'chain' ? 2.6 : 1.1);
          this.splinterBurst(b.x, b.y, b.z, 3, 0, 0);
        } else {
          res = resolveHit(s, ammo, dist, b.mult, this.rng);
          const nx = b.vx / AMMO[b.ammo].speed, nz = b.vz / AMMO[b.ammo].speed;
          this.splinterBurst(b.x, b.y, b.z, b.ammo === 'grape' ? 2 : 9, nx, nz);
          this.smoke.spawn(b.x, b.y, b.z, 0, 1, 0, 2.5, 1.5, 2, 0, 0.5, 0.46, 0.42, 0.6, -0.1, 0.7);
          if (res.fire) s.igniteAt(_l);
          if (s.listing > 0 && s.listSide === 1 && _l.x < 0) s.listSide = -1;
          if (res.crit) {
            // A shot through the magazine: freeze the frame, then the blast.
            this.freeze(65);
            this.explosion(b.x, b.y + 1, b.z, 1.6, b.ghost);
            this.stats.crits++;
          }
        }
        this.stats.hits++;
        ctx.onShipHit?.(s, res, b, zone);
        done = true;
        break;
      }
      // Kraken.
      if (!done && ctx.kraken?.active) {
        const hit = ctx.kraken.hitTest(b.x, b.y, b.z);
        if (hit) {
          const died = ctx.kraken.damage(hit.tentacle, b.ammo === 'grape' ? 0.25 : 1 * b.mult, hit.weak);
          this.splash(b.x, b.z, 0.5, b.y - 1);
          if (hit.weak) this.explosion(b.x, b.y, b.z, 0.6, false);
          ctx.onKrakenHit?.(hit.tentacle, hit.weak, died, b);
          done = true;
        }
      }
      // Kegs can be shot.
      if (!done) {
        for (const k of this.kegs) {
          if (k.alive && Math.hypot(k.x - b.x, k.y - b.y, k.z - b.z) < 1.6) { k.detonate = true; done = true; break; }
        }
      }
      // Water.
      if (!done) {
        const h = sea(b.x, b.z);
        if (b.y < h) {
          const size = b.ammo === 'grape' ? 0.25 : b.ammo === 'chain' ? 0.7 : 0.85;
          if (b.ammo !== 'grape' || this.rng() < 0.4) this.splash(b.x, b.z, size, h);
          ctx.onSplash?.(b.x, b.z, b);
          done = true;
        } else if (b.age > 8) done = true;
      }
      if (done) { b.done = true; this.balls.splice(i, 1); }
    }

    // Kegs: bob on the swell, arm after a moment, blow when a hull comes near.
    for (let i = this.kegs.length - 1; i >= 0; i--) {
      const k = this.kegs[i];
      k.t += dt;
      k.x += k.vx * dt; k.z += k.vz * dt;
      k.vx *= 1 - dt * 0.5; k.vz *= 1 - dt * 0.5;
      k.y = sea(k.x, k.z) + 0.1;
      k.group.position.set(k.x, k.y, k.z);
      k.group.rotation.y = Math.sin(k.t) * 0.3;
      if (this.rng() < 0.5) this.fire.spawn(k.x, k.y + 0.6, k.z, 0, 1.5, 0, 0.25, 0.25, 0, 4, 1, 0.7, 0.3, 1, 0, 1);
      k.armed = k.t > 1.2;
      if (k.armed && !k.detonate) {
        for (const s of ctx.ships) {
          if (s === ctx.player || !s.alive) continue;
          if (Math.hypot(s.x - k.x, s.z - k.z) < KEG.armRange + s.length * 0.4) { k.detonate = true; break; }
        }
      }
      if (k.t > KEG.fuse) k.detonate = true;
      if (k.detonate) {
        this.kegBlast(k, ctx);
        this.scene.remove(k.group);
        k.group.traverse((o) => { if (o.geometry && o.geometry !== this.kegGeo) o.geometry.dispose(); });
        this.kegs.splice(i, 1);
      }
    }

    // Splinters.
    const sd = this.splinterData;
    for (let i = sd.length - 1; i >= 0; i--) {
      const p = sd[i];
      p.t += dt;
      const floor = sea(p.x, p.z);
      if (p.y > floor) { p.vy -= 9.81 * dt; p.rx += p.sx * dt; p.ry += p.sy * dt; }
      else { p.vy = 0; p.vx *= 0.9; p.vz *= 0.9; p.y = floor; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.t > p.life) sd.splice(i, 1);
    }
    const e = new THREE.Euler();
    for (let i = 0; i < sd.length; i++) {
      const p = sd[i];
      e.set(p.rx, p.ry, 0);
      _q.setFromEuler(e);
      _s.setScalar(p.s * Math.min(1, (p.life - p.t) * 2));
      _m4.compose(_v.set(p.x, p.y, p.z), _q, _s);
      this.splinters.setMatrixAt(i, _m4);
    }
    this.splinters.count = sd.length;
    this.splinters.instanceMatrix.needsUpdate = true;

    // Rings.
    for (const r of this.rings) {
      if (r.t >= r.life) { r.mesh.visible = false; continue; }
      r.t += dt;
      const u = r.t / r.life;
      const s = r.size * (0.25 + u);
      r.mesh.scale.set(s, 1, s);
      r.mesh.position.y = sea(r.mesh.position.x, r.mesh.position.z) + 0.25;
      r.mesh.material.uniforms.uOpacity.value = (1 - u) * (r.alpha ?? 0.5) * 0.8;
    }

    // Lights.
    for (const L of this.lights) {
      if (L.t > 0) { L.t -= dt; L.light.intensity = L.peak * Math.max(0, L.t / L.life); }
      else L.light.intensity = 0;
    }

    // Shake decays.
    this.shake.trauma = Math.max(0, this.shake.trauma - dt * 1.4);

    this.smoke.update(dt, ctx.windX, ctx.windZ, sea);
    this.fire.update(dt, ctx.windX * 0.3, ctx.windZ * 0.3, null);
    this.syncShots();
  }

  kegBlast(k, ctx) {
    this.stats.kegBlasts++;
    // Fire-and-water geyser.
    this.explosion(k.x, k.y + 1, k.z, 2.2);
    for (let i = 0; i < (this.lowfx ? 20 : 46); i++) {
      const a = this.rng() * 6.28, r = this.rng() * 2.5;
      this.smoke.spawn(k.x + Math.cos(a) * r, k.y, k.z + Math.sin(a) * r, Math.cos(a) * 4, 16 + this.rng() * 18, Math.sin(a) * 4, 1.6 + this.rng(), 2 + this.rng() * 1.5, 3, 1, 0.92, 0.95, 1, 0.2, 13, 0.95);
    }
    this.ring(k.x, k.z, 26, 1.2, 0.6);
    this.splinterBurst(k.x, k.y + 1, k.z, 16, 0, 0);
    this.addShake(0.5);
    for (const s of ctx.ships) {
      if (!s.alive) continue;
      const d = Math.hypot(s.x - k.x, s.z - k.z) - s.length * 0.3;
      const dmg = kegDamage(Math.max(0, d));
      if (dmg > 0) {
        s.hull = Math.max(0, s.hull - dmg * (1 - (s.armor ?? 0)));
        s.crew = Math.max(0, s.crew - KEG.crew * (dmg / KEG.damage));
        s.sails = Math.max(0, s.sails - KEG.sails * (dmg / KEG.damage));
        s.igniteAt({ x: 0, y: 0, z: 0 });
        ctx.onShipHit?.(s, { hull: dmg, sails: 0, crew: 0, fire: true, crit: false }, { owner: ctx.player, ammo: 'keg', isPlayer: true, x: k.x, y: k.y, z: k.z }, 'hull');
      }
    }
    if (ctx.kraken?.active) {
      for (const tn of ctx.kraken.tentacles) {
        if (!tn.alive) continue;
        const d = Math.hypot(tn.root.x - k.x, tn.root.z - k.z);
        if (d < KEG.radius * 2.2) ctx.kraken.damage(tn, 2, true);
      }
    }
    ctx.onKeg?.(k.x, k.z);
  }

  syncShots() {
    const counts = { round: 0, chain: 0, grape: 0, ghost: 0 };
    const e = new THREE.Euler();
    for (const b of this.balls) {
      const key = b.ghost ? 'ghost' : b.ammo;
      const m = this.meshes[key];
      const i = counts[key]++;
      if (i >= m.instanceMatrix.count) continue;
      if (key === 'chain') { e.set(0, b.spin, 0); _q.setFromEuler(e); } else _q.identity();
      _s.setScalar(1);
      _m4.compose(_v.set(b.x, b.y, b.z), _q, _s);
      m.setMatrixAt(i, _m4);
    }
    for (const [k, m] of Object.entries(this.meshes)) {
      m.count = Math.min(counts[k], m.instanceMatrix.count);
      m.instanceMatrix.needsUpdate = true;
    }
  }

  /** Camera offset from trauma (squared for punch), biased along the blast direction. */
  shakeOffset(t, out) {
    const k = this.shake.trauma * this.shake.trauma;
    out.set(
      (Math.sin(t * 61) + Math.sin(t * 37) * 0.5) * k * 0.9 + this.shake.dirX * k * 0.6,
      Math.sin(t * 53 + 1) * k * 0.6,
      (Math.sin(t * 47 + 2) + Math.sin(t * 29) * 0.5) * k * 0.9 + this.shake.dirZ * k * 0.6,
    );
    return out;
  }

  clear() {
    this.balls.length = 0;
    for (const k of this.kegs) this.scene.remove(k.group);
    this.kegs.length = 0;
    this.splinterData.length = 0;
    this.smoke.n = 0; this.fire.n = 0;
  }
}

/** Merge simple non-indexed/indexed geometries (position + normal) into one. */
function mergeGeos(list) {
  const pos = [], nor = [], idx = [];
  let off = 0;
  for (const g of list) {
    const p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + off);
    else for (let i = 0; i < p.count; i++) idx.push(i + off);
    off += p.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setIndex(idx);
  return out;
}

export { UP };
