// All sound is synthesised here with Web Audio: original, no asset files.
const N = (n) => 440 * 2 ** ((n - 69) / 12);
const LEAD = [72, 0, 76, 79, 76, 0, 74, 72, 69, 0, 72, 76, 74, 0, 71, 0, 72, 0, 76, 79, 81, 0, 79, 76, 77, 76, 74, 71, 72, 0, 0, 0];
const BASS = [48, 48, 45, 45, 41, 41, 43, 43];

export class Audio8 {
  constructor() {
    this.ctx = null;
    this.settings = { music: 0.4, sfx: 0.7, muted: false };
    this.timer = null;
    this.step = 0;
  }

  // Must be called from a tap or click (browser autoplay rules).
  unlock() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!this.ctx) {
      this.ctx = new Ctx();
      this.musicGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.musicGain.connect(this.ctx.destination);
      this.sfxGain.connect(this.ctx.destination);
      this.apply(this.settings);
    }
    this.ctx.resume();
  }

  apply(s) {
    this.settings = s;
    if (!this.ctx) return;
    this.musicGain.gain.value = s.muted ? 0 : s.music * 0.25;
    this.sfxGain.gain.value = s.muted ? 0 : s.sfx * 0.6;
  }

  tone(freq, dur, { type = 'square', at = 0, vol = 0.5, to = null, bus = this.sfxGain } = {}) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + at;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(bus);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  play(name) {
    const seq = (notes, gap, dur, o) => notes.forEach((n, i) => this.tone(N(n), dur, { ...o, at: i * gap }));
    ({
      count: () => this.tone(N(72), 0.12),
      go: () => this.tone(N(84), 0.3),
      score: () => seq([83, 88], 0.07, 0.12),
      rep: () => this.tone(N(76), 0.09, { type: 'triangle' }),
      warning: () => seq([58, 52, 58, 52], 0.14, 0.13, { type: 'sawtooth' }),
      lost: () => this.tone(440, 0.45, { to: 140, type: 'triangle' }),
      restored: () => seq([67, 72, 79], 0.08, 0.14, { type: 'triangle' }),
      over: () => seq([67, 63, 60, 55], 0.18, 0.22),
      record: () => seq([72, 76, 79, 84, 79, 84], 0.11, 0.18),
    })[name]?.();
  }

  startMusic() {
    if (!this.ctx || this.timer) return;
    let next = this.ctx.currentTime + 0.05;
    this.timer = setInterval(() => {
      if (next < this.ctx.currentTime) next = this.ctx.currentTime + 0.05;
      while (next < this.ctx.currentTime + 0.3) {
        const at = next - this.ctx.currentTime, i = this.step++;
        const lead = LEAD[i % LEAD.length];
        if (lead) this.tone(N(lead), 0.16, { at, vol: 0.22, bus: this.musicGain });
        if (i % 4 === 0) this.tone(N(BASS[(i / 4) % BASS.length]), 0.4, { at, vol: 0.5, type: 'triangle', bus: this.musicGain });
        next += 0.19;
      }
    }, 100);
  }

  stopMusic() { clearInterval(this.timer); this.timer = null; }
}
