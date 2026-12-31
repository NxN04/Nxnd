// Short synthesised sounds: no audio files.
export class Sound {
  constructor() { this.volume = 0.7; this.last = 0; }
  wake() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return; }
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
    try {
      this.ctx = new A();
      const n = this.ctx.sampleRate * 0.4, buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      this.noise = buf;
    } catch { this.ctx = null; }
  }
  tone(freq, dur, gain, type = 'sine', drop = 1) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(), t = c.currentTime;
    o.type = type; o.frequency.setValueAtTime(freq, t); if (drop !== 1) o.frequency.exponentialRampToValueAtTime(freq * drop, t + dur);
    g.gain.setValueAtTime(gain * this.volume, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(c.destination); o.start(t); o.stop(t + dur);
  }
  hiss(freq, q, dur, gain, type = 'bandpass') {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime;
    s.buffer = this.noise; f.type = type; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(gain * this.volume, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(c.destination); s.start(t); s.stop(t + dur);
  }
  play(e) {
    if (!this.ctx || !this.volume) return;
    if (e.type === 'ball') {
      const a = Math.min(1, e.v / 4); if (a < 0.01) return;
      const now = this.ctx.currentTime; if (now - this.last < 0.004) return; this.last = now;
      this.tone(2350 + a * 500, 0.045, 0.05 + 0.3 * a); this.tone(4900, 0.02, 0.02 + 0.12 * a); this.hiss(3600, 1.2, 0.02, 0.1 + 0.5 * a);
    } else if (e.type === 'rail') { const a = Math.min(1, e.v / 4); if (a > 0.02) { this.tone(150, 0.12, 0.35 * a, 'sine', 0.6); this.hiss(420, 0.8, 0.07, 0.5 * a); } }
    else if (e.type === 'pocket') { this.tone(110, 0.16, 0.4, 'sine', 0.6); this.hiss(700, 0.9, 0.12, 0.45); setTimeout(() => this.ctx && this.tone(1700, 0.03, 0.08), 170); }
    else if (e.type === 'cue') { const a = Math.min(1, e.v / 5); this.tone(760, 0.03, 0.12 + 0.22 * a, 'triangle'); this.hiss(1500, 1, 0.03, 0.15 + 0.5 * a); }
    else if (e.type === 'cloth') this.tone(120, 0.08, 0.15, 'sine', 0.7);
    else if (e.type === 'off') this.tone(90, 0.2, 0.4, 'sine', 0.5);
  }
}
