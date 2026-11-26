// The Captain's Logbook screen: sign in as an existing captain, hoist new
// colours, strike a captain from the log, and export or import a save file.
import { CRESTS, rankFor, formatPlaytime } from '../data/profileManager.js';
import { drawEmblem } from '../entities/shipwright.js';

const $ = (id) => document.getElementById(id);

export class CaptainsLog {
  /** hooks: { pm, onSelect(profile), click() } */
  constructor(hooks) {
    this.h = hooks;
    this.pm = hooks.pm;
    this.dialog = $('logbook');
    this.listEl = $('lb-list');
    this.empty = $('lb-empty');
    this.status = $('lb-status');
    this.form = $('lb-form');
    this.closeBtn = this.dialog.querySelector('[data-lb="close"]');
    this.closeBtn.addEventListener('click', () => this.close());
    this.dialog.addEventListener('cancel', (e) => { e.preventDefault(); if (this.pm.active) this.close(); });
    // Crest picker.
    const crests = $('lb-crests');
    CRESTS.forEach((c, i) => {
      const label = document.createElement('label');
      label.className = 'crest';
      const input = document.createElement('input');
      input.type = 'radio'; input.name = 'crest'; input.value = c.id; input.checked = i === 0;
      const cv = document.createElement('canvas');
      cv.width = cv.height = 64;
      cv.setAttribute('aria-hidden', 'true');
      const g = cv.getContext('2d');
      g.fillStyle = { black: '#141414', crimson: '#7e1b16', emerald: '#1f6b4b', gold: '#a37a25' }[c.flag];
      g.fillRect(0, 8, 64, 48);
      g.fillStyle = '#eee3c9'; g.strokeStyle = '#eee3c9';
      drawEmblem(g, c.id, 32, 33, 20);
      const name = document.createElement('span');
      name.textContent = c.name;
      label.append(input, cv, name);
      crests.appendChild(label);
    });
    this.form.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(this.form);
      const r = this.pm.create({ captain: fd.get('captain'), ship: fd.get('ship'), crest: fd.get('crest') });
      const err = $('lb-name-err');
      if (!r.ok) {
        err.textContent = r.reason === 'name' ? 'Every captain needs a name. Write one in the log.' : 'The logbook is full (8 captains). Strike one out first.';
        err.hidden = false;
        $('lb-captain').focus();
        return;
      }
      err.hidden = true;
      this.form.reset();
      this.h.click?.();
      this.h.onSelect(r.profile, true);
      this.close();
    });
    $('lb-export').addEventListener('click', () => this.exportActive());
    $('lb-import').addEventListener('change', (e) => this.importFile(e.target.files?.[0]));
  }

  get isOpen() { return this.dialog.open; }

  open(reason = '') {
    this.render();
    this.closeBtn.hidden = !this.pm.active;
    $('lb-sub').textContent = reason || (this.pm.list.length ? 'Who takes the helm today?' : 'Sign your name to begin your first voyage.');
    if (!this.dialog.open) this.dialog.showModal();
    const first = this.listEl.querySelector('[data-take]') || $('lb-captain');
    first?.focus();
  }

  close() { if (this.dialog.open) this.dialog.close(); }

  say(text) { this.status.textContent = text; }

  render() {
    this.listEl.textContent = '';
    const list = [...this.pm.list].sort((a, b) => (b.lastPlayed || 0) - (a.lastPlayed || 0));
    this.empty.hidden = list.length > 0;
    $('lb-export').disabled = false;
    for (const p of list) {
      const li = document.createElement('li');
      li.className = 'captain';
      if (this.pm.active?.id === p.id) li.dataset.active = 'true';
      const rank = rankFor(p.save);
      const name = document.createElement('p'); name.className = 'captain__name'; name.textContent = `Captain ${p.captain}`;
      const ship = document.createElement('p'); ship.className = 'captain__ship'; ship.textContent = p.ship;
      const rk = document.createElement('p'); rk.className = 'captain__rank';
      rk.textContent = rank.next ? `${rank.name} · ${rank.toNext.toLocaleString()} notoriety to ${rank.next}` : `${rank.name} · notoriety ${rank.notoriety.toLocaleString()}`;
      const dl = document.createElement('dl'); dl.className = 'captain__stats';
      for (const [k, v] of [['Gold', p.save.gold.toLocaleString()], ['Plundered', p.save.stats.plundered.toLocaleString()], ['Ships sunk', String(p.save.stats.sunk)], ['Played', formatPlaytime(p.save.stats.playtime)]]) {
        const d = document.createElement('div');
        const dt = document.createElement('dt'); dt.textContent = k;
        const dd = document.createElement('dd'); dd.textContent = v;
        d.append(dt, dd); dl.appendChild(d);
      }
      const actions = document.createElement('div'); actions.className = 'captain__actions';
      const take = document.createElement('button');
      take.type = 'button'; take.className = 'btn btn--lamp'; take.dataset.take = p.id;
      take.textContent = this.pm.active?.id === p.id ? 'Continue' : 'Take the helm';
      take.addEventListener('click', () => { this.pm.select(p.id); this.h.click?.(); this.h.onSelect(p, false); this.close(); });
      const del = document.createElement('button');
      del.type = 'button'; del.className = 'btn btn--quiet'; del.textContent = 'Strike from the log';
      del.addEventListener('click', () => {
        if (del.dataset.confirm !== 'true') {
          del.dataset.confirm = 'true';
          del.textContent = `Strike ${p.captain} for good?`;
          setTimeout(() => { if (del.isConnected) { del.dataset.confirm = 'false'; del.textContent = 'Strike from the log'; } }, 4000);
          return;
        }
        this.pm.remove(p.id);
        this.say(`Captain ${p.captain} was struck from the log.`);
        this.closeBtn.hidden = !this.pm.active;
        this.render();
      });
      actions.append(take, del);
      li.append(name, ship, rk, dl, actions);
      this.listEl.appendChild(li);
    }
  }

  exportActive() {
    const p = this.pm.active || this.pm.list[0];
    if (!p) { this.say('Create a captain first; there is nothing to export yet.'); return; }
    this.h.beforeExport?.();
    const text = this.pm.exportProfile(p.id);
    const blob = new Blob([text], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `captain-${p.captain.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    this.say(`Saved Captain ${p.captain}'s log as ${a.download}.`);
  }

  async importFile(file) {
    if (!file) return;
    if (file.size > 256 * 1024) { this.say('That file is too large to be a captain\'s log.'); return; }
    const text = await file.text();
    const r = this.pm.importProfile(text);
    $('lb-import').value = '';
    if (!r.ok) {
      this.say(r.reason === 'full' ? 'The logbook is full. Strike a captain out first.' : 'That file isn\'t a Black Horizon captain\'s log.');
      return;
    }
    this.say(`Captain ${r.profile.captain} ${r.replaced ? 'updated' : 'added'} from the backup.`);
    this.render();
  }
}
