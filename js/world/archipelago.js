// The procedural Caribbean: islands with beaches, jungle and cliffs, sea
// stacks, palm clusters, coastal watchtowers, sunken-relic buoys and the safe
// harbour of Port Tortuga. Every mesh is built from code; the layout is seeded.
import * as THREE from 'three';
import { makeRng, range } from '../core/rng.js';

const SAND = new THREE.Color('#d8c597');
const WET = new THREE.Color('#9d8a63');
const GRASS = new THREE.Color('#5a8a3c');
const JUNGLE = new THREE.Color('#2d5626');
const ROCK = new THREE.Color('#6d655c');
const DARKROCK = new THREE.Color('#3f3a36');

export const TORTUGA = { x: 0, z: 0, radius: 175, harborAngle: Math.PI * 0.92 };

/** Height profile of an island at local polar (r, a). */
function profile(isl, r, a) {
  const Reff = isl.R * (1 + 0.16 * Math.sin(a * 3 + isl.s1) + 0.09 * Math.sin(a * 7 + isl.s2) + 0.05 * Math.sin(a * 13 + isl.s3));
  const t = r / Reff;
  const beach = isl.beach;
  if (t > 1) return Math.max(-22, -0.9 - (t - 1) * 70);
  if (t > beach) return 1.5 + (-0.9 - 1.5) * ((t - beach) / (1 - beach));
  const u = t / beach;
  const ridge = 0.75 + 0.25 * Math.sin(a * 2 + isl.s3 + r * 0.03) * Math.cos(r * 0.05 + isl.s1);
  const cliff = isl.cliff * Math.max(0, Math.sin(a - isl.s2)) ** 3;
  return 1.5 + (isl.peak - 1.5) * Math.pow(1 - u, 1.25 - cliff * 0.8) * ridge;
}

function islandGeometry(isl, rings = 44, segs = 112) {
  const pos = [], col = [], idx = [];
  const maxR = isl.R * 1.4;
  for (let j = 0; j <= rings; j++) {
    const r = (j / rings) ** 1.15 * maxR;
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const h = profile(isl, r, a);
      pos.push(Math.cos(a) * r, h, Math.sin(a) * r);
    }
  }
  for (let j = 0; j < rings; j++) {
    for (let i = 0; i < segs; i++) {
      const a = j * segs + i, b = j * segs + ((i + 1) % segs);
      const c = (j + 1) * segs + i, d = (j + 1) * segs + ((i + 1) % segs);
      idx.push(a, b, c, b, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const n = geo.attributes.normal;
  const c = new THREE.Color();
  for (let k = 0; k < pos.length / 3; k++) {
    const h = pos[k * 3 + 1];
    const slope = 1 - n.getY(k);
    const jitter = Math.sin(pos[k * 3] * 0.37 + pos[k * 3 + 2] * 0.23) * 0.5 + 0.5;
    if (h < -1.2) c.set('#1f3d3a');
    else if (h < 0.2) c.copy(WET);
    else if (h < 2.4) c.copy(SAND).lerp(WET, Math.max(0, 1 - h / 1.2) * 0.4);
    else c.copy(GRASS).lerp(JUNGLE, Math.min(1, (h - 2.4) / 10 + jitter * 0.3));
    if (slope > 0.35 && h > 1.5) c.lerp(h > 18 ? DARKROCK : ROCK, Math.min(1, (slope - 0.35) * 3));
    col.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return geo;
}

/** A curved, tapering palm trunk along a quadratic bend (built once, instanced). */
function palmTrunkGeometry() {
  const pts = [];
  for (let i = 0; i <= 8; i++) {
    const u = i / 8;
    pts.push(new THREE.Vector3(Math.sin(u * 1.2) * 1.6, u * 9, 0));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const geo = new THREE.TubeGeometry(curve, 10, 0.22, 6, false);
  // Taper toward the crown and add ring bands of colour.
  const p = geo.attributes.position;
  const colors = [];
  const bark = new THREE.Color('#7a6248'), band = new THREE.Color('#574533');
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const u = y / 9;
    const center = curve.getPoint(Math.min(1, Math.max(0, u)));
    const s = 1 - u * 0.45;
    p.setX(i, center.x + (p.getX(i) - center.x) * s);
    p.setZ(i, center.z + (p.getZ(i) - center.z) * s);
    const c = Math.sin(y * 7) > 0.6 ? band : bark;
    colors.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return { geo, top: curve.getPoint(1) };
}

/** A crown of drooping fronds. */
function palmCrownGeometry(top) {
  const pos = [], idx = [], col = [];
  const leaf = new THREE.Color('#3f7a2c'), tip = new THREE.Color('#6b9b3a');
  const fronds = 8;
  for (let f = 0; f < fronds; f++) {
    const a = (f / fronds) * Math.PI * 2 + (f % 2) * 0.2;
    const ca = Math.cos(a), sa = Math.sin(a);
    const base = pos.length / 3;
    const segs = 6;
    for (let s = 0; s <= segs; s++) {
      const u = s / segs;
      const len = u * 5.2;
      const droop = -u * u * 2.6 + u * 0.8;
      const w = Math.sin(u * Math.PI) * 0.75 + 0.05;
      const cx = top.x + ca * len, cy = top.y + droop, cz = top.z + sa * len;
      pos.push(cx - sa * w, cy, cz + ca * w, cx + sa * w, cy - 0.12, cz - ca * w);
      const c = leaf.clone().lerp(tip, u);
      col.push(c.r, c.g, c.b, c.r * 0.85, c.g * 0.85, c.b * 0.85);
    }
    for (let s = 0; s < segs; s++) {
      const k = base + s * 2;
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function seaStackGeometry(rng, h) {
  const geo = new THREE.CylinderGeometry(range(rng, 2.5, 4), range(rng, 6, 9), h, 10, 8);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + 0.25 * Math.sin(y * 0.4 + x) + 0.2 * Math.sin(Math.atan2(z, x) * 3 + y * 0.2);
    p.setX(i, x * k); p.setZ(i, z * k);
  }
  geo.translate(0, h / 2 - 6, 0);
  geo.computeVertexNormals();
  return geo;
}

function watchtower(mats) {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.4, 12, 10), mats.stone);
  base.position.y = 6;
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.0, 1.2, 10), mats.wood);
  deck.position.y = 12.6;
  const roof = new THREE.Mesh(new THREE.ConeGeometry(3.9, 3.6, 10), mats.roof);
  roof.position.y = 16.6;
  const brazier = new THREE.Mesh(new THREE.SphereGeometry(0.7, 10, 8), mats.fire);
  brazier.position.y = 13.8;
  for (let i = 0; i < 4; i++) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.3, 2.8, 0.3), mats.wood);
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    post.position.set(Math.cos(a) * 3.1, 14.4, Math.sin(a) * 3.1);
    g.add(post);
  }
  g.add(base, deck, roof, brazier);
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

/** Port Tortuga: quays, warehouses, a fort, a lighthouse and harbour lamps. */
function buildTortuga(mats, rng) {
  const g = new THREE.Group();
  g.name = 'PortTortuga';
  const ha = TORTUGA.harborAngle;
  const shore = TORTUGA.radius * 0.95;
  const hx = Math.cos(ha), hz = Math.sin(ha);
  // Quay: a long pier out from the shore, and a T-head.
  const pierLen = 70;
  const pier = new THREE.Mesh(new THREE.BoxGeometry(6, 1, pierLen), mats.deck);
  pier.position.set(hx * (shore + pierLen / 2 - 12), 1.6, hz * (shore + pierLen / 2 - 12));
  pier.rotation.y = Math.atan2(hx, hz);
  g.add(pier);
  const head = new THREE.Mesh(new THREE.BoxGeometry(34, 1, 6), mats.deck);
  head.position.set(hx * (shore + pierLen - 12), 1.6, hz * (shore + pierLen - 12));
  head.rotation.y = Math.atan2(hx, hz);
  g.add(head);
  // Pilings.
  const pileGeo = new THREE.CylinderGeometry(0.35, 0.4, 8, 6);
  for (let i = 0; i < 16; i++) {
    const d = shore - 10 + (i / 15) * pierLen;
    for (const side of [-1, 1]) {
      const p = new THREE.Mesh(pileGeo, mats.wood);
      p.position.set(hx * d + -hz * side * 3.2, -2, hz * d + hx * side * 3.2);
      g.add(p);
    }
  }
  // Town: warehouses and houses climbing the hill behind the quay.
  const houseGeo = new THREE.BoxGeometry(1, 1, 1);
  const roofGeo = new THREE.ConeGeometry(0.75, 0.6, 4);
  roofGeo.rotateY(Math.PI / 4);
  const wallColors = ['#cdb79a', '#b98d6a', '#d9c9a8', '#a9775a', '#c6a27a', '#8e9a87'];
  for (let i = 0; i < 34; i++) {
    const a = ha + range(rng, -0.75, 0.75);
    const r = range(rng, 40, shore - 14);
    const w = range(rng, 6, 12), d = range(rng, 6, 10), h = range(rng, 4, 9);
    const wall = new THREE.MeshStandardMaterial({ color: wallColors[i % wallColors.length], roughness: 0.92 });
    const house = new THREE.Mesh(houseGeo, wall);
    const groundY = profile(TORTUGA_ISLAND, r, a);
    house.scale.set(w, h, d);
    house.position.set(Math.cos(a) * r, groundY + h / 2 - 0.5, Math.sin(a) * r);
    house.rotation.y = -a + range(rng, -0.2, 0.2);
    const roof = new THREE.Mesh(roofGeo, mats.roof);
    roof.scale.set(w * 1.15, h * 0.6, d * 1.15);
    roof.position.copy(house.position).y += h / 2 + h * 0.18;
    roof.rotation.y = house.rotation.y;
    house.castShadow = roof.castShadow = true;
    house.receiveShadow = true;
    g.add(house, roof);
    if (i % 3 === 0) {
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.45, 8, 6), mats.lamp);
      lamp.position.copy(house.position).add(new THREE.Vector3(Math.cos(a) * (d / 2 + 0.4), h * 0.1, Math.sin(a) * (d / 2 + 0.4)));
      g.add(lamp);
    }
  }
  // The fort on the headland.
  const fa = ha + 0.9;
  const fr = shore * 0.78;
  const fy = profile(TORTUGA_ISLAND, fr, fa);
  const fort = new THREE.Mesh(new THREE.CylinderGeometry(16, 18, 9, 8), mats.stone);
  fort.position.set(Math.cos(fa) * fr, fy + 3.5, Math.sin(fa) * fr);
  fort.castShadow = fort.receiveShadow = true;
  g.add(fort);
  for (let i = 0; i < 8; i++) {
    const merlon = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2, 2.4), mats.stone);
    const a = (i / 8) * Math.PI * 2;
    merlon.position.set(fort.position.x + Math.cos(a) * 16.5, fort.position.y + 5.4, fort.position.z + Math.sin(a) * 16.5);
    g.add(merlon);
  }
  const flagPole = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 10), mats.wood);
  flagPole.position.set(fort.position.x, fort.position.y + 9, fort.position.z);
  g.add(flagPole);
  // Lighthouse on the other headland, with a sweeping beam.
  const la = ha - 0.95;
  const lr = shore * 0.86;
  const ly = profile(TORTUGA_ISLAND, lr, la);
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 3.6, 22, 12), mats.whitewash);
  tower.position.set(Math.cos(la) * lr, ly + 11, Math.sin(la) * lr);
  tower.castShadow = true;
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.0, 2.4, 12), mats.lamp);
  lantern.position.copy(tower.position).y += 12.2;
  const cap = new THREE.Mesh(new THREE.ConeGeometry(2.6, 2.4, 12), mats.roof);
  cap.position.copy(lantern.position).y += 2.2;
  g.add(tower, lantern, cap);
  const beamGeo = new THREE.ConeGeometry(14, 260, 24, 1, true);
  beamGeo.translate(0, -130, 0);
  beamGeo.rotateX(Math.PI / 2);
  const beamMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.82, 0.5), transparent: true, opacity: 0.07, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.position.copy(lantern.position);
  beam.name = 'lighthouseBeam';
  g.add(beam);
  // Harbour marker buoys.
  const dock = harborPoint();
  const buoyGeo = new THREE.CylinderGeometry(0.6, 0.9, 2.2, 8);
  const markers = [];
  for (const side of [-1, 1]) {
    const m = new THREE.Mesh(buoyGeo, side < 0 ? mats.redPaint : mats.greenPaint);
    m.position.set(dock.x + -hz * side * 26, 0, dock.z + hx * side * 26);
    g.add(m);
    markers.push(m);
  }
  return { group: g, beam, markers };
}

const TORTUGA_ISLAND = { x: 0, z: 0, R: TORTUGA.radius, peak: 34, beach: 0.88, cliff: 0.6, s1: 0.4, s2: 2.1, s3: 1.3 };

/** Where ships dock: open water just off the quay head. */
export function harborPoint() {
  const ha = TORTUGA.harborAngle;
  const d = TORTUGA.radius * 0.95 + 70 + 22;
  return { x: Math.cos(ha) * d, z: Math.sin(ha) * d, radius: 55, heading: Math.atan2(Math.cos(ha), Math.sin(ha)) };
}

export function buildArchipelago(scene, seed = 7, { lowfx = false } = {}) {
  const rng = makeRng(seed);
  const mats = {
    island: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }),
    stone: new THREE.MeshStandardMaterial({ color: '#8d857a', roughness: 0.9 }),
    whitewash: new THREE.MeshStandardMaterial({ color: '#e7e0d2', roughness: 0.85 }),
    wood: new THREE.MeshStandardMaterial({ color: '#5a4430', roughness: 0.9 }),
    deck: new THREE.MeshStandardMaterial({ color: '#7d6448', roughness: 0.92 }),
    roof: new THREE.MeshStandardMaterial({ color: '#8a3f2a', roughness: 0.85 }),
    fire: new THREE.MeshStandardMaterial({ color: '#ff9a3a', emissive: new THREE.Color('#ff7a1a'), emissiveIntensity: 3 }),
    lamp: new THREE.MeshStandardMaterial({ color: '#ffd28a', emissive: new THREE.Color('#ffb04a'), emissiveIntensity: 2.5 }),
    rock: new THREE.MeshStandardMaterial({ color: '#5d5750', roughness: 0.95 }),
    redPaint: new THREE.MeshStandardMaterial({ color: '#8f2a20', roughness: 0.7 }),
    greenPaint: new THREE.MeshStandardMaterial({ color: '#2b6b3c', roughness: 0.7 }),
    relic: new THREE.MeshStandardMaterial({ color: '#2c3a33', roughness: 0.6, metalness: 0.4 }),
    relicGlow: new THREE.MeshStandardMaterial({ color: '#3fe0a0', emissive: new THREE.Color('#2fe09a'), emissiveIntensity: 3.2 }),
  };
  const root = new THREE.Group();
  root.name = 'archipelago';
  scene.add(root);

  // Layout: Tortuga at the origin, then islands placed with spacing.
  const islands = [{ ...TORTUGA_ISLAND, name: 'Port Tortuga' }];
  const NAMES = ['Isla Calavera', 'Gallows Key', 'Saint Elmo\'s Rock', 'The Brine Teeth', 'Mangrove Cay', 'Widow\'s Reach', 'Coralline', 'Hangman\'s Spit', 'Isla Ceniza', 'Bones of Santa Lucía', 'Lantern Cay'];
  let tries = 0;
  while (islands.length < 12 && tries++ < 600) {
    const a = rng() * Math.PI * 2;
    const r = range(rng, 520, 2300);
    const R = range(rng, 55, 140);
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (islands.some((o) => Math.hypot(o.x - x, o.z - z) < o.R + R + 260)) continue;
    islands.push({
      x, z, R, peak: range(rng, 10, 48), beach: range(rng, 0.88, 0.93), cliff: rng(),
      s1: rng() * 6.28, s2: rng() * 6.28, s3: rng() * 6.28, name: NAMES[(islands.length - 1) % NAMES.length],
    });
  }

  const islandGeoCache = [];
  for (const isl of islands) {
    const geo = islandGeometry(isl, lowfx ? 28 : 44, lowfx ? 72 : 112);
    islandGeoCache.push(geo);
    const m = new THREE.Mesh(geo, mats.island);
    m.position.set(isl.x, 0, isl.z);
    m.receiveShadow = true;
    m.castShadow = true;
    m.name = `island:${isl.name}`;
    root.add(m);
  }

  // Palms (instanced across the whole archipelago).
  const { geo: trunkGeo, top } = palmTrunkGeometry();
  const crownGeo = palmCrownGeometry(top);
  const palmCount = lowfx ? 160 : 420;
  const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), palmCount);
  const crowns = new THREE.InstancedMesh(crownGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }), palmCount);
  trunks.castShadow = crowns.castShadow = true;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), e = new THREE.Euler();
  let placed = 0;
  for (let n = 0; n < palmCount * 4 && placed < palmCount; n++) {
    const isl = islands[n % islands.length];
    // Clusters: pick a cluster centre angle per island, scatter around it.
    const clusterA = (Math.floor(rng() * 5) / 5) * Math.PI * 2 + isl.s1;
    const a = clusterA + range(rng, -0.35, 0.35);
    const r = isl.R * range(rng, 0.45, 0.82);
    const h = profile(isl, r, a);
    if (h < 1.6 || h > 20) continue;
    if (isl === islands[0] && Math.abs(((a - TORTUGA.harborAngle + Math.PI * 3) % (Math.PI * 2)) - Math.PI) < 0.85) continue;
    p.set(isl.x + Math.cos(a) * r, h - 0.3, isl.z + Math.sin(a) * r);
    e.set(range(rng, -0.12, 0.12), rng() * Math.PI * 2, range(rng, -0.12, 0.12));
    q.setFromEuler(e);
    const sc = range(rng, 0.75, 1.25);
    s.set(sc, sc, sc);
    m4.compose(p, q, s);
    trunks.setMatrixAt(placed, m4);
    crowns.setMatrixAt(placed, m4);
    placed++;
  }
  trunks.count = crowns.count = placed;
  trunks.name = 'palmTrunks'; crowns.name = 'palmCrowns';
  root.add(trunks, crowns);

  // Sea stacks off a few coasts.
  const stacks = [];
  for (let i = 1; i < islands.length; i++) {
    if (rng() < 0.45) continue;
    const isl = islands[i];
    const count = 1 + Math.floor(rng() * 3);
    for (let k = 0; k < count; k++) {
      const a = rng() * Math.PI * 2;
      const r = isl.R * range(rng, 1.25, 1.55);
      const h = range(rng, 16, 34);
      const m = new THREE.Mesh(seaStackGeometry(rng, h), mats.rock);
      m.position.set(isl.x + Math.cos(a) * r, 0, isl.z + Math.sin(a) * r);
      m.castShadow = m.receiveShadow = true;
      root.add(m);
      stacks.push({ x: m.position.x, z: m.position.z, radius: 8 });
    }
  }

  // Watchtowers on headlands.
  for (let i = 1; i < islands.length; i += 2) {
    const isl = islands[i];
    const a = isl.s2 + 0.5;
    const r = isl.R * 0.7;
    const h = profile(isl, r, a);
    if (h < 2) continue;
    const t = watchtower(mats);
    t.position.set(isl.x + Math.cos(a) * r, h - 0.5, isl.z + Math.sin(a) * r);
    root.add(t);
  }

  const port = buildTortuga(mats, rng);
  root.add(port.group);

  // Sunken relic buoys in open water.
  const relics = [];
  const buoyGeo = new THREE.CylinderGeometry(0.55, 1.1, 2.6, 8);
  const cageGeo = new THREE.TorusGeometry(0.9, 0.08, 6, 16);
  const glowGeo = new THREE.OctahedronGeometry(0.55, 0);
  tries = 0;
  while (relics.length < 7 && tries++ < 400) {
    const a = rng() * Math.PI * 2;
    const r = range(rng, 380, 2100);
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (islands.some((o) => Math.hypot(o.x - x, o.z - z) < o.R * 1.6 + 60)) continue;
    if (relics.some((o) => Math.hypot(o.x - x, o.z - z) < 380)) continue;
    const g = new THREE.Group();
    const body = new THREE.Mesh(buoyGeo, mats.relic);
    const cage = new THREE.Mesh(cageGeo, mats.relic);
    cage.position.y = 2.0; cage.rotation.x = Math.PI / 2;
    const glow = new THREE.Mesh(glowGeo, mats.relicGlow);
    glow.position.y = 2.0;
    g.add(body, cage, glow);
    g.position.set(x, 0, z);
    g.name = 'relicBuoy';
    root.add(g);
    relics.push({ x, z, group: g, glow, taken: false, id: relics.length });
  }

  // Collision circles for hulls.
  const colliders = islands.map((i) => ({ x: i.x, z: i.z, radius: i.R * 0.98 })).concat(stacks);
  // Shallow reef bands for the water shader.
  const reefs = islands.map((i) => ({ x: i.x, z: i.z, radius: i.R * 0.95, reef: i.R * 0.5 + 25 }));

  return {
    root, islands, relics, colliders, reefs, port, harbor: harborPoint(), materials: mats,
    /** Is open water at (x, z) far from land (Kraken territory)? */
    isDeep(x, z, margin = 380) { return !islands.some((o) => Math.hypot(o.x - x, o.z - z) < o.R + margin); },
    update(t, sampleHeight, night) {
      // Lighthouse sweep and bobbing buoys.
      port.beam.rotation.y = t * 0.45;
      port.beam.material.opacity = 0.03 + 0.08 * night;
      for (const m of port.markers) {
        m.position.y = sampleHeight(m.position.x, m.position.z) + 0.6;
      }
      for (const r of relics) {
        if (r.taken) continue;
        r.group.position.y = sampleHeight(r.x, r.z) + 0.4;
        r.group.rotation.z = Math.sin(t * 1.3 + r.id) * 0.12;
        r.glow.rotation.y = t * 1.6;
        r.glow.scale.setScalar(1 + 0.15 * Math.sin(t * 3 + r.id));
      }
    },
  };
}

// ---------------------------------------------------------------- Horizon life

function silhouetteTexture(seed) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  // Hull.
  g.beginPath();
  g.moveTo(40, 200); g.quadraticCurveTo(128, 222, 222, 196); g.lineTo(212, 178); g.lineTo(52, 176); g.closePath(); g.fill();
  g.fillRect(52, 164, 40, 14);
  const masts = seed % 3 === 0 ? 2 : 3;
  for (let m = 0; m < masts; m++) {
    const x = 80 + m * (masts === 2 ? 70 : 48);
    g.fillRect(x - 1.5, 52 + m * 6, 3, 126);
    for (let s = 0; s < 3; s++) {
      const y = 70 + m * 6 + s * 32;
      const w = 34 - s * 7;
      g.beginPath();
      g.moveTo(x - w, y); g.lineTo(x + w, y); g.quadraticCurveTo(x + w + 4, y + 14, x + w - 2, y + 26); g.lineTo(x - w + 2, y + 26); g.quadraticCurveTo(x - w - 4, y + 14, x - w, y);
      g.fill();
    }
  }
  g.beginPath(); g.moveTo(205, 186); g.lineTo(250, 160); g.lineTo(250, 164); g.lineTo(208, 190); g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * The distance is alive but never simulated: hazy ship silhouettes sail along
 * the horizon (always kilometres off, so you never quite reach them) and gulls
 * wheel over your masts by day. Real ships only appear as you close on them.
 */
export function createHorizonLife(scene, rng = Math.random) {
  const sails = [];
  for (let i = 0; i < 9; i++) {
    const mat = new THREE.SpriteMaterial({ map: silhouetteTexture(i), transparent: true, depthWrite: false, fog: false, opacity: 0.45 });
    const s = new THREE.Sprite(mat);
    const scale = 34 + rng() * 30;
    s.scale.set(scale, scale, 1);
    s.renderOrder = -5;
    s.name = 'horizonSail';
    scene.add(s);
    sails.push({ s, a: rng() * Math.PI * 2, d: 2600 + rng() * 1600, speed: (rng() < 0.5 ? -1 : 1) * (0.0015 + rng() * 0.003), scale });
  }
  const gullGeo = new THREE.BufferGeometry();
  // A gull: body point plus two swept wings (each a thin triangle pair).
  gullGeo.setAttribute('position', new THREE.Float32BufferAttribute([
    0, 0, 0.35, -0.55, 0.05, -0.05, 0, 0, -0.25,
    0, 0, 0.35, 0, 0, -0.25, 0.55, 0.05, -0.05,
    -0.55, 0.05, -0.05, -1.1, -0.1, -0.25, 0, 0, -0.25,
    0.55, 0.05, -0.05, 0, 0, -0.25, 1.1, -0.1, -0.25,
  ], 3));
  gullGeo.computeVertexNormals();
  const gullMat = new THREE.MeshStandardMaterial({ color: '#e9ebe8', side: THREE.DoubleSide, roughness: 0.9 });
  const gulls = [];
  for (let i = 0; i < 7; i++) {
    const m = new THREE.Mesh(gullGeo.clone(), gullMat);
    m.scale.setScalar(1.6);
    m.name = 'gull';
    scene.add(m);
    gulls.push({ m, a: rng() * 6.28, r: 22 + rng() * 40, h: 24 + rng() * 14, w: (rng() < 0.5 ? -1 : 1) * (0.25 + rng() * 0.2), flap: rng() * 6, base: m.geometry.attributes.position.array.slice() });
  }
  const tint = new THREE.Color();
  const dark = new THREE.Color('#1a2026');
  return {
    sails, gulls,
    update(dt, camera, fogColor, w, center) {
      const cp = camera.position;
      // Thick weather swallows the horizon entirely.
      const vis = Math.max(0, 1 - w.fogDensity * 330) * (1 - w.night * 0.6);
      tint.copy(fogColor).lerp(dark, 0.35);
      for (const o of sails) {
        o.a += o.speed * dt;
        o.s.position.set(cp.x + Math.sin(o.a) * o.d, o.scale * 0.36 - 2, cp.z + Math.cos(o.a) * o.d);
        o.s.material.color.copy(tint);
        o.s.material.opacity = 0.5 * vis;
        o.s.visible = vis > 0.03;
      }
      const day = w.night < 0.55 && w.rain < 0.5 && w.curse < 0.6;
      for (const g of gulls) {
        g.m.visible = day && !!center;
        if (!g.m.visible) continue;
        g.a += g.w * dt;
        g.flap += dt * (5 + Math.sin(g.a * 3) * 2);
        const x = center.x + Math.sin(g.a) * g.r, z = center.z + Math.cos(g.a) * g.r;
        g.m.position.set(x, center.y + g.h + Math.sin(g.a * 2) * 2, z);
        g.m.rotation.set(0, g.a + (g.w > 0 ? Math.PI / 2 : -Math.PI / 2), -g.w * 0.8);
        // Flap: lift the wingtips.
        const p = g.m.geometry.attributes.position;
        const f = Math.sin(g.flap) * 0.45;
        for (let i = 0; i < p.count; i++) {
          const bx = g.base[i * 3];
          p.setY(i, g.base[i * 3 + 1] + Math.abs(bx) * f);
        }
        p.needsUpdate = true;
      }
    },
  };
}
