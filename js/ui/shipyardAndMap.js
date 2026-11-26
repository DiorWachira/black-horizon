// Port Tortuga Shipwright (refit + livery with a live hull preview), the
// diegetic 3D brass relic compass drawn into the HUD glass, and the spyglass.
import * as THREE from 'three';
import { UPGRADES, UPGRADE_ORDER, COSMETICS, COSMETIC_ORDER, nextCost, clampTier } from '../core/economy.js';
import { wrapAngle } from '../core/sailing.js';
import { drawEmblem } from '../entities/shipwright.js';

const $ = (id) => document.getElementById(id);

// ------------------------------------------------------------ Shipwright

export class Shipyard {
  /**
   * hooks: { getSave(), buy(key) → result, setLook(key, id), repair() → bool,
   *          atPort() → bool, onOpen(), onClose(), click() }
   */
  constructor(hooks) {
    this.h = hooks;
    this.dialog = $('yard');
    this.up = $('yard-up');
    this.look = $('yard-look');
    this.gold = $('yard-gold');
    this.sub = $('yard-sub');
    this.repairBtn = $('yard-repair');
    this.tabs = [$('tab-up'), $('tab-look')];
    for (const b of this.dialog.querySelectorAll('[data-yard="close"]')) b.addEventListener('click', () => this.close());
    this.dialog.addEventListener('close', () => this.h.onClose?.());
    this.dialog.addEventListener('cancel', (e) => { e.preventDefault(); this.close(); });
    this.tabs.forEach((t, i) => {
      t.addEventListener('click', () => this.tab(i));
      t.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); const j = (i + 1) % 2; this.tab(j); this.tabs[j].focus(); }
      });
    });
    this.repairBtn.addEventListener('click', () => {
      if (!this.h.atPort()) { this.note('Repairs are done at the Port Tortuga quay. Sail in and press F to dock.'); return; }
      this.h.repair();
      this.h.click?.();
      this.note('Hull caulked, canvas mended, crew mustered and the keg rack restocked.');
    });
  }

  get isOpen() { return this.dialog.open; }

  open() {
    if (this.dialog.open) return;
    this.h.onOpen?.();
    this.render();
    this.dialog.dataset.preview = 'true';
    this.dialog.showModal();
    this.tabs[0].focus();
  }

  close() { if (this.dialog.open) this.dialog.close(); }

  tab(i) {
    this.tabs.forEach((t, k) => t.setAttribute('aria-selected', String(k === i)));
    this.up.hidden = i !== 0;
    this.look.hidden = i !== 1;
  }

  note(text) {
    let n = this.dialog.querySelector('.yard__note');
    if (!n) { n = document.createElement('p'); n.className = 'yard__note'; n.setAttribute('role', 'status'); this.dialog.querySelector('.yard__foot').prepend(n); }
    n.textContent = text;
  }

  render() {
    const s = this.h.getSave();
    this.gold.textContent = s.gold.toLocaleString();
    this.sub.textContent = this.h.atPort()
      ? 'Docked at the quay. Refits, livery and repairs are all on offer.'
      : 'The quick refit list. Livery and refits work anywhere; repairs need the Tortuga quay.';
    this.up.textContent = '';
    for (const key of UPGRADE_ORDER) {
      const u = UPGRADES[key];
      const tier = clampTier(key, s.upgrades[key]);
      const cost = nextCost(key, tier);
      const row = document.createElement('div');
      row.className = 'up';
      const h = document.createElement('h3'); h.textContent = u.name;
      const p = document.createElement('p'); p.textContent = u.blurb;
      const t = document.createElement('p'); t.className = 'tier'; t.textContent = `Fitted: ${u.tiers[tier]}${cost !== null ? ` · next: ${u.tiers[tier + 1]}` : ''}`;
      const pips = document.createElement('div'); pips.className = 'pips';
      for (let i = 1; i < u.tiers.length; i++) { const pi = document.createElement('i'); pi.dataset.on = String(i <= tier); pips.appendChild(pi); }
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = cost === null ? 'btn buy' : 'btn btn--lamp buy';
      btn.dataset.buy = key;
      if (cost === null) { btn.textContent = 'Fully fitted'; btn.disabled = true; }
      else { btn.innerHTML = `Buy <span class="num">${cost.toLocaleString()}</span>`; }
      btn.addEventListener('click', () => {
        const r = this.h.buy(key);
        if (r.ok) { this.h.click?.(); this.render(); this.note(`${u.name}: ${UPGRADES[key].tiers[clampTier(key, s.upgrades[key])]} fitted.`); }
        else if (r.reason === 'gold') this.note(`You need ${r.short.toLocaleString()} more gold for that. Sink or board a few more ships.`);
      });
      row.append(h, btn, p, t, pips);
      this.up.appendChild(row);
    }
    this.look.textContent = '';
    for (const key of COSMETIC_ORDER) {
      const c = COSMETICS[key];
      const row = document.createElement('div');
      row.className = 'look';
      const h = document.createElement('h3'); h.textContent = c.name;
      const sw = document.createElement('div'); sw.className = 'swatches';
      for (const o of c.options) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'swatch';
        b.setAttribute('aria-pressed', String(s.look[key] === o.id));
        b.dataset.look = `${key}:${o.id}`;
        const i = document.createElement('i');
        if (o.color) i.style.setProperty('--c', o.color);
        else i.appendChild(iconFor(key, o.id));
        const label = document.createElement('span'); label.textContent = o.name;
        b.append(i, label);
        b.addEventListener('click', () => { this.h.setLook(key, o.id); this.h.click?.(); this.render(); this.tab(1); });
        sw.appendChild(b);
      }
      row.append(h, sw);
      this.look.appendChild(row);
    }
  }
}

/** Little canvas icons for options without a colour (emblems, figureheads). */
function iconFor(key, id) {
  const c = document.createElement('canvas');
  c.width = c.height = 40;
  c.style.width = c.style.height = '20px';
  const g = c.getContext('2d');
  g.fillStyle = '#e6dcc5'; g.strokeStyle = '#e6dcc5';
  if (key === 'emblem') drawEmblem(g, id, 20, 21, 16);
  else {
    g.fillStyle = id === 'kraken' ? '#7d858a' : id === 'skull' ? '#e0d6c0' : '#c99a3e';
    g.beginPath(); g.arc(20, 20, 12, 0, Math.PI * 2); g.fill();
  }
  return c;
}

// ------------------------------------------------------------ Brass compass

function roseCardTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  g.translate(256, 256);
  g.fillStyle = '#e8dfc8';
  g.beginPath(); g.arc(0, 0, 250, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#3a2f22';
  for (let i = 0; i < 64; i++) {
    g.save(); g.rotate((i / 64) * Math.PI * 2);
    g.lineWidth = i % 8 === 0 ? 3 : 1.2;
    g.beginPath(); g.moveTo(0, -238); g.lineTo(0, i % 8 === 0 ? -206 : i % 2 === 0 ? -220 : -228); g.stroke();
    g.restore();
  }
  // 16-point star, alternating ink and ochre.
  for (let i = 0; i < 16; i++) {
    const len = i % 4 === 0 ? 196 : i % 2 === 0 ? 150 : 110;
    g.save(); g.rotate((i / 16) * Math.PI * 2);
    g.fillStyle = i % 2 === 0 ? '#2a221a' : '#9c7a3e';
    g.beginPath(); g.moveTo(0, -len); g.lineTo(i % 4 === 0 ? 22 : 14, 0); g.lineTo(0, 0); g.fill();
    g.fillStyle = i % 2 === 0 ? '#5a4a36' : '#c9a56a';
    g.beginPath(); g.moveTo(0, -len); g.lineTo(i % 4 === 0 ? -22 : -14, 0); g.lineTo(0, 0); g.fill();
    g.restore();
  }
  g.fillStyle = '#2a221a';
  g.font = '600 46px "Baskerville Old Face", Georgia, serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  // Our map: +z is north (up); west is +x (left), so E is drawn to the right.
  for (const [t, a] of [['N', 0], ['E', 90], ['S', 180], ['W', 270]]) {
    g.save(); g.rotate((a * Math.PI) / 180); g.fillText(t, 0, -226 + 0); g.restore();
  }
  g.strokeStyle = '#3a2f22'; g.lineWidth = 2;
  g.beginPath(); g.arc(0, 0, 250, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.arc(0, 0, 200, 0, Math.PI * 2); g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export class BrassCompass {
  constructor() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
    this.camera.position.set(0, 7.2, 3.2);
    this.camera.lookAt(0, 0, 0.15);
    const brass = new THREE.MeshStandardMaterial({ color: '#b48a46', metalness: 0.95, roughness: 0.3 });
    const darkBrass = new THREE.MeshStandardMaterial({ color: '#6b522a', metalness: 0.9, roughness: 0.45 });
    // Bowl.
    const prof = [];
    for (let i = 0; i <= 12; i++) { const a = (i / 12) * Math.PI * 0.5; prof.push(new THREE.Vector2(Math.sin(a) * 1.9 + 0.05, -Math.cos(a) * 0.7)); }
    prof.push(new THREE.Vector2(2.05, 0.05), new THREE.Vector2(2.1, 0.12));
    this.gimbal = new THREE.Group();
    const bowl = new THREE.Mesh(new THREE.LatheGeometry(prof, 48), brass);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(2.05, 0.11, 10, 64), brass);
    rim.rotation.x = Math.PI / 2; rim.position.y = 0.1;
    const outer = new THREE.Mesh(new THREE.TorusGeometry(2.35, 0.07, 8, 64), darkBrass);
    outer.rotation.x = Math.PI / 2; outer.position.y = 0.02;
    // Lubber line on the rim marks the bow.
    const lubber = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.32), new THREE.MeshStandardMaterial({ color: '#f2a33a', emissive: new THREE.Color('#f2a33a'), emissiveIntensity: 0.8 }));
    lubber.position.set(0, 0.2, -1.95);
    this.card = new THREE.Mesh(new THREE.CircleGeometry(1.8, 64), new THREE.MeshStandardMaterial({ map: roseCardTexture(), roughness: 0.75 }));
    this.card.rotation.x = -Math.PI / 2;
    this.card.position.y = -0.05;
    // The cursed needle: emerald north end, iron tail, a brass pivot cap.
    this.needle = new THREE.Group();
    const tip = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: '#3fe0a0', emissive: new THREE.Color('#2fe09a'), emissiveIntensity: 1.8, roughness: 0.3 }));
    tip.scale.set(0.16, 0.05, 0.85); tip.position.z = -0.82;
    const tail = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: '#2a2d30', metalness: 0.8, roughness: 0.4 }));
    tail.scale.set(0.13, 0.04, 0.6); tail.position.z = 0.58;
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 10), brass);
    this.needle.add(tip, tail, cap);
    this.needle.position.y = 0.12;
    this.tipMat = tip.material;
    const glass = new THREE.Mesh(new THREE.SphereGeometry(2.05, 32, 12, 0, Math.PI * 2, 0, Math.PI * 0.32), new THREE.MeshStandardMaterial({ color: '#cfe8e0', transparent: true, opacity: 0.1, roughness: 0.05, metalness: 0.2, depthWrite: false }));
    glass.position.y = -1.2;
    this.gimbal.add(bowl, rim, outer, lubber, this.card, this.needle, glass);
    this.scene.add(this.gimbal);
    this.scene.add(new THREE.HemisphereLight('#dfe9ff', '#3a2a14', 1.3));
    const key = new THREE.DirectionalLight('#fff1d6', 2.4);
    key.position.set(3, 6, 4);
    this.scene.add(key);
    this.angle = 0; this.vel = 0; this.cardAngle = 0;
  }

  /**
   * rel: bearing to the target relative to the bow (rad, our heading convention), or null to wander.
   * heading: ship heading, curse 0..1 makes the needle shiver.
   */
  update(dt, t, rel, heading, curse, pitch = 0, roll = 0) {
    // Compass space has the bow at −z (screen up). The ship's bow sits
    // `heading` radians counter-clockwise of north, so north on the card
    // appears `heading` radians clockwise of the lubber line.
    this.cardAngle = -heading;
    this.card.rotation.z = this.cardAngle;
    let target = rel === null ? this.angle + dt * 2.2 : rel;
    if (curse > 0) target += Math.sin(t * 7.3) * 0.25 * curse + Math.sin(t * 2.1) * 0.15 * curse;
    const err = wrapAngle(target - this.angle);
    this.vel += (err * 18 - this.vel * 4.2) * dt;
    this.angle += this.vel * dt;
    this.needle.rotation.y = this.angle;
    this.tipMat.emissiveIntensity = 1.4 + Math.sin(t * 3) * 0.4 + curse;
    // Gimbal swing: the bowl hangs level-ish while the ship rolls.
    this.gimbal.rotation.x = -pitch * 0.35;
    this.gimbal.rotation.z = roll * 0.35;
  }

  render(renderer, el, env) {
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4 || r.bottom < 0 || r.top > innerHeight) return;
    if (env) this.scene.environment = env;
    const h = renderer.domElement.clientHeight;
    const x = r.left + 6, y = h - r.bottom + 6, w = r.width - 12, hh = r.height - 12;
    this.camera.aspect = w / hh;
    this.camera.updateProjectionMatrix();
    renderer.setScissorTest(true);
    renderer.setScissor(x, y, w, hh);
    renderer.setViewport(x, y, w, hh);
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, renderer.domElement.clientWidth, h);
  }
}

// ------------------------------------------------------------ Spyglass

export class Spyglass {
  constructor() {
    this.el = $('spyglass');
    this.read = $('spy-read');
    this.blend = 0;
    this.active = false;
    this.lastKey = '';
  }

  update(dt, active) {
    this.active = active;
    const target = active ? 1 : 0;
    this.blend += (target - this.blend) * Math.min(1, dt * (active ? 9 : 12));
    if (this.blend < 0.01) this.blend = 0;
    this.el.hidden = this.blend < 0.05;
    this.el.style.opacity = String(Math.min(1, this.blend * 1.4));
    return this.blend;
  }

  /** Engrave the sighted ship's particulars below the lens. */
  show(info) {
    const key = info ? `${info.name}|${Math.round(info.hull * 20)}|${Math.round(info.sails * 20)}|${Math.round(info.dist / 10)}` : '';
    if (key === this.lastKey) return;
    this.lastKey = key;
    this.read.textContent = '';
    if (!info) {
      this.read.textContent = 'Nothing in the glass';
      return;
    }
    const name = document.createElement('span');
    name.textContent = `${info.name}, ${info.cls}`;
    const small = document.createElement('small');
    small.textContent = `${Math.round(info.dist)} m · hull ${Math.round(info.hull * 100)}% · sails ${Math.round(info.sails * 100)}% · crew ${Math.round(info.crew * 100)}% · loot: ${info.loot}`;
    this.read.append(name, small);
  }
}
