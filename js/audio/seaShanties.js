// The crew's sea shanties, sung by the Web Audio API alone. A soloist leads
// each verse line and the crew answers, in formant-filtered "ah" and "oh"
// vowels, over deck stomps, handclaps, a concertina drone and, on the
// choruses, a fiddle. The four songs are traditional and in the public domain;
// the tunes here are simplified arrangements written for this game.

const SCALES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  minor: [0, 2, 3, 5, 7, 8, 10],
};

// Vowel formants (Hz, relative gain) for a male chorus.
const VOWELS = {
  ah: [[730, 1], [1090, 0.5], [2440, 0.22]],
  oh: [[570, 1], [840, 0.45], [2410, 0.18]],
  oo: [[300, 1], [870, 0.35], [2240, 0.12]],
};

/** n = [scale degree | null for a rest, beats]. Each song has four melody lines; stanzas map 1:1 onto them. */
export const SHANTIES = [
  {
    id: 'drunken-sailor', title: 'Drunken Sailor', bpm: 152, root: 62, scale: 'dorian', vowel: 'ah',
    melody: [
      [[4, 1], [4, 0.5], [4, 0.5], [4, 1], [4, 0.5], [4, 0.5], [4, 1], [0, 1], [2, 1], [4, 1]],
      [[3, 1], [3, 0.5], [3, 0.5], [3, 1], [3, 0.5], [3, 0.5], [3, 1], [-1, 1], [1, 1], [3, 1]],
      [[4, 1], [4, 0.5], [4, 0.5], [4, 1], [4, 0.5], [4, 0.5], [4, 1], [5, 1], [6, 1], [7, 1]],
      [[6, 1], [4, 1], [3, 1], [1, 1], [0, 2], [0, 2]],
    ],
    stanzas: [
      { chorus: false, lines: ['What shall we do with a drunken sailor?', 'What shall we do with a drunken sailor?', 'What shall we do with a drunken sailor?', 'Earl-aye in the morning!'] },
      { chorus: true, lines: ['Way hay and up she rises,', 'Way hay and up she rises,', 'Way hay and up she rises,', 'Earl-aye in the morning!'] },
      { chorus: false, lines: ['Put him in the longboat till he\'s sober,', 'Put him in the longboat till he\'s sober,', 'Put him in the longboat till he\'s sober,', 'Earl-aye in the morning!'] },
      { chorus: true, lines: ['Way hay and up she rises,', 'Way hay and up she rises,', 'Way hay and up she rises,', 'Earl-aye in the morning!'] },
    ],
  },
  {
    id: 'spanish-ladies', title: 'Spanish Ladies', bpm: 132, root: 62, scale: 'minor', vowel: 'oh', meter: 3,
    melody: [
      [[4, 1], [7, 2], [7, 1], [6, 1], [5, 1], [4, 1], [5, 1], [6, 1], [7, 1], [4, 2]],
      [[4, 1], [7, 2], [7, 1], [6, 1], [5, 1], [4, 1], [3, 1], [2, 1], [1, 1], [0, 2]],
      [[4, 1], [4, 1], [5, 1], [6, 1], [7, 1], [7, 1], [8, 1], [7, 1], [6, 1], [5, 1], [4, 2]],
      [[4, 1], [3, 1], [2, 1], [1, 1], [2, 1], [3, 1], [4, 1], [3, 1], [1, 1], [0, 3]],
    ],
    stanzas: [
      { chorus: false, lines: ['Farewell and adieu to you, fair Spanish ladies,', 'Farewell and adieu to you, ladies of Spain,', 'For we\'ve received orders for to sail for old England,', 'And we may never see you fair ladies again.'] },
      { chorus: true, lines: ['We\'ll rant and we\'ll roar like true British sailors,', 'We\'ll rant and we\'ll roar all on the salt sea,', 'Until we strike soundings in the Channel of old England,', 'From Ushant to Scilly is thirty-five leagues.'] },
    ],
  },
  {
    id: 'leave-her-johnny', title: 'Leave Her, Johnny', bpm: 96, root: 67, scale: 'major', vowel: 'oh',
    melody: [
      [[4, 1], [4, 0.5], [5, 0.5], [7, 1], [7, 0.5], [6, 0.5], [5, 1], [4, 0.5], [2, 0.5], [4, 2]],
      [[7, 1.5], [6, 0.5], [5, 1], [4, 1], [5, 2], [null, 2]],
      [[4, 1], [4, 0.5], [5, 0.5], [7, 1], [7, 1], [8, 1], [7, 1], [5, 2]],
      [[4, 0.5], [5, 0.5], [4, 1], [2, 1], [0, 1], [1, 1], [0, 2], [null, 1]],
    ],
    stanzas: [
      { chorus: false, lines: ['Oh, the times are hard and the wages low,', 'Leave her, Johnny, leave her!', 'I\'ll pack my bag and go below;', 'It\'s time for us to leave her!'] },
      { chorus: true, lines: ['Leave her, Johnny, leave her! Oh,', 'Leave her, Johnny, leave her!', 'For the voyage is done and the winds don\'t blow,', 'And it\'s time for us to leave her!'] },
    ],
  },
  {
    id: 'roll-the-old-chariot', title: 'Roll the Old Chariot', bpm: 140, root: 62, scale: 'major', vowel: 'ah',
    melody: [
      [[0, 0.5], [0, 0.5], [2, 1], [2, 0.5], [4, 0.5], [4, 1], [4, 0.5], [2, 0.5], [4, 1], [5, 1], [4, 1]],
      [[0, 0.5], [0, 0.5], [2, 1], [2, 0.5], [4, 0.5], [4, 1], [4, 0.5], [2, 0.5], [3, 1], [1, 1], [1, 1]],
      [[0, 0.5], [0, 0.5], [2, 1], [2, 0.5], [4, 0.5], [4, 1], [4, 0.5], [2, 0.5], [4, 1], [5, 1], [4, 1]],
      [[4, 0.5], [4, 0.5], [2, 1], [1, 1], [3, 1], [2, 2], [0, 2]],
    ],
    stanzas: [
      { chorus: false, lines: ['Oh, a drop of Nelson\'s blood wouldn\'t do us any harm,', 'Oh, a drop of Nelson\'s blood wouldn\'t do us any harm,', 'Oh, a drop of Nelson\'s blood wouldn\'t do us any harm,', 'And we\'ll all hang on behind!'] },
      { chorus: true, lines: ['So we\'ll roll the old chariot along,', 'We\'ll roll the old chariot along,', 'We\'ll roll the old chariot along,', 'And we\'ll all hang on behind!'] },
    ],
  },
];

export function degreeToMidi(song, d) {
  const sc = SCALES[song.scale];
  const oct = Math.floor(d / 7);
  const i = ((d % 7) + 7) % 7;
  return song.root + oct * 12 + sc[i];
}

/** Total beats in one melody line (used by tests and the scheduler). */
export function lineBeats(line) { return line.reduce((s, n) => s + n[1], 0); }

const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

export class ShantyChoir {
  /** audio: a NavalAudio (for its context, noise buffers and reverb). */
  constructor(audio) {
    this.audio = audio;
    this.playing = false;
    this.songIndex = 0;
    this.onLine = null;     // (title, text, chorus) => void
    this.onStop = null;
    this.volume = 0.9;
    this.timer = null;
  }

  get ctx() { return this.audio.ctx; }
  get song() { return SHANTIES[this.songIndex]; }

  /** Begin a song (default: the next one). Returns false if audio is unavailable. */
  start(index = null) {
    if (!this.audio.enabled || !this.ctx) return false;
    if (this.playing) this.stop(false);
    if (index !== null) this.songIndex = ((index % SHANTIES.length) + SHANTIES.length) % SHANTIES.length;
    const c = this.ctx;
    this.bus = c.createGain();
    this.bus.gain.value = 0.0001;
    this.bus.gain.setTargetAtTime(this.volume, c.currentTime, 0.4);
    this.bus.connect(this.audio.master);
    const send = c.createGain(); send.gain.value = 0.45;
    this.bus.connect(send).connect(this.audio.reverbSend);
    this.playing = true;
    this.stanza = 0; this.line = 0; this.note = 0; this.beat = 0;
    this.nextTime = c.currentTime + 0.35;
    this.lineStarted = false;
    this.drone(this.nextTime, true);
    this.timer = setInterval(() => this.schedule(), 80);
    this.schedule();
    return true;
  }

  /** Stop singing. callout: the bosun's "Man the guns!" and a war drum. */
  stop(callout = false) {
    if (!this.playing) return;
    this.playing = false;
    clearInterval(this.timer);
    this.timer = null;
    const c = this.ctx;
    const bus = this.bus;
    bus.gain.cancelScheduledValues(c.currentTime);
    bus.gain.setTargetAtTime(0.0001, c.currentTime, callout ? 0.03 : 0.6);
    setTimeout(() => { try { bus.disconnect(); } catch { /* already gone */ } }, 3000);
    if (callout) this.callout();
    this.onStop?.(callout);
  }

  /** Skip to the next song. */
  next() {
    this.songIndex = (this.songIndex + 1) % SHANTIES.length;
    if (this.playing) this.start(this.songIndex);
    return this.song;
  }

  callout() {
    const c = this.ctx;
    const t = c.currentTime;
    const dest = this.audio.out(0, 0.6);
    // A war drum and a crash of the ship's bell.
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

  schedule() {
    if (!this.playing) return;
    const c = this.ctx;
    const song = this.song;
    const spb = 60 / song.bpm;
    while (this.playing && this.nextTime < c.currentTime + 0.45) {
      const st = song.stanzas[this.stanza];
      const mel = song.melody[this.line];
      if (!this.lineStarted) {
        this.lineStarted = true;
        const text = st.lines[this.line];
        const delay = Math.max(0, (this.nextTime - c.currentTime) * 1000);
        const title = song.title, chorus = st.chorus || this.line % 2 === 1;
        setTimeout(() => { if (this.playing) this.onLine?.(title, text, chorus); }, delay);
        if (this.line === 0) this.drone(this.nextTime, false);
      }
      const [deg, beats] = mel[this.note];
      const dur = beats * spb;
      const crew = st.chorus || this.line % 2 === 1;
      if (deg !== null) {
        const m = degreeToMidi(song, deg);
        // Soloist on verse lines 1 and 3; the crew answers on 2 and 4 and sings every chorus.
        if (!crew || st.chorus) this.voice(hz(m), this.nextTime, dur, song.vowel, crew ? 0.12 : 0.16, 0);
        if (crew) {
          this.voice(hz(m - 12), this.nextTime, dur, 'oh', 0.13, -6);
          this.voice(hz(degreeToMidi(song, deg - 2) - 12), this.nextTime, dur, song.vowel, 0.1, 7);
          this.voice(hz(m), this.nextTime, dur, song.vowel, 0.08, 4);
          if (st.chorus) this.fiddle(hz(m + 12), this.nextTime, dur);
        }
      }
      // Deck percussion on the beat: stomp on the strong beats, claps between.
      const meter = song.meter || 4;
      let b = this.beat;
      const end = this.beat + beats;
      while (b < end - 1e-6) {
        const nb = Math.ceil(b - 1e-6);
        if (nb >= end - 1e-6) break;
        const when = this.nextTime + (nb - this.beat) * spb;
        const pos = nb % meter;
        if (pos === 0 || (meter === 4 && pos === 2)) this.stomp(when, pos === 0 ? 1 : 0.7);
        else this.clap(when);
        b = nb + 1;
      }
      this.beat = end;
      this.nextTime += dur;
      this.note++;
      if (this.note >= mel.length) {
        this.note = 0; this.line++; this.lineStarted = false;
        if (this.line >= 4) {
          this.line = 0; this.stanza++;
          if (this.stanza >= song.stanzas.length) {
            // A breath, then the next song.
            this.stanza = 0;
            this.songIndex = (this.songIndex + 1) % SHANTIES.length;
            this.nextTime += spb * 4;
            this.beat = 0;
            return;
          }
        }
      }
    }
  }

  /** One sung note: sawtooth + triangle through three vowel formants, with vibrato. */
  voice(f, when, dur, vowel, amp, cents) {
    const c = this.ctx;
    const o1 = c.createOscillator(); o1.type = 'sawtooth';
    const o2 = c.createOscillator(); o2.type = 'triangle';
    const det = Math.pow(2, cents / 1200);
    o1.frequency.value = f * det; o2.frequency.value = f * det;
    const vib = c.createOscillator(); vib.frequency.value = 5.2 + Math.random() * 0.8;
    const vibAmt = c.createGain();
    vibAmt.gain.setValueAtTime(0, when);
    vibAmt.gain.linearRampToValueAtTime(f * 0.006, when + Math.min(0.35, dur * 0.6));
    vib.connect(vibAmt); vibAmt.connect(o1.frequency); vibAmt.connect(o2.frequency);
    const pre = c.createGain(); pre.gain.value = 0.5;
    o1.connect(pre);
    const tri = c.createGain(); tri.gain.value = 0.6;
    o2.connect(tri).connect(pre);
    const env = c.createGain();
    const a = Math.min(0.06, dur * 0.25);
    env.gain.setValueAtTime(0.0001, when);
    env.gain.exponentialRampToValueAtTime(amp, when + a);
    env.gain.setValueAtTime(amp, when + Math.max(a, dur - 0.08));
    env.gain.exponentialRampToValueAtTime(0.0001, when + dur + 0.12);
    for (const [ff, g] of VOWELS[vowel]) {
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = ff; bp.Q.value = 9;
      const gg = c.createGain(); gg.gain.value = g * 2.2;
      pre.connect(bp).connect(gg).connect(env);
    }
    env.connect(this.bus);
    const stop = when + dur + 0.2;
    for (const o of [o1, o2, vib]) { o.start(when); o.stop(stop); }
  }

  fiddle(f, when, dur) {
    const c = this.ctx;
    const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
    const vib = c.createOscillator(); vib.frequency.value = 6.2;
    const va = c.createGain(); va.gain.value = f * 0.008;
    vib.connect(va).connect(o.frequency);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3200;
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 500;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(0.025, when + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur + 0.05);
    o.connect(lp).connect(hp).connect(g).connect(this.bus);
    o.start(when); vib.start(when); o.stop(when + dur + 0.1); vib.stop(when + dur + 0.1);
  }

  /** Concertina drone (root + fifth) swelling under a stanza. */
  drone(when, first) {
    const c = this.ctx;
    const song = this.song;
    const lineLen = lineBeats(song.melody[0]) * 4 * (60 / song.bpm);
    for (const [st, amp] of [[0, 0.03], [7, 0.02], [12, 0.012]]) {
      const o = c.createOscillator(); o.type = 'square';
      o.frequency.value = hz(song.root - 24 + st + (song.scale === 'minor' && st === 0 ? 0 : 0));
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
      const trem = c.createOscillator(); trem.frequency.value = 4.8;
      const tg = c.createGain(); tg.gain.value = amp * 0.3;
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, when);
      g.gain.linearRampToValueAtTime(amp, when + (first ? 1.2 : 0.4));
      g.gain.linearRampToValueAtTime(amp * 0.7, when + lineLen * 0.8);
      g.gain.linearRampToValueAtTime(0.0001, when + lineLen + 0.3);
      trem.connect(tg).connect(g.gain);
      o.connect(lp).connect(g).connect(this.bus);
      o.start(when); trem.start(when); o.stop(when + lineLen + 0.4); trem.stop(when + lineLen + 0.4);
    }
  }

  stomp(when, amp) {
    this.audio.thump(when, this.bus, 95, 42, 0.22, 0.32 * amp);
    this.audio.noiseHit(when, this.bus, { dur: 0.09, f0: 380, f1: 120, gain: 0.12 * amp, buf: this.audio.brown });
  }

  clap(when) {
    for (let i = 0; i < 3; i++) {
      this.audio.noiseHit(when + i * 0.009 + Math.random() * 0.004, this.bus, { dur: 0.05, type: 'bandpass', f0: 1500, f1: 1100, q: 1.2, gain: 0.07 });
    }
  }
}
