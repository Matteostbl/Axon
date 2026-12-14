// Subtle PS5-inspired acoustic feedback engine (100% Web Audio API, zero external assets)
// Calm, architectural, low-volume tactile cues — never shrill or gamified.

class KomaSoundService {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private volume = 0.75;

  setEnabled(val: boolean) {
    this.enabled = Boolean(val);
  }

  setVolume(val: number) {
    if (Number.isFinite(val)) {
      this.volume = Math.max(0.1, Math.min(1, val));
    }
  }

  getVolume() {
    return this.volume;
  }

  isEnabled() {
    return this.enabled;
  }

  private getContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  /** Ultra-soft dampened PS5 directional navigation tick */
  playNavTick() {
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(340, now + 0.032);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1100, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.038 * this.volume, now + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.038);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + 0.045);
    } catch {
      // ignore audio errors
    }
  }

  /** Soft glassy tab/filter switch shimmer */
  playTabSwitch() {
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(620, now + 0.055);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.03 * this.volume, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + 0.085);
    } catch {
      // ignore
    }
  }

  /** Warm two-note PS5 confirmation / overlay open chime */
  playConfirm() {
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const notes = [523.25, 783.99]; // C5 -> G5
      notes.forEach((freq, i) => {
        const start = now + i * 0.035;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);

        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(0.032 * this.volume, start + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.14);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(start);
        osc.stop(start + 0.15);
      });
    } catch {
      // ignore
    }
  }

  /** Calm muted descending back/close tone */
  playBack() {
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.exponentialRampToValueAtTime(290, now + 0.075);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.03 * this.volume, now + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + 0.095);
    } catch {
      // ignore
    }
  }

  /** Cinematic warm obsidian chord when launching a game */
  playLaunch() {
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const chord = [261.63, 392.0, 587.33]; // C4 + G4 + D5 (open fifth/ninth — PS5-like warmth)
      chord.forEach((freq, i) => {
        const start = now + i * 0.045;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const filter = ctx.createBiquadFilter();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(1400, start);

        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(0.036 * this.volume, start + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.44);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);

        osc.start(start);
        osc.stop(start + 0.48);
      });
    } catch {
      // ignore
    }
  }

  /** Atmospheric PS5-inspired console wake chime when entering Fullscreen TV mode */
  playConsoleBoot() {
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      // Warm suspended cinematic swell: D3 + A3 + E4 + A4
      const notes = [
        { freq: 146.83, delay: 0.0, peak: 0.042, dur: 0.85 },
        { freq: 220.0, delay: 0.07, peak: 0.036, dur: 0.82 },
        { freq: 329.63, delay: 0.14, peak: 0.03, dur: 0.78 },
        { freq: 440.0, delay: 0.21, peak: 0.026, dur: 0.75 },
      ];

      notes.forEach(({ freq, delay, peak, dur }) => {
        const start = now + delay;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const filter = ctx.createBiquadFilter();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(950, start);
        filter.frequency.exponentialRampToValueAtTime(1900, start + 0.28);
        filter.frequency.exponentialRampToValueAtTime(700, start + dur);

        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(peak * this.volume, start + 0.12);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);

        osc.start(start);
        osc.stop(start + dur + 0.05);
      });
    } catch {
      // ignore
    }
  }
}

export const komaSound = new KomaSoundService();
