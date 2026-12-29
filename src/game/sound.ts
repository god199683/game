// Classic Flash-style Web Audio Synthesizer for FUNCORN FACTORY

class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  constructor() {
    try {
      this.muted = localStorage.getItem('funcorn_orig_muted') === '1';
    } catch {
      this.muted = false;
    }
  }

  private getCtx(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      this.ctx = new Ctx();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  public isMuted() {
    return this.muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    try {
      localStorage.setItem('funcorn_orig_muted', this.muted ? '1' : '0');
    } catch {
      // ignore
    }
    return this.muted;
  }

  private tone(freq: number, dur: number, type: OscillatorType = 'triangle', peak = 0.13, delay = 0, endFreq?: number) {
    const ctx = this.getCtx();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + dur);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  public playDropCorn() {
    this.tone(280, 0.07, 'sine', 0.11, 0, 420);
  }

  public playButter() {
    this.tone(440, 0.08, 'sine', 0.13, 0, 580);
    this.tone(600, 0.07, 'triangle', 0.1, 0.04, 720);
  }

  public playPop() {
    this.tone(360, 0.06, 'triangle', 0.14, 0, 660);
    this.tone(520, 0.07, 'sine', 0.14, 0.05, 880);
  }

  public playSweet() {
    this.tone(680, 0.07, 'sine', 0.12, 0, 920);
    this.tone(960, 0.09, 'triangle', 0.11, 0.04, 1200);
  }

  public playServe() {
    this.tone(523.25, 0.08, 'triangle', 0.15, 0);
    this.tone(659.25, 0.09, 'triangle', 0.15, 0.06);
    this.tone(783.99, 0.14, 'sine', 0.16, 0.12);
  }

  public playBuy() {
    this.tone(660, 0.07, 'sine', 0.13, 0);
    this.tone(990, 0.12, 'triangle', 0.14, 0.055);
  }

  public playError() {
    this.tone(210, 0.11, 'sawtooth', 0.09, 0, 140);
  }

  public playBossAlert() {
    this.tone(440, 0.14, 'sawtooth', 0.11, 0, 330);
    this.tone(330, 0.16, 'sawtooth', 0.11, 0.14, 220);
  }

  public playBossWin() {
    [523.25, 659.25, 783.99, 1046.5].forEach((n, i) => this.tone(n, 0.16, 'triangle', 0.14, i * 0.06));
  }

  public playDayClear() {
    [523.25, 659.25, 783.99, 1046.5].forEach((n, i) => this.tone(n, 0.22, 'triangle', 0.15, i * 0.09));
  }

  public playDayLoss() {
    [392, 349.23, 311.13, 261.63].forEach((n, i) => this.tone(n, 0.2, 'sawtooth', 0.09, i * 0.11));
  }
}

export const sound = new SoundEngine();
