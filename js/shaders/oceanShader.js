// The sea.
//
// Vertex: layered Gerstner swells packed by js/core/waves.js (so the CPU
// buoyancy samples the same surface the GPU draws), the maelstrom funnel, the
// surface Jacobian for whitecaps, and a per-wave level of detail: each swell
// fades only where the mesh becomes too coarse to carry it, so the long swells
// roll all the way to the horizon while the short chop fades with distance.
//
// Fragment: two scrolling, mipmapped normal maps baked at load (micro-ripples
// that stay crisp up close and filter cleanly far away), Schlick Fresnel
// between deep-water absorption and the physical sky, subsurface light through
// thin crests, sun glitter, whitecaps where crests steepen, foam where water
// meets a hull, Kelvin wakes, bioluminescence, lantern pools and fog.
import * as THREE from 'three';
import { SKY_GLSL } from './atmosphereShader.js';
import { WAVE_COUNT } from '../core/waves.js';
import { makeRng } from '../core/rng.js';

export const MAX_ISLANDS = 16;
export const MAX_WAKES = 10;

// ---------------------------------------------------------------- Normal maps

/**
 * Bake a tileable ripple normal map (RGB) with a foam pattern in alpha.
 * period: lattice cells per tile; stretch > 1 elongates ripples along x (wind).
 */
export function bakeNormalMap(size, period, octaves, stretch, seed) {
  const rng = makeRng(seed);
  const lat = new Float32Array(1024 * 1024);
  for (let i = 0; i < lat.length; i++) lat[i] = rng();
  const val = (x, y, p) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const fx = x - xi, fy = y - yi;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const m = (a, b) => lat[(((a % p) + p) % p) * 1024 + (((b % p) + p) % p)];
    const a = m(xi, yi), b = m(xi + 1, yi), c = m(xi, yi + 1), d = m(xi + 1, yi + 1);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  };
  const H = new Float32Array(size * size);
  const F = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let h = 0, amp = 1, norm = 0, f = 0;
      for (let o = 0; o < octaves; o++) {
        const p = period << o;
        const u = (x / size) * p, v = (y / size) * p;
        // Ripples: sharpened ridges (1 − |2n − 1|) look like wind-driven chop.
        const ps = Math.round(p * stretch);
        const n = val(u, (v / p) * ps, ps);
        h += (1 - Math.abs(2 * n - 1)) * amp;
        norm += amp;
        amp *= 0.5;
      }
      H[y * size + x] = h / norm;
      // Foam pattern: low-frequency cells, sharpened into streaks.
      const fp = period * 2;
      f = val((x / size) * fp + 17.3, (y / size) * fp + 4.1, fp) * 0.65 + val((x / size) * fp * 2, (y / size) * fp * 2, fp * 2) * 0.35;
      F[y * size + x] = f;
    }
  }
  const data = new Uint8Array(size * size * 4);
  const s = 1.6; // slope strength (gentle: the sea mirrors the sky, steep facets read as foil)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const l = H[y * size + ((x - 1 + size) % size)], r = H[y * size + ((x + 1) % size)];
      const d = H[((y - 1 + size) % size) * size + x], u = H[((y + 1) % size) * size + x];
      let nx = (l - r) * s, ny = (d - u) * s, nz = 1;
      const len = Math.hypot(nx, ny, nz);
      nx /= len; ny /= len; nz /= len;
      const k = (y * size + x) * 4;
      data[k] = Math.round((nx * 0.5 + 0.5) * 255);
      data[k + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[k + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[k + 3] = Math.round(Math.min(1, Math.max(0, F[y * size + x])) * 255);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------- Shaders

const VERT = /* glsl */ `
#define WAVES ${WAVE_COUNT}
uniform vec4 uWaveA[WAVES]; // dirX, dirZ, k, A
uniform vec4 uWaveB[WAVES]; // Q, omega, psi, -
uniform float uTimeW;
uniform vec4 uVortex;       // x, z, radius, depth
uniform float uVortexStr;
uniform float uCell;        // inner grid spacing (m)
uniform float uInnerHalf;   // half size of the fine inner grid (m)
uniform float uRingK;       // radial spacing of the outer rings, as a share of distance
uniform vec3 uGridCenter;

varying vec3 vWorld;
varying vec3 vNormal;
varying float vJac;
varying float vHeight;
varying float vSpacing;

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
  // How far apart vertices are here: fine inside the inner grid, growing with
  // distance across the outer rings.
  vec2 g = abs(x0 - uGridCenter.xz);
  float inner = step(max(g.x, g.y), uInnerHalf + 0.5);
  float spacing = mix(max(uCell, length(x0 - cameraPosition.xz) * uRingK), uCell, inner);
  vec3 P = vec3(x0.x, 0.0, x0.y);
  vec3 B = vec3(1.0, 0.0, 0.0);
  vec3 T = vec3(0.0, 0.0, 1.0);
  float jxx = 1.0, jzz = 1.0, jxz = 0.0;
  for (int i = 0; i < WAVES; i++) {
    vec2 D = uWaveA[i].xy;
    float k = uWaveA[i].z;
    float L = 6.2831853 / k;
    // Keep each swell only where at least ~3 vertices span its wavelength.
    float lod = 1.0 - smoothstep(L * 0.3, L * 0.55, spacing);
    float A = uWaveA[i].w * lod;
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
  vSpacing = spacing;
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
uniform sampler2D uNormalA;         // broad wind ripples
uniform sampler2D uNormalB;         // fine capillary ripples (+ foam pattern in alpha)

varying vec3 vWorld;
varying vec3 vNormal;
varying float vJac;
varying float vHeight;
varying float vSpacing;

vec3 unpackN(vec4 t) { return vec3(t.x * 2.0 - 1.0, t.y * 2.0 - 1.0, t.z * 2.0 - 1.0); }

void main() {
  vec3 V = normalize(cameraPosition - vWorld);
  float dist = length(cameraPosition - vWorld);

  // Two normal maps scrolling at different scales, speeds and angles along the wind.
  vec2 w = normalize(uWind + vec2(1e-4));
  vec2 wp = vec2(-w.y, w.x);
  vec2 pw = vec2(dot(vWorld.xz, wp), dot(vWorld.xz, w));
  vec2 uvA = pw / 42.0 + vec2(0.0, -uTime * 0.035);
  vec2 uvB = mat2(0.8, -0.6, 0.6, 0.8) * vWorld.xz / 11.0 + vec2(uTime * 0.018, -uTime * 0.05);
  vec4 tA = texture2D(uNormalA, uvA);
  vec4 tB = texture2D(uNormalB, uvB);
  vec3 nA = unpackN(tA), nB = unpackN(tB);
  // Whiteout blend of the two tangent-space normals, then into world space (y up).
  vec3 tn = normalize(vec3(nA.xy + nB.xy, nA.z * nB.z));
  float strength = (0.32 + uStorm * 0.5) * uDetail * mix(1.0, 0.25, smoothstep(150.0, 1800.0, dist));
  vec3 rip = normalize(vec3(tn.x * strength, 1.0, tn.y * strength));
  // Swell normal from the vertex shader, perturbed by the ripples.
  vec3 geoN = normalize(vNormal);
  vec3 n = normalize(vec3(geoN.x + rip.x - 0.0, geoN.y * rip.y, geoN.z + rip.z));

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
  // Schlick Fresnel for water (F0 ≈ 0.02).
  float F = 0.02 + 0.98 * pow(1.0 - NdV, 5.0);
  vec3 R = reflect(-V, n);
  // Rough distant water reflects sky from well above the haze band (a crisp, bluer horizon).
  float far = smoothstep(120.0, 1500.0, dist);
  R.y = max(abs(R.y), 0.025 + 0.18 * far);
  R = normalize(R);
  vec3 refl = skyColor(R, 3, false) * mix(1.0, 0.85, far);

  vec3 L = normalize(uSunDir);
  // Upwelling light: the deep body is lit by the whole sky as well as the sun.
  float diffuse = max(dot(n, L), 0.0) * 0.3 + 0.7;
  vec3 skyFill = mix(uZenith, uHorizon, 0.35);
  vec3 col = body * diffuse * (0.35 + 0.6 * min(1.0, uSunPower)) + body * skyFill * 0.45;
  col *= mix(1.0, 0.45, uNight);

  // Subsurface scattering: light leaking through the thin tops of crests, strongest backlit.
  float crest = clamp(vHeight / max(0.5, uWaveAmp * 1.4), 0.0, 1.0);
  float back = pow(max(dot(V, -L + n * 0.35), 0.0), 3.5);
  vec3 sssCol = mix(vec3(0.03, 0.42, 0.42), vec3(0.08, 0.8, 0.5), uCurse);
  col += sssCol * uSunColor * (back * 0.9 + 0.12) * crest * crest * (1.0 - uNight * 0.75) * min(1.2, uSunPower);

  col = mix(col, refl, F);

  // Sun glitter (sharp, from the fine ripple map) and a broad sheen / moon path.
  vec3 H = normalize(L + V);
  vec3 ng = normalize(vec3(geoN.x + nB.x * 0.9, geoN.y, geoN.z + nB.y * 0.9));
  float NdHg = max(dot(ng, H), 0.0);
  float NdH = max(dot(n, H), 0.0);
  float glint = pow(NdHg, mix(1400.0, 220.0, uNight)) * mix(26.0, 4.0, uNight) + pow(NdH, 160.0) * 0.8 * (1.0 - uNight);
  float path = pow(NdH, 40.0) * 0.25 * uNight;
  col += uSunColor * (glint + path) * uSunPower * (1.0 - uCloud * 0.6) * (1.0 - far * 0.5);

  // Whitecaps: where the surface compresses (Jacobian) and the crest stands high.
  float pattern = tB.a * 0.6 + tA.a * 0.4;
  float steep = smoothstep(0.65 - uStorm * 0.25, 0.08, vJac) * (0.2 + uStorm * 0.95);
  float peak = smoothstep(0.35, 1.0, crest) * (0.15 + uStorm * 0.6);
  float jFoam = clamp(steep + peak * steep * 2.0, 0.0, 1.0) * smoothstep(0.35, 0.7, pattern + steep * 0.25);
  float reefFoam = smoothstep(0.7, 0.95, shallow) * (1.0 - smoothstep(0.95, 1.0, shallow)) * smoothstep(0.45, 0.8, pattern);

  // Kelvin wakes, bow waves and foam where the water meets each hull.
  float wake = 0.0;
  float bioWake = 0.0;
  for (int i = 0; i < MAX_WAKES; i++) {
    if (i >= uWakeCount) break;
    vec4 wk4 = uWakes[i];
    vec4 w2 = uWakes2[i];
    vec2 rel = vWorld.xz - wk4.xy;
    vec2 fwd = vec2(sin(wk4.z), cos(wk4.z));
    vec2 right = vec2(-fwd.y, fwd.x);
    float along = dot(rel, fwd);
    float lat = dot(rel, right);
    float spd = clamp(wk4.w / 14.0, 0.0, 1.5);
    // Hull contact: an ellipse round the waterline, churned by the ship's motion and the swell.
    float ell = length(vec2(lat / (w2.y * 0.52), along / (w2.x * 0.5)));
    float contact = exp(-pow((ell - 1.0) * 6.0, 2.0)) * (0.35 + 0.65 * min(1.0, spd + uStorm * 0.5));
    float behind = -along - w2.x * 0.35;
    float wk = contact * smoothstep(0.25, 0.65, pattern + 0.2);
    if (behind > -w2.x && behind < 320.0) {
      float len = 70.0 + 180.0 * spd;
      float life = (1.0 - smoothstep(0.0, len, behind));
      float arm = abs(lat) - max(behind, 0.0) * 0.3536 - w2.y * 0.5;
      float armW = 1.0 + max(behind, 0.0) * 0.045;
      float arms = exp(-arm * arm / (armW * armW)) * step(0.0, behind);
      float edge = max(behind, 0.0) * 0.3536 + w2.y * 0.5;
      float wedge = 1.0 - smoothstep(edge * 0.55, edge, abs(lat));
      float crestLine = pow(0.5 + 0.5 * sin(behind * 0.9 + lat * lat * 0.02 - uTime * 3.0), 6.0);
      float trans = wedge * crestLine * 0.12 * smoothstep(0.0, 6.0, behind) * (1.0 - smoothstep(20.0, 70.0, behind));
      float cw = w2.y * 0.6 + max(behind, 0.0) * 0.05;
      float centre = exp(-lat * lat / (cw * cw)) * (behind > 0.0 ? 1.0 : 0.0);
      float bowZone = 1.0 - smoothstep(0.0, w2.x * 0.2, abs(along - w2.x * 0.38));
      float bow = bowZone * exp(-pow((abs(lat) - w2.y * 0.5) / 1.1, 2.0)) * 0.9;
      float trail = ((arms * 0.75 + centre * 0.7 + trans) * life + bow) * spd;
      wk += trail * smoothstep(0.3, 0.8, pattern + 0.15 + centre * 0.2);
    }
    wake += wk;
    bioWake += wk * w2.z;
  }
  wake = clamp(wake, 0.0, 1.0);

  // Whitecaps live where the mesh can show their shape; far out they fade into the haze.
  float capFade = 1.0 - smoothstep(6.0, 18.0, vSpacing);
  float foam = clamp(jFoam * capFade + reefFoam * 0.6 + wake, 0.0, 1.0);
  vec3 foamCol = mix(vec3(0.93, 0.96, 0.98), vec3(0.25, 0.3, 0.36), uNight * 0.8);
  foamCol *= (0.5 + 0.5 * min(1.0, uSunPower)) * (0.85 + 0.15 * max(dot(n, L), 0.0));
  col = mix(col, foamCol, foam * 0.88);

  // Bioluminescent plankton: cyan light stirred up by hulls and breaking crests.
  vec3 bioCol = vec3(0.12, 0.95, 1.0);
  float stir = clamp(bioWake * 1.4 + jFoam * 0.5, 0.0, 1.5);
  float spark = 0.6 + 0.4 * sin(uTime * 6.0 + vWorld.x * 3.1) * sin(uTime * 4.3 + vWorld.z * 2.7);
  col += bioCol * stir * spark * uBio * 0.55;

  // Lantern pools: warm light falling on the water from lanterns and kegs.
  for (int i = 0; i < 4; i++) {
    vec4 gl = uKegGlow[i];
    if (gl.w <= 0.0) continue;
    float d = length(vWorld.xz - gl.xy);
    col += vec3(1.0, 0.62, 0.25) * gl.w * exp(-d * d / (gl.z * gl.z)) * (0.3 + 0.7 * F + glint * 0.2);
  }

  // Lightning.
  col += uFlashColor * uFlash * (0.15 + F * 0.8);

  // One fog law with the islands, ships and sky. The sea keeps a slightly deeper
  // tone than the sky haze so the horizon reads as a line.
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
  return { geo, ringK: Math.pow(farHalf / innerHalf, 1 / rings) - 1 };
}

/**
 * Build the sea.
 * @param {object} sky shared sky uniforms
 * @param {{segments:number, size:number, rings:number}} opts inner grid and outer rings
 */
export function createOcean(sky, { segments = 320, size = 640, rings = 110 } = {}) {
  const normalA = bakeNormalMap(256, 8, 5, 3, 11);
  const normalB = bakeNormalMap(256, 16, 4, 1.4, 23);
  const cell = size / segments;
  const skirt = buildSkirt(size / 2, segments, rings, 14000);
  const uniforms = {
    ...sky,
    uWaveA: { value: Array.from({ length: WAVE_COUNT }, () => new THREE.Vector4()) },
    uWaveB: { value: Array.from({ length: WAVE_COUNT }, () => new THREE.Vector4()) },
    uTimeW: { value: 0 },
    uVortex: { value: new THREE.Vector4(0, 0, 260, 0) },
    uVortexStr: { value: 0 },
    uCell: { value: cell },
    uInnerHalf: { value: size / 2 },
    uRingK: { value: skirt.ringK },
    uGridCenter: { value: new THREE.Vector3() },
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
    uNormalA: { value: normalA },
    uNormalB: { value: normalB },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERT,
    fragmentShader: FRAG,
    fog: false,
    lights: false,
  });
  material.name = 'oceanMaterial';

  const inner = new THREE.PlaneGeometry(size, size, segments, segments);
  inner.rotateX(-Math.PI / 2);
  const group = new THREE.Group();
  group.name = 'ocean';
  const a = new THREE.Mesh(inner, material);
  const b = new THREE.Mesh(skirt.geo, material);
  for (const m of [a, b]) { m.frustumCulled = false; m.renderOrder = 0; group.add(m); }

  return {
    object: group,
    material,
    uniforms,
    cell,
    normalMaps: [normalA, normalB],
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
      uniforms.uGridCenter.value.copy(group.position);
    },
  };
}
