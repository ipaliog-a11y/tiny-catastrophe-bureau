import type { Cue, FixtureKind } from '../sim/types.ts';

export class Foley {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private lastRoll = 0;
  muted = false;

  unlock(): void {
    if (!this.ctx) {
      const Ctx = window.AudioContext;
      this.ctx = new Ctx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.7;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.7;
  }

  fromCue(cue: Cue): void {
    if (cue.kind === 'crank') this.crank();
    else if (cue.kind === 'fall' || cue.kind === 'flip') this.tick();
    else if (cue.kind === 'split' || cue.kind === 'redirect') this.flick();
    else if (cue.kind === 'roll') this.roll();
    else if (cue.kind === 'fly') this.whoosh();
    else if (cue.kind === 'blow') this.blow();
    else if (cue.kind === 'off') this.tap(180);
    else if (cue.kind === 'hit') this.hit(cue.fixtureKind);
  }

  success(): void {
    this.tone(523, 0.18, 'sine', 0.06);
    window.setTimeout(() => this.tone(659, 0.2, 'sine', 0.05), 90);
    window.setTimeout(() => this.tone(784, 0.28, 'sine', 0.05), 180);
  }

  failure(): void {
    this.tone(196, 0.22, 'triangle', 0.06);
    window.setTimeout(() => this.tone(146, 0.3, 'triangle', 0.05), 120);
  }

  tap(freq = 420): void {
    this.tone(freq, 0.05, 'triangle', 0.04);
    this.rustle(0.04, 900);
  }

  private hit(kind: FixtureKind): void {
    if (kind === 'bell') {
      this.tone(880, 0.4, 'sine', 0.07);
      this.tone(1320, 0.35, 'sine', 0.03);
    } else if (kind === 'inkwell') this.rustle(0.18, 240);
    else if (kind === 'drawer') this.rustle(0.16, 300);
    else if (kind === 'folder') this.tone(140, 0.2, 'square', 0.03);
    else if (kind === 'cat') this.tone(520, 0.08, 'sine', 0.04);
    else if (kind === 'tray') this.rustle(0.12, 700);
    else this.tick();
  }

  private crank(): void {
    this.tick();
    window.setTimeout(() => this.tick(), 40);
  }

  private tick(): void {
    this.tone(240, 0.04, 'triangle', 0.05);
    this.rustle(0.03, 1400);
  }

  private flick(): void {
    this.tone(680, 0.04, 'square', 0.02);
    this.rustle(0.05, 1800);
  }

  private roll(): void {
    const now = performance.now();
    if (now - this.lastRoll < 70) return;
    this.lastRoll = now;
    this.rustle(0.06, 500);
  }

  private whoosh(): void {
    this.rustle(0.12, 1600);
  }

  private blow(): void {
    this.rustle(0.2, 800);
  }

  private tone(freq: number, dur: number, type: OscillatorType, gain: number): void {
    if (!this.ctx || !this.master || this.muted) return;
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    amp.gain.setValueAtTime(gain, this.ctx.currentTime);
    amp.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + dur);
    osc.connect(amp);
    amp.connect(this.master);
    osc.start();
    osc.stop(this.ctx.currentTime + dur + 0.02);
  }

  private rustle(dur: number, freq: number): void {
    if (!this.ctx || !this.master || this.muted) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise();
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    filter.Q.value = 0.7;
    const amp = this.ctx.createGain();
    amp.gain.setValueAtTime(0.05, this.ctx.currentTime);
    amp.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + dur);
    src.connect(filter);
    filter.connect(amp);
    amp.connect(this.master);
    src.start();
    src.stop(this.ctx.currentTime + dur + 0.02);
  }

  private noise(): AudioBuffer {
    if (this.noiseBuf) return this.noiseBuf;
    const ctx = this.ctx;
    if (!ctx) throw new Error('audio');
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.3), ctx.sampleRate);
    const data = buf.getChannelData(0);
    let seed = 0x1234abcd;
    for (let i = 0; i < data.length; i += 1) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      data[i] = (seed / 4294967296) * 2 - 1;
    }
    this.noiseBuf = buf;
    return buf;
  }
}
