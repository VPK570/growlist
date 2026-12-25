/**
 * Every sound is made here from oscillators and noise, so there is nothing to
 * download. Notes come from Mohanam, a five-note raga: Sa Ri Ga Pa Dha.
 */
const SA = 146.83;
const MOHANAM = [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3];
const note = (i: number) => SA * MOHANAM[((i % 5) + 5) % 5] * 2 ** Math.floor(i / 5);

export type Layer = 'birds' | 'crickets' | 'water' | 'rain' | 'wind' | 'music';
export type Mix = Record<Layer, number>;
export const QUIET: Mix = { birds: 0, crickets: 0, water: 0, rain: 0, wind: 0, music: 0 };

export class Sound {
  private ctx?: AudioContext; private master!: GainNode; private room!: ConvolverNode; private layers = {} as Record<Layer, GainNode>;
  private strings = new Map<number, AudioBuffer>(); private noise!: AudioBuffer; private timers: number[] = [];
  private on = false; private volume = 0.8; private mix: Mix = { ...QUIET }; private last: Record<string, number> = {};

  /** Must be called from a click or key press the first time. */
  enable(on: boolean) {
    this.on = on;
    if (on && !this.ctx) this.build();
    if (!this.ctx) return;
    if (on) void this.ctx.resume();
    this.master.gain.setTargetAtTime(on ? this.volume : 0, this.ctx.currentTime, 0.15);
  }
  setVolume(v: number) { this.volume = v; if (this.ctx && this.on) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.1); }
  setMix(m: Partial<Mix>) {
    Object.assign(this.mix, m);
    if (this.ctx) for (const k in m) this.layers[k as Layer].gain.setTargetAtTime(this.mix[k as Layer], this.ctx.currentTime, 0.9);
  }

  private build() {
    const c = (this.ctx = new AudioContext()); const sr = c.sampleRate;
    this.master = c.createGain(); this.master.gain.value = 0;
    const lim = c.createDynamicsCompressor(); lim.threshold.value = -14; lim.ratio.value = 5; this.master.connect(lim).connect(c.destination);
    // a small open-air reverb
    const ir = c.createBuffer(2, sr * 2.2, sr); for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3.4; }
    this.room = c.createConvolver(); this.room.buffer = ir; const wet = c.createGain(); wet.gain.value = 0.32; this.room.connect(wet).connect(this.master);
    this.noise = c.createBuffer(1, sr * 4, sr); const n = this.noise.getChannelData(0); let b = 0; for (let i = 0; i < n.length; i++) { b = b * 0.92 + (Math.random() * 2 - 1) * 0.28; n[i] = b + (Math.random() * 2 - 1) * 0.25; }
    for (const k of ['birds', 'crickets', 'water', 'rain', 'wind', 'music'] as Layer[]) { const g = c.createGain(); g.gain.value = this.mix[k]; g.connect(this.master); if (k === 'birds' || k === 'music') g.connect(this.room); this.layers[k] = g; }
    this.bed('wind', 'bandpass', 420, 0.6, 0.5, 0.11, 0.35); this.bed('water', 'bandpass', 1250, 0.9, 0.34, 0.9, 0.1); this.bed('water', 'bandpass', 2600, 2.4, 0.12, 2.3, 0.08); this.bed('rain', 'highpass', 1500, 0.3, 0.3, 0.2, 0.04); this.bed('rain', 'bandpass', 520, 0.6, 0.24, 0.31, 0.05);
    this.crickets(); const every = (f: () => void, lo: number, hi: number) => { const go = () => { if (this.on && !document.hidden) f(); this.timers.push(window.setTimeout(go, lo + Math.random() * (hi - lo))); }; go(); };
    every(() => this.mix.birds > 0.02 && this.bird(), 900, 4200); let beat = 0; every(() => { if (this.mix.music < 0.02) return; this.drone(beat); if (beat % 2 === 0 && Math.random() < 0.72) this.melody(); beat++; }, 1500, 1520);
  }
  private bed(layer: Layer, type: BiquadFilterType, f: number, q: number, gain: number, lfo: number, depth: number) {
    const c = this.ctx!, s = c.createBufferSource(); s.buffer = this.noise; s.loop = true; s.playbackRate.value = 0.9 + Math.random() * 0.2; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = c.createGain(); g.gain.value = gain; const o = c.createOscillator(), d = c.createGain(); o.frequency.value = lfo; d.gain.value = depth * gain; o.connect(d).connect(g.gain); o.start(); s.connect(fl).connect(g).connect(this.layers[layer]); s.start();
  }
  private crickets() { const c = this.ctx!; for (const [f, r, p] of [[4300, 27, 0.7], [4750, 31, 0.43]]) { const o = c.createOscillator(); o.frequency.value = f; const a = c.createGain(); a.gain.value = 0; const m = c.createOscillator(); m.type = 'square'; m.frequency.value = r; const md = c.createGain(); md.gain.value = 0.02; m.connect(md).connect(a.gain); const sl = c.createOscillator(); sl.frequency.value = p; const sg = c.createGain(); sg.gain.value = 0.5; const g2 = c.createGain(); g2.gain.value = 0.5; sl.connect(sg).connect(g2.gain); o.connect(a).connect(g2).connect(this.layers.crickets); o.start(); m.start(); sl.start(); } }
  private bird() {
    const c = this.ctx!, t0 = c.currentTime + 0.02, kind = Math.random(), p = c.createStereoPanner(); p.pan.value = Math.random() * 1.6 - 0.8; p.connect(this.layers.birds); const base = 1900 + Math.random() * 1900, n = kind < 0.4 ? 2 : 3 + Math.floor(Math.random() * 5);
    for (let i = 0; i < n; i++) { const t = t0 + i * (kind < 0.4 ? 0.34 : 0.11), o = c.createOscillator(), g = c.createGain(), d = kind < 0.4 ? 0.26 : 0.075; o.frequency.setValueAtTime(base * (kind < 0.4 ? 0.62 + i * 0.12 : 1), t); o.frequency.exponentialRampToValueAtTime(base * (kind < 0.4 ? 0.78 : 1.35 - (i % 2) * 0.5), t + d); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.055, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0006, t + d); o.connect(g).connect(p); o.start(t); o.stop(t + d + 0.03); }
  }
  /** Karplus-Strong string, rendered once per pitch. */
  private string(f: number) {
    const k = Math.round(f * 10), hit = this.strings.get(k); if (hit) return hit; const sr = this.ctx!.sampleRate, N = Math.round(sr / f), L = Math.round(sr * 2.6), b = this.ctx!.createBuffer(1, L, sr), d = b.getChannelData(0), ring = new Float32Array(N); let lp = 0; for (let i = 0; i < N; i++) { lp = lp * 0.45 + (Math.random() * 2 - 1) * 0.55; ring[i] = lp; } const loss = 0.9975 - Math.min(0.006, f / 200000); for (let i = 0, j = 0; i < L; i++) { const a = ring[j], nx = ring[(j + 1) % N]; d[i] = a; ring[j] = (a * 0.52 + nx * 0.48) * loss; j = (j + 1) % N; } this.strings.set(k, b); return b;
  }
  private pluck(f: number, gain: number, to: AudioNode, at = 0, bend = 0) { const c = this.ctx!, t = c.currentTime + at, s = c.createBufferSource(); s.buffer = this.string(f); if (bend) { s.playbackRate.setValueAtTime(1 - bend, t); s.playbackRate.linearRampToValueAtTime(1, t + 0.16); } const g = c.createGain(); g.gain.setValueAtTime(gain, t); g.gain.setTargetAtTime(0, t + 1.6, 0.4); s.connect(g).connect(to); s.start(t); }
  private drone(b: number) { this.pluck([SA * 0.75, SA, SA, SA / 2][b % 4], 0.24, this.layers.music); }
  private step = 4;
  private melody() { const up = Math.random() < 0.5 ? 1 : -1; this.step = Math.max(3, Math.min(13, this.step + up * (1 + Math.floor(Math.random() * 2)))); this.pluck(note(this.step), 0.2, this.layers.music, Math.random() * 0.03, Math.random() < 0.35 ? 0.055 : 0); if (Math.random() < 0.35) this.pluck(note(this.step + 1), 0.14, this.layers.music, 0.375); }

  /** The i-th finished task plays the i-th note going up. */
  task(i: number, all: boolean) { if (!this.ready()) return; const o = this.master; this.pluck(note(5 + Math.min(i, 9)), 0.55, o); this.pluck(note(5 + Math.min(i, 9)), 0.2, this.room); if (all) [5, 7, 8, 9, 10, 12].forEach((n, k) => { this.pluck(note(n), 0.42, o, 0.3 + k * 0.13); this.pluck(note(n), 0.24, this.room, 0.3 + k * 0.13); }); }
  private ready() { return this.on && !!this.ctx; }
  private hiss(d: number, f: number, q: number, gain: number, type: BiquadFilterType = 'bandpass', f2 = f, at = 0, attack = 0.008) { const c = this.ctx!, t = c.currentTime + at, s = c.createBufferSource(); s.buffer = this.noise; s.loop = true; const fl = c.createBiquadFilter(); fl.type = type; fl.Q.value = q; fl.frequency.setValueAtTime(f, t); fl.frequency.exponentialRampToValueAtTime(f2, t + d); const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0005, t + d); s.connect(fl).connect(g).connect(this.master); s.start(t, Math.random() * 3); s.stop(t + d + 0.05); }
  private tone(f: number, f2: number, d: number, gain: number, type: OscillatorType = 'sine', at = 0, wet = false) { const c = this.ctx!, t = c.currentTime + at, o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f2, t + d); const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0005, t + d); o.connect(g).connect(this.master); if (wet) g.connect(this.room); o.start(t); o.stop(t + d + 0.05); }
  private bell(f = 392, gain = 0.2, d = 4) { [[1, 1], [2, 0.6], [2.41, 0.42], [3.01, 0.34], [4.52, 0.2], [5.43, 0.14]].forEach(([r, a]) => this.tone(f * r, f * r * 0.998, d / Math.sqrt(r), gain * a, 'sine', 0, true)); }

  play(name: string) {
    if (!this.ready()) return; const now = performance.now(); if (now - (this.last[name] ?? 0) < 60) return; this.last[name] = now;
    const S: Record<string, () => void> = {
      undo: () => this.pluck(note(4), 0.3, this.master), click: () => this.tone(520, 410, 0.06, 0.07, 'triangle'), open: () => this.pluck(note(7), 0.16, this.master), coin: () => { this.pluck(note(12), 0.34, this.master); this.pluck(note(14), 0.34, this.master, 0.09); },
      bell: () => this.bell(), end: () => { this.bell(392, 0.2, 5); setTimeout(() => this.bell(392, 0.16, 5), 1300); }, kolam: () => [7, 9, 10, 12, 14].forEach((n, i) => this.pluck(note(n), 0.3, this.room, i * 0.09)), done: () => [5, 7, 8, 10].forEach((n, i) => { this.pluck(note(n), 0.4, this.master, i * 0.15); this.pluck(note(n) / 2, 0.22, this.master, i * 0.15); }),
      step: () => this.hiss(0.07, 700, 1.2, 0.05), rustle: () => this.hiss(0.16, 3200, 0.8, 0.06), splash: () => { this.hiss(0.22, 1700, 1.4, 0.12, 'bandpass', 700); this.tone(420, 180, 0.09, 0.05); }, thud: () => { this.tone(120, 46, 0.2, 0.42); this.hiss(0.14, 520, 0.7, 0.16); }, knock: () => { this.tone(330, 170, 0.08, 0.26, 'triangle'); this.hiss(0.04, 2100, 1, 0.1); }, rise: () => { this.tone(48, 92, 1.7, 0.34, 'triangle'); this.hiss(1.8, 240, 0.6, 0.4, 'lowpass', 900, 0, 0.6); },
      plough: () => { this.hiss(6, 340, 0.7, 0.24, 'bandpass', 420, 0, 0.8); [0.2, 2.3, 4.6].forEach((t) => this.cow(t, 0.7)); for (let i = 0; i < 16; i++) this.tone(2300 + (i % 3) * 160, 2260, 0.22, 0.022, 'sine', i * 0.36, true); }, seeds: () => { for (let i = 0; i < 22; i++) this.hiss(0.035, 5200 + Math.random() * 1500, 2, 0.06, 'bandpass', 5200, i * 0.17 + Math.random() * 0.06); }, plant: () => { for (let i = 0; i < 18; i++) { this.hiss(0.14, 1500, 1.5, 0.08, 'bandpass', 700, i * 0.36); this.pluck(note(5 + (i % 6)), 0.12, this.room, i * 0.36); } },
      water: () => { this.hiss(3.4, 1500, 0.7, 0.24, 'bandpass', 1000, 0, 0.3); for (let i = 0; i < 12; i++) this.tone(500 + Math.random() * 500, 900 + Math.random() * 500, 0.09, 0.05, 'sine', i * 0.2 + Math.random() * 0.1); }, bucket: () => { for (let i = 0; i < 5; i++) this.tone(640 + (i % 2) * 90, 590, 0.16, 0.035, 'sawtooth', i * 0.28); this.tone(300, 150, 0.22, 0.2, 'sine', 1); this.hiss(0.4, 1300, 1, 0.24, 'bandpass', 600, 1); }, drop: () => { this.tone(760, 1250, 0.09, 0.16, 'sine', 0.35, true); this.tone(620, 1050, 0.11, 0.09, 'sine', 0.52, true); },
      cut: () => { for (let i = 0; i < 26; i++) this.hiss(0.13, 4200, 1.3, 0.12, 'bandpass', 1900, i * 0.29); }, sweep: () => { for (let i = 0; i < 9; i++) this.hiss(0.3, 2600, 0.8, 0.13, 'bandpass', 1500, i * 0.42, 0.1); }, leaves: () => { for (let i = 0; i < 7; i++) this.hiss(0.4, 3600, 0.7, 0.07, 'bandpass', 2700, i * 0.45, 0.14); }, scare: () => { for (let i = 0; i < 5; i++) { this.tone(420, 560, 0.2, 0.09, 'square', i * 0.44); } for (let i = 0; i < 24; i++) this.hiss(0.05, 950, 1, 0.15, 'bandpass', 700, 0.35 + i * 0.07); },
      pests: () => { for (let i = 0; i < 4; i++) this.tone(178 + i * 13, 205 + i * 9, 2.8, 0.035, 'sawtooth'); }, drought: () => { this.hiss(3, 780, 0.5, 0.2, 'bandpass', 360, 0, 1); this.pluck(note(3), 0.3, this.room, 0.4); this.pluck(note(1), 0.3, this.room, 1.1); }, flood: () => this.hiss(5, 260, 0.5, 0.5, 'lowpass', 1300, 0, 1.4), thunder: () => { this.hiss(2.8, 420, 0.5, 0.85, 'lowpass', 60); this.tone(70, 30, 1.6, 0.4); },
      firework: () => { this.hiss(0.9, 900, 0.5, 0.26, 'lowpass', 140, 0.1); for (let i = 0; i < 9; i++) this.hiss(0.03, 5200, 1, 0.07, 'highpass', 5200, 0.35 + Math.random() * 0.7); }, festival: () => { for (let b = 0; b < 26; b++) { const t = b * 0.27; if (b % 4 !== 3) this.tone(b % 2 ? 210 : 105, b % 2 ? 160 : 58, 0.16, b % 2 ? 0.16 : 0.36, 'sine', t); this.hiss(0.05, 2700, 1, b % 2 ? 0.1 : 0.05, 'bandpass', 2100, t); } [5, 7, 8, 7, 8, 9, 10, 9, 10, 12, 13, 12, 10].forEach((n, i) => { this.pluck(note(n), 0.36, this.master, i * 0.54); this.pluck(note(n) * 2, 0.12, this.room, i * 0.54); }); },
      night: () => [9, 8, 7, 5].forEach((n, i) => this.pluck(note(n), 0.26, this.room, i * 0.32)), morning: () => { [5, 7, 8, 9, 10].forEach((n, i) => this.pluck(note(n), 0.32, this.master, 0.2 + i * 0.16)); for (let i = 0; i < 3; i++) setTimeout(() => this.bird(), i * 380); }, moo: () => this.cow(0, 1), dog: () => { for (const t of [0, 0.24]) { this.tone(420, 230, 0.12, 0.2, 'sawtooth', t); this.hiss(0.1, 1100, 1, 0.12, 'bandpass', 700, t); } }, peacock: () => { for (const t of [0, 0.62]) this.tone(620, 1120, 0.42, 0.1, 'sawtooth', t, true); },
    };
    S[name]?.();
  }
  private cow(at: number, g: number) { const c = this.ctx!, t = c.currentTime + at, o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(118, t); o.frequency.linearRampToValueAtTime(152, t + 0.35); o.frequency.linearRampToValueAtTime(104, t + 1.15); const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.7; f.frequency.setValueAtTime(260, t); f.frequency.linearRampToValueAtTime(620, t + 0.45); f.frequency.linearRampToValueAtTime(330, t + 1.1); const a = c.createGain(); a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(0.32 * g, t + 0.16); a.gain.linearRampToValueAtTime(0.24 * g, t + 0.8); a.gain.exponentialRampToValueAtTime(0.0006, t + 1.25); o.connect(f).connect(a).connect(this.master); a.connect(this.room); o.start(t); o.stop(t + 1.3); }
}
export const sound = new Sound();
