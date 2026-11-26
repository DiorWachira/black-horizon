// The sea chart (G): a portolan-style chart of the archipelago with your ship,
// Port Tortuga, the islands by name, unraised relics, the current objective
// and nearby ships. Click the sea to drop up to five waypoints (click one to
// remove it). The compass and an amber light column at sea lead you to the
// active waypoint; reach it and the next one takes over.

const $ = (id) => document.getElementById(id);
export const MAX_WAYPOINTS = 5;
export const WAYPOINT_REACHED = 70;

/** Island outline radius at angle a (matches js/world/archipelago.js profile()). */
function islandRadius(isl, a) {
  return isl.R * (1 + 0.16 * Math.sin(a * 3 + isl.s1) + 0.09 * Math.sin(a * 7 + isl.s2) + 0.05 * Math.sin(a * 13 + isl.s3));
}

export class SeaChart {
  /**
   * hooks: { world(), player(), objective() → {x, z, label} | null, enemies(),
   *          waypoints(), setWaypoints(list), harbor(), nearestRelic(), onOpen(), onClose(), click() }
   */
  constructor(hooks) {
    this.h = hooks;
    this.dialog = $('chart');
    this.canvas = $('chart-canvas');
    this.ctx = this.canvas.getContext('2d');
    this.view = { cx: 0, cz: 0, radius: 2900 };
    this.dialog.querySelector('[data-chart="close"]').addEventListener('click', () => this.close());
    this.dialog.addEventListener('close', () => this.h.onClose?.());
    this.dialog.addEventListener('cancel', (e) => { e.preventDefault(); this.close(); });
    this.canvas.addEventListener('click', (e) => this.onClick(e));
    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const k = e.deltaY > 0 ? 1.2 : 1 / 1.2;
      this.view.radius = Math.max(300, Math.min(4200, this.view.radius * k));
      this.draw();
    }, { passive: false });
    this.canvas.addEventListener('mousemove', (e) => { this.hover = this.toWorld(e); this.draw(); });
    this.canvas.addEventListener('mouseleave', () => { this.hover = null; this.draw(); });
    const act = (name, fn) => this.dialog.querySelector(`[data-chart="${name}"]`).addEventListener('click', () => { fn(); this.h.click?.(); this.draw(); this.status(); });
    act('clear', () => this.h.setWaypoints([]));
    act('tortuga', () => { const hb = this.h.harbor(); this.add(hb.x, hb.z, 'Port Tortuga'); });
    act('objective', () => { const o = this.h.objective(); if (o) this.add(o.x, o.z, o.label); else this.say('There is no objective to mark right now.'); });
    act('relic', () => { const r = this.h.nearestRelic(); if (r) this.add(r.x, r.z, 'Sunken relic'); else this.say('Every relic has been raised.'); });
    act('zoom-ship', () => { const p = this.h.player(); this.view = { cx: p.x, cz: p.z, radius: 700 }; });
    act('zoom-all', () => { this.view = { cx: 0, cz: 0, radius: 2900 }; });
    window.addEventListener('resize', () => { if (this.isOpen) this.resize(); });
  }

  get isOpen() { return this.dialog.open; }

  open() {
    if (this.dialog.open) return;
    this.h.onOpen?.();
    // Open on your own waters; "Whole archipelago" zooms out.
    const p = this.h.player();
    this.view = { cx: p.x, cz: p.z, radius: 1500 };
    this.dialog.showModal();
    this.resize();
    // Settle once layout has finished (fonts, the side panel), then redraw at the true size.
    requestAnimationFrame(() => { if (this.isOpen) this.resize(); });
    setTimeout(() => { if (this.isOpen) this.resize(); }, 120);
    this.status();
    this.dialog.querySelector('[data-chart="close"]').focus();
  }

  // Resume straight away; the dialog's own close event arrives a task later.
  close() { if (this.dialog.open) { this.dialog.close(); this.h.onClose?.(); } }
  toggle() { this.isOpen ? this.close() : this.open(); }

  resize() {
    const r = this.canvas.getBoundingClientRect();
    const dpr = Math.min(2, devicePixelRatio || 1);
    this.canvas.width = Math.max(10, Math.round(r.width * dpr));
    this.canvas.height = Math.max(10, Math.round(r.height * dpr));
    this.dpr = dpr;
    this.draw();
  }

  say(text) { $('chart-status').textContent = text; }

  status() {
    const n = this.h.waypoints().length;
    this.say(n ? `${n} waypoint${n === 1 ? '' : 's'} set. The compass leads to waypoint 1.` : 'No waypoints. Click the sea to drop one, or use the buttons.');
  }

  /** Map scale: pixels per metre, and the chart's centre in pixels. */
  frame() {
    const w = this.canvas.width, h = this.canvas.height;
    const s = (Math.min(w, h) / 2) / this.view.radius;
    return { w, h, s, ox: w / 2, oy: h / 2 };
  }

  // World +z is north (up); +x is west (left), as on the wind rose.
  toScreen(x, z) { const f = this.frame(); return [f.ox - (x - this.view.cx) * f.s, f.oy - (z - this.view.cz) * f.s]; }

  toWorld(e) {
    // Map through the canvas's live CSS size, so clicks stay true even if layout shifted.
    const r = this.canvas.getBoundingClientRect();
    const px = (e.clientX - r.left) * (this.canvas.width / Math.max(1, r.width));
    const py = (e.clientY - r.top) * (this.canvas.height / Math.max(1, r.height));
    const f = this.frame();
    return { x: this.view.cx - (px - f.ox) / f.s, z: this.view.cz - (py - f.oy) / f.s, px, py };
  }

  add(x, z, label = null) {
    const list = this.h.waypoints().slice();
    if (list.length >= MAX_WAYPOINTS) { this.say(`Five waypoints at most. Click one on the chart to remove it.`); return false; }
    list.push({ x, z, label });
    this.h.setWaypoints(list);
    return true;
  }

  onClick(e) {
    const w = this.toWorld(e);
    const list = this.h.waypoints().slice();
    // Clicking an existing waypoint removes it.
    for (let i = 0; i < list.length; i++) {
      const [sx, sy] = this.toScreen(list[i].x, list[i].z);
      if (Math.hypot(sx - w.px, sy - w.py) < 18 * (this.canvas.width / Math.max(1, this.canvas.getBoundingClientRect().width))) {
        list.splice(i, 1);
        this.h.setWaypoints(list);
        this.h.click?.();
        this.draw(); this.status();
        return;
      }
    }
    if (this.add(w.x, w.z)) { this.h.click?.(); this.status(); }
    this.draw();
  }

  draw() {
    if (!this.isOpen) return;
    const g = this.ctx;
    const { w, h, s } = this.frame();
    const d = this.dpr || 1;
    // Sea.
    const grad = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.max(w, h) * 0.7);
    grad.addColorStop(0, '#163a4a'); grad.addColorStop(1, '#0b1f29');
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
    // Portolan rhumb lines from a central rose, and a 500 m grid.
    g.save();
    g.strokeStyle = 'rgba(195, 210, 219, 0.07)';
    g.lineWidth = 1 * d;
    const step = 500;
    const x0 = Math.floor((this.view.cx - this.view.radius * 1.6) / step) * step;
    for (let x = x0; x < this.view.cx + this.view.radius * 1.6; x += step) {
      const [sx] = this.toScreen(x, 0); g.beginPath(); g.moveTo(sx, 0); g.lineTo(sx, h); g.stroke();
    }
    const z0 = Math.floor((this.view.cz - this.view.radius * 1.6) / step) * step;
    for (let z = z0; z < this.view.cz + this.view.radius * 1.6; z += step) {
      const [, sy] = this.toScreen(0, z); g.beginPath(); g.moveTo(0, sy); g.lineTo(w, sy); g.stroke();
    }
    const [rx, ry] = this.toScreen(0, -1200);
    g.strokeStyle = 'rgba(163, 132, 80, 0.16)';
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      g.beginPath(); g.moveTo(rx, ry); g.lineTo(rx + Math.cos(a) * w * 1.5, ry + Math.sin(a) * w * 1.5); g.stroke();
    }
    g.restore();
    // Islands, with reef shading and names.
    const world = this.h.world();
    for (const isl of world.islands) {
      g.beginPath();
      for (let i = 0; i <= 48; i++) {
        const a = (i / 48) * Math.PI * 2;
        const r = islandRadius(isl, a) * 1.25;
        const [px, py] = this.toScreen(isl.x + Math.cos(a) * r, isl.z + Math.sin(a) * r);
        if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
      }
      g.fillStyle = 'rgba(54, 214, 198, 0.12)';
      g.fill();
      g.beginPath();
      for (let i = 0; i <= 48; i++) {
        const a = (i / 48) * Math.PI * 2;
        const r = islandRadius(isl, a) * 0.95;
        const [px, py] = this.toScreen(isl.x + Math.cos(a) * r, isl.z + Math.sin(a) * r);
        if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
      }
      g.fillStyle = '#c9b48a';
      g.fill();
      g.strokeStyle = '#6d5838';
      g.lineWidth = 1.5 * d;
      g.stroke();
      // Hill shading toward the peak.
      const [cx, cy] = this.toScreen(isl.x, isl.z);
      const hr = isl.R * 0.6 * s;
      const hg = g.createRadialGradient(cx, cy, 0, cx, cy, hr);
      hg.addColorStop(0, 'rgba(58, 96, 50, 0.85)'); hg.addColorStop(1, 'rgba(58, 96, 50, 0)');
      g.fillStyle = hg;
      g.beginPath(); g.arc(cx, cy, hr, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ebe4d3';
      g.font = `italic ${Math.round(13 * d)}px "Baskerville Old Face", Georgia, serif`;
      g.textAlign = 'center';
      g.fillText(isl.name, cx, cy + isl.R * s * 1.3 + 14 * d);
    }
    // Port Tortuga anchorage.
    const hb = this.h.harbor();
    const [hx, hy] = this.toScreen(hb.x, hb.z);
    this.anchor(g, hx, hy, d);
    // Unraised relics.
    for (const r of world.relics) {
      if (r.taken) continue;
      const [px, py] = this.toScreen(r.x, r.z);
      g.save(); g.translate(px, py); g.rotate(Math.PI / 4);
      g.fillStyle = '#3fe0a0'; g.fillRect(-5 * d, -5 * d, 10 * d, 10 * d);
      g.restore();
    }
    // Objective.
    const obj = this.h.objective();
    if (obj) {
      const [ox, oy] = this.toScreen(obj.x, obj.z);
      g.strokeStyle = '#f2a33a'; g.lineWidth = 3 * d;
      g.beginPath(); g.moveTo(ox - 8 * d, oy - 8 * d); g.lineTo(ox + 8 * d, oy + 8 * d); g.moveTo(ox + 8 * d, oy - 8 * d); g.lineTo(ox - 8 * d, oy + 8 * d); g.stroke();
      g.fillStyle = '#f2a33a';
      g.font = `${Math.round(12 * d)}px "Gill Sans", Corbel, sans-serif`;
      g.textAlign = 'left';
      g.fillText(obj.label, ox + 12 * d, oy + 4 * d);
    }
    // Ships nearby.
    const colors = { navy: '#8fb4ff', cursed: '#3fe0a0', merchant: '#c3d2db', smuggler: '#c3d2db' };
    for (const e of this.h.enemies()) {
      const [ex, ey] = this.toScreen(e.x, e.z);
      g.fillStyle = colors[e.faction] || '#c3d2db';
      g.beginPath(); g.arc(ex, ey, 4 * d, 0, Math.PI * 2); g.fill();
    }
    // Waypoint route.
    const p = this.h.player();
    const [sx, sy] = this.toScreen(p.x, p.z);
    const wps = this.h.waypoints();
    if (wps.length) {
      g.save();
      g.strokeStyle = 'rgba(242, 163, 58, 0.8)';
      g.setLineDash([8 * d, 6 * d]);
      g.lineWidth = 2 * d;
      g.beginPath(); g.moveTo(sx, sy);
      for (const wp of wps) { const [wx, wy] = this.toScreen(wp.x, wp.z); g.lineTo(wx, wy); }
      g.stroke();
      g.restore();
      wps.forEach((wp, i) => {
        const [wx, wy] = this.toScreen(wp.x, wp.z);
        g.fillStyle = i === 0 ? '#f2a33a' : '#0c1316';
        g.strokeStyle = '#f2a33a'; g.lineWidth = 2 * d;
        g.beginPath(); g.arc(wx, wy, 11 * d, 0, Math.PI * 2); g.fill(); g.stroke();
        g.fillStyle = i === 0 ? '#1a0f03' : '#f2a33a';
        g.font = `${Math.round(12 * d)}px "Gill Sans", Corbel, sans-serif`;
        g.textAlign = 'center';
        g.fillText(String(i + 1), wx, wy + 4 * d);
      });
    }
    // Your ship: an amber arrow along the heading.
    g.save();
    g.translate(sx, sy);
    g.rotate(-p.heading + Math.PI);
    g.fillStyle = '#f2a33a'; g.strokeStyle = '#1a0f03'; g.lineWidth = 1.5 * d;
    g.beginPath(); g.moveTo(0, 12 * d); g.lineTo(7 * d, -8 * d); g.lineTo(0, -4 * d); g.lineTo(-7 * d, -8 * d); g.closePath(); g.fill(); g.stroke();
    g.restore();
    // Hover readout.
    if (this.hover) {
      const dist = Math.hypot(this.hover.x - p.x, this.hover.z - p.z);
      g.fillStyle = 'rgba(12, 19, 22, 0.85)';
      g.fillRect(this.hover.px + 12 * d, this.hover.py - 22 * d, 92 * d, 20 * d);
      g.fillStyle = '#ebe4d3';
      g.font = `${Math.round(12 * d)}px "Gill Sans", Corbel, sans-serif`;
      g.textAlign = 'left';
      g.fillText(`${Math.round(dist)} m away`, this.hover.px + 18 * d, this.hover.py - 8 * d);
    }
    // North arrow.
    g.fillStyle = '#ebe4d3';
    g.font = `${Math.round(14 * d)}px "Baskerville Old Face", Georgia, serif`;
    g.textAlign = 'center';
    g.fillText('N', w - 28 * d, 30 * d);
    g.beginPath(); g.moveTo(w - 28 * d, 36 * d); g.lineTo(w - 22 * d, 52 * d); g.lineTo(w - 34 * d, 52 * d); g.closePath(); g.fill();
  }

  anchor(g, x, y, d) {
    g.save();
    g.strokeStyle = '#ebe4d3'; g.lineWidth = 2 * d;
    g.beginPath(); g.arc(x, y - 7 * d, 3 * d, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.moveTo(x, y - 4 * d); g.lineTo(x, y + 8 * d); g.moveTo(x - 6 * d, y); g.lineTo(x + 6 * d, y);
    g.moveTo(x - 7 * d, y + 4 * d); g.quadraticCurveTo(x, y + 12 * d, x + 7 * d, y + 4 * d); g.stroke();
    g.restore();
  }
}
