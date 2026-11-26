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
export function sailTexture(color, emblem, tattered = false) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = color;
  g.fillRect(0, 0, 256, 256);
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
  const ink = isLight(color) ? '#1b1715' : '#e9e1cf';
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
  return { halfBeam, sheer, keel, zAt, L, B };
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
    if (y < 0.35) col.push(0.16, 0.12, 0.1);
    else if (Math.abs(y - (spec.freeboard - 1.55)) < 0.18) col.push(0.35, 0.3, 0.27);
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
    idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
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
        : (i, j) => i === 0;
    this.cloth = new Cloth(cols, rows, width, height, pin);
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
      if (kind === 'jib' && i + 1 > (cols - 1) * ((j + 1) / (rows - 1)) + 0.01) continue;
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
export function sailMaterial(map, { ghost = false } = {}) {
  const m = new THREE.MeshStandardMaterial({
    map, side: THREE.DoubleSide, roughness: 0.95, metalness: 0,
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
  const gold = new THREE.MeshStandardMaterial({ color: '#c99a3e', metalness: 0.85, roughness: 0.35 });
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
  const hullMat = new THREE.MeshStandardMaterial({
    map: tex, color: spec.hullColor || '#6b4a2f', vertexColors: true, roughness: 0.82, metalness: 0,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: spec.trimColor || '#3b2a1c', roughness: 0.7, metalness: spec.trimMetal ?? 0.1 });
  const deckMat = new THREE.MeshStandardMaterial({ map: tex, color: '#a58a66', roughness: 0.9 });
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

  // Gunports: lids hinge up when a gun is loaded and run out.
  const guns = { port: [], starboard: [] };
  const lidGeo = new THREE.BoxGeometry(0.08, 0.72, 0.8);
  lidGeo.translate(0, 0.36, 0);
  const portHoleGeo = new THREE.PlaneGeometry(0.78, 0.7);
  const barrelGeo = new THREE.CylinderGeometry(0.13, 0.17, 1.8, 10);
  barrelGeo.rotateZ(Math.PI / 2);
  const holeMat = new THREE.MeshStandardMaterial({ color: '#120a07', emissive: new THREE.Color('#ff7a2a'), emissiveIntensity: spec.ghost ? 0 : 0.25, roughness: 1 });
  const lidMat = new THREE.MeshStandardMaterial({ color: spec.portLidColor || '#7a1e18', roughness: 0.7 });
  if (spec.ghost) { holeMat.emissive.set('#2fe09a'); holeMat.emissiveIntensity = 0.8; }
  const nGuns = spec.guns || 9;
  for (let g = 0; g < nGuns; g++) {
    const u = 0.22 + (0.58 * (g + 0.5)) / nGuns;
    const z = shape.zAt(u);
    const y = shape.sheer(u) - 1.45;
    const b = shape.halfBeam(u);
    for (const side of [1, -1]) {
      // Hull flare: sample the actual surface x at this height.
      const th = Math.asin(Math.min(1, Math.pow(Math.max(0, (shape.sheer(u) - y) / (shape.sheer(u) - shape.keel(u))), 1 / 1.6)));
      const x = side * b * Math.pow(Math.cos(th), 0.42) + side * 0.03;
      const hole = new THREE.Mesh(portHoleGeo, holeMat);
      hole.position.set(x, y, z);
      hole.rotation.y = side * Math.PI / 2;
      const lid = new THREE.Mesh(lidGeo, lidMat);
      lid.position.set(x + side * 0.05, y + 0.36, z);
      lid.geometry = lidGeo;
      const hinge = new THREE.Group();
      hinge.position.set(x + side * 0.05, y + 0.36, z);
      lid.position.set(0, -0.72, 0);
      hinge.add(lid);
      const barrel = new THREE.Mesh(barrelGeo, ironMat);
      barrel.position.set(x - side * 0.5, y, z);
      barrel.castShadow = true;
      body.add(hole, hinge, barrel);
      const entry = { u, z, y, x, hinge, barrel, side, open: 0, loaded: true, recoil: 0 };
      (side > 0 ? guns.port : guns.starboard).push(entry);
    }
  }

  // Masts, yards and sails.
  const sails = [];
  const masts = [];
  const sailMap = sailTexture(spec.sailColor || '#e6dcc5', spec.emblem || 'none', !!spec.ghost);
  const plainMap = sailTexture(spec.sailColor || '#e6dcc5', 'none', !!spec.ghost);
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
      first = false;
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
      }
      sails.push({ sail, def: sd, mast: m });
    }
    // Shrouds: rope lines from the top down to the rails.
    const rp = [];
    const b = shape.halfBeam(m.z / shape.L + 0.5);
    for (const side of [-1, 1]) {
      for (let k = -1; k <= 1; k++) {
        rp.push(0, m.height * 0.62, 0, side * b, 0.9, k * 0.9 - 0.6);
      }
    }
    const shroudGeo = new THREE.BufferGeometry();
    shroudGeo.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3));
    mast.add(new THREE.LineSegments(shroudGeo, ropeMat));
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
      jib = new Sail({ kind: 'jib', width: luff * 0.55, height: luff * 0.92, material: sailMatPlain, cloth: spec.cloth !== false, cols: 7, rows: 7 });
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
  }

  // Figurehead.
  let figure = null;
  if (spec.figurehead) {
    figure = buildFigurehead(spec.figurehead);
    figure.position.set(0, shape.sheer(1) - 1.6, shape.zAt(1) - 0.6);
    figure.scale.setScalar(spec.figureScale || 1.2);
    body.add(figure);
  }

  // Stern windows (lit) and the stern lanterns.
  const lampMat = new THREE.MeshStandardMaterial({ color: '#ffd59a', emissive: new THREE.Color(spec.ghost ? '#3fffb0' : '#ffaa45'), emissiveIntensity: 2.6 });
  const lanterns = [];
  const sternZ = shape.zAt(0) - 0.1;
  for (const lx of [-1.6, 1.6]) {
    const l = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.22, 0.75, 8), lampMat);
    l.position.set(lx, shape.sheer(0) + 0.7, sternZ + 0.2);
    body.add(l);
    lanterns.push(l);
  }
  const winMat = new THREE.MeshStandardMaterial({ color: '#2a1a0d', emissive: new THREE.Color(spec.ghost ? '#2fe09a' : '#ff9a40'), emissiveIntensity: 1.2 });
  for (let i = -2; i <= 2; i++) {
    const w = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.8), winMat);
    w.position.set(i * 1.1, shape.sheer(0) - 1.6, sternZ - 0.02);
    w.rotation.y = Math.PI;
    body.add(w);
  }
  const deckLamp = new THREE.Mesh(new THREE.SphereGeometry(0.25, 8, 6), lampMat);
  deckLamp.position.set(0, deckY(shape.L * 0.3) + 2.4, shape.L * 0.3);
  body.add(deckLamp);
  lanterns.push(deckLamp);

  // Flag at the main masthead.
  let flag = null;
  const mainMast = masts[masts.length - 1];
  if (mainMast) {
    const fg = new THREE.PlaneGeometry(2.6, 1.6, 8, 4);
    fg.translate(-1.3, 0, 0);
    const fm = new THREE.MeshStandardMaterial({ color: spec.flagColor || '#141414', side: THREE.DoubleSide, roughness: 0.9, transparent: !!spec.ghost, opacity: spec.ghost ? 0.7 : 1 });
    flag = new THREE.Mesh(fg, fm);
    flag.position.set(0, mainMast.top + 0.6, 0);
    mainMast.group.add(flag);
    flag.userData.base = fg.attributes.position.array.slice();
  }
  // Masthead pennant (the HUD's wind-rose pennant mirrors it).
  const pg = new THREE.PlaneGeometry(4.2, 0.35, 10, 1);
  pg.translate(-2.1, 0, 0);
  const pennant = new THREE.Mesh(pg, new THREE.MeshStandardMaterial({ color: spec.ghost ? '#2fe09a' : '#9c1f1a', side: THREE.DoubleSide, roughness: 0.9 }));
  const foreMast = masts[0];
  if (foreMast) { pennant.position.set(0, foreMast.top + 0.4, 0); foreMast.group.add(pennant); }
  pennant.userData.base = pg.attributes.position.array.slice();

  root.userData = { spec };
  return {
    root, body, hull, deck, shape, guns, sails, masts, jib, figure, flag, pennant, lanterns, lampMat, winMat,
    materials: { hull: hullMat, trim: trimMat, deck: deckMat, sail: sailMatMain, sailPlain: sailMatPlain, lid: lidMat, hole: holeMat, rib: ribMat },
    sailMaps: { main: sailMap, plain: plainMap },
  };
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
export function brigantineSpec(look) {
  return {
    length: 30, beam: 8, freeboard: 3.1, draft: 2.6, sternRise: 1.7, bowRise: 0.9, transom: 0.75,
    guns: 9, bowsprit: 11, cloth: true, figurehead: look.figurehead, figureScale: 1.25,
    hullColor: look.hullColor, trimColor: look.trimColor, trimMetal: look.trimMetal,
    sailColor: look.sailColor, emblem: look.emblem, flagColor: look.flagColor,
    masts: [
      { z: 6.5, height: 24, sails: [
        { kind: 'square', width: 13, height: 6.5, y: 9.2 },
        { kind: 'square', width: 10, height: 5.2, y: 15.4, emblem: false },
        { kind: 'square', width: 7, height: 3.6, y: 20.4, emblem: false },
      ] },
      { z: -4.5, height: 26, sails: [
        { kind: 'gaff', width: 11, height: 12, y: 15.5 },
        { kind: 'square', width: 9, height: 4.8, y: 21, emblem: false },
      ] },
    ],
  };
}
