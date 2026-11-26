// The sailing score: an original, swashbuckling orchestral soundtrack
// synthesised with the Web Audio API. Four themes written for this game:
// driving 6/8 string ostinatos, a horn section carrying the melody, a choir
// pad on the chords, timpani on the downbeats and cymbal swells into each
// phrase. It plays while you cruise out of combat; combat cuts it off with
// the bosun's "Man the guns!" and the battle music takes over.
//
// You can also play your own licensed audio instead of the synthesised score:
// list the files in js/assets/assetHooks.js (MUSIC.tracks). Nothing ships
// with the game; the files are yours to supply.

const SCALES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  harmonic: [0, 2, 3, 5, 7, 8, 11],
};

const VOWEL_AH = [[730, 1], [1090, 0.5], [2440, 0.22]];

/**
 * Time unit: one eighth note. `bpm` counts eighth notes. `meter` is eighths per
 * bar. `lead` is four two-bar lines of [scale degree | null, eighths]. `chords`
 * gives the chord root (scale degree) for each bar of the eight-bar section.
 */
export const TRACKS = [
  {
    id: 'black-horizon', title: 'Black Horizon', bpm: 300, meter: 6, root: 62, scale: 'minor',
    chords: [0, 5, 6, 4, 0, 5, 3, 4],
    ostinato: [0, 0, 12, 0, 0, 7],
    lead: [
      [[4, 3], [3, 1], [2, 2], [1, 2], [2, 1], [4, 3]],
      [[5, 2], [4, 1], [3, 2], [2, 1], [4, 3], [0, 3]],
      [[7, 3], [6, 1], [5, 2], [4, 1], [5, 1], [6, 1], [4, 3]],
      [[3, 2], [2, 1], [1, 2], [2, 1], [0, 6]],
    ],
    timpani: [0, 3],
  },
  {
    id: 'canvas-and-salt', title: 'Canvas and Salt', bpm: 220, meter: 6, root: 62, scale: 'major', pluck: true,
    chords: [0, 4, 5, 3, 0, 4, 3, 4],
    ostinato: [0, 7, 12, 16, 12, 7],
    lead: [
      [[2, 2], [4, 2], [7, 2], [6, 3], [4, 1], [5, 2]],
      [[4, 2], [2, 2], [1, 2], [2, 4], [null, 2]],
      [[2, 2], [4, 2], [7, 2], [9, 3], [8, 1], [7, 2]],
      [[6, 2], [5, 2], [4, 2], [0, 4], [null, 2]],
    ],
    timpani: [0],
  },
  {
    id: 'cursed-doubloons', title: 'The Cursed Doubloons', bpm: 180, meter: 8, root: 62, scale: 'harmonic', low: true,
    chords: [0, 5, 3, 4, 0, 5, 1, 4],
    ostinato: [0, 0, 7, 0, 12, 0, 7, 0],
    lead: [
      [[0, 4], [2, 2], [3, 2], [4, 6], [3, 2]],
      [[5, 4], [4, 2], [3, 2], [2, 4], [1, 4]],
      [[0, 4], [2, 2], [3, 2], [4, 4], [7, 4]],
      [[6, 2], [5, 2], [4, 4], [1, 4], [0, 4]],
    ],
    timpani: [0, 4],
  },
  {
    id: 'run-before-the-wind', title: 'Run Before the Wind', bpm: 340, meter: 6, root: 69, scale: 'minor', snare: true,
    chords: [0, 6, 5, 6, 0, 6, 5, 4],
    ostinato: [0, 12, 0, 7, 12, 7],
    lead: [
      [[0, 1], [2, 1], [4, 1], [7, 3], [6, 1], [4, 1], [6, 1], [5, 3]],
      [[4, 1], [2, 1], [4, 1], [5, 3], [4, 2], [2, 1], [1, 3]],
      [[0, 1], [2, 1], [4, 1], [7, 3], [9, 2], [8, 1], [7, 3]],
      [[6, 1], [5, 1], [4, 1], [2, 3], [0, 6]],
    ],
    timpani: [0, 3],
  },
];

export function degreeToMidi(track, d) {
  const sc = SCALES[track.scale];
  const oct = Math.floor(d / 7);
  const i = ((d % 7) + 7) % 7;
  return track.root + oct * 12 + sc[i];
}

/** Eighths in one lead line (each line must fill two bars). */
export function lineEighths(line) { return line.reduce((s, n) => s + n[1], 0); }

/** Flatten the four lead lines into [{deg, start, len}] in eighths from the section start. */
export function flattenLead(track) {
  const out = [];
  let t = 0;
  for (const line of track.lead) for (const [deg, len] of line) { out.push({ deg, start: t, len }); t += len; }
  return out;
}

const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

export class SailingScore {
  /** audio: a NavalAudio (its context, buses, noise buffers and reverb). */
  constructor(audio) {
    this.audio = audio;
    this.playing = false;
    this.songIndex = 0;
    this.onLine = null;   // (heading, title, chorus) => void
    this.onStop = null;
    this.volume = 0.85;
    this.timer = null;
    this.external = [];   // licensed tracks supplied by the player (assetHooks.js)
    this.buffers = new Map();
  }

  get ctx() { return this.audio.ctx; }
  get tracks() { return this.external.length ? this.external : TRACKS; }
  get song() { return this.tracks[this.songIndex % this.tracks.length]; }

  /** Use the player's own audio files instead of the synthesised themes. */
  setExternalTracks(list) {
    this.external = (list || []).filter((t) => t && t.url).map((t, i) => ({ id: `ext-${i}`, title: t.title || `Track ${i + 1}`, url: t.url, external: true }));
    this.songIndex = 0;
  }

  start(index = null) {
    if (!this.audio.enabled || !this.ctx) return false;
    if (this.playing) this.stop(false);
    if (index !== null) this.songIndex = ((index % this.tracks.length) + this.tracks.length) % this.tracks.length;
    const c = this.ctx;
    this.bus = c.createGain();
    this.bus.gain.value = 0.0001;
    this.bus.gain.setTargetAtTime(this.volume, c.currentTime, 0.6);
    this.bus.connect(this.audio.master);
    const send = c.createGain(); send.gain.value = 0.5;
    this.bus.connect(send).connect(this.audio.reverbSend);
    this.playing = true;
    if (this.song.external) { this.playExternal(); return true; }
    this.bar = 0;
    this.pass = 0;
    this.nextTime = c.currentTime + 0.3;
    this.lead = flattenLead(this.song);
    this.announce();
    this.timer = setInterval(() => this.schedule(), 90);
    this.schedule();
    return true;
  }

  announce() {
    const title = this.song.title;
    const delay = Math.max(0, (this.nextTime - this.ctx.currentTime) * 1000);
    setTimeout(() => { if (this.playing) this.onLine?.('The sailing score', title, false); }, delay);
  }

  stop(callout = false) {
    if (!this.playing) return;
    this.playing = false;
    clearInterval(this.timer);
    this.timer = null;
    const c = this.ctx;
    const bus = this.bus;
    bus.gain.cancelScheduledValues(c.currentTime);
    bus.gain.setTargetAtTime(0.0001, c.currentTime, callout ? 0.04 : 0.8);
    if (this.source) { const s = this.source; setTimeout(() => { try { s.stop(); } catch { /* ended */ } }, 2500); this.source = null; }
    setTimeout(() => { try { bus.disconnect(); } catch { /* gone */ } }, 3500);
    if (callout) this.callout();
    this.onStop?.(callout);
  }

  next() {
    this.songIndex = (this.songIndex + 1) % this.tracks.length;
    if (this.playing) this.start(this.songIndex);
    return this.song;
  }

  callout() {
    const c = this.ctx;
    const t = c.currentTime;
    const dest = this.audio.out(0, 0.6);
    this.audio.thump(t, dest, 110, 42, 1.1, 1.1);
    this.audio.noiseHit(t, dest, { dur: 1.2, f0: 700, f1: 60, gain: 0.5, buf: this.audio.brown });
    this.audio.noiseHit(t + 0.02, dest, { dur: 0.9, type: 'highpass', f0: 4200, f1: 2500, gain: 0.18 });
    try {
      if ('speechSynthesis' in window && window.SpeechSynthesisUtterance) {
        speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance('Man the guns, Captain!');
        u.rate = 1.12; u.pitch = 0.7; u.volume = Math.min(1, this.audio.volume + 0.1);
        speechSynthesis.speak(u);
      }
    } catch { /* no speech engine: the drum and banner carry it */ }
  }

  // ---------------------------------------------------------- Licensed files

  async playExternal() {
    const tr = this.song;
    this.onLine?.('Now playing', tr.title, false);
    try {
      let buf = this.buffers.get(tr.url);
      if (!buf) {
        const res = await fetch(tr.url);
        if (!res.ok) throw new Error(`${res.status}`);
        buf = await this.ctx.decodeAudioData(await res.arrayBuffer());
        this.buffers.set(tr.url, buf);
      }
      if (!this.playing || this.song !== tr) return;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.connect(this.bus);
      src.onended = () => { if (this.playing && this.source === src) { this.songIndex = (this.songIndex + 1) % this.tracks.length; this.start(this.songIndex); } };
      src.start();
      this.source = src;
    } catch (e) {
      console.warn(`Music file not playable (${tr.url}):`, e?.message || e);
      this.external = [];
      if (this.playing) this.start(0);
    }
  }

  // ---------------------------------------------------------- Synthesised themes

  schedule() {
    if (!this.playing) return;
    const c = this.ctx;
    const tr = this.song;
    const eighth = 60 / tr.bpm;
    while (this.playing && this.nextTime < c.currentTime + 0.5) {
      const bars = tr.chords.length;
      if (this.bar >= bars) {
        this.bar = 0;
        this.pass++;
        if (this.pass >= 2) {
          // Two passes of the theme, a breath, then the next one.
          this.songIndex = (this.songIndex + 1) % this.tracks.length;
          const nextTrack = this.song;
          this.nextTime += eighth * tr.meter;
          this.pass = 0;
          if (nextTrack.external) { this.start(this.songIndex); return; }
          this.lead = flattenLead(nextTrack);
          this.announce();
          return;
        }
      }
      this.playBar(tr, this.bar, this.nextTime, eighth);
      this.nextTime += eighth * tr.meter;
      this.bar++;
    }
  }

  playBar(tr, bar, t0, eighth) {
    const chordDeg = tr.chords[bar];
    const rootMidi = degreeToMidi(tr, chordDeg) - 24;
    const third = degreeToMidi(tr, chordDeg + 2) - 12;
    const fifth = degreeToMidi(tr, chordDeg + 4) - 12;
    const barLen = eighth * tr.meter;
    const second = this.pass === 1;
    // Strings: a driving ostinato on the chord root.
    for (let i = 0; i < tr.meter; i++) {
      const off = tr.ostinato[i % tr.ostinato.length];
      const when = t0 + i * eighth;
      if (tr.pluck) this.pluck(hz(rootMidi + 12 + off), when, eighth * 1.6, 0.05);
      else this.strings(hz(rootMidi + off), when, eighth * 0.85, i % 3 === 0 ? 0.075 : 0.05);
    }
    // Choir pad on the chord.
    for (const m of [rootMidi + 12, third, fifth]) this.choir(hz(m), t0, barLen, tr.low ? 0.034 : 0.022);
    // Timpani.
    for (const b of tr.timpani) this.timpani(t0 + b * eighth, b === 0 ? 1 : 0.6);
    if (tr.snare) for (let i = 1; i < tr.meter; i += 2) this.snare(t0 + i * eighth, 0.35);
    // A cymbal swell into every fourth bar.
    if (bar % 4 === 3) this.swell(t0, barLen);
    // Horns: the melody notes that begin in this bar.
    const start = bar * tr.meter, end = start + tr.meter;
    for (const n of this.lead) {
      if (n.start < start || n.start >= end || n.deg === null) continue;
      const when = t0 + (n.start - start) * eighth;
      const m = degreeToMidi(tr, n.deg) - (tr.low ? 12 : 0);
      this.horn(hz(m), when, n.len * eighth, second ? 0.075 : 0.065);
      // Second pass: strings double the tune an octave up.
      if (second) this.violin(hz(m + 12), when, n.len * eighth);
    }
  }

  strings(f, when, dur, amp) {
    const c = this.ctx;
    const g = c.createGain();
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1100; lp.Q.value = 0.8;
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(amp, when + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    for (const det of [-7, 7]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f * Math.pow(2, det / 1200);
      o.connect(lp);
      o.start(when); o.stop(when + dur + 0.05);
    }
    lp.connect(g).connect(this.bus);
  }

  pluck(f, when, dur, amp) {
    const c = this.ctx;
    const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(f * 8, when); lp.frequency.exponentialRampToValueAtTime(f * 1.5, when + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, when); g.gain.exponentialRampToValueAtTime(amp, when + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    o.connect(lp).connect(g).connect(this.bus);
    o.start(when); o.stop(when + dur + 0.05);
  }

  horn(f, when, dur, amp) {
    const c = this.ctx;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 2;
    lp.frequency.setValueAtTime(500, when);
    lp.frequency.exponentialRampToValueAtTime(2300, when + 0.09);
    lp.frequency.exponentialRampToValueAtTime(1300, when + Math.min(dur, 0.5));
    const g = c.createGain();
    const a = Math.min(0.05, dur * 0.2);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(amp, when + a);
    g.gain.setValueAtTime(amp * 0.85, when + Math.max(a, dur - 0.06));
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur + 0.15);
    const vib = c.createOscillator(); vib.frequency.value = 5.2;
    const va = c.createGain();
    va.gain.setValueAtTime(0, when); va.gain.linearRampToValueAtTime(f * 0.005, when + Math.min(0.4, dur));
    vib.connect(va);
    for (const det of [-6, 6, 0]) {
      const o = c.createOscillator();
      o.type = det === 0 ? 'square' : 'sawtooth';
      o.frequency.value = f * Math.pow(2, det / 1200) * (det === 0 ? 0.5 : 1);
      va.connect(o.frequency);
      const og = c.createGain(); og.gain.value = det === 0 ? 0.35 : 0.5;
      o.connect(og).connect(lp);
      o.start(when); o.stop(when + dur + 0.25);
    }
    vib.start(when); vib.stop(when + dur + 0.25);
    lp.connect(g).connect(this.bus);
  }

  violin(f, when, dur) {
    const c = this.ctx;
    const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
    const vib = c.createOscillator(); vib.frequency.value = 6;
    const va = c.createGain(); va.gain.value = f * 0.007;
    vib.connect(va).connect(o.frequency);
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 450;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3400;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, when); g.gain.exponentialRampToValueAtTime(0.022, when + 0.06); g.gain.exponentialRampToValueAtTime(0.0001, when + dur + 0.1);
    o.connect(hp).connect(lp).connect(g).connect(this.bus);
    o.start(when); vib.start(when); o.stop(when + dur + 0.15); vib.stop(when + dur + 0.15);
  }

  choir(f, when, dur, amp) {
    const c = this.ctx;
    const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, when); g.gain.linearRampToValueAtTime(amp, when + dur * 0.35); g.gain.linearRampToValueAtTime(0.0001, when + dur + 0.2);
    for (const [ff, k] of VOWEL_AH) {
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = ff; bp.Q.value = 8;
      const gg = c.createGain(); gg.gain.value = k * 2;
      o.connect(bp).connect(gg).connect(g);
    }
    g.connect(this.bus);
    o.start(when); o.stop(when + dur + 0.3);
  }

  timpani(when, amp) {
    this.audio.thump(when, this.bus, 92, 62, 0.9, 0.45 * amp);
    this.audio.noiseHit(when, this.bus, { dur: 0.5, f0: 380, f1: 80, gain: 0.12 * amp, buf: this.audio.brown });
  }

  snare(when, amp) {
    this.audio.noiseHit(when, this.bus, { dur: 0.09, type: 'bandpass', f0: 1900, f1: 1400, q: 1.1, gain: 0.08 * amp });
  }

  swell(when, dur) {
    const c = this.ctx;
    const s = c.createBufferSource(); s.buffer = this.audio.white;
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 5200;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, when); g.gain.exponentialRampToValueAtTime(0.06, when + dur * 0.95); g.gain.exponentialRampToValueAtTime(0.0001, when + dur + 0.5);
    s.connect(hp).connect(g).connect(this.bus);
    s.start(when, Math.random(), dur + 0.6);
  }
}
