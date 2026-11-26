// Every sound is synthesised with the Web Audio API — no samples. Rolling
// surf, wind that howls with the storm, rain hiss, creaking oak timbers,
// thunder, cannon broadsides with distance delay and stereo position, wood
// shattering, splashes, keg blasts, the Kraken's bellow, a ship's bell, and a
// generative score that moves between a sea shanty, a dark battle ostinato and
// an eerie cursed drone.

const SOUND_SPEED = 343;

export class NavalAudio {
  constructor() {
    this.ctx = null;
    this.enabled = false;
    this.volume = 0.8;
    this.musicVolume = 0.6;
    this.mood = 'shanty';
    this.moodLevels = { shanty: 1, battle: 0, curse: 0 };
    this.nextCreak = 0;
    this.listener = { x: 0, z: 0, heading: 0 };
  }

  /** Must run inside a user gesture. Safe to call repeatedly. */
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try { this.ctx = new AC(); } catch { return false; }
    const c = this.ctx;
    this.master = c.createGain();
    this.master.gain.value = this.volume;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.25;
    this.master.connect(comp).connect(c.destination);
    this.sfx = c.createGain(); this.sfx.gain.value = 1; this.sfx.connect(this.master);
    this.amb = c.createGain(); this.amb.gain.value = 0.8; this.amb.connect(this.master);
    this.music = c.createGain(); this.music.gain.value = this.musicVolume * 0.5; this.music.connect(this.master);
    // A shared reverb for distance and the open sea.
    this.reverb = c.createConvolver();
    this.reverb.buffer = this.impulse(2.8, 2.2);
    this.reverbSend = c.createGain(); this.reverbSend.gain.value = 0.35;
    this.reverbSend.connect(this.reverb).connect(this.master);
    this.white = this.noiseBuffer('white', 3);
    this.brown = this.noiseBuffer('brown', 4);
    this.startAmbience();
    this.startMusic();
    this.enabled = true;
    return true;
  }

  setVolume(v) { this.volume = v; if (this.master) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05); }
  /** Duck the score under the crew's singing. */
  duck(on) {
    if (!this.music || this.ducked === on) return;
    this.ducked = on;
    this.music.gain.setTargetAtTime((on ? 0.1 : 0.5) * this.musicVolume, this.ctx.currentTime, 0.8);
  }

  setMusicVolume(v) { this.musicVolume = v; if (this.music) this.music.gain.setTargetAtTime(v * 0.5, this.ctx.currentTime, 0.1); }

  noiseBuffer(kind, seconds) {
    const c = this.ctx;
    const len = Math.floor(c.sampleRate * seconds);
    const buf = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w;
      }
    }
    return buf;
  }

  impulse(seconds, decay) {
    const c = this.ctx;
    const len = Math.floor(c.sampleRate * seconds);
    const buf = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return buf;
  }

  loopNoise(buf, dest) {
    const s = this.ctx.createBufferSource();
    s.buffer = buf; s.loop = true;
    s.loopStart = Math.random();
    s.connect(dest);
    s.start();
    return s;
  }

  startAmbience() {
    const c = this.ctx;
    // Surf: brown noise, lowpassed, swelling with each wave.
    this.surfGain = c.createGain(); this.surfGain.gain.value = 0.25;
    this.surfFilter = c.createBiquadFilter(); this.surfFilter.type = 'lowpass'; this.surfFilter.frequency.value = 520;
    this.loopNoise(this.brown, this.surfFilter);
    this.surfFilter.connect(this.surfGain).connect(this.amb);
    const lfo = c.createOscillator(); lfo.frequency.value = 0.16;
    const lfoAmt = c.createGain(); lfoAmt.gain.value = 0.12;
    lfo.connect(lfoAmt).connect(this.surfGain.gain);
    lfo.start();
    // Hull wash: water rushing past the planking, scaled by boat speed.
    this.washGain = c.createGain(); this.washGain.gain.value = 0;
    const wf = c.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 900; wf.Q.value = 0.6;
    this.loopNoise(this.white, wf);
    wf.connect(this.washGain).connect(this.amb);
    // Wind: band-passed noise whose pitch and level rise with the gale.
    this.windGain = c.createGain(); this.windGain.gain.value = 0.05;
    this.windFilter = c.createBiquadFilter(); this.windFilter.type = 'bandpass'; this.windFilter.frequency.value = 500; this.windFilter.Q.value = 2.5;
    this.loopNoise(this.white, this.windFilter);
    this.windFilter.connect(this.windGain).connect(this.amb);
    this.windLfo = c.createOscillator(); this.windLfo.frequency.value = 0.23;
    const wl = c.createGain(); wl.gain.value = 180;
    this.windLfo.connect(wl).connect(this.windFilter.frequency);
    this.windLfo.start();
    // Rain hiss.
    this.rainGain = c.createGain(); this.rainGain.gain.value = 0;
    const rf = c.createBiquadFilter(); rf.type = 'highpass'; rf.frequency.value = 2800;
    this.loopNoise(this.white, rf);
    rf.connect(this.rainGain).connect(this.amb);
  }

  /** env: { storm 0..1, rain 0..1, speed m/s, curse 0..1 } */
  setEnv(env) {
    if (!this.enabled) return;
    const t = this.ctx.currentTime;
    this.surfGain.gain.setTargetAtTime(0.22 + env.storm * 0.35, t, 0.5);
    this.surfFilter.frequency.setTargetAtTime(420 + env.storm * 500, t, 0.5);
    this.windGain.gain.setTargetAtTime(0.03 + env.storm * 0.22, t, 0.6);
    this.windFilter.frequency.setTargetAtTime(380 + env.storm * 900, t, 0.8);
    this.rainGain.gain.setTargetAtTime(env.rain * 0.16, t, 0.6);
    this.washGain.gain.setTargetAtTime(Math.min(0.12, Math.abs(env.speed) / 120), t, 0.3);
    // Timbers creak more in a seaway.
    if (t > this.nextCreak) {
      this.creak(0.25 + env.storm * 0.6);
      this.nextCreak = t + (env.storm > 0.6 ? 1.5 : 3.5) + Math.random() * 4;
    }
  }

  setListener(x, z, heading) { this.listener.x = x; this.listener.z = z; this.listener.heading = heading; }

  /** Distance, delay and pan for a world position. */
  spatial(x, z) {
    if (x === undefined) return { gain: 1, delay: 0, pan: 0, dist: 0 };
    const dx = x - this.listener.x, dz = z - this.listener.z;
    const dist = Math.hypot(dx, dz);
    const ang = Math.atan2(dx, dz) - this.listener.heading;
    // Starboard (right) is negative angle in our heading convention.
    const pan = Math.max(-1, Math.min(1, -Math.sin(ang)));
    return { gain: 1 / (1 + dist / 60), delay: dist / SOUND_SPEED, pan, dist };
  }

  out(pan, wet = 0.3) {
    const p = this.ctx.createStereoPanner();
    p.pan.value = pan;
    p.connect(this.sfx);
    if (wet > 0) {
      const w = this.ctx.createGain(); w.gain.value = wet;
      p.connect(w).connect(this.reverbSend);
    }
    return p;
  }

  noiseHit(when, dest, { dur = 0.4, type = 'lowpass', f0 = 2000, f1 = 200, q = 0.7, gain = 1, buf = null }) {
    const c = this.ctx;
    const s = c.createBufferSource();
    s.buffer = buf || this.white;
    s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = c.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, when);
    f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), when + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(gain, when + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    s.connect(f).connect(g).connect(dest);
    s.start(when, Math.random() * 1.5, dur + 0.1);
  }

  thump(when, dest, f0, f1, dur, gain) {
    const c = this.ctx;
    const o = c.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(f0, when);
    o.frequency.exponentialRampToValueAtTime(f1, when + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(gain, when + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    o.connect(g).connect(dest);
    o.start(when); o.stop(when + dur + 0.05);
  }

  /** One cannon. Fired 45 ms apart, they roll into a broadside. */
  cannon(x, z, { big = false, ghost = false } = {}) {
    if (!this.enabled) return;
    const sp = this.spatial(x, z);
    const when = this.ctx.currentTime + sp.delay;
    const dest = this.out(sp.pan, 0.45);
    const g = sp.gain * (big ? 1.3 : 1);
    const shaper = this.ctx.createWaveShaper();
    shaper.curve = this.drive || (this.drive = makeDrive(18));
    shaper.connect(dest);
    // Far guns lose their crack and keep only the boom.
    const crack = sp.dist > 250 ? 900 : 4200;
    this.noiseHit(when, shaper, { dur: 0.55, f0: crack, f1: 120, gain: 0.9 * g });
    this.thump(when, shaper, ghost ? 90 : 62, 30, 0.6, 1.1 * g);
    this.noiseHit(when + 0.05, dest, { dur: 1.6, f0: 600, f1: 80, gain: 0.35 * g, buf: this.brown });
    if (ghost) this.thump(when, dest, 420, 160, 0.9, 0.12 * g);
  }

  woodHit(x, z, heavy = 1) {
    if (!this.enabled) return;
    const sp = this.spatial(x, z);
    const when = this.ctx.currentTime + sp.delay;
    const dest = this.out(sp.pan, 0.25);
    this.thump(when, dest, 140, 60, 0.25, 0.7 * sp.gain * heavy);
    for (let i = 0; i < 5; i++) {
      this.noiseHit(when + i * 0.018 + Math.random() * 0.02, dest, { dur: 0.08 + Math.random() * 0.1, type: 'bandpass', f0: 1800 + Math.random() * 2400, f1: 700, q: 3, gain: 0.5 * sp.gain * heavy });
    }
  }

  splash(x, z, size = 1) {
    if (!this.enabled) return;
    const sp = this.spatial(x, z);
    const when = this.ctx.currentTime + sp.delay;
    const dest = this.out(sp.pan, 0.2);
    this.noiseHit(when, dest, { dur: 0.5 + size * 0.4, type: 'bandpass', f0: 1600, f1: 300, q: 0.9, gain: 0.45 * sp.gain * Math.min(1.4, size) });
    this.thump(when, dest, 90, 40, 0.3, 0.25 * sp.gain * size);
  }

  kegBlast(x, z) {
    if (!this.enabled) return;
    this.cannon(x, z, { big: true });
    const sp = this.spatial(x, z);
    const when = this.ctx.currentTime + sp.delay + 0.05;
    const dest = this.out(sp.pan, 0.6);
    this.noiseHit(when, dest, { dur: 2.4, f0: 1200, f1: 60, gain: 0.7 * sp.gain, buf: this.brown });
    for (let i = 0; i < 14; i++) this.noiseHit(when + Math.random() * 1.2, dest, { dur: 0.05, type: 'highpass', f0: 3000, f1: 2000, gain: 0.2 * sp.gain });
  }

  thunder(delay, intensity = 1) {
    if (!this.enabled) return;
    const c = this.ctx;
    const when = c.currentTime + delay;
    const dest = this.out(Math.random() * 1.2 - 0.6, 0.7);
    this.noiseHit(when, dest, { dur: 0.25, f0: 3500, f1: 400, gain: 0.5 * intensity });
    const dur = 3 + Math.random() * 2.5;
    const s = c.createBufferSource(); s.buffer = this.brown;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 260;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(1.0 * intensity, when + 0.15);
    // Rolling: a few swells as the sound comes back off the clouds.
    for (let i = 1; i < 5; i++) g.gain.exponentialRampToValueAtTime((0.9 - i * 0.15) * intensity, when + i * dur / 5);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    s.connect(f).connect(g).connect(dest);
    s.start(when, Math.random(), dur + 0.2);
  }

  creak(level = 0.4) {
    if (!this.enabled) return;
    const c = this.ctx;
    const when = c.currentTime;
    const dur = 0.5 + Math.random() * 0.9;
    const o = c.createOscillator(); o.type = 'sawtooth';
    const base = 70 + Math.random() * 90;
    o.frequency.setValueAtTime(base, when);
    o.frequency.linearRampToValueAtTime(base * (0.7 + Math.random() * 0.6), when + dur);
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 600 + Math.random() * 700; f.Q.value = 9;
    const g = c.createGain();
    // Stick-slip: a fast tremolo makes timber groan rather than hum.
    const trem = c.createOscillator(); trem.frequency.value = 18 + Math.random() * 20;
    const tg = c.createGain(); tg.gain.value = 0.5;
    trem.connect(tg).connect(g.gain);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(0.05 * level, when + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    o.connect(f).connect(g).connect(this.out(Math.random() - 0.5, 0.1));
    o.start(when); o.stop(when + dur + 0.05);
    trem.start(when); trem.stop(when + dur + 0.05);
  }

  krakenRoar() {
    if (!this.enabled) return;
    const c = this.ctx;
    const when = c.currentTime;
    const dest = this.out(0, 0.8);
    const o = c.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(55, when); o.frequency.linearRampToValueAtTime(38, when + 2.8);
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 4;
    f.frequency.setValueAtTime(300, when); f.frequency.linearRampToValueAtTime(160, when + 2.8);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, when); g.gain.exponentialRampToValueAtTime(0.5, when + 0.4); g.gain.exponentialRampToValueAtTime(0.0001, when + 3);
    o.connect(f).connect(g).connect(dest);
    o.start(when); o.stop(when + 3.1);
    this.noiseHit(when, dest, { dur: 3, f0: 400, f1: 90, gain: 0.4, buf: this.brown });
  }

  bell() {
    if (!this.enabled) return;
    const c = this.ctx;
    const when = c.currentTime;
    const dest = this.out(0.2, 0.6);
    for (const [ratio, amp] of [[1, 0.25], [2.76, 0.12], [5.4, 0.06], [8.93, 0.03]]) {
      const o = c.createOscillator(); o.frequency.value = 520 * ratio;
      const g = c.createGain();
      g.gain.setValueAtTime(amp, when); g.gain.exponentialRampToValueAtTime(0.0001, when + 2.5 / Math.sqrt(ratio));
      o.connect(g).connect(dest); o.start(when); o.stop(when + 2.6);
    }
  }

  click() {
    if (!this.enabled) return;
    const when = this.ctx.currentTime;
    this.thump(when, this.out(0, 0), 1400, 700, 0.04, 0.08);
  }

  coins() {
    if (!this.enabled) return;
    const when = this.ctx.currentTime;
    for (let i = 0; i < 6; i++) this.thump(when + i * 0.05 + Math.random() * 0.03, this.out(Math.random() - 0.5, 0.2), 2400 + Math.random() * 1600, 1800, 0.12, 0.06);
  }

  // ---------------------------------------------------------- Music

  setMood(mood) { this.mood = mood; }

  startMusic() {
    const c = this.ctx;
    this.bus = {};
    for (const m of ['shanty', 'battle', 'curse']) {
      const g = c.createGain(); g.gain.value = m === 'shanty' ? 1 : 0;
      g.connect(this.music);
      this.bus[m] = g;
    }
    const send = c.createGain(); send.gain.value = 0.4;
    this.music.connect(send).connect(this.reverbSend);
    this.beat = 0;
    this.nextNote = c.currentTime + 0.3;
    this.timer = setInterval(() => this.schedule(), 90);
  }

  schedule() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const c = this.ctx;
    // Crossfade moods.
    for (const m of Object.keys(this.bus)) {
      const target = m === this.mood ? 1 : 0;
      this.moodLevels[m] += (target - this.moodLevels[m]) * 0.05;
      this.bus[m].gain.setTargetAtTime(this.moodLevels[m], c.currentTime, 0.3);
    }
    while (this.nextNote < c.currentTime + 0.35) {
      this.playStep(this.beat, this.nextNote);
      const tempo = this.mood === 'battle' ? 132 : this.mood === 'curse' ? 72 : 104;
      // Shanty steps are eighth notes in 6/8; battle steps are sixteenths.
      this.nextNote += 60 / tempo / (this.mood === 'battle' ? 4 : 3);
      this.beat++;
    }
  }

  playStep(beat, when) {
    // D dorian, as MIDI numbers around D4.
    const D = [50, 52, 53, 55, 57, 59, 60, 62, 64, 65, 67, 69, 71, 72, 74];
    const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
    if (this.moodLevels.shanty > 0.02) {
      // An original 6/8 tune: four 2-bar phrases, call and answer.
      const tune = [
        7, -1, 9, 10, -1, 9, 7, -1, 5, 4, -1, 2,
        3, -1, 4, 5, -1, 7, 9, -1, 7, 5, -1, -1,
        7, -1, 9, 10, -1, 11, 12, -1, 10, 9, -1, 7,
        5, -1, 4, 2, -1, 4, 0, -1, -1, 0, -1, -1,
      ];
      const step = beat % tune.length;
      const deg = tune[step];
      if (deg >= 0) this.pluck(hz(D[deg] + 12), when, 0.38, this.bus.shanty, 0.09);
      if (step % 6 === 0) this.pluck(hz(D[step % 24 < 12 ? 0 : 3] - 12 + 12), when, 0.9, this.bus.shanty, 0.07);
      if (step % 3 === 0) this.drum(when, step % 6 === 0 ? 1 : 0.5, this.bus.shanty);
      if (step === 0) this.drone(hz(38), when, 6.2, this.bus.shanty, 0.035);
    }
    if (this.moodLevels.battle > 0.02) {
      // Low strings ostinato with timpani and a horn swell every four bars.
      const ost = [0, 0, 7, 0, 0, 0, 5, 0, 0, 0, 3, 0, 1, 0, 3, 5];
      const s = beat % 16;
      const deg = ost[s];
      this.bowed(hz(D[0] - 12 + deg), when, 0.12, this.bus.battle, 0.06);
      if (s % 4 === 0) this.timpani(when, s === 0 ? 1 : 0.6, this.bus.battle);
      if (beat % 64 === 0) this.horn([hz(50), hz(53), hz(57)], when, 3.2, this.bus.battle);
      if (beat % 64 === 32) this.horn([hz(48), hz(52), hz(55)], when, 3.2, this.bus.battle);
    }
    if (this.moodLevels.curse > 0.02) {
      const s = beat % 24;
      if (s === 0) {
        this.drone(hz(38), when, 8, this.bus.curse, 0.05, 6);
        this.drone(hz(38 + 6), when + 2, 6, this.bus.curse, 0.025, 9);
      }
      if (s % 6 === 3) this.glass(hz(D[[9, 12, 11, 8][Math.floor(beat / 24) % 4]] + 12), when, this.bus.curse);
    }
  }

  pluck(f, when, dur, dest, amp) {
    const c = this.ctx;
    const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
    const o2 = c.createOscillator(); o2.type = 'square'; o2.frequency.value = f * 1.002;
    const filt = c.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.setValueAtTime(f * 6, when); filt.frequency.exponentialRampToValueAtTime(f * 1.5, when + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, when); g.gain.exponentialRampToValueAtTime(amp, when + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    const g2 = c.createGain(); g2.gain.value = 0.25;
    o.connect(filt); o2.connect(g2).connect(filt);
    filt.connect(g).connect(dest);
    o.start(when); o2.start(when); o.stop(when + dur + 0.05); o2.stop(when + dur + 0.05);
  }

  drum(when, amp, dest) {
    this.thump(when, dest, 120, 50, 0.22, 0.25 * amp);
    this.noiseHit(when, dest, { dur: 0.08, type: 'bandpass', f0: 700, f1: 300, q: 1.5, gain: 0.06 * amp });
  }

  drone(f, when, dur, dest, amp, beatHz = 0.5) {
    const c = this.ctx;
    for (const det of [-beatHz / 2, beatHz / 2]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f + det;
      const filt = c.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = f * 3;
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, when); g.gain.linearRampToValueAtTime(amp, when + dur * 0.3); g.gain.linearRampToValueAtTime(0.0001, when + dur);
      o.connect(filt).connect(g).connect(dest);
      o.start(when); o.stop(when + dur + 0.1);
    }
  }

  bowed(f, when, dur, dest, amp) {
    const c = this.ctx;
    const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
    const filt = c.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 700;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, when); g.gain.exponentialRampToValueAtTime(amp, when + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, when + dur + 0.08);
    o.connect(filt).connect(g).connect(dest);
    o.start(when); o.stop(when + dur + 0.12);
  }

  timpani(when, amp, dest) {
    this.thump(when, dest, 98, 70, 0.9, 0.35 * amp);
    this.noiseHit(when, dest, { dur: 0.6, f0: 400, f1: 80, gain: 0.12 * amp, buf: this.brown });
  }

  horn(freqs, when, dur, dest) {
    const c = this.ctx;
    for (const f of freqs) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
      const filt = c.createBiquadFilter(); filt.type = 'lowpass';
      filt.frequency.setValueAtTime(300, when); filt.frequency.linearRampToValueAtTime(1400, when + dur * 0.5); filt.frequency.linearRampToValueAtTime(400, when + dur);
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, when); g.gain.linearRampToValueAtTime(0.03, when + dur * 0.5); g.gain.linearRampToValueAtTime(0.0001, when + dur);
      o.connect(filt).connect(g).connect(dest);
      o.start(when); o.stop(when + dur + 0.1);
    }
  }

  glass(f, when, dest) {
    const c = this.ctx;
    for (const [r, a] of [[1, 0.05], [2.01, 0.02], [3.03, 0.01]]) {
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f * r;
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, when); g.gain.linearRampToValueAtTime(a, when + 0.6); g.gain.exponentialRampToValueAtTime(0.0001, when + 4);
      o.connect(g).connect(dest); o.start(when); o.stop(when + 4.1);
    }
  }
}

function makeDrive(k) {
  const n = 1024;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
  }
  return curve;
}
