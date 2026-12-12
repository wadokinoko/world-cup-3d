class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private _muted = false;

  // Continuous stadium atmosphere & rhythmic chant engine
  private ambienceActive = false;
  private ambienceGain: GainNode | null = null;
  private ambienceFilter: BiquadFilterNode | null = null;
  private ambienceSource: AudioBufferSourceNode | null = null;
  private ambienceLfo: OscillatorNode | null = null;
  private chantTimer: number | null = null;
  private chantIntensity = 0.5;
  private chantStep = 0;

  public get muted(): boolean {
    return this._muted;
  }

  public set muted(val: boolean) {
    this.setMuted(val);
  }

  public setMuted(val: boolean) {
    this._muted = val;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(val ? 0 : 0.9, this.ctx.currentTime, 0.04);
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.setValueAtTime(-14, this.ctx.currentTime);
      this.compressor.knee.setValueAtTime(18, this.ctx.currentTime);
      this.compressor.ratio.setValueAtTime(6, this.ctx.currentTime);
      this.compressor.attack.setValueAtTime(0.005, this.ctx.currentTime);
      this.compressor.release.setValueAtTime(0.18, this.ctx.currentTime);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(this._muted ? 0 : 0.9, this.ctx.currentTime);

      this.compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (this._muted) return null;
    return this.ctx;
  }

  private getOutputNode(ctx: AudioContext): AudioNode {
    return this.compressor || ctx.destination;
  }

  private createPinkNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * durationSec);
    const buf = ctx.createBuffer(1, len, sr);
    const out = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    }
    return buf;
  }

  // Continuous 60,000-fan stadium bed + rhythmic drum & clap chants
  public startStadiumAmbience() {
    if (this.ambienceActive) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    this.ambienceActive = true;
    const now = ctx.currentTime;
    const buf = this.createPinkNoiseBuffer(ctx, 4.0);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(520, now);
    filter.Q.setValueAtTime(0.55, now);

    // Subtle organic wave of stadium volume
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.setValueAtTime(0.22, now);
    lfoGain.gain.setValueAtTime(110, now);
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.085, now + 1.2);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.getOutputNode(ctx));

    src.start(now);
    lfo.start(now);

    this.ambienceSource = src;
    this.ambienceFilter = filter;
    this.ambienceGain = gain;
    this.ambienceLfo = lfo;

    this.chantStep = 0;
    this.scheduleNextChantTick();
  }

  public stopStadiumAmbience() {
    this.ambienceActive = false;
    if (this.chantTimer !== null) {
      window.clearTimeout(this.chantTimer);
      this.chantTimer = null;
    }
    try {
      this.ambienceSource?.stop();
      this.ambienceLfo?.stop();
    } catch {
      // ignore if already stopped
    }
    this.ambienceSource?.disconnect();
    this.ambienceLfo?.disconnect();
    this.ambienceFilter?.disconnect();
    this.ambienceGain?.disconnect();
    this.ambienceSource = null;
    this.ambienceLfo = null;
    this.ambienceFilter = null;
    this.ambienceGain = null;
  }

  public setAmbienceIntensity(level: number) {
    this.chantIntensity = Math.max(0.2, Math.min(1.2, level));
    if (!this.ambienceActive || !this.ctx || !this.ambienceGain || !this.ambienceFilter) return;
    const now = this.ctx.currentTime;
    const targetGain = 0.06 + this.chantIntensity * 0.07;
    const targetFreq = 440 + this.chantIntensity * 280;
    this.ambienceGain.gain.setTargetAtTime(targetGain, now, 0.35);
    this.ambienceFilter.frequency.setTargetAtTime(targetFreq, now, 0.35);
  }

  private scheduleNextChantTick() {
    if (!this.ambienceActive) return;
    const stepMs = this.chantIntensity > 0.8 ? 360 : 440;
    this.chantTimer = window.setTimeout(() => {
      if (!this.ambienceActive) return;
      this.triggerChantBeat(this.chantStep);
      this.chantStep = (this.chantStep + 1) % 16;
      this.scheduleNextChantTick();
    }, stepMs);
  }

  private triggerChantBeat(step: number) {
    if (this._muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    // Iconic World Cup Ultras Rhythm:
    // Beats 0, 2: Deep Stadium Bass Drum ("BOOM - BOOM")
    // Beats 4, 5, 6: Synchronized Crowd Clap ("CLAP-CLAP-CLAP!")
    // Beat 8: Choir vocal chant swell ("O-LE!")
    const mod = step % 8;
    if (mod === 0 || mod === 2) {
      this.playStadiumDrum(ctx, 0.45 + this.chantIntensity * 0.35);
    } else if (mod === 4 || mod === 5 || mod === 6) {
      this.playCrowdClapBurst(ctx, 0.35 + this.chantIntensity * 0.35);
    }
    if (step === 8 && Math.random() < 0.72) {
      this.playCrowdVocalChant(ctx);
    }
  }

  private playStadiumDrum(ctx: AudioContext, strength: number) {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(84, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.16);
    gain.gain.setValueAtTime(0.09 * strength, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(gain);
    gain.connect(this.getOutputNode(ctx));
    osc.start(now);
    osc.stop(now + 0.24);
  }

  private playCrowdClapBurst(ctx: AudioContext, strength: number) {
    const now = ctx.currentTime;
    const buf = this.createPinkNoiseBuffer(ctx, 0.12);
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1450, now);
    filter.Q.setValueAtTime(1.1, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.065 * strength, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.getOutputNode(ctx));
    src.start(now);
    src.stop(now + 0.12);
  }

  private playCrowdVocalChant(ctx: AudioContext) {
    const now = ctx.currentTime;
    const chord = [196, 246.94, 293.66]; // Warm stadium brass/choir G-major chant bed
    chord.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f + (idx - 1) * 0.8, now);
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(620, now);
      filter.frequency.linearRampToValueAtTime(920, now + 0.35);
      filter.Q.setValueAtTime(2.6, now);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.018 * this.chantIntensity, now + 0.14);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.85);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.getOutputNode(ctx));
      osc.start(now);
      osc.stop(now + 0.88);
    });
  }

  public playKick(power = 0.6) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 1. Leather boot punchy sub thump
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145 + power * 65, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.13);
    gain.gain.setValueAtTime(0.28 + power * 0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain);
    gain.connect(this.getOutputNode(ctx));
    osc.start(now);
    osc.stop(now + 0.15);

    // 2. Crisp air-snap transient
    const buf = this.createPinkNoiseBuffer(ctx, 0.06);
    const snap = ctx.createBufferSource();
    snap.buffer = buf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(1400 + power * 800, now);
    hp.Q.setValueAtTime(1.2, now);
    const sGain = ctx.createGain();
    sGain.gain.setValueAtTime(0.14 + power * 0.16, now);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    snap.connect(hp);
    hp.connect(sGain);
    sGain.connect(this.getOutputNode(ctx));
    snap.start(now);
    snap.stop(now + 0.06);
  }

  // Rising anticipation roar when a player winds up and blasts a shot!
  public playShotExcitement() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const dur = 1.15;
    const buf = this.createPinkNoiseBuffer(ctx, dur);
    const noise = ctx.createBufferSource();
    noise.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(480, now);
    filter.frequency.exponentialRampToValueAtTime(1450, now + 0.45);
    filter.frequency.exponentialRampToValueAtTime(700, now + dur);
    filter.Q.setValueAtTime(0.85, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.01, now);
    gain.gain.linearRampToValueAtTime(0.24, now + 0.18);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.getOutputNode(ctx));
    noise.start(now);
    noise.stop(now + dur);
  }

  // Collective 60,000-person gasp & groan ("Aaaahhh!") on near-miss or woodwork hit
  public playNearMiss() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const dur = 1.35;
    const buf = this.createPinkNoiseBuffer(ctx, dur);
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1180, now);
    filter.frequency.exponentialRampToValueAtTime(380, now + dur * 0.85);
    filter.Q.setValueAtTime(1.4, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.01, now);
    gain.gain.linearRampToValueAtTime(0.25, now + 0.12);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.getOutputNode(ctx));
    src.start(now);
    src.stop(now + dur);
  }

  public playPostClang() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [510, 775, 1130, 1590].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.16 / (i + 1), now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
      osc.connect(gain);
      gain.connect(this.getOutputNode(ctx));
      osc.start(now);
      osc.stop(now + 0.56);
    });
    this.playNearMiss();
  }

  public playWhistle(kind: 'short' | 'double' | 'long' = 'short') {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const triggerBlast = (offset: number, dur: number) => {
      const now = ctx.currentTime + offset;
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      const gain = ctx.createGain();

      osc1.type = 'sine';
      osc2.type = 'sine';
      osc1.frequency.setValueAtTime(2860, now);
      osc2.frequency.setValueAtTime(3030, now);

      // Authentic referee pea trill
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(42, now);
      lfoGain.gain.setValueAtTime(95, now);
      lfo.connect(lfoGain);
      lfoGain.connect(osc1.frequency);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.15, now + 0.02);
      gain.gain.setValueAtTime(0.14, now + dur - 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(this.getOutputNode(ctx));

      lfo.start(now);
      osc1.start(now);
      osc2.start(now);
      lfo.stop(now + dur + 0.02);
      osc1.stop(now + dur + 0.02);
      osc2.stop(now + dur + 0.02);

      // Subtle breath air hiss inside whistle chamber
      const buf = this.createPinkNoiseBuffer(ctx, dur);
      const air = ctx.createBufferSource();
      air.buffer = buf;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(2200, now);
      const aGain = ctx.createGain();
      aGain.gain.setValueAtTime(0.04, now);
      aGain.gain.exponentialRampToValueAtTime(0.001, now + dur);
      air.connect(hp);
      hp.connect(aGain);
      aGain.connect(this.getOutputNode(ctx));
      air.start(now);
      air.stop(now + dur);
    };

    if (kind === 'short') {
      triggerBlast(0, 0.25);
    } else if (kind === 'double') {
      triggerBlast(0, 0.18);
      triggerBlast(0.24, 0.3);
    } else {
      triggerBlast(0, 0.2);
      triggerBlast(0.26, 0.2);
      triggerBlast(0.54, 0.55);
    }
  }

  public playCrowdRoar(duration = 1.8, mood: 'cheer' | 'boo' = 'cheer') {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const buf = this.createPinkNoiseBuffer(ctx, duration);

    // Layer 1: Deep stadium chest rumble
    const lowSrc = ctx.createBufferSource();
    lowSrc.buffer = buf;
    const lowFilter = ctx.createBiquadFilter();
    lowFilter.type = 'lowpass';
    lowFilter.frequency.setValueAtTime(mood === 'boo' ? 340 : 420, now);
    const lowGain = ctx.createGain();
    lowGain.gain.setValueAtTime(0.01, now);
    lowGain.gain.linearRampToValueAtTime(0.26, now + 0.18);
    lowGain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    lowSrc.connect(lowFilter);
    lowFilter.connect(lowGain);
    lowGain.connect(this.getOutputNode(ctx));

    // Layer 2: Multi-thousand vocal chorus formant sweep
    const midSrc = ctx.createBufferSource();
    midSrc.buffer = buf;
    const midFilter = ctx.createBiquadFilter();
    midFilter.type = 'bandpass';
    if (mood === 'boo') {
      midFilter.frequency.setValueAtTime(480, now);
      midFilter.frequency.linearRampToValueAtTime(290, now + duration * 0.7);
      midFilter.Q.setValueAtTime(1.5, now);
    } else {
      midFilter.frequency.setValueAtTime(680, now);
      midFilter.frequency.linearRampToValueAtTime(1380, now + duration * 0.38);
      midFilter.Q.setValueAtTime(0.85, now);
    }
    const midGain = ctx.createGain();
    midGain.gain.setValueAtTime(0.01, now);
    midGain.gain.linearRampToValueAtTime(mood === 'boo' ? 0.22 : 0.28, now + 0.16);
    midGain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    midSrc.connect(midFilter);
    midFilter.connect(midGain);
    midGain.connect(this.getOutputNode(ctx));

    lowSrc.start(now);
    midSrc.start(now);
    lowSrc.stop(now + duration);
    midSrc.stop(now + duration);

    if (mood === 'cheer') {
      // Layer 3: High cheering brilliance & applause crackle
      const hiSrc = ctx.createBufferSource();
      hiSrc.buffer = buf;
      const hiFilter = ctx.createBiquadFilter();
      hiFilter.type = 'highpass';
      hiFilter.frequency.setValueAtTime(2100, now);
      const hiGain = ctx.createGain();
      hiGain.gain.setValueAtTime(0.005, now);
      hiGain.gain.linearRampToValueAtTime(0.11, now + 0.25);
      hiGain.gain.exponentialRampToValueAtTime(0.001, now + duration * 0.9);
      hiSrc.connect(hiFilter);
      hiFilter.connect(hiGain);
      hiGain.connect(this.getOutputNode(ctx));
      hiSrc.start(now);
      hiSrc.stop(now + duration);
    }
  }

  public playGoalFanfare() {
    const ctx = this.ensureContext();
    if (!ctx) return;

    // Massive 3.4s stadium roar eruption
    this.playCrowdRoar(3.4, 'cheer');

    // Celebratory stadium drum roll
    [0.05, 0.22, 0.39, 0.56, 0.78].forEach((offset) => {
      window.setTimeout(() => {
        if (!this._muted && this.ctx) this.playStadiumDrum(this.ctx, 1.1);
      }, offset * 1000);
    });

    // Warm Championship Brass Goal Horn + Fanfare Arpeggio
    const brassChord = [261.63, 329.63, 392.0, 523.25];
    brassChord.forEach((freq) => {
      const now = ctx.currentTime + 0.04;
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1650, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.045, now + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.45);
      osc.connect(lp);
      lp.connect(gain);
      gain.connect(this.getOutputNode(ctx));
      osc.start(now);
      osc.stop(now + 1.5);
    });

    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const now = ctx.currentTime + idx * 0.1;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
      osc.connect(gain);
      gain.connect(this.getOutputNode(ctx));
      osc.start(now);
      osc.stop(now + 0.68);
    });
  }

  public playCardAlert(isRed: boolean) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    this.playWhistle(isRed ? 'long' : 'short');
    // Angry stadium boos & tension roar on foul/card!
    this.playCrowdRoar(isRed ? 2.4 : 1.7, 'boo');

    // Dramatic broadcast card sting
    const now = ctx.currentTime + 0.12;
    const freqs = isRed ? [185, 220, 277.18] : [260, 311.13];
    freqs.forEach((f) => {
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.linearRampToValueAtTime(f * 0.82, now + 0.45);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(980, now);
      gain.gain.setValueAtTime(0.065, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
      osc.connect(lp);
      lp.connect(gain);
      gain.connect(this.getOutputNode(ctx));
      osc.start(now);
      osc.stop(now + 0.5);
    });
  }

  public playCameraShutter() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const buf = this.createPinkNoiseBuffer(ctx, 0.045);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2400, now);
    bp.Q.setValueAtTime(1.5, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
    src.connect(bp);
    bp.connect(gain);
    gain.connect(this.getOutputNode(ctx));
    src.start(now);
    src.stop(now + 0.045);
  }

  public playCoinFlip() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [2240, 3360, 4480].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.09 / (idx + 1), now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
      osc.connect(gain);
      gain.connect(this.getOutputNode(ctx));
      osc.start(now);
      osc.stop(now + 0.45);
    });
  }

  public playUiClick() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(320, now + 0.045);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(gain);
    gain.connect(this.getOutputNode(ctx));
    osc.start(now);
    osc.stop(now + 0.055);
  }
}

export const soundEngine = new SoundEngine();
