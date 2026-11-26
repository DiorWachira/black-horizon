// Sky dome, sun and moon, god-rays, rolling storm clouds, stars, lightning,
// slanted rain and the supernatural emerald fog banks. The sky colour function
// (SKY_GLSL) is shared with the ocean so reflections match the dome exactly.
import * as THREE from 'three';
import { sunVector } from '../core/weather.js';

/** Uniforms shared by the sky dome, the ocean and the fog banks. */
export function makeSkyUniforms() {
  return {
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uSunColor: { value: new THREE.Color(1, 1, 1) },
    uSunPower: { value: 1 },
    uZenith: { value: new THREE.Color() },
    uHorizon: { value: new THREE.Color() },
    uFogColor: { value: new THREE.Color() },
    uFogDensity: { value: 0.001 },
    uCloud: { value: 0.2 },
    uNight: { value: 0 },
    uStars: { value: 0 },
    uCurse: { value: 0 },
    uFlash: { value: 0 },
    uFlashColor: { value: new THREE.Color(0.75, 0.8, 1) },
    uTime: { value: 0 },
    uWind: { value: new THREE.Vector2(0, 1) },
    // Physical atmosphere (the Preetham model THREE.Sky uses) and how much of it shows.
    uAtmos: { value: 0.8 },
    uTurbidity: { value: 6 },
    uRayleigh: { value: 1.5 },
    uMieCoef: { value: 0.004 },
    uMieG: { value: 0.82 },
  };
}

export const SKY_GLSL = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uSunPower;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform float uCloud;
uniform float uNight;
uniform float uStars;
uniform float uCurse;
uniform float uFlash;
uniform vec3 uFlashColor;
uniform float uTime;
uniform vec2 uWind;
uniform float uAtmos;
uniform float uTurbidity;
uniform float uRayleigh;
uniform float uMieCoef;
uniform float uMieG;

// ---- Physical sky: Preetham scattering, as in three.js examples/jsm/objects/Sky.js ----
const float SKY_PI = 3.141592653589793;
const vec3 TOTAL_RAYLEIGH = vec3(5.804542996261093E-6, 1.3562911419845635E-5, 3.0265902468824876E-5);
const vec3 MIE_CONST = vec3(1.8399918514433978E14, 2.7798023919660528E14, 4.0790479543861094E14);
float skySunIntensity(float zenithAngleCos) {
  zenithAngleCos = clamp(zenithAngleCos, -1.0, 1.0);
  return 1000.0 * max(0.0, 1.0 - exp(-((1.6110731556870734 - acos(zenithAngleCos)) / 1.5)));
}
vec3 atmosphere(vec3 direction) {
  vec3 sunDir = normalize(uSunDir);
  float sunE = skySunIntensity(sunDir.y);
  float sunfade = 1.0 - clamp(1.0 - exp(sunDir.y), 0.0, 1.0);
  float rayleighCoefficient = uRayleigh - (1.0 * (1.0 - sunfade));
  vec3 betaR = TOTAL_RAYLEIGH * rayleighCoefficient;
  vec3 betaM = 0.434 * (0.2 * uTurbidity) * 10E-18 * MIE_CONST * uMieCoef;
  float zenithAngle = acos(max(0.0, direction.y));
  float inv = 1.0 / (cos(zenithAngle) + 0.15 * pow(93.885 - ((zenithAngle * 180.0) / SKY_PI), -1.253));
  float sR = 8.4E3 * inv;
  float sM = 1.25E3 * inv;
  vec3 Fex = exp(-(betaR * sR + betaM * sM));
  float cosTheta = dot(direction, sunDir);
  float rPhase = 0.05968310365946075 * (1.0 + pow(cosTheta * 0.5 + 0.5, 2.0));
  float g2 = uMieG * uMieG;
  float mPhase = 0.07957747154594767 * ((1.0 - g2) / pow(1.0 - 2.0 * uMieG * cosTheta + g2, 1.5));
  vec3 betaRTheta = betaR * rPhase;
  vec3 betaMTheta = betaM * mPhase;
  vec3 Lin = pow(sunE * ((betaRTheta + betaMTheta) / (betaR + betaM)) * (1.0 - Fex), vec3(1.5));
  Lin *= mix(vec3(1.0), pow(sunE * ((betaRTheta + betaMTheta) / (betaR + betaM)) * Fex, vec3(0.5)), clamp(pow(1.0 - sunDir.y, 5.0), 0.0, 1.0));
  vec3 L0 = vec3(0.1) * Fex;
  vec3 texColor = (Lin + L0) * 0.04 + vec3(0.0, 0.0003, 0.00075);
  return pow(texColor, vec3(1.0 / (1.2 + (1.2 * sunfade))));
}

float skyHash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float skyNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = skyHash(i), b = skyHash(i + vec2(1.0, 0.0));
  float c = skyHash(i + vec2(0.0, 1.0)), d = skyHash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float skyFbm(vec2 p, int oct) {
  float s = 0.0, a = 0.5;
  mat2 r = mat2(0.8, -0.6, 0.6, 0.8);
  for (int i = 0; i < 6; i++) {
    if (i >= oct) break;
    s += a * skyNoise(p);
    p = r * p * 2.03 + 3.1;
    a *= 0.5;
  }
  return s;
}

const vec3 CURSE_GREEN = vec3(0.09, 0.85, 0.52);

// Colour of the sky seen along direction d. oct = cloud detail octaves.
vec3 skyColor(vec3 d, int oct, bool withRays) {
  d = normalize(d);
  float h = max(d.y, 0.0);
  vec3 col = mix(uHorizon, uZenith, pow(h, 0.5));
  // Clear weather shows the physical atmosphere; storms, night and the curse paint over it.
  if (uAtmos > 0.001) col = mix(col, atmosphere(vec3(d.x, max(d.y, 0.0), d.z)) * 1.15, uAtmos);
  if (d.y < 0.0) col = mix(col, uFogColor, min(1.0, -d.y * 5.0));
  float sd = max(dot(d, uSunDir), 0.0);
  float day = 1.0 - uNight * 0.75;
  // Mie-ish forward glow around the sun / moon.
  col += uSunColor * (pow(sd, 6.0) * 0.22 + pow(sd, 48.0) * 0.4) * day * min(1.0, uSunPower);
  // A low sun burns the horizon on its own side of the sky.
  float low = 1.0 - smoothstep(0.0, 0.4, uSunDir.y);
  col += uSunColor * low * pow(1.0 - h, 5.0) * pow(sd * 0.5 + 0.5, 3.0) * 0.55 * day;

  // Stars, twinkling, only where there is no cloud.
  float cover = 0.0;
  vec3 cloudCol = vec3(0.0);
  if (d.y > 0.0) {
    vec2 uv = d.xz / (d.y + 0.09) * 1.25 + uWind * uTime * 0.01;
    float n = skyFbm(uv, oct);
    float n2 = skyFbm(uv * 2.1 + 7.3, max(1, oct - 2));
    float thresh = mix(0.78, 0.28, uCloud);
    cover = smoothstep(thresh, thresh + 0.22, n * 0.85 + n2 * 0.25) * smoothstep(0.0, 0.06, d.y);
    float dens = smoothstep(thresh, thresh + 0.5, n);
    // Storm clouds are dark and heavy; fair-weather clouds catch the light.
    vec3 base = mix(mix(uHorizon, vec3(1.0), 0.45), uZenith * 0.6 + uHorizon * 0.15, uCloud * 0.85);
    base *= mix(1.0, 0.35, dens * uCloud);
    vec3 lit = uSunColor * (0.25 + 0.75 * pow(sd, 3.0)) * day * min(1.2, uSunPower * 0.6);
    cloudCol = base + lit * (1.0 - dens) * 0.5;
    // Silver lining where the sun sits behind thin cloud edges.
    cloudCol += uSunColor * pow(sd, 18.0) * (1.0 - dens) * 1.6 * day;
    cloudCol += uFlashColor * uFlash * (0.6 + dens) * 1.4;
    cloudCol = mix(cloudCol, CURSE_GREEN * 0.25, uCurse * 0.35);
  }
  if (uStars > 0.0 && d.y > 0.0) {
    vec2 sp = d.xz / (d.y + 0.35) * 220.0;
    vec2 cell = floor(sp);
    float r = skyHash(cell);
    float star = step(0.986, r) * smoothstep(0.42, 0.0, length(fract(sp) - 0.5));
    star *= 0.55 + 0.45 * sin(uTime * 2.7 + r * 61.0);
    col += vec3(0.82, 0.88, 1.0) * star * uStars * smoothstep(0.0, 0.25, h) * 1.6;
  }
  // Sun or moon disc.
  float disc = smoothstep(0.99986, 0.99993, sd);
  vec3 moon = vec3(0.86, 0.9, 1.0) * (3.2 + 1.2 * skyNoise(d.xy * 1400.0));
  vec3 discCol = mix(uSunColor * 24.0 * uSunPower, moon, step(0.5, uNight));
  col = mix(col, cloudCol, cover);
  col += discCol * disc * (1.0 - cover * 0.95);

  // God-rays: streaks fanning from the sun through gaps in partial cloud.
  if (withRays) {
    vec3 ax = normalize(cross(uSunDir, vec3(0.0, 1.0, 0.0)) + vec3(1e-4));
    vec3 ay = cross(ax, uSunDir);
    float ang = atan(dot(d, ay), dot(d, ax));
    float streak = skyNoise(vec2(ang * 9.0, uTime * 0.04)) * skyNoise(vec2(ang * 23.0 + 4.0, uTime * 0.03));
    float partial = clamp(uCloud * (1.0 - uCloud) * 4.0, 0.0, 1.0);
    col += uSunColor * pow(sd, 5.0) * streak * partial * (1.0 - cover) * 0.9 * day;
  }
  // The curse: an emerald band breathing along the horizon.
  float band = pow(1.0 - h, 5.0) * (0.75 + 0.25 * sin(uTime * 0.6 + d.x * 4.0));
  col = mix(col, CURSE_GREEN * 0.45, uCurse * band * 0.75);
  // Lightning washes the whole dome.
  col += uFlashColor * uFlash * 0.35;
  // The horizon band takes the fog colour, so far islands and the sea's edge
  // dissolve into the sky instead of hanging in front of it.
  float haze = (1.0 - smoothstep(-0.01, 0.07, d.y)) * clamp(uFogDensity * 500.0, 0.2, 0.9);
  col = mix(col, uFogColor, haze);
  return col;
}
`;

/** The sky dome that follows the camera. */
export function createSkyDome(uniforms) {
  const geo = new THREE.SphereGeometry(9000, 48, 24);
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      ${SKY_GLSL}
      varying vec3 vDir;
      void main() {
        vec3 c = skyColor(vDir, 5, true);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: true,
    fog: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  mesh.name = 'skyDome';
  return mesh;
}

const _lin = new THREE.Color();
function setLinear(target, rgb) {
  _lin.setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace);
  target.copy(_lin);
}

/** Copy a blended weather state into the shared uniforms. */
export function applyWeather(uniforms, w) {
  const s = sunVector(Math.max(w.sunElev, 1.5), w.sunAz);
  uniforms.uSunDir.value.set(s.x, s.y, s.z);
  setLinear(uniforms.uSunColor.value, w.sunColor);
  uniforms.uSunPower.value = w.sunPower;
  setLinear(uniforms.uZenith.value, w.zenith);
  setLinear(uniforms.uHorizon.value, w.horizon);
  setLinear(uniforms.uFogColor.value, w.fog);
  uniforms.uFogDensity.value = w.fogDensity;
  uniforms.uCloud.value = w.cloud;
  uniforms.uNight.value = w.night;
  uniforms.uStars.value = w.stars;
  uniforms.uCurse.value = w.curse;
  uniforms.uAtmos.value = w.atmos ?? 0;
  uniforms.uTurbidity.value = w.turbidity ?? 6;
  uniforms.uRayleigh.value = w.rayleigh ?? 1.5;
}

/** Slanted rain streaks, animated entirely on the GPU around the camera. */
export function createRain(count = 4000) {
  const box = new THREE.Vector3(90, 60, 90);
  const pos = new Float32Array(count * 2 * 3);
  const seed = new Float32Array(count * 2 * 3);
  const end = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const sx = Math.random(), sy = Math.random(), sz = Math.random();
    for (let e = 0; e < 2; e++) {
      const k = i * 2 + e;
      seed[k * 3] = sx; seed[k * 3 + 1] = sy; seed[k * 3 + 2] = sz;
      end[k] = e;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3));
  geo.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
  const uniforms = {
    uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uBox: { value: box },
    uWind: { value: new THREE.Vector2(0, 0) }, uRain: { value: 0 }, uTint: { value: new THREE.Color(0.7, 0.76, 0.82) },
    uFlash: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      attribute vec3 aSeed; attribute float aEnd;
      uniform float uTime; uniform vec3 uCam; uniform vec3 uBox; uniform vec2 uWind;
      varying float vA;
      void main() {
        float fall = 26.0;
        vec3 p = aSeed;
        p.y = fract(p.y - uTime * fall / uBox.y);
        p.x = fract(p.x + uTime * uWind.x / uBox.x * 0.6);
        p.z = fract(p.z + uTime * uWind.y / uBox.z * 0.6);
        vec3 w = uCam + (p - 0.5) * uBox;
        // Streak from the drop back along its velocity (slanted by the wind).
        vec3 vel = normalize(vec3(uWind.x * 0.6, -fall, uWind.y * 0.6));
        w -= vel * aEnd * 1.6;
        vA = (1.0 - aEnd * 0.7) * smoothstep(0.0, 0.15, p.y) * smoothstep(1.0, 0.8, p.y);
        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uRain; uniform vec3 uTint; uniform float uFlash;
      varying float vA;
      void main() {
        gl_FragColor = vec4(uTint * (1.0 + uFlash * 2.0), vA * uRain * 0.26);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    fog: false,
  });
  const lines = new THREE.LineSegments(geo, mat);
  lines.frustumCulled = false;
  lines.name = 'rain';
  lines.renderOrder = 5;
  return {
    object: lines,
    update(t, cam, windX, windZ, intensity, flash) {
      uniforms.uTime.value = t;
      uniforms.uCam.value.copy(cam);
      uniforms.uWind.value.set(windX, windZ);
      uniforms.uRain.value = intensity;
      uniforms.uFlash.value = flash;
      lines.visible = intensity > 0.02;
    },
  };
}

/** Forked lightning: a bolt mesh, a scene flash value and a strike scheduler. */
export function createLightning(rng = Math.random) {
  const maxSeg = 160;
  const pos = new Float32Array(maxSeg * 2 * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.LineBasicMaterial({ color: new THREE.Color(3, 3.2, 4), transparent: true, opacity: 1, fog: false, depthWrite: false });
  const bolt = new THREE.LineSegments(geo, mat);
  bolt.frustumCulled = false;
  bolt.visible = false;
  bolt.name = 'lightningBolt';
  let n = 0;
  const seg = (ax, ay, az, bx, by, bz) => {
    if (n >= maxSeg) return;
    pos.set([ax, ay, az, bx, by, bz], n * 6);
    n++;
  };
  function branch(x, y, z, len, dirx, dirz, depth) {
    let cx = x, cy = y, cz = z;
    const steps = 10 + Math.floor(rng() * 6);
    const dy = len / steps;
    for (let i = 0; i < steps && cy > 0; i++) {
      const nx = cx + (rng() - 0.5) * 22 + dirx * 6;
      const nz = cz + (rng() - 0.5) * 22 + dirz * 6;
      const ny = Math.max(0, cy - dy * (0.7 + rng() * 0.6));
      seg(cx, cy, cz, nx, ny, nz);
      if (depth < 2 && rng() < 0.22) branch(nx, ny, nz, cy * 0.5, (rng() - 0.5) * 2, (rng() - 0.5) * 2, depth + 1);
      cx = nx; cy = ny; cz = nz;
    }
  }
  const state = { flash: 0, boltLife: 0, next: 4, color: new THREE.Color(0.75, 0.8, 1) };
  return {
    object: bolt,
    state,
    /** Strike at a point; returns the strike position for the thunder delay. */
    strike(x, z, cursed = false) {
      n = 0;
      branch(x, 420, z, 420, 0, 0, 0);
      geo.setDrawRange(0, n * 2);
      geo.attributes.position.needsUpdate = true;
      geo.computeBoundingSphere();
      state.color.setRGB(cursed ? 0.35 : 0.75, cursed ? 1.0 : 0.8, cursed ? 0.62 : 1.0);
      mat.color.copy(state.color).multiplyScalar(4);
      bolt.visible = true;
      state.flash = 1;
      state.boltLife = 0.22;
      return { x, z };
    },
    update(dt) {
      state.flash = Math.max(0, state.flash - dt * 3.2);
      // Real strikes flicker: a second return stroke a beat later.
      if (state.boltLife > 0) {
        state.boltLife -= dt;
        mat.opacity = state.boltLife > 0.12 ? 1 : (Math.sin(state.boltLife * 90) > 0 ? 0.9 : 0.2);
        if (state.boltLife <= 0) bolt.visible = false;
      }
    },
  };
}

/** A rolling bank of supernatural fog: a noisy, scrolling cylinder wall. */
export function createFogBank({ radius = 120, height = 46, color = new THREE.Color(0.1, 0.75, 0.45), opacity = 0.6 } = {}) {
  const geo = new THREE.CylinderGeometry(radius, radius * 1.08, height, 96, 6, true);
  geo.translate(0, height / 2 - 6, 0);
  const uniforms = {
    uTime: { value: 0 }, uColor: { value: color.clone() }, uOpacity: { value: opacity }, uHeight: { value: height },
    uFogColor: { value: new THREE.Color() },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vP; varying vec3 vW;
      void main() { vP = position; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform vec3 uColor; uniform float uOpacity; uniform float uHeight;
      varying vec3 vP; varying vec3 vW;
      float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
      float n(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.0-2.0*f);
        return mix(mix(h(i),h(i+vec2(1,0)),u.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),u.x), u.y); }
      void main() {
        float a = atan(vP.z, vP.x);
        vec2 uv = vec2(a * 9.0, vP.y * 0.09);
        float f = n(uv + vec2(uTime * 0.12, -uTime * 0.05)) * 0.6 + n(uv * 2.3 - vec2(uTime * 0.2, 0.0)) * 0.4;
        float v = clamp(vP.y / uHeight, 0.0, 1.0);
        float alpha = smoothstep(0.2, 0.75, f) * (1.0 - v) * smoothstep(0.0, 0.12, v + 0.06) * uOpacity;
        vec3 c = uColor * (0.55 + 0.6 * f);
        gl_FragColor = vec4(c, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'fogBank';
  mesh.renderOrder = 4;
  return {
    object: mesh,
    uniforms,
    update(t) { uniforms.uTime.value = t; },
    setRadius(r) { const s = r / radius; mesh.scale.set(s, 1, s); },
  };
}
