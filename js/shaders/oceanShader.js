// The sea. Vertex: six Gerstner swells (packed by js/core/waves.js, so the
// CPU buoyancy samples the very surface drawn here), the maelstrom funnel, and
// a Jacobian for crest foam. Fragment: four octaves of analytic-derivative
// fBm ripples, Schlick Fresnel against the shared sky function, Beer-Lambert
// absorption from abyssal navy to turquoise reef shallows, backlit crest
// translucency, sun/moon glints, V-shaped Kelvin wakes and bioluminescence.
import * as THREE from 'three';
import { SKY_GLSL } from './atmosphereShader.js';
import { WAVE_COUNT } from '../core/waves.js';

export const MAX_ISLANDS = 16;
export const MAX_WAKES = 10;

const VERT = /* glsl */ `
#define WAVES ${WAVE_COUNT}
uniform vec4 uWaveA[WAVES]; // dirX, dirZ, k, A
uniform vec4 uWaveB[WAVES]; // Q, omega, psi, -
uniform float uTimeW;
uniform vec4 uVortex;       // x, z, radius, depth
uniform float uVortexStr;
uniform float uFadeNear;
uniform float uFadeFar;

varying vec3 vWorld;
varying vec3 vNormal;
varying float vJac;
varying float vHeight;
varying float vFade;

float vortexH(vec2 p) {
  if (uVortexStr <= 0.0) return 0.0;
  vec2 d = p - uVortex.xy;
  float r = length(d);
  float u = r / uVortex.z;
  float funnel = -uVortex.w * exp(-u * u * 3.0);
  float spiral = 0.9 * uVortexStr * sin(r * 0.11 - uTimeW * 1.6 + atan(d.y, d.x) * 3.0) * exp(-u * u * 1.2);
  return funnel + spiral;
}

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vec2 x0 = wp.xz;
  float dist = length(x0 - cameraPosition.xz);
  float fade = 1.0 - smoothstep(uFadeNear, uFadeFar, dist);
  vec3 P = vec3(x0.x, 0.0, x0.y);
  vec3 B = vec3(1.0, 0.0, 0.0);
  vec3 T = vec3(0.0, 0.0, 1.0);
  float jxx = 1.0, jzz = 1.0, jxz = 0.0;
  for (int i = 0; i < WAVES; i++) {
    vec2 D = uWaveA[i].xy;
    float k = uWaveA[i].z;
    float A = uWaveA[i].w * fade;
    float Q = uWaveB[i].x;
    float ph = k * dot(D, x0) - uWaveB[i].y * uTimeW + uWaveB[i].z;
    float c = cos(ph), s = sin(ph);
    P.x += Q * A * D.x * c;
    P.z += Q * A * D.y * c;
    P.y += A * s;
    float WA = k * A;
    B += vec3(-Q * D.x * D.x * WA * s, D.x * WA * c, -Q * D.x * D.y * WA * s);
    T += vec3(-Q * D.x * D.y * WA * s, D.y * WA * c, -Q * D.y * D.y * WA * s);
    jxx -= Q * WA * D.x * D.x * s;
    jzz -= Q * WA * D.y * D.y * s;
    jxz -= Q * WA * D.x * D.y * s;
  }
  vec3 N = normalize(cross(T, B));
  if (uVortexStr > 0.0) {
    float e = 1.5;
    float h0 = vortexH(P.xz);
    float hx = vortexH(P.xz + vec2(e, 0.0));
    float hz = vortexH(P.xz + vec2(0.0, e));
    P.y += h0;
    N = normalize(N + vec3(-(hx - h0) / e, 0.0, -(hz - h0) / e));
  }
  vWorld = P;
  vNormal = N;
  vJac = jxx * jzz - jxz * jxz;
  vHeight = P.y;
  vFade = fade;
  gl_Position = projectionMatrix * viewMatrix * vec4(P, 1.0);
}
`;

const FRAG = /* glsl */ `
${SKY_GLSL}
#define MAX_ISLANDS ${MAX_ISLANDS}
#define MAX_WAKES ${MAX_WAKES}
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform vec4 uIslands[MAX_ISLANDS]; // x, z, radius, reef width
uniform int uIslandCount;
uniform vec4 uWakes[MAX_WAKES];     // x, z, heading, speed
uniform vec4 uWakes2[MAX_WAKES];    // length, beam, bioluminescent?, -
uniform int uWakeCount;
uniform float uBio;
uniform float uStorm;
uniform float uDetail;
uniform float uWaveAmp;
uniform vec4 uKegGlow[4];           // x, z, radius, intensity: lantern-light pools on the water

varying vec3 vWorld;
varying vec3 vNormal;
varying float vJac;
varying float vHeight;
varying float vFade;

vec2 oHash(vec2 p) {
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return -1.0 + 2.0 * fract(sin(p) * 43758.5453123);
}
// Gradient noise with analytic derivatives (value, d/dx, d/dy).
vec3 noised(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  vec2 ga = oHash(i), gb = oHash(i + vec2(1.0, 0.0));
  vec2 gc = oHash(i + vec2(0.0, 1.0)), gd = oHash(i + vec2(1.0, 1.0));
  float va = dot(ga, f), vb = dot(gb, f - vec2(1.0, 0.0));
  float vc = dot(gc, f - vec2(0.0, 1.0)), vd = dot(gd, f - vec2(1.0, 1.0));
  return vec3(va + u.x * (vb - va) + u.y * (vc - va) + u.x * u.y * (va - vb - vc + vd),
    ga + u.x * (gb - ga) + u.y * (gc - ga) + u.x * u.y * (ga - gb - gc + gd) +
    du * (u.yx * (va - vb - vc + vd) + vec2(vb, vc) - va));
}

// Four octaves of scrolling ripple slope, carried along the wind.
vec2 rippleSlope(vec2 p, float t) {
  vec2 g = vec2(0.0);
  float a = 0.5, f = 0.11;
  vec2 w = normalize(uWind + vec2(1e-4));
  mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    vec3 n = noised(p * f + w * t * (0.6 + float(i) * 0.35));
    g += n.yz * a * f;
    p = rot * p;
    w = rot * w;
    a *= 0.55;
    f *= 2.15;
  }
  return g;
}

float foamNoise(vec2 p) {
  return noised(p * 0.9).x * 0.5 + noised(p * 2.7).x * 0.3 + 0.5;
}

void main() {
  vec3 V = normalize(cameraPosition - vWorld);
  float dist = length(cameraPosition - vWorld);
  // Detail ripples fade out with distance so the horizon doesn't sparkle.
  float detailFade = (1.0 - smoothstep(60.0, 900.0, dist)) * uDetail;
  vec2 slope = rippleSlope(vWorld.xz, uTime) * (0.32 + uStorm * 0.55) * detailFade;
  // Far out the swell normals would alias on the coarse rings into streaks: ease them flat.
  vec3 geoN = normalize(mix(vNormal, vec3(0.0, 1.0, 0.0), smoothstep(220.0, 950.0, dist) * 0.8));
  vec3 n = normalize(geoN + vec3(-slope.x, 0.0, -slope.y));

  // Reef shallows near islands: depth estimate for Beer-Lambert absorption.
  float shallow = 0.0;
  for (int i = 0; i < MAX_ISLANDS; i++) {
    if (i >= uIslandCount) break;
    vec4 isl = uIslands[i];
    float d = length(vWorld.xz - isl.xy) - isl.z;
    shallow = max(shallow, 1.0 - smoothstep(-isl.w * 0.2, isl.w, d));
  }
  float depth = mix(90.0, 1.2, shallow);
  vec3 absorb = exp(-depth * vec3(0.32, 0.075, 0.05));
  vec3 body = mix(uDeep, uShallow, clamp(absorb.g * 1.6, 0.0, 1.0));

  float NdV = max(dot(n, V), 0.0);
  // Schlick Fresnel (water F0 ≈ 0.02), with a little extra sheen from sub-pixel ripples.
  float F = 0.035 + 0.965 * pow(1.0 - NdV, 5.0);
  vec3 R = reflect(-V, n);
  // Rough distant water reflects sky from well above the haze band (a crisp, bluer horizon).
  float far = smoothstep(120.0, 1500.0, dist);
  R.y = max(abs(R.y), 0.03 + 0.2 * far);
  R = normalize(R);
  // The sea's horizon is a touch darker than the sky it mirrors, so the line reads.
  vec3 refl = skyColor(R, 3, false) * mix(1.0, 0.82, far);

  vec3 L = normalize(uSunDir);
  // Upwelling light: the water body is lit by the whole sky as well as the sun.
  float diffuse = max(dot(n, L), 0.0) * 0.3 + 0.7;
  vec3 skyFill = mix(uZenith, uHorizon, 0.35);
  vec3 col = body * diffuse * (0.3 + 0.55 * min(1.0, uSunPower)) + body * skyFill * 0.35;
  col *= mix(1.0, 0.45, uNight);

  // Backlit crest translucency: light leaking through thin wave tops.
  float crest = clamp(vHeight / max(0.5, uWaveAmp * 1.6), 0.0, 1.0);
  float back = pow(max(dot(V, -L + n * 0.4), 0.0), 4.0);
  vec3 sssCol = mix(vec3(0.05, 0.6, 0.45), vec3(0.1, 0.85, 0.55), uCurse);
  col += sssCol * uSunColor * back * crest * 0.6 * (1.0 - uNight * 0.7) * min(1.0, uSunPower);

  col = mix(col, refl, F);

  // Sun glint (sharp) and the long moon path (broad, at night).
  vec3 H = normalize(L + V);
  float NdH = max(dot(n, H), 0.0);
  // Sun glitter: a finer ripple layer used only for the highlight, so sunlight
  // breaks into thousands of sparkles without roughening the whole surface.
  vec2 fine = rippleSlope(vWorld.xz * 3.7 + 11.0, uTime * 1.6) * 0.5 * detailFade;
  vec3 ng = normalize(n + vec3(-fine.x, 0.0, -fine.y));
  float NdHg = max(dot(ng, H), 0.0);
  float glint = pow(NdHg, mix(900.0, 160.0, uNight)) * mix(14.0, 3.0, uNight) + pow(NdH, 180.0) * 0.6 * (1.0 - uNight);
  float path = pow(NdH, 40.0) * 0.25 * uNight;
  col += uSunColor * (glint + path) * uSunPower * (1.0 - uCloud * 0.6);

  // Jacobian whitecaps: where the surface compresses, it breaks into foam.
  float fn = foamNoise(vWorld.xz * 0.35 + uTime * 0.1);
  float jFoam = smoothstep(0.62 - uStorm * 0.25, 0.05, vJac) * (0.25 + uStorm * 0.9);
  jFoam *= smoothstep(0.35, 0.75, fn + jFoam * 0.3);
  float reefFoam = smoothstep(0.7, 0.95, shallow) * (1.0 - smoothstep(0.95, 1.0, shallow)) * smoothstep(0.45, 0.8, fn);

  // Kelvin wakes: two arms at 19.47° (tan = 0.3536) plus a churned centre.
  float wake = 0.0;
  float bioWake = 0.0;
  for (int i = 0; i < MAX_WAKES; i++) {
    if (i >= uWakeCount) break;
    vec4 w = uWakes[i];
    vec4 w2 = uWakes2[i];
    vec2 rel = vWorld.xz - w.xy;
    vec2 fwd = vec2(sin(w.z), cos(w.z));
    vec2 right = vec2(-fwd.y, fwd.x);
    float along = dot(rel, fwd);
    float lat = dot(rel, right);
    float spd = clamp(w.w / 12.0, 0.0, 1.4);
    float behind = -along - w2.x * 0.35;
    if (behind > -w2.x && behind < 260.0) {
      float len = 60.0 + 150.0 * spd;
      float life = (1.0 - smoothstep(0.0, len, behind));
      float arm = abs(lat) - max(behind, 0.0) * 0.3536 - w2.y * 0.5;
      float armW = 1.0 + max(behind, 0.0) * 0.045;
      float arms = exp(-arm * arm / (armW * armW)) * step(0.0, behind);
      // Transverse ripples inside the wedge.
      // Transverse ripples: faint curved crests inside the wedge, fading softly at its edge.
      float edge = max(behind, 0.0) * 0.3536 + w2.y * 0.5;
      float wedge = 1.0 - smoothstep(edge * 0.55, edge, abs(lat));
      float crestLine = pow(0.5 + 0.5 * sin(behind * 0.9 + lat * lat * 0.02 - uTime * 3.0), 6.0);
      float trans = wedge * crestLine * 0.12 * smoothstep(0.0, 6.0, behind) * (1.0 - smoothstep(20.0, 70.0, behind));
      float cw = w2.y * 0.6 + max(behind, 0.0) * 0.05;
      float centre = exp(-lat * lat / (cw * cw)) * (behind > 0.0 ? 1.0 : 0.0);
      // Bow wave: white water pushed off the stem.
      float bowZone = 1.0 - smoothstep(0.0, w2.x * 0.2, abs(along - w2.x * 0.38));
      float bow = bowZone * exp(-pow((abs(lat) - w2.y * 0.5) / 1.1, 2.0)) * 0.9;
      float wk = (arms * 0.75 + centre * 0.7 + trans) * life + bow;
      wk *= spd * smoothstep(0.35, 0.85, fn + 0.15 + centre * 0.2);
      wake += wk;
      bioWake += wk * w2.z;
    }
  }
  wake = clamp(wake, 0.0, 1.0);

  // Whitecaps live on the fine inner grid; out on the coarse rings they would alias into streaks.
  float foam = clamp(jFoam * (1.0 - smoothstep(180.0, 420.0, dist)) + reefFoam * 0.6 + wake, 0.0, 1.0) * vFade;
  vec3 foamCol = mix(vec3(0.92, 0.95, 0.97), vec3(0.25, 0.3, 0.36), uNight * 0.8);
  foamCol *= (0.45 + 0.55 * min(1.0, uSunPower)) ;
  col = mix(col, foamCol, foam * 0.85);

  // Bioluminescent plankton: cyan light stirred up by hulls and breaking crests.
  vec3 bioCol = vec3(0.12, 0.95, 1.0);
  float stir = clamp(bioWake * 1.4 + jFoam * 0.5, 0.0, 1.5);
  float spark = 0.6 + 0.4 * sin(uTime * 6.0 + vWorld.x * 3.1) * sin(uTime * 4.3 + vWorld.z * 2.7);
  col += bioCol * stir * spark * uBio * 0.55;

  // Lantern pools: warm light falling on the water from lanterns and kegs.
  for (int i = 0; i < 4; i++) {
    vec4 g = uKegGlow[i];
    if (g.w <= 0.0) continue;
    float d = length(vWorld.xz - g.xy);
    col += vec3(1.0, 0.62, 0.25) * g.w * exp(-d * d / (g.z * g.z)) * (0.3 + 0.7 * F + glint * 0.2);
  }

  // Lightning.
  col += uFlashColor * uFlash * (0.15 + F * 0.8);

  // Fog toward the horizon: blend to the sky colour along the view ray.
  // Same fog law as the islands and ships (FogExp2 at 1.25× density) so the
  // far sea, distant land and the horizon sky all melt into one haze.
  // The sea keeps a slightly deeper, bluer tone than the sky haze all the way
  // out, so the horizon reads as a line and distant land sits on the water.
  vec3 fogCol = uFogColor * vec3(0.74, 0.82, 0.9);
  float fd = dist * uFogDensity;
  float fogF = min(0.9, 1.0 - exp(-fd * fd));
  col = mix(col, fogCol, clamp(fogF, 0.0, 1.0));

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** Concentric square rings around the inner grid so the sea reaches the horizon. */
function buildSkirt(innerHalf, segsPerSide, rings, farHalf) {
  const verts = [];
  const idx = [];
  const ringVerts = segsPerSide * 4;
  const halfs = [];
  for (let r = 0; r <= rings; r++) halfs.push(innerHalf * Math.pow(farHalf / innerHalf, r / rings));
  for (let r = 0; r <= rings; r++) {
    const h = halfs[r];
    for (let s = 0; s < 4; s++) {
      for (let i = 0; i < segsPerSide; i++) {
        const u = -h + (2 * h * i) / segsPerSide;
        // Walk the square perimeter: bottom, right, top, left.
        if (s === 0) verts.push(u, 0, -h);
        else if (s === 1) verts.push(h, 0, u);
        else if (s === 2) verts.push(-u, 0, h);
        else verts.push(-h, 0, -u);
      }
    }
  }
  for (let r = 0; r < rings; r++) {
    for (let i = 0; i < ringVerts; i++) {
      const a = r * ringVerts + i;
      const b = r * ringVerts + ((i + 1) % ringVerts);
      const c = (r + 1) * ringVerts + i;
      const d = (r + 1) * ringVerts + ((i + 1) % ringVerts);
      // Counter-clockwise seen from above, so the rings face up and are not culled.
      idx.push(a, b, c, b, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setIndex(idx);
  return geo;
}

/**
 * Build the sea.
 * @param {object} sky shared sky uniforms
 * @param {{segments:number, size:number}} opts inner grid (240 × 240 at 2 m cells by default)
 */
export function createOcean(sky, { segments = 240, size = 480 } = {}) {
  const uniforms = {
    ...sky,
    uWaveA: { value: Array.from({ length: WAVE_COUNT }, () => new THREE.Vector4()) },
    uWaveB: { value: Array.from({ length: WAVE_COUNT }, () => new THREE.Vector4()) },
    uTimeW: { value: 0 },
    uVortex: { value: new THREE.Vector4(0, 0, 260, 0) },
    uVortexStr: { value: 0 },
    uFadeNear: { value: 170 },
    uFadeFar: { value: 560 },
    uDeep: { value: new THREE.Color() },
    uShallow: { value: new THREE.Color() },
    uIslands: { value: Array.from({ length: MAX_ISLANDS }, () => new THREE.Vector4()) },
    uIslandCount: { value: 0 },
    uWakes: { value: Array.from({ length: MAX_WAKES }, () => new THREE.Vector4()) },
    uWakes2: { value: Array.from({ length: MAX_WAKES }, () => new THREE.Vector4()) },
    uWakeCount: { value: 0 },
    uBio: { value: 0 },
    uStorm: { value: 0 },
    uDetail: { value: 1 },
    uWaveAmp: { value: 1 },
    uKegGlow: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERT,
    fragmentShader: FRAG,
    fog: false,
    lights: false,
  });
  material.name = 'oceanMaterial';

  const cell = size / segments;
  const inner = new THREE.PlaneGeometry(size, size, segments, segments);
  inner.rotateX(-Math.PI / 2);
  const skirt = buildSkirt(size / 2, segments, 48, 9000);
  const group = new THREE.Group();
  group.name = 'ocean';
  const a = new THREE.Mesh(inner, material);
  const b = new THREE.Mesh(skirt, material);
  for (const m of [a, b]) { m.frustumCulled = false; m.renderOrder = 0; group.add(m); }

  return {
    object: group,
    material,
    uniforms,
    cell,
    /** Copy packed waves (from core/waves.packWaves) into the shader. */
    setWaves(p, t) {
      for (let i = 0; i < WAVE_COUNT; i++) {
        uniforms.uWaveA.value[i].set(p.dirX[i], p.dirZ[i], p.k[i], p.A[i]);
        uniforms.uWaveB.value[i].set(p.Q[i], p.w[i], p.psi[i], 0);
      }
      uniforms.uTimeW.value = t;
    },
    setVortex(v) {
      uniforms.uVortex.value.set(v.x, v.z, v.radius, v.depth);
      uniforms.uVortexStr.value = v.strength;
    },
    setIslands(list) {
      const n = Math.min(MAX_ISLANDS, list.length);
      for (let i = 0; i < n; i++) uniforms.uIslands.value[i].set(list[i].x, list[i].z, list[i].radius, list[i].reef);
      uniforms.uIslandCount.value = n;
    },
    /** wakes: array of {x, z, heading, speed, length, beam, bio} */
    setWakes(list) {
      const n = Math.min(MAX_WAKES, list.length);
      for (let i = 0; i < n; i++) {
        const w = list[i];
        uniforms.uWakes.value[i].set(w.x, w.z, w.heading, w.speed);
        uniforms.uWakes2.value[i].set(w.length, w.beam, w.bio ? 1 : 0.35, 0);
      }
      uniforms.uWakeCount.value = n;
    },
    /** Keep the grid under the camera, snapped to whole cells so vertices never swim. */
    follow(x, z) {
      const snap = cell * 2;
      group.position.set(Math.round(x / snap) * snap, 0, Math.round(z / snap) * snap);
    },
  };
}
