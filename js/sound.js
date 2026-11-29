// The app's synthesised pack sounds (sounds/*.wav, copied from the Android app) via Web Audio, plus a few
// tiny blips for the interface that are generated here (oscillators only: no recorded audio).
const NAMES = ["tear", "rip", "shimmer", "whoosh", "flip", "buildup", "reveal", "reveal_big", "twinkle"];

// [frequency Hz, start offset s, length s]
const BLIPS = {
  click: [[900, 0, 0.07], [1350, 0.04, 0.09]],
  hover: [[1700, 0, 0.035]],
  back: [[700, 0, 0.07], [470, 0.05, 0.1]],
  warn: [[420, 0, 0.09], [420, 0.12, 0.09]],
  pick: [[660, 0, 0.08], [990, 0.06, 0.08], [1320, 0.12, 0.14]],
  place: [[150, 0, 0.1], [95, 0.025, 0.13]],                          // a card laid on the mat
  hit: [[190, 0, 0.08], [125, 0.02, 0.12], [80, 0.05, 0.14]],         // damage
  win: [[523, 0, 0.14], [659, 0.12, 0.14], [784, 0.24, 0.16], [1047, 0.38, 0.4]],
  lose: [[392, 0, 0.22], [330, 0.2, 0.22], [262, 0.4, 0.45]],
};

export class Sound {
  constructor() { this.ctx = null; this.buf = {}; this.muted = false; this.music = null; this.musicOn = false; this.master = null; }

  /** Call from a click (browsers only start audio after a gesture). */
  async init() {
    if (this.ctx) { this.ctx.resume(); return; }
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.ctx.resume();
    if (this.musicOn) this.startMusic();                    // (music asked for before the audio could start)
    await Promise.all(NAMES.map(async (n) => {
      try {
        const res = await fetch(`sounds/pack_${n}.wav`);
        this.buf[n] = await this.ctx.decodeAudioData(await res.arrayBuffer());
      } catch (e) { /* a missing sound shouldn't stop the show */ }
    }));
  }

  play(name, volume = 1, rate = 1) {
    if (!this.ctx || this.muted || !this.buf[name]) return null;
    const src = this.ctx.createBufferSource();
    src.buffer = this.buf[name];
    src.playbackRate.value = rate;
    const gain = this.ctx.createGain();
    gain.gain.value = volume;
    src.connect(gain).connect(this.ctx.destination);
    src.start();
    return src;
  }

  /** One second of white noise, made once. */
  noise() {
    if (this._noise) return this._noise;
    const n = this.ctx.sampleRate, buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    return (this._noise = buf);
  }
  /** A burst of filtered noise: [type] lowpass|highpass|bandpass, the filter sweeps from [f0] to [f1] over [len] seconds. */
  _noiseBurst(t0, len, vol, type, f0, f1, q = 1) {
    const ctx = this.ctx, src = ctx.createBufferSource(), flt = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = this.noise(); src.loop = true;
    flt.type = type; flt.Q.value = q; flt.frequency.setValueAtTime(f0, t0); flt.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + len);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + Math.min(0.02, len / 4)); g.gain.exponentialRampToValueAtTime(0.0001, t0 + len);
    src.connect(flt).connect(g).connect(this.out()); src.start(t0, Math.random() * 0.5); src.stop(t0 + len + 0.05);
  }
  /** A tone that glides from [f0] to [f1]. */
  _tone(t0, len, vol, f0, f1, type = "sine") {
    const ctx = this.ctx, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + len);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + len);
    o.connect(g).connect(this.out()); o.start(t0); o.stop(t0 + len + 0.03);
  }
  out() { return this.ctx.destination; }

  /** Synthesised effects for the duel (oscillators and filtered noise only): thud, slash, zap, boom, summon, shatter, vortex, turn, sting_win, sting_lose. */
  synth(kind, volume = 1) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime, v = volume;
    switch (kind) {
      case "thud": this._tone(t, 0.28, 0.5 * v, 170, 38); this._noiseBurst(t, 0.12, 0.25 * v, "lowpass", 900, 120); break;
      case "slash": this._noiseBurst(t, 0.22, 0.28 * v, "bandpass", 4200, 700, 2.5); this._tone(t, 0.12, 0.05 * v, 1800, 500, "triangle"); break;
      case "zap": {
        for (let i = 0; i < 5; i++) this._noiseBurst(t + i * 0.055, 0.07, 0.3 * v, "highpass", 2500 + i * 300, 6000, 0.7);
        this._tone(t, 0.35, 0.12 * v, 90, 55, "sawtooth"); this._noiseBurst(t + 0.02, 0.4, 0.12 * v, "bandpass", 5000, 1500, 3); break;
      }
      case "boom": this._tone(t, 0.7, 0.55 * v, 110, 28); this._noiseBurst(t, 0.65, 0.4 * v, "lowpass", 1800, 90); break;
      case "summon": for (const [f, d] of [[392, 0], [587, 0.06], [784, 0.12]]) this._tone(t + d, 0.38, 0.1 * v, f, f * 1.5, "triangle"); this._noiseBurst(t, 0.3, 0.08 * v, "highpass", 3000, 7000); break;
      case "shatter": for (let i = 0; i < 9; i++) this._tone(t + Math.random() * 0.22, 0.06 + Math.random() * 0.08, 0.07 * v, 2200 + Math.random() * 3800, 1500 + Math.random() * 1000, "triangle"); this._noiseBurst(t, 0.16, 0.2 * v, "highpass", 3500, 9000); break;
      case "vortex": this._tone(t, 1.1, 0.22 * v, 70, 340, "sawtooth"); this._tone(t + 0.1, 1.0, 0.08 * v, 120, 520, "sine"); this._noiseBurst(t, 1.0, 0.1 * v, "bandpass", 300, 1800, 1.5); break;
      case "turn": this._tone(t, 0.5, 0.12 * v, 523, 523, "triangle"); this._tone(t + 0.11, 0.55, 0.12 * v, 784, 784, "triangle"); break;
      case "turnFoe": this._tone(t, 0.5, 0.1 * v, 392, 392, "triangle"); this._tone(t + 0.11, 0.55, 0.1 * v, 294, 294, "triangle"); break;
      case "battle": this._noiseBurst(t, 0.3, 0.2 * v, "bandpass", 600, 3000, 2); this._tone(t, 0.45, 0.16 * v, 110, 220, "sawtooth"); this._tone(t + 0.08, 0.4, 0.1 * v, 165, 330, "sawtooth"); break;
      case "sting_win": for (const [f, d, l] of [[523, 0, 0.3], [659, 0.14, 0.3], [784, 0.28, 0.3], [1047, 0.42, 0.9], [1319, 0.42, 0.9], [784, 0.42, 0.9]]) this._tone(t + d, l, 0.12 * v, f, f, "triangle"); break;
      case "sting_lose": for (const [f, d, l] of [[392, 0, 0.45], [349, 0.4, 0.45], [294, 0.8, 0.45], [196, 1.2, 1.2], [247, 1.2, 1.2]]) this._tone(t + d, l, 0.11 * v, f, f * 0.98, "sine"); break;
      default: break;
    }
  }

  /** Quiet ambient music for the duel: slow pads over four chords, made of detuned oscillators. */
  startMusic(volume = 0.5) {
    this.musicOn = true;
    if (!this.ctx || this.music) return;
    const ctx = this.ctx, bus = ctx.createGain(), lp = ctx.createBiquadFilter();
    bus.gain.value = 0; lp.type = "lowpass"; lp.frequency.value = 900; bus.connect(lp).connect(ctx.destination);
    const lfo = ctx.createOscillator(), lfoG = ctx.createGain(); lfo.frequency.value = 0.07; lfoG.gain.value = 300; lfo.connect(lfoG).connect(lp.frequency); lfo.start();
    const chords = [[110, 164.8, 220, 261.6], [87.3, 130.8, 174.6, 220], [130.8, 196, 261.6, 329.6], [98, 146.8, 196, 246.9]];   // Am F C G, an octave or two down
    const m = { bus, lp, lfo, voices: [], step: 0, volume, timer: null };
    const play = () => {
      const t0 = ctx.currentTime, chord = chords[m.step++ % chords.length];
      for (const v of m.voices.splice(0)) { v.g.gain.cancelScheduledValues(t0); v.g.gain.setTargetAtTime(0, t0, 1.2); v.o.stop(t0 + 6); }
      for (const f of chord) for (const det of [-6, 5]) {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = "triangle"; o.frequency.value = f; o.detune.value = det;
        g.gain.setValueAtTime(0, t0); g.gain.setTargetAtTime(0.05, t0, 1.6);
        o.connect(g).connect(bus); o.start(t0); m.voices.push({ o, g });
      }
    };
    play(); m.timer = setInterval(play, 8000);
    bus.gain.setTargetAtTime(this.muted ? 0 : volume, ctx.currentTime, 1.5);
    this.music = m;
  }
  stopMusic() {
    this.musicOn = false;
    const m = this.music; if (!m) return;
    this.music = null; clearInterval(m.timer);
    const t = this.ctx.currentTime; m.bus.gain.setTargetAtTime(0, t, 0.4);
    setTimeout(() => { for (const v of m.voices) { try { v.o.stop(); } catch (e) { /* already stopped */ } } try { m.lfo.stop(); } catch (e) { /* already stopped */ } m.bus.disconnect(); }, 2500);
  }
  /** Keep the music in step with the mute switch. */
  syncMusic() { if (this.music) this.music.bus.gain.setTargetAtTime(this.muted ? 0 : this.music.volume, this.ctx.currentTime, 0.3); }

  /** A short interface blip: click, hover, back, warn, pick. */
  ui(kind, volume = 1) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime;
    for (const [freq, at, len] of BLIPS[kind] || BLIPS.click) {
      const osc = this.ctx.createOscillator(), gain = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t0 + at);
      gain.gain.exponentialRampToValueAtTime(0.16 * volume, t0 + at + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + at + len);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(t0 + at);
      osc.stop(t0 + at + len + 0.02);
    }
  }
}
