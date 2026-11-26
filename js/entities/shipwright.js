// The shipwright's yard: one procedural ship builder shared by the player's
// brigantine and every enemy hull. A lofted hull (stations from transom to
// stem), a deck, bulwarks, wales, gunports with hinged lids and run-out guns,
// masts and yards, sails (verlet cloth or a cheaper parametric billow),
// lanterns, a flag, and four carved figureheads.
import * as THREE from 'three';
import { Cloth } from '../core/cloth.js';

// ---------- Procedural textures (canvas, generated at load) ----------

let plankTex = null;
export function plankTexture() {
  if (plankTex) return plankTex;
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#b8b0a4';
  g.fillRect(0, 0, 256, 256);
  // Strakes run along the hull (u axis = x of the texture).
  for (let row = 0; row < 16; row++) {
    const y = row * 16;
    const shade = 200 + ((row * 37) % 40) - 20;
    g.fillStyle = `rgb(${shade},${shade - 6},${shade - 14})`;
    g.fillRect(0, y, 256, 15);
    // Butt joints, staggered.
    g.fillStyle = 'rgba(30,20,12,0.55)';
    const off = (row * 53) % 64;
    for (let x = off; x < 256; x += 64) g.fillRect(x, y, 1.5, 15);
    // Grain.
    g.strokeStyle = 'rgba(60,40,25,0.18)';
    for (let k = 0; k < 4; k++) {
      g.beginPath();
      const yy = y + 2 + k * 3.5;
      g.moveTo(0, yy);
      for (let x = 0; x <= 256; x += 16) g.lineTo(x, yy + Math.sin(x * 0.07 + row + k) * 0.9);
      g.stroke();
    }
    g.fillStyle = 'rgba(20,12,8,0.7)';
    g.fillRect(0, y + 15, 256, 1);
  }
  plankTex = new THREE.CanvasTexture(c);
  plankTex.wrapS = plankTex.wrapT = THREE.RepeatWrapping;
  plankTex.colorSpace = THREE.SRGBColorSpace;
  plankTex.anisotropy = 4;
  plankTex.userData.shared = true;
  return plankTex;
}

/** Sail canvas with an optional painted emblem. Returns a CanvasTexture. */
export function sailTexture(color, emblem, tattered = false, trim = null) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const g = c.getContext('2d');
  g.scale(2, 2);
  g.fillStyle = color;
  g.fillRect(0, 0, 256, 256);
  // Light falls through canvas unevenly: darker toward the head and foot.
  const shade = g.createLinearGradient(0, 0, 0, 256);
  shade.addColorStop(0, 'rgba(0,0,0,0.16)'); shade.addColorStop(0.35, 'rgba(0,0,0,0)'); shade.addColorStop(1, 'rgba(0,0,0,0.12)');
  g.fillStyle = shade; g.fillRect(0, 0, 256, 256);
  // Cloth panels (vertical seams) and reef bands.
  g.strokeStyle = 'rgba(0,0,0,0.13)';
  g.lineWidth = 1.5;
  for (let x = 0; x < 256; x += 21) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 256); g.stroke(); }
  g.strokeStyle = 'rgba(0,0,0,0.2)';
  for (const y of [40, 80]) { g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke(); }
  // Weathering stains.
  for (let i = 0; i < 26; i++) {
    g.fillStyle = `rgba(60,45,30,${0.03 + Math.random() * 0.05})`;
    g.beginPath();
    g.ellipse(Math.random() * 256, Math.random() * 256, 10 + Math.random() * 40, 6 + Math.random() * 30, Math.random() * 3, 0, Math.PI * 2);
    g.fill();
  }
  // Reef points: little ties along the reef bands.
  g.fillStyle = 'rgba(0,0,0,0.28)';
  for (const y of [40, 80]) for (let x = 10; x < 256; x += 14) g.fillRect(x, y - 3, 1.2, 6);
  // Bolt-rope border (gilt on dark sails).
  g.strokeStyle = trim || (isLight(color) ? 'rgba(90,70,45,0.7)' : 'rgba(150,130,100,0.5)');
  g.lineWidth = trim ? 7 : 4;
  g.strokeRect(3, 3, 250, 250);
  if (trim) { g.lineWidth = 1.5; g.strokeRect(12, 12, 232, 232); }
  const ink = trim || (isLight(color) ? '#1b1715' : '#e9e1cf');
  g.fillStyle = ink; g.strokeStyle = ink;
  drawEmblem(g, emblem, 128, 140, 60);
  if (tattered) {
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 18; i++) {
      g.beginPath();
      const x = Math.random() * 256, y = 120 + Math.random() * 136;
      g.moveTo(x, y);
      for (let k = 0; k < 6; k++) g.lineTo(x + (Math.random() - 0.5) * 40, y + (Math.random() - 0.3) * 40);
      g.fill();
    }
    g.globalCompositeOperation = 'source-over';
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function isLight(hex) {
  const n = parseInt(hex.slice(1), 16);
  return ((n >> 16) & 255) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11 > 120;
}

export function drawEmblem(g, emblem, cx, cy, s) {
  g.save();
  g.lineCap = 'round';
  if (emblem === 'skull') {
    g.beginPath(); g.ellipse(cx, cy - s * 0.15, s * 0.45, s * 0.42, 0, 0, Math.PI * 2); g.fill();
    g.fillRect(cx - s * 0.25, cy + s * 0.12, s * 0.5, s * 0.25);
    g.globalCompositeOperation = 'destination-out';
    g.beginPath(); g.ellipse(cx - s * 0.17, cy - s * 0.15, s * 0.11, s * 0.13, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(cx + s * 0.17, cy - s * 0.15, s * 0.11, s * 0.13, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.moveTo(cx, cy - s * 0.02); g.lineTo(cx - s * 0.05, cy + s * 0.08); g.lineTo(cx + s * 0.05, cy + s * 0.08); g.fill();
    for (let i = -2; i <= 2; i++) g.fillRect(cx + i * s * 0.09 - 1, cy + s * 0.2, 2, s * 0.17);
    g.globalCompositeOperation = 'source-over';
    g.lineWidth = s * 0.11;
    for (const d of [-1, 1]) {
      g.beginPath(); g.moveTo(cx - s * 0.75, cy + s * 0.75 * d * -1 + s * 0.35); g.lineTo(cx + s * 0.75, cy - s * 0.75 * d * -1 + s * 0.35); g.stroke();
    }
  } else if (emblem === 'sun') {
    g.beginPath(); g.arc(cx, cy, s * 0.36, 0, Math.PI * 2); g.fill();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      g.beginPath();
      g.moveTo(cx + Math.cos(a - 0.12) * s * 0.42, cy + Math.sin(a - 0.12) * s * 0.42);
      g.lineTo(cx + Math.cos(a) * s * (i % 2 ? 0.7 : 0.85), cy + Math.sin(a) * s * (i % 2 ? 0.7 : 0.85));
      g.lineTo(cx + Math.cos(a + 0.12) * s * 0.42, cy + Math.sin(a + 0.12) * s * 0.42);
      g.fill();
    }
  } else if (emblem === 'eye') {
    g.lineWidth = s * 0.08;
    g.beginPath(); g.moveTo(cx - s * 0.8, cy); g.quadraticCurveTo(cx, cy - s * 0.7, cx + s * 0.8, cy); g.quadraticCurveTo(cx, cy + s * 0.7, cx - s * 0.8, cy); g.stroke();
    g.beginPath(); g.arc(cx, cy, s * 0.28, 0, Math.PI * 2); g.fill();
    g.globalCompositeOperation = 'destination-out';
    g.beginPath(); g.ellipse(cx, cy, s * 0.06, s * 0.22, 0, 0, Math.PI * 2); g.fill();
    g.globalCompositeOperation = 'source-over';
  } else if (emblem === 'rose') {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const r = i % 2 ? s * 0.5 : s * 0.85;
      g.beginPath();
      g.moveTo(cx, cy);
      g.lineTo(cx + Math.cos(a - 0.2) * s * 0.18, cy + Math.sin(a - 0.2) * s * 0.18);
      g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      g.lineTo(cx + Math.cos(a + 0.2) * s * 0.18, cy + Math.sin(a + 0.2) * s * 0.18);
      g.closePath(); g.fill();
    }
    g.lineWidth = 2;
    g.beginPath(); g.arc(cx, cy, s * 0.62, 0, Math.PI * 2); g.stroke();
  }
  g.restore();
}

// ---------- Hull ----------

/**
 * Lofted hull. Local frame: bow at +z, up +y, port at +x, waterline y = 0.
 * spec: { length, beam, freeboard, draft, sternRise, bowRise, transom }
 */
export function hullShape(spec) {
  const L = spec.length, B = spec.beam;
  const tr = spec.transom ?? 0.72;
  const halfBeam = (u) => {
    // u: 0 stern → 1 bow. Square transom, full body amidships, fine entry at the stem.
    let w;
    if (u < 0.3) w = tr + (1 - tr) * Math.sin((u / 0.3) * Math.PI / 2);
    else if (u < 0.58) w = 1;
    // Clamp: at u = 1 rounding can push cos(π/2) a hair below zero, and pow(−ε, 0.72) is NaN.
    else w = Math.pow(Math.max(0, Math.cos(Math.min(1, (u - 0.58) / 0.42) * Math.PI / 2)), 0.72);
    return (B / 2) * Math.max(0, w);
  };
  const sheer = (u) => spec.freeboard + spec.sternRise * Math.pow(Math.max(0, 0.32 - u) / 0.32, 1.6) + spec.bowRise * Math.pow(Math.max(0, u - 0.7) / 0.3, 2);
  const keel = (u) => -spec.draft * (1 - Math.pow(Math.abs(2 * u - 1), 6)) - 0.2;
  const zAt = (u) => (u - 0.5) * L;
  return { halfBeam, sheer, keel, zAt, L, B, freeboard: spec.freeboard, draft: spec.draft };
}

export function buildHullGeometry(spec, nu = 30, nv = 9) {
  const sh = hullShape(spec);
  const pos = [], uv = [], idx = [];
  // Vertex rows: for each u, v from port deck edge (0) → keel (nv) → starboard deck edge (2nv).
  const cols = nv * 2 + 1;
  for (let i = 0; i <= nu; i++) {
    const u = i / nu;
    const b = sh.halfBeam(u), s = sh.sheer(u), k = sh.keel(u), z = sh.zAt(u);
    for (let j = 0; j < cols; j++) {
      const side = j <= nv ? 1 : -1;
      const th = ((j <= nv ? j : cols - 1 - j) / nv) * (Math.PI / 2);
      const x = side * b * Math.pow(Math.cos(th), 0.42);
      const y = s - (s - k) * Math.pow(Math.sin(th), 1.6);
      pos.push(x, y, z);
      uv.push(u * spec.length / 6, y / 1.6);
    }
  }
  for (let i = 0; i < nu; i++) {
    for (let j = 0; j < cols - 1; j++) {
      const a = i * cols + j, b = a + 1, c = a + cols, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  // Transom (stern cap): a fan at u = 0.
  const center = pos.length / 3;
  const s0 = sh.sheer(0), k0 = sh.keel(0);
  pos.push(0, (s0 + k0) / 2, sh.zAt(0));
  uv.push(0, 0);
  for (let j = 0; j < cols - 1; j++) idx.push(center, j + 1, j);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  // Colour bands: tarred bottom, a dark wale at the gun deck, the stain above.
  const col = [];
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    // Tarred bottom and boot-top, dark wales, and (on galleons) a painted frieze below the rail.
    if (y < -0.2) col.push(0.13, 0.1, 0.08);
    else if (y < 0.45) col.push(0.22, 0.17, 0.13);
    else if (Math.abs(y - (spec.freeboard - 1.55)) < 0.2) col.push(0.38, 0.32, 0.28);
    else if (spec.frieze && y > spec.freeboard - 0.95 && y < spec.freeboard - 0.35) col.push(spec.frieze[0], spec.frieze[1], spec.frieze[2]);
    else col.push(1, 1, 1);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return { geo, shape: sh };
}

function buildDeckGeometry(sh, nu = 30, inset = 0.35, drop = 1.0) {
  const pos = [], idx = [], uv = [];
  for (let i = 0; i <= nu; i++) {
    const u = i / nu;
    const b = Math.max(0, sh.halfBeam(u) - inset);
    const y = sh.sheer(u) - drop;
    const z = sh.zAt(u);
    pos.push(b, y, z, -b, y, z);
    uv.push(u * sh.L / 4, 0, u * sh.L / 4, sh.B / 4);
  }
  for (let i = 0; i < nu; i++) {
    const a = i * 2;
    // Counter-clockwise from above so the deck faces up (it was culled before: a hollow ship).
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// ---------- Sails ----------

/**
 * A sail mesh. kind: 'square' (pinned along the head/yard), 'gaff' (pinned along
 * luff and head), 'jib' (triangle pinned on the luff). Local frame: x across,
 * y down from the head, z along the sail normal.
 */
export class Sail {
  constructor({ kind, width, height, material, cloth = true, cols = 9, rows = 7 }) {
    this.kind = kind;
    this.width = width; this.height = height;
    const pin = kind === 'square' ? (i, j) => j === 0
      : kind === 'gaff' ? (i, j) => j === 0 || i === 0
        : kind === 'lateen' ? (i, j) => i === 0 || j === 0
        : (i, j) => i === 0;
    this.cloth = new Cloth(cols, rows, width, height, pin);
    if (kind === 'jib' || kind === 'lateen') this.cloth.makeTriangle();
    this.useCloth = cloth;
    const n = cols * rows;
    const geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(new Float32Array(n * 3), 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.posAttr);
    const uv = new Float32Array(n * 2);
    this.tearAttr = new THREE.BufferAttribute(new Float32Array(n), 1);
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const k = j * cols + i;
      uv[k * 2] = i / (cols - 1); uv[k * 2 + 1] = 1 - j / (rows - 1);
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('aTear', this.tearAttr);
    const idx = [];
    for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) {
      const a = j * cols + i;
      // Jibs are triangles: drop the cells outside the diagonal.
      idx.push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1);
    }
    geo.setIndex(idx);
    this.geo = geo;
    this.mesh = new THREE.Mesh(geo, material);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    this.cols = cols; this.rows = rows;
    this.furl = 1; // 1 = set, 0 = furled
    this.copyToGeometry();
  }

  /** wx, wz: wind in the sail's local frame (m/s). trim 0..1. */
  update(dt, wx, wz, trim, t) {
    this.furl += (trim - this.furl) * Math.min(1, dt * 1.8);
    const set = Math.max(0.08, this.furl);
    if (this.useCloth) {
      this.cloth.step(dt, wx, wz, set, t);
    } else {
      // Parametric billow: cheaper for distant enemies.
      const c = this.cloth;
      const full = Math.max(-1, Math.min(1, wz / 9)) * this.height * 0.16;
      for (let j = 0; j < c.h; j++) for (let i = 0; i < c.w; i++) {
        const k = j * c.w + i;
        const belly = Math.sin((i / (c.w - 1)) * Math.PI) * Math.sin(((j + 0.6) / c.h) * Math.PI);
        const flutter = Math.sin(t * 8 + i * 0.9 + j * 1.2) * 0.12 * (1 - Math.min(1, Math.abs(wz) / 6));
        c.pos[k * 3] = c.rest[k * 3];
        if (this.kind === 'jib') { c.pos[k * 3 + 1] = c.rest[k * 3 + 1]; }
        c.pos[k * 3 + 1] = c.rest[k * 3 + 1] * (0.2 + 0.8 * set);
        c.pos[k * 3 + 2] = c.pin[k] ? 0 : (full * belly + flutter) * set;
      }
    }
    this.copyToGeometry();
  }

  copyToGeometry() {
    this.posAttr.array.set(this.cloth.pos);
    this.posAttr.needsUpdate = true;
    const tear = this.tearAttr.array;
    for (let k = 0; k < tear.length; k++) tear[k] = this.cloth.tear[k];
    this.tearAttr.needsUpdate = true;
    this.geo.computeVertexNormals();
  }

  rip(lx, ly, r) { this.cloth.rip(lx, ly, r); }
  damage() { return this.cloth.damage(); }
  mend() { this.cloth.mend(); this.copyToGeometry(); }
}

/** A sail material that discards torn holes (chainshot) via a per-vertex tear value. */
/**
 * Wet waterline: within about 1.5 m of the sea the planks darken, their
 * roughness drops and a clearcoat film appears, so the hull reads as soaked
 * where the swell washes it. Driven by the hull's own height above the waterline.
 */
export function wetWaterline(mat, spec) {
  const top = Math.min(1.8, (spec.freeboard || 3) * 0.45);
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vLocalY;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLocalY = position.y;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vLocalY;\nfloat wetness() { return 1.0 - smoothstep(0.1, ${top.toFixed(2)}, vLocalY); }`)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(1.0, 0.6, wetness());')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.2, wetness());')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= wetness();');
  };
  mat.customProgramCacheKey = () => `wet-hull-${top.toFixed(2)}`;
  return mat;
}

export function sailMaterial(map, { ghost = false } = {}) {
  // Canvas: matte, with a soft cloth sheen at grazing angles.
  const m = new THREE.MeshPhysicalMaterial({
    map, side: THREE.DoubleSide, roughness: 0.92, metalness: 0,
    sheen: ghost ? 0 : 0.6, sheenRoughness: 0.75, sheenColor: new THREE.Color('#fff4dc'),
    transparent: ghost, opacity: ghost ? 0.78 : 1, alphaTest: 0.35,
    emissive: ghost ? new THREE.Color('#1fbf7f') : new THREE.Color(0, 0, 0), emissiveIntensity: ghost ? 0.55 : 0,
  });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aTear;\nvarying float vTear;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTear = aTear;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vTear;')
      .replace('#include <alphatest_fragment>', 'if (vTear > 0.55) discard;\n#include <alphatest_fragment>');
  };
  m.customProgramCacheKey = () => (ghost ? 'sail-ghost' : 'sail');
  return m;
}

// ---------- Figureheads ----------

export function buildFigurehead(id) {
  const g = new THREE.Group();
  const gold = new THREE.MeshPhysicalMaterial({ color: '#c99a3e', metalness: 0.9, roughness: 0.3, clearcoat: 0.4 });
  const iron = new THREE.MeshStandardMaterial({ color: '#4a4f52', metalness: 0.8, roughness: 0.45 });
  const bone = new THREE.MeshStandardMaterial({ color: '#e0d6c0', roughness: 0.7 });
  const dark = new THREE.MeshStandardMaterial({ color: '#0d0b0a', roughness: 1 });
  if (id === 'serpent') {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -1.2, -0.6), new THREE.Vector3(0, -0.4, 0.4), new THREE.Vector3(0, 0.3, 0.2),
      new THREE.Vector3(0, 1.0, 1.0), new THREE.Vector3(0, 1.4, 1.9),
    ]);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.22, 8), gold));
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.9, 8), gold);
    head.position.set(0, 1.5, 2.2); head.rotation.x = Math.PI / 2.3;
    g.add(head);
  } else if (id === 'kraken') {
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.6, 14, 10), iron);
    head.scale.set(1, 1.25, 1.1); head.position.set(0, 0.5, 0.7);
    g.add(head);
    for (let i = 0; i < 5; i++) {
      const a = (i / 4 - 0.5) * 1.6;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(Math.sin(a) * 0.3, 0.1, 0.8), new THREE.Vector3(Math.sin(a) * 0.7, -0.6, 1.2),
        new THREE.Vector3(Math.sin(a) * 0.9, -1.2, 0.8), new THREE.Vector3(Math.sin(a) * 0.6, -1.4, 0.3),
      ]);
      g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.1, 6), iron));
    }
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), gold);
      eye.position.set(s * 0.32, 0.6, 1.25);
      g.add(eye);
    }
  } else if (id === 'skull') {
    const cran = new THREE.Mesh(new THREE.SphereGeometry(0.62, 16, 12), bone);
    cran.scale.set(1, 1.05, 1.15); cran.position.set(0, 0.6, 0.8);
    const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.32, 0.5), bone);
    jaw.position.set(0, 0.0, 1.05);
    g.add(cran, jaw);
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), dark);
      eye.position.set(s * 0.23, 0.62, 1.42);
      g.add(eye);
    }
    const hood = new THREE.Mesh(new THREE.ConeGeometry(0.9, 1.6, 10, 1, true), new THREE.MeshStandardMaterial({ color: '#1a1716', side: THREE.DoubleSide, roughness: 1 }));
    hood.position.set(0, 0.9, 0.55); hood.rotation.x = -0.35;
    g.add(hood);
  } else {
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10), gold);
    head.position.set(0, 0.6, 1.0);
    const snout = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, 0.45), gold);
    snout.position.set(0, 0.48, 1.45);
    const maneGeo = new THREE.IcosahedronGeometry(0.85, 1);
    const p = maneGeo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const k = 1 + 0.18 * Math.sin(p.getX(i) * 9 + p.getY(i) * 7);
      p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
    }
    maneGeo.computeVertexNormals();
    const mane = new THREE.Mesh(maneGeo, gold);
    mane.position.set(0, 0.6, 0.7); mane.scale.set(1, 1, 0.7);
    g.add(mane, head, snout);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.3, 0.3, 8, 1, true), gold);
    crown.position.set(0, 1.15, 0.95);
    g.add(crown);
  }
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  g.name = `figurehead:${id}`;
  return g;
}

// ---------- The whole ship ----------

/**
 * Build a ship. spec fields:
 *  length, beam, freeboard, draft, sternRise, bowRise, guns (per side),
 *  masts: [{ z, height, sails: [{kind, width, height, y}] }], bowsprit,
 *  hullColor, trimColor, sailColor, emblem, flagColor, figurehead, ghost, cloth
 */
export function buildShip(spec) {
  const root = new THREE.Group();
  const body = new THREE.Group(); // pitches/rolls on the waves
  root.add(body);
  const tex = plankTexture();
  // Oak hull, PBR: matte tarred planking above, wet and glossy where the sea washes it.
  const hullMat = new THREE.MeshPhysicalMaterial({
    map: tex, bumpMap: tex, bumpScale: 1.2, color: spec.hullColor || '#6b4a2f', vertexColors: true, roughness: 0.78, metalness: 0,
    clearcoat: 1, clearcoatRoughness: 0.12,
    side: THREE.DoubleSide, // the inside of the bulwarks is planked too
  });
  if (!spec.ghost) wetWaterline(hullMat, spec);
  const gilt = (spec.trimMetal ?? 0) >= 0.5;
  const trimMat = new THREE.MeshPhysicalMaterial({ color: spec.trimColor || '#3b2a1c', roughness: gilt ? 0.3 : 0.7, metalness: spec.trimMetal ?? 0.1, clearcoat: gilt ? 0.4 : 0, clearcoatRoughness: 0.2 });
  const brassMat = new THREE.MeshPhysicalMaterial({ color: '#b48a46', roughness: 0.32, metalness: 0.92, clearcoat: 0.3 });
  const deckMat = new THREE.MeshPhysicalMaterial({ map: tex, bumpMap: tex, bumpScale: 0.8, color: '#c4a47a', roughness: 0.84, side: THREE.DoubleSide });
  const ironMat = new THREE.MeshStandardMaterial({ color: '#1c1d1f', roughness: 0.5, metalness: 0.75 });
  const woodMat = new THREE.MeshStandardMaterial({ color: '#4a3524', roughness: 0.85 });
  const ropeMat = new THREE.LineBasicMaterial({ color: '#1e1a16' });
  if (spec.ghost) {
    hullMat.transparent = true;
    hullMat.opacity = 0.45;
    hullMat.color.set('#1a3a2e');
    hullMat.emissive = new THREE.Color('#0f6b45');
    hullMat.emissiveIntensity = 0.35;
    hullMat.depthWrite = false;
    deckMat.color.set('#203a30');
    deckMat.emissive = new THREE.Color('#0a3a26');
    woodMat.color.set('#2a3d35');
    ironMat.emissive = new THREE.Color('#0d4f33');
  }
  const { geo, shape } = buildHullGeometry(spec);
  const hull = new THREE.Mesh(geo, hullMat);
  hull.castShadow = !spec.ghost;
  hull.receiveShadow = true;
  hull.name = 'hull';
  body.add(hull);
  const deck = new THREE.Mesh(buildDeckGeometry(shape), deckMat);
  deck.receiveShadow = true;
  deck.castShadow = false;
  body.add(deck);

  // Ghost ships: glowing rib-cage frames show through the spectral planking.
  const ribMat = new THREE.MeshStandardMaterial({ color: '#7dffc4', emissive: new THREE.Color('#2fe09a'), emissiveIntensity: 1.6, roughness: 0.5 });
  if (spec.ghost) {
    const ribs = Math.round(spec.length / 2.4);
    for (let i = 1; i < ribs; i++) {
      const u = i / ribs;
      const b = shape.halfBeam(u), s = shape.sheer(u), k = shape.keel(u), z = shape.zAt(u);
      const pts = [];
      for (let j = 0; j <= 12; j++) {
        const th = (j / 12) * Math.PI - Math.PI / 2; // port deck → keel → starboard deck
        const side = th < 0 ? 1 : -1;
        const a = Math.abs(th);
        pts.push(new THREE.Vector3(side * b * Math.pow(Math.cos(Math.PI / 2 - a), 0.42) * 1.01, s - (s - k) * Math.pow(Math.sin(Math.PI / 2 - a), 1.6), z));
      }
      const rib = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.13, 5), ribMat);
      body.add(rib);
    }
  }

  // Rails and wales.
  const railPts = (side, dy) => {
    const pts = [];
    for (let i = 0; i <= 24; i++) {
      const u = i / 24;
      pts.push(new THREE.Vector3(side * shape.halfBeam(u) * 1.02, shape.sheer(u) + dy, shape.zAt(u)));
    }
    return new THREE.CatmullRomCurve3(pts);
  };
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.TubeGeometry(railPts(side, 0.05), 40, 0.12, 5), trimMat);
    body.add(rail);
  }
  const detail = new THREE.Group();
  detail.name = 'detail';
  body.add(detail);
  addWales(detail, shape, spec, trimMat);
  addBalustrades(detail, shape, trimMat, woodMat);
  addSternGallery(detail, shape, trimMat, spec);

  // Gunports: lids hinge up when a gun is loaded and run out.
  const guns = { port: [], starboard: [] };
  const lidGeo = new THREE.BoxGeometry(0.07, 0.5, 0.6);
  lidGeo.translate(0, 0.25, 0);
  const portHoleGeo = new THREE.PlaneGeometry(0.58, 0.5);
  const carriageGeo = new THREE.BoxGeometry(1.0, 0.42, 0.7);
  const barrelGeo = new THREE.CylinderGeometry(0.13, 0.17, 1.8, 10);
  barrelGeo.rotateZ(Math.PI / 2);
  const holeMat = new THREE.MeshStandardMaterial({ color: '#120a07', emissive: new THREE.Color('#ff7a2a'), emissiveIntensity: spec.ghost ? 0 : 0.25, roughness: 1 });
  const lidMat = new THREE.MeshStandardMaterial({ color: spec.portLidColor || '#7a1e18', roughness: 0.7 });
  if (spec.ghost) { holeMat.emissive.set('#2fe09a'); holeMat.emissiveIntensity = 0.8; }
  const nGuns = spec.guns || 9;
  for (let g = 0; g < nGuns; g++) {
    const u = 0.22 + (0.58 * (g + 0.5)) / nGuns;
    const z = shape.zAt(u);
    // Guns stand on the weather deck and fire through ports cut in the bulwark.
    const y = shape.sheer(u) - 0.6;
    const b = shape.halfBeam(u);
    for (const side of [1, -1]) {
      // Hull flare: sample the actual surface x at this height.
      const th = Math.asin(Math.min(1, Math.pow(Math.max(0, (shape.sheer(u) - y) / (shape.sheer(u) - shape.keel(u))), 1 / 1.6)));
      const x = side * b * Math.pow(Math.cos(th), 0.42) + side * 0.03;
      const hole = new THREE.Mesh(portHoleGeo, holeMat);
      hole.position.set(x, y, z);
      hole.rotation.y = side * Math.PI / 2;
      const lid = new THREE.Mesh(lidGeo, lidMat);
      const hinge = new THREE.Group();
      hinge.position.set(x + side * 0.05, y + 0.25, z);
      lid.position.set(0, -0.5, 0);
      hinge.add(lid);
      const barrel = new THREE.Mesh(barrelGeo, ironMat);
      barrel.position.set(x - side * 0.5, y, z);
      barrel.castShadow = true;
      const carriage = new THREE.Mesh(carriageGeo, woodMat);
      carriage.position.set(x - side * 1.05, shape.sheer(u) - 1.0 + 0.21, z);
      carriage.castShadow = true;
      body.add(hole, hinge, barrel);
      detail.add(carriage);
      const entry = { u, z, y, x, hinge, barrel, side, open: 0, loaded: true, recoil: 0 };
      (side > 0 ? guns.port : guns.starboard).push(entry);
    }
  }

  // Masts, yards and sails.
  const sails = [];
  const masts = [];
  const sailMap = sailTexture(spec.sailColor || '#e6dcc5', spec.emblem || 'none', !!spec.ghost, spec.sailTrim || null);
  const plainMap = sailTexture(spec.sailColor || '#e6dcc5', 'none', !!spec.ghost, spec.sailTrim || null);
  const sailMatMain = sailMaterial(sailMap, { ghost: !!spec.ghost });
  const sailMatPlain = sailMaterial(plainMap, { ghost: !!spec.ghost });
  const deckY = (z) => shape.sheer(z / shape.L + 0.5) - 1.0;
  let first = true;
  for (const m of spec.masts) {
    const mast = new THREE.Group();
    const baseY = deckY(m.z);
    mast.position.set(0, baseY, m.z);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.38, m.height, 10), woodMat);
    pole.position.y = m.height / 2;
    pole.castShadow = true;
    mast.add(pole);
    // Fighting top.
    const top = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.0, 0.25, 10), woodMat);
    top.position.y = m.height * 0.62;
    mast.add(top);
    const yardsGroup = new THREE.Group(); // braces around the mast
    mast.add(yardsGroup);
    const boomGroup = new THREE.Group();
    mast.add(boomGroup);
    for (const sd of m.sails) {
      const mat = first && sd.emblem !== false ? sailMatMain : sailMatPlain;
      if (sd.emblem !== false) first = false;
      const sail = new Sail({ kind: sd.kind, width: sd.width, height: sd.height, material: mat, cloth: spec.cloth !== false });
      if (sd.kind === 'square') {
        const yard = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, sd.width * 1.08, 6), woodMat);
        yard.rotation.z = Math.PI / 2;
        yard.position.set(0, sd.y, 0.35);
        sail.mesh.position.set(0, sd.y, 0.45);
        yardsGroup.add(yard, sail.mesh);
      } else if (sd.kind === 'gaff') {
        // Fore-and-aft sail aft of the mast: sail x axis runs aft (−z).
        const gaff = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, sd.width, 6), woodMat);
        gaff.rotation.x = Math.PI / 2;
        gaff.position.set(0, sd.y, -sd.width / 2);
        const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, sd.width * 1.05, 6), woodMat);
        boom.rotation.x = Math.PI / 2;
        boom.position.set(0, sd.y - sd.height, -sd.width / 2);
        sail.mesh.rotation.y = Math.PI / 2;
        sail.mesh.position.set(0, sd.y, -sd.width / 2);
        boomGroup.add(gaff, boom, sail.mesh);
      } else if (sd.kind === 'lateen') {
        // A long yard slung across the mizzen, high aft and low forward, with a triangular sail.
        const tilt = new THREE.Group();
        tilt.position.set(0, sd.y, 0);
        tilt.rotation.x = -0.95;
        const yard = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, sd.height * 1.15, 6), woodMat);
        yard.position.set(0, -sd.height * 0.35, 0);
        tilt.add(yard);
        sail.mesh.rotation.y = Math.PI / 2;
        sail.mesh.position.set(0, sd.height * 0.2, -sd.width / 2 + 0.2);
        tilt.add(sail.mesh);
        boomGroup.add(tilt);
      }
      sails.push({ sail, def: sd, mast: m });
    }
    // Shrouds with ratlines climbing to the top, plus topmast shrouds.
    const b = shape.halfBeam(m.z / shape.L + 0.5);
    mast.add(buildRatlines(m, b, ropeMat));
    // Crosstrees and a masthead truck.
    const tree = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.14, 0.2), woodMat);
    tree.position.y = m.height * 0.86;
    mast.add(tree);
    const truck = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), trimMat);
    truck.position.y = m.height + 0.2;
    mast.add(truck);
    body.add(mast);
    masts.push({ group: mast, yards: yardsGroup, boom: boomGroup, def: m, top: m.height });
  }

  // Bowsprit and jib.
  let jib = null;
  if (spec.bowsprit) {
    const bz = shape.zAt(1);
    const by = shape.sheer(1) - 0.4;
    const bs = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.25, spec.bowsprit, 8), woodMat);
    bs.rotation.x = Math.PI / 2 - 0.28;
    bs.position.set(0, by + Math.sin(0.28) * spec.bowsprit / 2, bz + Math.cos(0.28) * spec.bowsprit / 2 - 0.5);
    body.add(bs);
    const fore = masts[0];
    if (fore) {
      const tip = new THREE.Vector3(0, by + Math.sin(0.28) * spec.bowsprit, bz + Math.cos(0.28) * spec.bowsprit - 0.6);
      const head = new THREE.Vector3(0, fore.group.position.y + fore.top * 0.8, fore.def.z);
      const stayGeo = new THREE.BufferGeometry().setFromPoints([tip, head]);
      body.add(new THREE.Line(stayGeo, ropeMat));
      const luff = tip.distanceTo(head);
      jib = new Sail({ kind: 'jib', width: luff * 0.34, height: luff * 0.8, material: sailMatPlain, cloth: spec.cloth !== false, cols: 7, rows: 9 });
      // Orient: sail local y runs down the stay from the head toward the tip.
      const holder = new THREE.Group();
      holder.position.copy(head);
      const dir = tip.clone().sub(head).normalize();
      holder.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
      holder.rotateY(Math.PI / 2);
      jib.mesh.position.set(jib.width / 2, 0, 0);
      holder.add(jib.mesh);
      const swing = new THREE.Group();
      swing.add(holder);
      body.add(swing);
      sails.push({ sail: jib, def: { kind: 'jib' }, mast: null, holder: swing });
    }
    // Spritsail: a square sail on a yard slung under the bowsprit.
    if (spec.spritsail) {
      const sp = spec.spritsail;
      const d = spec.bowsprit * 0.62;
      const holder = new THREE.Group();
      holder.position.set(0, by + Math.sin(0.28) * d - 0.3, bz + Math.cos(0.28) * d - 0.5);
      const yard = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, sp.width * 1.08, 6), woodMat);
      yard.rotation.z = Math.PI / 2;
      holder.add(yard);
      const sail = new Sail({ kind: 'square', width: sp.width, height: sp.height, material: sailMatPlain, cloth: spec.cloth !== false, cols: 7, rows: 5 });
      sail.mesh.position.set(0, 0, 0.1);
      holder.add(sail.mesh);
      body.add(holder);
      sails.push({ sail, def: { kind: 'square', ...sp }, mast: null });
    }
  }

  // Galleon works: a two-tier stern castle with window rows and a lower tier of gunports.
  if (spec.castle && !spec.ghost) addCastleWorks(detail, shape, spec, { trimMat, woodMat, ironMat, lidMat });

  // Figurehead.
  let figure = null;
  if (spec.figurehead) {
    figure = buildFigurehead(spec.figurehead);
    figure.position.set(0, shape.sheer(1) - 1.6, shape.zAt(1) - 0.6);
    figure.scale.setScalar(spec.figureScale || 1.2);
    body.add(figure);
  }

  // Stern windows (lit) and the stern lanterns.
  const lampMat = new THREE.MeshStandardMaterial({ color: '#ffd59a', emissive: new THREE.Color(spec.ghost ? '#3fffb0' : '#ffaa45'), emissiveIntensity: 5 });
  const lanterns = [];
  const sternZ = shape.zAt(0) - 0.1;
  for (const lx of [-1.6, 1.6]) {
    const l = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.22, 0.75, 8), lampMat);
    l.position.set(lx, shape.sheer(0) + 0.7, sternZ + 0.2);
    body.add(l);
    lanterns.push(l);
  }
  const winMat = new THREE.MeshStandardMaterial({ color: '#2a1a0d', emissive: new THREE.Color(spec.ghost ? '#2fe09a' : '#ff9a40'), emissiveIntensity: 1.2 });
  const winRows = spec.castle ? [1.6, 3.4] : [1.6];
  for (const drop of winRows) {
    for (let i = -2; i <= 2; i++) {
      const w = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.85), winMat);
      w.position.set(i * 1.1, shape.sheer(0) - drop, sternZ - 0.02);
      w.rotation.y = Math.PI;
      body.add(w);
    }
  }
  if (spec.castle && !spec.ghost) {
    // The great poop lantern over the taffrail.
    const big = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.3, 1.1, 8), lampMat);
    big.position.set(0, shape.sheer(0) + 1.1, sternZ + 0.1);
    body.add(big);
    lanterns.push(big);
    // Side windows along both tiers of the castle.
    for (const side of [-1, 1]) {
      for (const drop of [1.3, 2.9]) {
        for (let k = 0; k < 4; k++) {
          const u = 0.04 + k * 0.045;
          const y = shape.sheer(u) - drop;
          if (y < shape.sheer(0.3) - 0.8 + (drop > 2 ? -1.6 : 0)) continue;
          const w = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.7), winMat);
          w.position.set(side * (hullX(shape, u, y) + 0.04), y, shape.zAt(u));
          w.rotation.y = side * Math.PI / 2;
          body.add(w);
        }
      }
    }
  }
  const deckLamp = new THREE.Mesh(new THREE.SphereGeometry(0.25, 8, 6), lampMat);
  deckLamp.position.set(0, deckY(shape.L * 0.3) + 2.4, shape.L * 0.3);
  body.add(deckLamp);
  lanterns.push(deckLamp);

  // Flag at the main masthead.
  let flag = null;
  const mainMast = masts[spec.mainIndex ?? masts.length - 1];
  if (mainMast) {
    const fg = new THREE.PlaneGeometry(2.6, 1.6, 8, 4);
    fg.translate(-1.3, 0, 0);
    const fm = new THREE.MeshStandardMaterial({ color: spec.flagColor || '#141414', side: THREE.DoubleSide, roughness: 0.9, transparent: !!spec.ghost, opacity: spec.ghost ? 0.7 : 1 });
    flag = new THREE.Mesh(fg, fm);
    flag.position.set(0, mainMast.top + 0.6, 0);
    mainMast.group.add(flag);
    flag.userData.base = fg.attributes.position.array.slice();
  }
  // Masthead pennants on every mast (the HUD's wind-rose pennant mirrors the fore).
  const pennantMat = new THREE.MeshStandardMaterial({ color: spec.ghost ? '#2fe09a' : '#9c1f1a', side: THREE.DoubleSide, roughness: 0.9 });
  const pennants = [];
  masts.forEach((m, i) => {
    const pg = new THREE.PlaneGeometry(i === 0 ? 5 : 3.6, 0.32, 12, 1);
    pg.translate(i === 0 ? -2.5 : -1.8, 0, 0);
    const pn = new THREE.Mesh(pg, pennantMat);
    pn.position.set(0, m.top + (m === mainMast ? 1.6 : 0.4), 0);
    pn.userData.base = pg.attributes.position.array.slice();
    m.group.add(pn);
    pennants.push(pn);
  });
  const pennant = pennants[0] || null;

  // Stern ensign on a flagstaff over the taffrail.
  const staffH = 4.2;
  const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, staffH, 6), woodMat);
  staff.position.set(0, shape.sheer(0) + staffH / 2, shape.zAt(0) - 0.4);
  staff.rotation.x = -0.35;
  body.add(staff);
  const eg = new THREE.PlaneGeometry(2.4, 1.5, 8, 4);
  eg.translate(-1.2, 0, 0);
  const ensign = new THREE.Mesh(eg, new THREE.MeshStandardMaterial({ color: spec.flagColor || '#141414', side: THREE.DoubleSide, roughness: 0.9, transparent: !!spec.ghost, opacity: spec.ghost ? 0.7 : 1 }));
  ensign.userData.base = eg.attributes.position.array.slice();
  const ensignHolder = new THREE.Group();
  ensignHolder.position.set(0, shape.sheer(0) + staffH * 0.92, shape.zAt(0) - 0.4 - Math.sin(0.35) * staffH * 0.45);
  ensignHolder.add(ensign);
  body.add(ensignHolder);
  if (flag && spec.flagEmblem) {
    const fmap = flagTexture(spec.flagColor || '#141414', spec.flagEmblem);
    flag.material.map = fmap; flag.material.color.set('#ffffff'); flag.material.needsUpdate = true;
    ensign.material.map = fmap; ensign.material.color.set('#ffffff'); ensign.material.needsUpdate = true;
  }

  // Stays fore and aft.
  body.add(buildStays(masts, shape, spec, ropeMat));

  // Rudder on the sternpost, hinged so it swings with the helm.
  const rudder = new THREE.Group();
  rudder.position.set(0, 0, shape.zAt(0) - 0.15);
  // The blade hangs below the waterline off the sternpost; only the stock shows.
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.22, spec.draft, 0.95), woodMat);
  blade.position.set(0, -spec.draft / 2 - 0.35, -0.3);
  blade.castShadow = true;
  rudder.add(blade);
  const tiller = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.12, 0.12), ironMat);
  tiller.position.set(0, spec.freeboard * 0.3, -0.1);
  rudder.add(tiller);
  body.add(rudder);

  // The helm: a spoked wheel on the quarterdeck.
  let wheel = null;
  if (spec.wheel !== false && !spec.ghost) {
    wheel = buildWheel(woodMat, brassMat);
    const wz = shape.zAt(0.17);
    wheel.position.set(0, shape.sheer(0.17) - 1.0 + 1.25, wz);
    detail.add(wheel);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.2, 0.3), woodMat);
    post.position.set(0, shape.sheer(0.17) - 1.0 + 0.6, wz - 0.2);
    detail.add(post);
  }

  // Deck furniture and brass lanterns.
  const deckLanterns = addDeckFurniture(detail, shape, spec, { woodMat, ironMat, brassMat, lampMat, deckMat });
  lanterns.push(...deckLanterns);

  // Crew.
  const crew = spec.crew ? buildCrew(detail, shape, masts, guns, spec.crew) : [];

  root.userData = { spec };
  return {
    root, body, hull, deck, shape, guns, sails, masts, jib, figure, flag, pennant, pennants, ensign, lanterns, lampMat, winMat, rudder, wheel, crew, detail,
    materials: { hull: hullMat, trim: trimMat, deck: deckMat, sail: sailMatMain, sailPlain: sailMatPlain, lid: lidMat, hole: holeMat, rib: ribMat },
    sailMaps: { main: sailMap, plain: plainMap },
  };
}

// ---------- Close-up craft ----------

/** x of the hull surface at station u and height y (port side positive). */
function hullX(shape, u, y) {
  const s = shape.sheer(u), k = shape.keel(u), b = shape.halfBeam(u);
  const f = Math.max(0, Math.min(1, (s - y) / Math.max(0.01, s - k)));
  const th = Math.asin(Math.pow(f, 1 / 1.6));
  return b * Math.pow(Math.max(0, Math.cos(th)), 0.42);
}

/** Gilded (or tarred) wales: strakes standing proud of the planking. */
function addWales(group, shape, spec, mat) {
  for (const drop of [1.28, 2.15]) {
    for (const side of [-1, 1]) {
      const pts = [];
      for (let i = 0; i <= 28; i++) {
        const u = 0.03 + (i / 28) * 0.9;
        const y = shape.sheer(u) - drop;
        pts.push(new THREE.Vector3(side * (hullX(shape, u, y) + 0.06), y, shape.zAt(u)));
      }
      const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, drop < 2 ? 0.1 : 0.07, 5), mat);
      group.add(m);
    }
  }
}

/**
 * Galleon works: a lower tier of gunports with run-out guns between the wales,
 * gilt pilasters between the stern-castle windows, and castle mouldings.
 */
function addCastleWorks(group, shape, spec, m) {
  const portGeo = new THREE.PlaneGeometry(0.52, 0.46);
  const lidGeo = new THREE.BoxGeometry(0.06, 0.46, 0.56);
  lidGeo.translate(0, 0.23, 0);
  const barrelGeo = new THREE.CylinderGeometry(0.12, 0.15, 1.2, 8);
  barrelGeo.rotateZ(Math.PI / 2);
  const holeMat = new THREE.MeshStandardMaterial({ color: '#0d0805', roughness: 1 });
  const n = spec.lowerGuns || 8;
  for (let i = 0; i < n; i++) {
    const u = 0.27 + (0.5 * (i + 0.5)) / n;
    const y = shape.sheer(u) - 1.72;
    for (const side of [-1, 1]) {
      const x = side * (hullX(shape, u, y) + 0.03);
      const hole = new THREE.Mesh(portGeo, holeMat);
      hole.position.set(x, y, shape.zAt(u));
      hole.rotation.y = side * Math.PI / 2;
      const lid = new THREE.Mesh(lidGeo, m.lidMat);
      lid.position.set(x + side * 0.05, y + 0.23, shape.zAt(u));
      lid.rotation.z = side * 1.25;
      const barrel = new THREE.Mesh(barrelGeo, m.ironMat);
      barrel.position.set(x + side * 0.35, y, shape.zAt(u));
      group.add(hole, lid, barrel);
    }
  }
  // Pilasters on the stern castle sides.
  for (const side of [-1, 1]) {
    for (let k = 0; k <= 4; k++) {
      const u = 0.018 + k * 0.045;
      const top = shape.sheer(u) - 0.5, bot = shape.sheer(u) - 3.6;
      const h = top - bot;
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.1, h, 0.14), m.trimMat);
      const y = (top + bot) / 2;
      p.position.set(side * (hullX(shape, u, y) + 0.07), y, shape.zAt(u));
      group.add(p);
    }
    // Castle and forecastle mouldings.
    for (const [u0, u1, drop] of [[0.0, 0.26, 0.55], [0.0, 0.24, 2.25], [0.84, 0.98, 0.55]]) {
      const pts = [];
      for (let i = 0; i <= 10; i++) {
        const u = u0 + (i / 10) * (u1 - u0);
        const y = shape.sheer(u) - drop;
        pts.push(new THREE.Vector3(side * (hullX(shape, u, y) + 0.07), y, shape.zAt(u)));
      }
      group.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.07, 4), m.trimMat));
    }
  }
}

/** Turned balusters and a top rail around the quarterdeck and forecastle. */
function addBalustrades(group, shape, mat, woodMat) {
  const posts = [];
  const rails = [];
  const runs = [[0.01, 0.3], [0.82, 0.96]];
  for (const [u0, u1] of runs) {
    for (const side of [-1, 1]) {
      const pts = [];
      const len = (u1 - u0) * shape.L;
      const n = Math.max(3, Math.round(len / 0.55));
      for (let i = 0; i <= n; i++) {
        const u = u0 + (i / n) * (u1 - u0);
        const x = side * shape.halfBeam(u) * 0.98, y = shape.sheer(u), z = shape.zAt(u);
        posts.push([x, y + 0.42, z]);
        pts.push(new THREE.Vector3(x, y + 0.86, z));
      }
      rails.push(new THREE.CatmullRomCurve3(pts));
    }
    // Breast rail across the deck at the inboard end of each raised deck.
    const ue = u0 < 0.1 ? u1 : u0;
    const b = shape.halfBeam(ue) * 0.98, y = shape.sheer(ue), z = shape.zAt(ue);
    const n = Math.round((2 * b) / 0.55);
    for (let i = 1; i < n; i++) {
      const x = -b + (2 * b * i) / n;
      if (Math.abs(x) < 0.9) continue; // the gangway steps
      posts.push([x, y + 0.42 - 0.6, z]);
    }
    rails.push(new THREE.LineCurve3(new THREE.Vector3(-b, y + 0.26, z), new THREE.Vector3(b, y + 0.26, z)));
  }
  const postGeo = new THREE.CylinderGeometry(0.045, 0.06, 0.84, 6);
  const inst = new THREE.InstancedMesh(postGeo, mat, posts.length);
  const m4 = new THREE.Matrix4();
  posts.forEach((p, i) => { m4.makeTranslation(p[0], p[1], p[2]); inst.setMatrixAt(i, m4); });
  inst.castShadow = true;
  group.add(inst);
  for (const c of rails) group.add(new THREE.Mesh(new THREE.TubeGeometry(c, 24, 0.07, 5), mat));
  // Steps up to the quarterdeck.
  const step = new THREE.BoxGeometry(1.6, 0.18, 0.42);
  const ue = 0.3, y0 = shape.sheer(ue) - 1.0, z0 = shape.zAt(ue);
  const rise = shape.sheer(0.29) - shape.sheer(0.31) + 0.6;
  for (let i = 0; i < 4; i++) {
    const s = new THREE.Mesh(step, woodMat);
    s.position.set(0, y0 + 0.15 + (i * rise) / 4, z0 + 1.6 - i * 0.42);
    group.add(s);
  }
}

/** Stern gallery: gilt frames, mullions, a carved crest and quarter galleries. */
function addSternGallery(group, shape, mat, spec) {
  const z = shape.zAt(0) - 0.06;
  const s = shape.sheer(0);
  const w = shape.halfBeam(0) * 1.6;
  for (const y of [s - 1.05, s - 2.15]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(w, 0.14, 0.12), mat);
    band.position.set(0, y, z);
    group.add(band);
  }
  for (let i = -3; i <= 3; i++) {
    const mul = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.1, 0.12), mat);
    mul.position.set(i * 0.55 * (w / 3.3), s - 1.6, z);
    group.add(mul);
  }
  // Carved crest: a gilt fan over the taffrail.
  const crest = new THREE.Mesh(new THREE.CircleGeometry(1.3, 20, 0, Math.PI), mat);
  crest.position.set(0, s - 0.2, z - 0.02);
  crest.rotation.y = Math.PI;
  group.add(crest);
  for (const side of [-1, 1]) {
    const gal = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.3, 2.0), new THREE.MeshStandardMaterial({ color: '#241f1b', roughness: 0.7 }));
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.1, 2.1), mat);
    cap.position.set(side * (shape.halfBeam(0.04) + 0.2), s - 0.92, shape.zAt(0.05));
    group.add(cap);
    gal.position.set(side * (shape.halfBeam(0.04) + 0.2), s - 1.6, shape.zAt(0.05));
    group.add(gal);
  }
}

/** Shrouds with ratlines, in a mast's local frame (deck at y = 0, rail at y ≈ 1). */
function buildRatlines(m, halfBeam, ropeMat) {
  const pos = [];
  const seg = (a, b) => pos.push(a[0], a[1], a[2], b[0], b[1], b[2]);
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const topY = m.height * 0.62;
  for (const side of [-1, 1]) {
    // Lower shrouds from the channels to the fighting top.
    const lows = [], highs = [];
    for (let k = 0; k < 4; k++) {
      const zk = -1.6 + k * 0.75;
      lows.push([side * (halfBeam + 0.35), 0.9, zk]);
      highs.push([side * 1.0, topY, zk * 0.25]);
    }
    for (let k = 0; k < 4; k++) seg(lows[k], highs[k]);
    const rungs = Math.floor((topY - 1) / 0.5);
    for (let r = 1; r < rungs; r++) {
      const t = r / rungs;
      for (let k = 0; k < 3; k++) seg(lerp(lows[k], highs[k], t), lerp(lows[k + 1], highs[k + 1], t));
    }
    // Topmast shrouds from the top's edge to the crosstrees.
    const tl = [[side * 1.15, topY, -0.4], [side * 1.15, topY, 0.4]];
    const th = [[side * 0.2, m.height * 0.86, -0.1], [side * 0.2, m.height * 0.86, 0.1]];
    seg(tl[0], th[0]); seg(tl[1], th[1]);
    const r2 = Math.floor((m.height * 0.86 - topY) / 0.5);
    for (let r = 1; r < r2; r++) seg(lerp(tl[0], th[0], r / r2), lerp(tl[1], th[1], r / r2));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const lines = new THREE.LineSegments(geo, ropeMat);
  lines.name = 'ratlines';
  return lines;
}

/** Fore-and-aft stays and backstays in body space. */
function buildStays(masts, shape, spec, ropeMat) {
  const pos = [];
  const at = (m, h) => [0, m.group.position.y + h, m.def.z];
  for (let i = 1; i < masts.length; i++) {
    const a = masts[i], f = masts[i - 1];
    const p1 = at(a, a.top * 0.62), p2 = at(f, 1.2);
    pos.push(...p1, ...p2);
    const q1 = at(a, a.top * 0.86), q2 = at(f, f.top * 0.62);
    pos.push(...q1, ...q2);
  }
  for (const m of masts) {
    for (const side of [-1, 1]) {
      const u = Math.max(0.05, (m.def.z - 7) / shape.L + 0.5);
      pos.push(0, m.group.position.y + m.top * 0.86, m.def.z, side * shape.halfBeam(u), shape.sheer(u) + 0.1, shape.zAt(u));
    }
  }
  // Bowsprit stays down to the stem and the forestay to the fore top.
  if (spec.bowsprit && masts[0]) {
    const tip = [0, shape.sheer(1) - 0.4 + Math.sin(0.28) * spec.bowsprit * 0.9, shape.zAt(1) + Math.cos(0.28) * spec.bowsprit * 0.9 - 0.6];
    pos.push(...tip, 0, shape.sheer(1) - 2.4, shape.zAt(1) - 0.3);
    pos.push(...tip, ...at(masts[0], masts[0].top * 0.62));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const l = new THREE.LineSegments(geo, ropeMat);
  l.name = 'stays';
  return l;
}

function buildWheel(woodMat, brassMat) {
  const g = new THREE.Group();
  g.name = 'helmWheel';
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.05, 6, 28), woodMat);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.025, 4, 20), brassMat);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.22, 10), brassMat);
  hub.rotation.x = Math.PI / 2;
  g.add(rim, ring, hub);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 1.75, 5), woodMat);
    spoke.rotation.z = a;
    spoke.position.set(Math.sin(-a) * 0.0, 0, 0);
    g.add(spoke);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 4), woodMat);
    knob.position.set(-Math.sin(a) * 0.88, Math.cos(a) * 0.88, 0);
    g.add(knob);
  }
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

/** Hatches, capstan, barrels, the ship's boat and brass deck lanterns. Returns the lantern glass meshes. */
function addDeckFurniture(group, shape, spec, m) {
  const deckAt = (u) => shape.sheer(u) - 1.0;
  if (spec.ghost) return [];
  // Main hatch grating.
  const hatchU = 0.52;
  const hatch = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.3, 2.6), m.woodMat);
  hatch.position.set(0, deckAt(hatchU) + 0.15, shape.zAt(hatchU));
  group.add(hatch);
  const grid = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 2.3, 1, 1), new THREE.MeshStandardMaterial({ map: gratingTexture(), roughness: 0.9 }));
  grid.rotation.x = -Math.PI / 2;
  grid.position.set(0, deckAt(hatchU) + 0.31, shape.zAt(hatchU));
  group.add(grid);
  // Capstan.
  const capU = 0.36;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 0.95, 10), m.woodMat);
  cap.position.set(0, deckAt(capU) + 0.48, shape.zAt(capU));
  group.add(cap);
  for (let i = 0; i < 4; i++) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.07, 0.07), m.woodMat);
    bar.position.copy(cap.position).y += 0.32;
    bar.rotation.y = (i / 4) * Math.PI;
    group.add(bar);
  }
  // Water casks lashed by the foremast.
  const caskGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.85, 10);
  for (let i = 0; i < 5; i++) {
    const c = new THREE.Mesh(caskGeo, m.woodMat);
    const u = 0.7 + (i % 3) * 0.018;
    c.position.set((i < 3 ? 1 : -1) * (shape.halfBeam(u) - 1.0 - (i % 2) * 0.7), deckAt(u) + 0.43, shape.zAt(u));
    c.castShadow = true;
    group.add(c);
  }
  // The ship's boat, keel up between the masts.
  if (spec.length >= 26) {
    const { geo } = buildHullGeometry({ length: 6.4, beam: 1.9, freeboard: 0.55, draft: 0.45, sternRise: 0.15, bowRise: 0.2, transom: 0.6 }, 12, 5);
    const boat = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: plankTexture(), color: '#8a6a48', vertexColors: true, roughness: 0.85 }));
    boat.position.set(0, deckAt(0.45) + 1.25, shape.zAt(0.45));
    boat.rotation.z = Math.PI;
    boat.castShadow = true;
    group.add(boat);
  }
  // Brass deck lanterns on the quarterdeck rail corners and at the bow.
  const glass = [];
  const lampSpots = [[0.29, 1], [0.29, -1], [0.9, 1]];
  for (const [u, side] of lampSpots) {
    const x = side * (shape.halfBeam(u) * 0.92);
    const y = shape.sheer(u) + 0.9;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.5, 5), m.brassMat);
    post.position.set(x, y + 0.25, shape.zAt(u));
    const cage = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.42, 6, 1, true), m.brassMat);
    cage.position.set(x, y + 0.7, shape.zAt(u));
    const g = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.36, 6), m.lampMat);
    g.position.copy(cage.position);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.2, 6), m.brassMat);
    roof.position.set(x, y + 1.0, shape.zAt(u));
    group.add(post, cage, g, roof);
    glass.push(g);
  }
  return glass;
}

let gratingTex = null;
function gratingTexture() {
  if (gratingTex) return gratingTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#120c08'; g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#8a6c4a';
  for (let i = 0; i < 64; i += 8) { g.fillRect(i, 0, 3, 64); g.fillRect(0, i, 64, 3); }
  gratingTex = new THREE.CanvasTexture(c);
  gratingTex.colorSpace = THREE.SRGBColorSpace;
  gratingTex.wrapS = gratingTex.wrapT = THREE.RepeatWrapping;
  gratingTex.repeat.set(3, 4);
  gratingTex.userData.shared = true;
  return gratingTex;
}

/** A flag cloth with the crest painted on it. */
export function flagTexture(color, emblem) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 160;
  const g = c.getContext('2d');
  g.fillStyle = color; g.fillRect(0, 0, 256, 160);
  g.fillStyle = '#eee3c9'; g.strokeStyle = '#eee3c9';
  drawEmblem(g, emblem, 128, 84, 48);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------- Crew ----------

const SHIRTS = ['#d9d2c1', '#7a2a22', '#2f4a6b', '#c9b48a', '#3d3a35', '#5a6b3a'];
const TROUSERS = ['#2b2e33', '#4a3f33', '#cfc7b4', '#3b3127'];
const SKIN = ['#c99b7a', '#8d5b3e', '#e0b896', '#6a4330', '#b07a55'];
const HATS = ['tricorn', 'bandana', 'none', 'tricorn', 'bandana'];

/** A stylised low-poly sailor. Parts are named for posing. */
export function buildSailor(i) {
  const pick = (a, k = 0) => a[(i * 7 + k * 3) % a.length];
  const shirt = new THREE.MeshStandardMaterial({ color: pick(SHIRTS), roughness: 0.9 });
  const trousers = new THREE.MeshStandardMaterial({ color: pick(TROUSERS, 1), roughness: 0.9 });
  const skin = new THREE.MeshStandardMaterial({ color: pick(SKIN, 2), roughness: 0.7 });
  const dark = new THREE.MeshStandardMaterial({ color: '#141210', roughness: 0.8 });
  const g = new THREE.Group();
  const hips = new THREE.Group(); hips.position.y = 0.88;
  g.add(hips);
  const legs = [];
  for (const s of [-1, 1]) {
    const leg = new THREE.Group(); leg.position.set(s * 0.1, 0, 0);
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.46, 0.17), trousers); thigh.position.y = -0.23;
    const knee = new THREE.Group(); knee.position.y = -0.46;
    const shin = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.42, 0.15), trousers); shin.position.y = -0.21;
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.26), dark); boot.position.set(0, -0.42, 0.04);
    knee.add(shin, boot);
    leg.add(thigh, knee);
    hips.add(leg);
    legs.push({ leg, knee });
  }
  const torso = new THREE.Group(); hips.add(torso);
  const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.17, 0.6, 6), shirt); chest.position.y = 0.3;
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.175, 0.08, 6), dark); belt.position.y = 0.03;
  torso.add(chest, belt);
  const head = new THREE.Group(); head.position.y = 0.72; torso.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), skin); skull.scale.set(1, 1.12, 1);
  head.add(skull);
  const hat = pick(HATS, 4);
  if (hat === 'tricorn') {
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.05, 3), dark); brim.position.y = 0.1; brim.rotation.y = Math.PI;
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.12, 8), dark); crown.position.y = 0.16;
    head.add(brim, crown);
  } else if (hat === 'bandana') {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.128, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: pick(['#8c2a22', '#2f4a6b', '#d9c9a0'], 5), roughness: 0.9 }));
    cap.position.y = 0.02;
    head.add(cap);
  }
  const arms = [];
  for (const s of [-1, 1]) {
    const shoulder = new THREE.Group(); shoulder.position.set(s * 0.26, 0.56, 0);
    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.32, 0.11), shirt); upper.position.y = -0.16;
    const elbow = new THREE.Group(); elbow.position.y = -0.32;
    const fore = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.3, 0.1), skin); fore.position.y = -0.15;
    elbow.add(fore);
    shoulder.add(upper, elbow);
    torso.add(shoulder);
    arms.push({ shoulder, elbow });
  }
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  g.userData = { hips, torso, head, legs, arms };
  return g;
}

/** Pose a sailor for a role (static part of the pose). */
function poseSailor(s, role) {
  const { hips, torso, legs, arms } = s.userData;
  if (role === 'helm') {
    for (const a of arms) { a.shoulder.rotation.x = -1.15; a.elbow.rotation.x = -0.4; }
  } else if (role === 'gunner') {
    hips.position.y = 0.6;
    for (const l of legs) { l.leg.rotation.x = -1.1; l.knee.rotation.x = 1.6; }
    torso.rotation.x = 0.35;
    for (const a of arms) { a.shoulder.rotation.x = -0.9; a.elbow.rotation.x = -0.5; }
  } else if (role === 'rigger') {
    arms[0].shoulder.rotation.x = -2.7; arms[1].shoulder.rotation.x = -2.2;
    legs[0].leg.rotation.x = -0.6; legs[0].knee.rotation.x = 0.9;
  } else if (role === 'lookout') {
    arms[1].shoulder.rotation.set(-2.0, 0, 0.6); arms[1].elbow.rotation.x = -1.8;
  } else if (role === 'bosun') {
    for (const a of arms) { a.shoulder.rotation.z = (a === arms[0] ? -1 : 1) * 0.5; a.elbow.rotation.x = -1.2; }
  } else if (role === 'hauler') {
    torso.rotation.x = -0.25;
    for (const a of arms) { a.shoulder.rotation.x = -1.9; a.elbow.rotation.x = -0.3; }
    legs[0].leg.rotation.x = -0.4; legs[1].leg.rotation.x = 0.3;
  }
}

/** Place a crew about the deck and rigging. Returns [{group, role, gun?, phase}]. */
function buildCrew(group, shape, masts, guns, count) {
  const deckAt = (u) => shape.sheer(u) - 1.0;
  const crew = [];
  const place = (role, x, y, z, ry, extra = {}) => {
    const s = buildSailor(crew.length);
    poseSailor(s, role);
    s.position.set(x, y, z);
    s.rotation.y = ry;
    group.add(s);
    crew.push({ group: s, role, base: s.position.clone(), baseRy: ry, phase: crew.length * 1.37, ...extra });
  };
  // Helmsman behind the wheel, facing forward.
  place('helm', 0, deckAt(0.13), shape.zAt(0.13), 0);
  // Gun crews at the broadside.
  const gp = guns.port, gs = guns.starboard;
  for (const [g, side] of [[gp[2], 1], [gp[6], 1], [gs[3], -1], [gs[7], -1]]) {
    if (!g) continue;
    place('gunner', g.x - side * 2.0, deckAt(g.u), g.z + 0.5, side * Math.PI / 2, { gun: g });
  }
  // Riggers climbing the fore shrouds, a lookout in the fore top.
  const fore = masts[0];
  if (fore) {
    const b = shape.halfBeam(fore.def.z / shape.L + 0.5);
    const topY = fore.top * 0.62;
    for (const [side, t] of [[1, 0.42], [-1, 0.68]]) {
      const x = side * ((b + 0.35) + (1.0 - (b + 0.35)) * t) - side * 0.25;
      const y = fore.group.position.y + 0.9 + (topY - 0.9) * t - 0.9;
      place('rigger', x, y, fore.def.z - 0.4, side * -Math.PI / 2);
    }
    place('lookout', 0.4, fore.group.position.y + topY + 0.12, fore.def.z, 0);
  }
  place('bosun', 0.6, deckAt(0.86), shape.zAt(0.86), Math.PI);
  if (masts[1]) place('hauler', -1.4, deckAt(masts[1].def.z / shape.L + 0.5), masts[1].def.z + 1.2, -0.6);
  return crew.slice(0, count);
}

/** Flutter a flag/pennant plane toward a wind direction given in the mast's local frame. */
export function flutter(mesh, t, windLocalAngle, strength) {
  if (!mesh) return;
  mesh.rotation.y = windLocalAngle;
  const base = mesh.userData.base;
  const p = mesh.geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = base[i * 3];
    const d = -x; // distance from the hoist
    p.setZ(i, Math.sin(t * 9 + d * 1.8) * 0.12 * d * (0.4 + strength));
    p.setY(i, base[i * 3 + 1] - d * 0.04 * (1 - strength));
  }
  p.needsUpdate = true;
}

/** Brigantine rig used by the player. */
/**
 * The player's ship: a three-masted, galleon-built man-of-war. Square courses,
 * topsails and topgallants on the fore and main, a lateen mizzen, a spritsail
 * under the bowsprit, a two-tier stern castle and two tiers of guns.
 * (Exported under its old name so saves and callers stay valid.)
 */
export function brigantineSpec(look) {
  return {
    length: 38, beam: 10.4, freeboard: 3.6, draft: 3.2, sternRise: 5.2, bowRise: 2.0, transom: 0.82,
    guns: 9, lowerGuns: 8, bowsprit: 15, cloth: true, castle: true, mainIndex: 1,
    figurehead: look.figurehead, figureScale: 1.5, crew: 10,
    hullColor: look.hullColor, trimColor: look.trimColor, trimMetal: look.trimMetal, frieze: look.frieze,
    sailColor: look.sailColor, sailTrim: look.sailTrim, emblem: look.emblem, flagColor: look.flagColor, flagEmblem: look.emblem,
    spritsail: { width: 9, height: 4 },
    masts: [
      { z: 11.5, height: 30, sails: [
        { kind: 'square', width: 13, height: 6.6, y: 10.5, emblem: false },
        { kind: 'square', width: 11, height: 6, y: 17.4, emblem: false },
        { kind: 'square', width: 8, height: 4, y: 23.6, emblem: false },
      ] },
      { z: 0, height: 35, sails: [
        { kind: 'square', width: 15, height: 7.4, y: 12 },
        { kind: 'square', width: 12.5, height: 6.6, y: 19.8, emblem: false },
        { kind: 'square', width: 9, height: 4.4, y: 26.8, emblem: false },
      ] },
      { z: -11.5, height: 22, sails: [
        { kind: 'gaff', width: 9.5, height: 10, y: 13.5 },
        { kind: 'square', width: 6.5, height: 3.6, y: 18.5, emblem: false },
      ] },
    ],
  };
}
