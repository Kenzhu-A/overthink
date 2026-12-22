// Procedural, layered Web Audio. Nothing is loaded; everything is synthesised.
import type { SoundEvent, Upgrades } from './types';

const PENTA = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25];
const CHORDS = [[130.81, 164.81, 196.0, 246.94], [110, 130.81, 164.81, 196.0], [87.31, 130.81, 174.61, 220], [98, 146.83, 196.0, 246.94]];

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private music!: BiquadFilterNode;
  private noise!: AudioBuffer;
  private timer = 0;
  private next = 0;
  private beat = 0;
  private lanterns = 0;
  private upgrades: Upgrades = { lamp: false, plant: false, quietPhone: false, radio: false, window: false };
  private inHub = true;
  muted = false;

  /** Must be called from a user gesture. */
  unlock() {
    if (this.ctx) { void this.ctx.resume(); return; }
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.7;
    this.master.connect(ctx.destination);
    this.music = ctx.createBiquadFilter();
    this.music.type = 'lowpass';
    this.music.frequency.value = 320;
    this.music.connect(this.master);
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.next = ctx.currentTime + 0.1;
    this.timer = window.setInterval(() => this.schedule(), 100);
    this.applyFilter();
  }

  /** Silent in a background tab, and picks up where it left off. */
  rest(hidden: boolean) { if (this.ctx) void (hidden ? this.ctx.suspend() : this.ctx.resume()); }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.7, this.ctx.currentTime, 0.05);
  }

  setProgress(lanterns: number, upgrades: Upgrades, inHub: boolean) {
    this.lanterns = lanterns;
    this.upgrades = upgrades;
    this.inHub = inHub;
    this.applyFilter();
  }

  private applyFilter() {
    if (!this.ctx) return;
    const open = 320 + this.lanterns * 450 + (this.upgrades.radio ? 900 : 0) + (this.upgrades.window ? 1500 : 0) + (this.inHub ? 0 : 500);
    this.music.frequency.setTargetAtTime(open, this.ctx.currentTime, 0.8);
  }

  private tone(freq: number, at: number, dur: number, vol: number, type: OscillatorType = 'sine', out: AudioNode = this.master, slideTo?: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, at);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, at + dur);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(vol, at + Math.min(0.02, dur / 4));
    g.gain.exponentialRampToValueAtTime(0.001, at + dur);
    o.connect(g).connect(out);
    o.start(at);
    o.stop(at + dur + 0.05);
  }

  private hiss(dur: number, vol: number, freq: number, type: BiquadFilterType = 'bandpass') {
    const ctx = this.ctx!;
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = this.noise;
    f.type = type;
    f.frequency.value = freq;
    g.gain.setValueAtTime(vol, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    s.connect(f).connect(g).connect(this.master);
    s.start();
    s.stop(ctx.currentTime + dur);
  }

  private schedule() {
    const ctx = this.ctx!;
    if (this.next < ctx.currentTime) this.next = ctx.currentTime + 0.05;
    while (this.next < ctx.currentTime + 0.4) {
      const t = this.next, step = this.beat % 8, bar = Math.floor(this.beat / 8) % 4;
      const chord = CHORDS[bar];
      if (step === 0) this.tone(chord[0] / 2, t, 2.6, 0.16, 'sine', this.music);       // bass hum
      if (step % 4 === 2) this.tone(55, t, 0.5, 0.09, 'triangle', this.music);       // soft pulse
      const layers = this.lanterns + (this.upgrades.radio ? 2 : 0);
      if (layers >= 1 && step % 2 === 0) this.tone(PENTA[(this.beat * 3 + bar) % PENTA.length], t, 0.7, 0.045, 'triangle', this.music);
      if (layers >= 3 && step % 2 === 1) this.tone(PENTA[(this.beat * 5 + 2) % PENTA.length] * 2, t, 0.45, 0.02, 'sine', this.music);
      if (step === 0 && (this.upgrades.radio || layers >= 4)) chord.forEach((f) => this.tone(f, t, 2.4, 0.03, 'triangle', this.music));
      // Unread pings flicker faintly through the hub until the phone is silenced.
      if (this.inHub && !this.upgrades.quietPhone && this.beat % 23 === 11) this.tone(1500, t, 0.12, 0.018, 'square', this.music);
      this.next += 0.34;
      this.beat++;
    }
  }

  play(type: SoundEvent) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    switch (type) {
      case 'dig': this.hiss(0.13, 0.5, 900); this.tone(140, t, 0.08, 0.15, 'square'); break;
      case 'place': this.tone(190, t, 0.12, 0.35, 'triangle', this.master, 90); this.hiss(0.04, 0.2, 500); break;
      case 'jump': this.tone(280, t, 0.11, 0.12, 'sine', this.master, 480); break;
      case 'land': this.hiss(0.05, 0.12, 300, 'lowpass'); break;
      case 'swat': this.tone(900, t, 0.09, 0.22, 'square', this.master, 220); this.hiss(0.05, 0.3, 3000); break;
      case 'hiss': this.hiss(0.9, 0.4, 4200, 'highpass'); break;
      case 'lantern': [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.tone(f, t + i * 0.09, 1.6, 0.14)); break;
      case 'pulse': this.tone(660, t, 0.6, 0.15, 'sine', this.master, 1320); this.tone(990, t + 0.1, 0.5, 0.08); break;
      case 'ding': this.tone(1318.5, t, 0.9, 0.16); this.tone(1975.5, t, 0.6, 0.05); break;
      case 'rumble': this.hiss(0.8, 0.45, 140, 'lowpass'); this.tone(48, t, 0.8, 0.2, 'sawtooth'); break;
      case 'checkpoint': this.tone(587.33, t, 0.3, 0.1, 'triangle'); this.tone(880, t + 0.1, 0.4, 0.1, 'triangle'); break;
      case 'gate': [392, 493.88, 587.33].forEach((f, i) => this.tone(f, t + i * 0.12, 0.9, 0.12, 'triangle')); break;
      case 'bump': this.tone(1200, t, 0.06, 0.1, 'square'); this.tone(1600, t + 0.07, 0.06, 0.08, 'square'); break;
      case 'sunrise': [261.63, 329.63, 392, 493.88, 587.33, 783.99, 987.77].forEach((f, i) => this.tone(f, t + i * 0.55, 4.5, 0.07, 'triangle')); break;
      case 'deny': this.tone(130, t, 0.12, 0.14, 'square'); break;
    }
  }

  dispose() {
    window.clearInterval(this.timer);
    void this.ctx?.close();
    this.ctx = null;
  }
}
