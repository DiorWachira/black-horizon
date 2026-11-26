// The diegetic HUD: wind rose with point-of-sail sectors and pennant, gunport
// racks whose lids swing open as each gun is loaded, hull strakes, sail trim,
// lanterns, the objective board, carved transom banners and the ship's log.
import { pointOfSail, trueWindAngle, wrapAngle, TRIM_NAMES } from '../core/sailing.js';

const $ = (id) => document.getElementById(id);
const SVGNS = 'http://www.w3.org/2000/svg';
const DEG = Math.PI / 180;

export class Hud {
  constructor() {
    this.root = $('hud');
    this.el = {
      gold: $('hud-gold'), relics: $('hud-relics'), kegs: $('keg-count'), crew: $('crew-n'), crewBox: $('crew'),
      objective: $('objective'), objKind: $('obj-kind'), objTitle: $('obj-title'), objDetail: $('obj-detail'), objReward: $('obj-reward'), objDist: $('obj-dist'),
      rose: $('windrose'), roseCard: $('rose-card'), roseSectors: $('rose-sectors'), roseWind: $('rose-wind'), roseShip: $('rose-ship'), rosePennant: $('rose-pennant'), rosePos: $('rose-pos'), roseSpeed: $('rose-speed'),
      trim: $('trim'), trimName: $('trim-name'), lamp: $('lamp'), lampState: $('lamp-state'),
      hull: $('hull'), prompt: $('prompt'), banner: $('banner'), bannerKicker: $('banner-kicker'), bannerTitle: $('banner-title'),
      toasts: $('toasts'), target: $('target'), boss: $('bossbar'), bossName: $('boss-name'), bossShip: $('boss-ship'), bossFill: $('boss-fill'),
      compassTarget: $('compass-target'), compassDist: $('compass-dist'),
      rackPort: $('rack-port'), rackStbd: $('rack-starboard'), ammo: $('ammo'),
    };
    this.buildRose();
    this.lids = { port: this.buildRack(this.el.rackPort), starboard: this.buildRack(this.el.rackStbd) };
    this.planks = [];
    const pl = this.el.hull.querySelector('.strakes__planks');
    for (let i = 0; i < 10; i++) { const p = document.createElement('i'); pl.appendChild(p); this.planks.push(p); }
    this.cache = {};
    this.bannerT = 0;
    this.lastSlow = 0;
  }

  buildRack(rack) {
    const box = rack.querySelector('.rack__lids');
    const out = [];
    for (let i = 0; i < 9; i++) {
      const lid = document.createElement('span');
      lid.className = 'lid';
      lid.dataset.loaded = 'true';
      const fuse = document.createElement('span');
      fuse.className = 'fuse';
      lid.appendChild(fuse);
      box.appendChild(lid);
      out.push({ lid, fuse, loaded: true });
    }
    return out;
  }

  buildRose() {
    const card = this.el.roseCard;
    for (let i = 0; i < 32; i++) {
      const a = i * (360 / 32);
      const major = i % 8 === 0, mid = i % 4 === 0;
      const r0 = major ? 70 : mid ? 76 : 80;
      const l = document.createElementNS(SVGNS, 'line');
      l.setAttribute('x1', 0); l.setAttribute('y1', -r0); l.setAttribute('x2', 0); l.setAttribute('y2', -88);
      l.setAttribute('transform', `rotate(${a})`);
      l.setAttribute('class', major || mid ? 'card-major' : 'card-minor');
      card.appendChild(l);
    }
    const ring = document.createElementNS(SVGNS, 'circle');
    ring.setAttribute('r', 88); ring.setAttribute('fill', 'none'); ring.setAttribute('class', 'card-minor');
    card.appendChild(ring);
    for (const [txt, a] of [['N', 0], ['E', 90], ['S', 180], ['W', 270]]) {
      const t = document.createElementNS(SVGNS, 'text');
      const x = Math.sin(a * DEG) * 58, y = -Math.cos(a * DEG) * 58;
      t.setAttribute('x', x.toFixed(1)); t.setAttribute('y', y.toFixed(1));
      t.setAttribute('class', 'card-letter');
      t.textContent = txt;
      card.appendChild(t);
    }
    // Point-of-sail sectors, drawn relative to where the wind comes from.
    const sectors = [
      ['irons', 0, 30], ['close', 30, 60], ['beam', 60, 110], ['broad', 110, 155], ['run', 155, 180],
    ];
    const arc = (a0, a1, r) => {
      const p = (a) => [Math.sin(a * DEG) * r, -Math.cos(a * DEG) * r];
      const [x0, y0] = p(a0), [x1, y1] = p(a1);
      return `M${x0.toFixed(2)} ${y0.toFixed(2)} A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
    };
    for (const [name, a0, a1] of sectors) {
      for (const s of [1, -1]) {
        const path = document.createElementNS(SVGNS, 'path');
        path.setAttribute('d', s > 0 ? arc(a0, a1, 94) : arc(-a1, -a0, 94));
        path.setAttribute('class', `sector sector--${name}`);
        this.el.roseSectors.appendChild(path);
      }
    }
  }

  show(on) { this.root.hidden = !on; }

  set(key, el, value, prop = 'textContent') {
    if (this.cache[key] === value) return;
    this.cache[key] = value;
    el[prop] = value;
  }

  /** Per-frame update. s: snapshot from main. */
  update(s, dt) {
    const p = s.player;
    // Gunport lids every frame (they are the broadside's visible rhythm).
    for (const side of ['port', 'starboard']) {
      const guns = p.gunsOn(side);
      const lids = this.lids[side];
      // Show bow on the outside edge of each rack: port reads stern→bow left→right mirrored.
      for (let i = 0; i < lids.length; i++) {
        const g = guns[side === 'port' ? guns.length - 1 - i : i];
        const L = lids[i];
        if (!g) { L.lid.hidden = true; continue; }
        if (L.loaded !== g.loaded) { L.loaded = g.loaded; L.lid.dataset.loaded = String(g.loaded); }
        if (!g.loaded) L.fuse.style.transform = `scaleX(${(1 - Math.max(0, g.reloadT) / p.reload).toFixed(3)})`;
      }
    }
    this.el.rackPort.dataset.aim = String(s.aimSide === 'port');
    this.el.rackStbd.dataset.aim = String(s.aimSide === 'starboard');
    // Wind rose: card fixed to north, ship arrow turns, wind arrow shows where it blows from.
    const hd = (p.heading * 180) / Math.PI;
    // Our heading 0 = +z. Draw +z as north on the rose (screen up).
    this.el.roseShip.setAttribute('transform', `rotate(${(-hd).toFixed(1)})`);
    const fromDeg = ((s.windAngle + Math.PI) * 180) / Math.PI;
    this.el.roseWind.setAttribute('transform', `rotate(${(-fromDeg).toFixed(1)})`);
    this.el.roseSectors.setAttribute('transform', `rotate(${(-fromDeg).toFixed(1)})`);
    const downDeg = (s.windAngle * 180) / Math.PI;
    this.el.rosePennant.setAttribute('transform', `rotate(${(-downDeg + 90).toFixed(1)}) scale(${(0.6 + Math.min(1, s.windSpeed / 20) * 0.6).toFixed(2)} ${(1 + Math.sin(s.t * 9) * 0.15).toFixed(2)})`);
    document.documentElement.style.setProperty('--roll', `${(-p.roll * 57.3 * 0.25).toFixed(2)}deg`);

    // Slower DOM text at ~8 Hz.
    this.lastSlow += dt;
    if (this.lastSlow < 0.12) return;
    this.lastSlow = 0;
    const twa = trueWindAngle(p.heading, s.windAngle);
    const pos = pointOfSail(twa);
    this.set('pos', this.el.rosePos, pos);
    this.el.rose.dataset.irons = String(pos === 'In irons');
    this.set('spd', this.el.roseSpeed, `${(Math.abs(p.speed) * 1.944).toFixed(1)} kn`);
    this.set('gold', this.el.gold, s.gold.toLocaleString());
    this.set('relics', this.el.relics, String(s.relics));
    this.set('kegs', this.el.kegs, String(p.kegs));
    this.set('crew', this.el.crew, String(Math.round(p.crew)));
    this.el.crewBox.dataset.low = String(p.morale < 0.4);
    this.el.trim.dataset.step = String(p.trimIndex + 1);
    this.set('trim', this.el.trimName, TRIM_NAMES[p.trimIndex]);
    this.el.lamp.dataset.on = String(p.lanternsOn);
    this.set('lamp', this.el.lampState, p.lanternsOn ? 'Lit' : 'Dark');
    const hf = Math.max(0, p.hull / p.hullMax);
    for (let i = 0; i < 10; i++) {
      const lo = i / 10;
      const st = hf >= lo + 0.1 - 1e-6 ? 'ok' : hf > lo ? 'cracked' : 'holed';
      if (this.planks[i].dataset.state !== st) this.planks[i].dataset.state = st;
    }
    this.el.hull.dataset.low = String(hf < 0.3);
    // Objective.
    const o = s.objective;
    if (o) {
      this.el.objective.hidden = false;
      this.el.objective.dataset.kind = o.kind;
      this.set('ok', this.el.objKind, o.label);
      this.set('ot', this.el.objTitle, o.title);
      this.set('od', this.el.objDetail, o.detail || '');
      this.set('or', this.el.objReward, o.reward ? `${o.reward.toLocaleString()} gold` : '');
      this.set('odist', this.el.objDist, o.dist != null ? `${Math.round(o.dist)} m` : '');
    } else this.el.objective.hidden = true;
    // Compass caption.
    this.set('ct', this.el.compassTarget, s.compassLabel || '—');
    this.set('cd', this.el.compassDist, s.compassDist != null ? `${Math.round(s.compassDist)} m` : '');
    // Boss bar.
    if (s.boss) {
      this.el.boss.hidden = false;
      this.set('bn', this.el.bossName, s.boss.name);
      this.set('bs', this.el.bossShip, s.boss.ship);
      this.el.bossFill.style.transform = `scaleX(${Math.max(0, s.boss.frac).toFixed(3)})`;
    } else this.el.boss.hidden = true;
    // Prompt.
    if (s.prompt) { this.el.prompt.hidden = false; if (this.cache.prompt !== s.prompt) { this.cache.prompt = s.prompt; this.el.prompt.innerHTML = s.prompt; } }
    else { this.el.prompt.hidden = true; this.cache.prompt = null; }
    // Target readout (nearest enemy in view, or spyglass target).
    this.renderTarget(s.target, s.spyglass);
    // Banner timeout.
    if (this.bannerT > 0) { this.bannerT -= 0.12; if (this.bannerT <= 0) this.el.banner.hidden = true; }
  }

  renderTarget(t, spy) {
    const el = this.el.target;
    if (!t || spy) { el.hidden = true; this.cache.tgt = null; return; }
    el.hidden = false;
    el.dataset.faction = t.faction;
    const key = `${t.id}|${Math.round(t.hull * 50)}|${Math.round(t.sails * 50)}|${Math.round(t.crew * 50)}|${t.boardable}|${Math.round(t.dist / 10)}`;
    if (this.cache.tgt === key) return;
    this.cache.tgt = key;
    el.innerHTML = `
      <h3>${esc(t.name)}</h3>
      <p class="cls">${esc(t.cls)} · ${Math.round(t.dist)} m</p>
      <div class="meters">
        <span>Hull</span><i class="hull"><b style="transform:scaleX(${t.hull.toFixed(2)})"></b></i><span class="num">${Math.round(t.hull * 100)}%</span>
        <span>Sails</span><i><b style="transform:scaleX(${t.sails.toFixed(2)})"></b></i><span class="num">${Math.round(t.sails * 100)}%</span>
        <span>Crew</span><i class="crew"><b style="transform:scaleX(${t.crew.toFixed(2)})"></b></i><span class="num">${Math.round(t.crew * 100)}%</span>
      </div>
      ${t.boardable ? '<p class="board-ok">Crew broken: come alongside and press F to board</p>' : ''}`;
  }

  setAmmo(id) {
    for (const b of this.el.ammo.querySelectorAll('[data-ammo]')) {
      if (b.dataset.ammo === 'keg') continue;
      b.setAttribute('aria-checked', String(b.dataset.ammo === id));
    }
  }

  banner(kicker, title, tone = '', seconds = 3.2) {
    const b = this.el.banner;
    this.el.bannerKicker.textContent = kicker;
    this.el.bannerTitle.textContent = title;
    b.dataset.tone = tone;
    b.hidden = false;
    b.style.animation = 'none'; void b.offsetWidth; b.style.animation = '';
    this.bannerT = seconds;
  }

  toast(text, tone = '') {
    const li = document.createElement('li');
    li.textContent = text;
    if (tone) li.dataset.tone = tone;
    this.el.toasts.appendChild(li);
    while (this.el.toasts.children.length > 5) this.el.toasts.firstChild.remove();
    setTimeout(() => li.classList.add('out'), 4200);
    setTimeout(() => li.remove(), 5000);
  }

  clearLog() { this.el.toasts.textContent = ''; this.el.banner.hidden = true; this.bannerT = 0; }
}

export function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export { wrapAngle };
