// First-run guide, "Spyglass sightings": an opt-in invitation, then a tour
// that looks at each part of the ship through a round brass-rimmed lens cut
// out of the dark. A rope line runs from the card (a tarred plank lashed at
// the top) to the sighting. The tour spans the title and the voyage, waits
// for targets, traps focus, and speaks each step through aria-live.
const SEEN_KEY = 'bh.guide.seen';

export function guideSeen() {
  try { return localStorage.getItem(SEEN_KEY) === '1'; } catch { return false; }
}
export function markGuideSeen() {
  try { localStorage.setItem(SEEN_KEY, '1'); } catch { /* private mode: fine */ }
}

const nextFrame = () => new Promise((r) => {
  let done = false;
  const go = () => { if (!done) { done = true; r(); } };
  requestAnimationFrame(go);
  setTimeout(go, 50); // rAF stalls in background tabs
});

export class Guide {
  constructor({ steps, onStart, onEnd, canVisit = () => true }) {
    this.steps = steps;
    this.canVisit = canVisit;
    this.onStart = onStart;
    this.onEnd = onEnd;
    this.root = document.getElementById('coach');
    this.card = this.root.querySelector('.coach__card');
    this.lens = this.root.querySelector('.coach__lens');
    const ropes = this.root.querySelectorAll('.coach__rope path');
    this.rope = ropes[0]; this.ropeTwist = ropes[1];
    this.titleEl = document.getElementById('coach-title');
    this.bodyEl = document.getElementById('coach-body');
    this.countEl = document.getElementById('coach-count');
    this.live = document.getElementById('coach-live');
    this.bar = this.root.querySelector('.coach__progress span');
    this.backBtn = this.root.querySelector('[data-coach="back"]');
    this.nextBtn = this.root.querySelector('[data-coach="next"]');
    this.active = false;
    this.list = steps;
    this.i = 0;
    this.root.querySelector('[data-coach="close"]').addEventListener('click', () => this.close());
    this.backBtn.addEventListener('click', () => this.back());
    this.nextBtn.addEventListener('click', () => (this.i >= this.list.length - 1 ? this.close(true) : this.go(this.i + 1)));
    this.onKey = (e) => {
      if (!this.active) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); this.close(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); e.stopImmediatePropagation(); this.nextBtn.click(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopImmediatePropagation(); this.back(); }
      else if (e.key === 'Tab') this.trap(e);
    };
    window.addEventListener('keydown', this.onKey, true);
    this.reposition = () => { if (this.active) this.place(); };
    window.addEventListener('resize', this.reposition);
    window.addEventListener('scroll', this.reposition, true);

    this.invite = document.getElementById('guide-invite');
    this.invite.querySelector('[data-invite="start"]').addEventListener('click', () => { this.hideInvite(); this.start(); });
    this.invite.querySelector('[data-invite="later"]').addEventListener('click', () => { this.hideInvite(); markGuideSeen(); });
  }

  showInvite() {
    if (guideSeen()) return false;
    this.invite.hidden = false;
    return true;
  }
  hideInvite() { this.invite.hidden = true; }

  /** Start the tour. filter: optional predicate to tour only some steps ("this screen"). */
  async start(filter = null) {
    this.hideInvite();
    markGuideSeen();
    this.list = filter ? this.steps.filter(filter) : this.steps;
    if (!this.list.length) return;
    this.active = true;
    this.lastFocus = document.activeElement;
    this.onStart?.();
    this.root.hidden = false;
    await this.go(0);
  }

  async go(i) {
    if (i < 0 || i >= this.list.length) return;
    this.i = i;
    const step = this.list[i];
    this.card.style.visibility = 'hidden';
    if (step.before) await step.before();
    this.target = await this.waitFor(step.target);
    if (!this.active) return;
    if (this.target) {
      const r = this.target.getBoundingClientRect();
      if (r.top < 0 || r.bottom > innerHeight) this.target.scrollIntoView({ block: 'center', behavior: 'instant' });
    }
    const n = this.list.length;
    this.countEl.textContent = `Sighting ${i + 1} of ${n}`;
    this.titleEl.textContent = step.title;
    this.bodyEl.innerHTML = step.body; // authored copy from main.js, never user data
    this.bar.style.transform = `scaleX(${(i + 1) / n})`;
    const canBack = this.prevIndex() >= 0;
    this.backBtn.disabled = !canBack;
    this.backBtn.style.visibility = canBack ? 'visible' : 'hidden';
    this.nextBtn.textContent = i === n - 1 ? 'Finish' : 'Next';
    this.live.textContent = `Sighting ${i + 1} of ${n}: ${step.title}. ${this.bodyEl.textContent}`;
    this.place();
    this.card.style.visibility = 'visible';
    this.card.style.animation = 'none'; void this.card.offsetWidth; this.card.style.animation = '';
    this.nextBtn.focus({ preventScroll: true });
  }

  prevIndex() {
    for (let k = this.i - 1; k >= 0; k--) if (this.canVisit(this.list[k])) return k;
    return -1;
  }

  back() { const k = this.prevIndex(); if (k >= 0) this.go(k); }

  async waitFor(sel) {
    if (!sel) return null;
    for (let k = 0; k < 120; k++) {
      const el = document.querySelector(sel);
      if (el) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) return el;
      }
      await nextFrame();
    }
    return null;
  }

  place() {
    const vw = innerWidth, vh = innerHeight, gap = 30;
    const card = this.card.getBoundingClientRect();
    const cw = card.width, ch = card.height;
    let cx, cy, rad;
    if (this.target) {
      const t = this.target.getBoundingClientRect();
      cx = t.left + t.width / 2; cy = t.top + t.height / 2;
      rad = Math.min(Math.max(t.width, t.height) / 2 + 14, Math.min(vw, vh) * 0.42);
      Object.assign(this.lens.style, { left: `${cx - rad}px`, top: `${cy - rad}px`, width: `${rad * 2}px`, height: `${rad * 2}px` });
      this.root.dataset.centre = 'false';
    } else {
      cx = vw / 2; cy = vh / 2; rad = 0;
      Object.assign(this.lens.style, { left: `${cx}px`, top: `${cy}px` });
      this.root.dataset.centre = 'true';
    }
    let x, y;
    const narrow = vw < 600;
    if (narrow) {
      // Dock the card to whichever edge the sighting is not near.
      x = 16;
      y = cy > vh / 2 ? 16 : vh - ch - 16;
      this.card.style.width = `${vw - 32}px`;
    } else {
      this.card.style.width = '';
      const r = { left: cx - rad, top: cy - rad, width: rad * 2, height: rad * 2 };
      const fits = {
        right: r.left + r.width + gap + cw < vw - 8,
        left: r.left - gap - cw > 8,
        below: r.top + r.height + gap + ch < vh - 8,
        above: r.top - gap - ch > 8,
      };
      const side = this.target ? (['right', 'left', 'above', 'below'].find((s) => fits[s]) || 'centre') : 'centre';
      if (side === 'below') { x = cx - cw / 2; y = r.top + r.height + gap; }
      else if (side === 'above') { x = cx - cw / 2; y = r.top - gap - ch; }
      else if (side === 'right') { x = r.left + r.width + gap; y = cy - ch / 2; }
      else if (side === 'left') { x = r.left - gap - cw; y = cy - ch / 2; }
      else { x = vw / 2 - cw / 2; y = vh / 2 - ch / 2; }
      x = Math.max(12, Math.min(vw - cw - 12, x));
      y = Math.max(12, Math.min(vh - ch - 12, y));
    }
    this.card.style.left = `${x}px`;
    this.card.style.top = `${y}px`;
    // Rope: a sagging line from the card's nearest edge to the lens rim.
    if (this.target && !narrow) {
      const ax = Math.max(x, Math.min(x + cw, cx)), ay = Math.max(y, Math.min(y + ch, cy));
      const dx = ax - cx, dy = ay - cy, d = Math.hypot(dx, dy) || 1;
      const bx = cx + (dx / d) * (rad + 4), by = cy + (dy / d) * (rad + 4);
      const mx = (ax + bx) / 2, my = (ay + by) / 2 + Math.min(40, Math.hypot(bx - ax, by - ay) * 0.18);
      const dpath = d > rad + 10 ? `M${ax.toFixed(1)} ${ay.toFixed(1)} Q${mx.toFixed(1)} ${my.toFixed(1)} ${bx.toFixed(1)} ${by.toFixed(1)}` : '';
      this.rope.setAttribute('d', dpath);
      this.ropeTwist.setAttribute('d', dpath);
    } else {
      this.rope.setAttribute('d', '');
      this.ropeTwist.setAttribute('d', '');
    }
  }

  trap(e) {
    const f = [...this.card.querySelectorAll('button:not([disabled])')].filter((b) => b.style.visibility !== 'hidden');
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    else if (!this.card.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
  }

  close(finished = false) {
    if (!this.active) return;
    this.active = false;
    this.root.hidden = true;
    markGuideSeen();
    this.onEnd?.(finished);
    if (this.lastFocus && document.contains(this.lastFocus)) this.lastFocus.focus?.({ preventScroll: true });
  }
}

export class HelpDrawer {
  constructor({ onOpen, onClose, onTour, onTourScreen }) {
    this.dialog = document.getElementById('help');
    this.onOpen = onOpen; this.onClose = onClose;
    this.dialog.querySelector('[data-help="close"]').addEventListener('click', () => this.close());
    this.dialog.querySelector('[data-help="tour"]').addEventListener('click', () => { this.close(); onTour(); });
    this.dialog.querySelector('[data-help="tour-screen"]').addEventListener('click', () => { this.close(); onTourScreen(); });
    this.dialog.addEventListener('close', () => this.onClose?.());
    this.dialog.addEventListener('click', (e) => { if (e.target === this.dialog) this.close(); });
  }
  get isOpen() { return this.dialog.open; }
  open() { if (this.dialog.open) return; this.onOpen?.(); this.dialog.showModal(); }
  close() { if (this.dialog.open) this.dialog.close(); }
  toggle() { this.isOpen ? this.close() : this.open(); }
}
