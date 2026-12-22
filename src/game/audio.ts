const PENTA = [392, 440, 523.25, 587.33, 659.25, 783.99];
class Synth {
  private ctx?: AudioContext; private out?: GainNode; private drone?: GainNode; muted = false;
  unlock() {
    if (this.ctx) { void this.ctx.resume(); return; }
    const c = (this.ctx = new AudioContext());
    this.out = c.createGain(); this.out.gain.value = this.muted ? 0 : 0.6; this.out.connect(c.destination);
    this.drone = c.createGain(); this.drone.gain.value = 0;
    const lp = c.createBiquadFilter(); lp.frequency.value = 220; this.drone.connect(lp).connect(this.out);
    [55, 55.7, 82.4].forEach(f => { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(this.drone!); o.start(); });
  }
  setMuted(m: boolean) { this.muted = m; if (this.out) this.out.gain.value = m ? 0 : 0.6; }
  setDread(v: number) { if (this.ctx) this.drone!.gain.setTargetAtTime(v * 0.22, this.ctx.currentTime, 0.3); }
  private tone(f: number, dur: number, vol: number, delay = 0, end = f) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay, o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(end, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.out!); o.start(t); o.stop(t + dur);
  }
  chime() { [0, 2, 4, 3, 5].forEach((n, i) => this.tone(PENTA[n], 1.8, 0.12, i * 0.13)); }
  step() { this.tone(520 + Math.random() * 120, 0.09, 0.05, 0, 180); }
  bell() { this.tone(1046, 1.1, 0.14); this.tone(2489, 0.6, 0.05); }
  flare() { [0, 3, 5].forEach((n, i) => this.tone(PENTA[n] * 2, 0.7, 0.13, i * 0.04)); this.tone(200, 0.4, 0.2, 0, 900); }
  hit() { this.tone(130, 0.5, 0.4, 0, 38); }
}
export const audio = new Synth();
