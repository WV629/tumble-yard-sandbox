// TumbleYard sound: one job — tiny synthesised effects, no audio files.
// WebAudio oscillators and noise, created lazily on first user gesture.
export class Sfx {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  ensure() {
    if (!this.ctx) {
      try {
        const AC = window.AudioContext ?? window.webkitAudioContext;
        this.ctx = new AC();
      } catch {
        this.ctx = null;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  tone(freq, dur, type = 'sine', gain = 0.08, slideTo = null) {
    if (this.muted) return;
    const ctx = this.ensure();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + dur);
    g.gain.setValueAtTime(gain, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + dur + 0.02);
  }

  noise(dur, gain = 0.15, lowpass = 800) {
    if (this.muted) return;
    const ctx = this.ensure();
    if (!ctx) return;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = lowpass;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
    src.connect(filter).connect(g).connect(ctx.destination);
    src.start();
  }

  play(name) {
    if (name === 'place') this.tone(520, 0.07, 'triangle', 0.06, 700);
    else if (name === 'erase') this.tone(220, 0.08, 'square', 0.04, 140);
    else if (name === 'boom') { this.noise(0.5, 0.22, 500); this.tone(90, 0.4, 'sine', 0.14, 40); }
    else if (name === 'coin') { this.tone(880, 0.09, 'sine', 0.07); this.tone(1320, 0.12, 'sine', 0.05); }
    else if (name === 'goal') { this.tone(523, 0.12, 'triangle', 0.08); this.tone(659, 0.12, 'triangle', 0.08); this.tone(784, 0.2, 'triangle', 0.08); }
    else if (name === 'break') this.noise(0.12, 0.08, 1400);
  }
}
