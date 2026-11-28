/**
 * Zero-asset procedural Web Audio engine generating 90s Indian May-June village ambience:
 * cicadas, filtered wind rustle, periodic Koel ("ku-hoo") bird calls, surface footsteps,
 * and crisp tactile SFX for Kanche, Gilli-Danda, Gulel, and Secret chimes.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private cicadaGain: GainNode | null = null;
  private muted = true;
  private nextKoelIn = 4;
  private stepCooldown = 0;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (!mute) {
      this.ensureContext();
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
    }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(mute ? 0 : 0.45, this.ctx.currentTime, 0.08);
    }
  }

  public update(dt: number, windFactor: number, nearPond: boolean): void {
    if (this.muted || !this.ctx || !this.masterGain) return;

    const now = this.ctx.currentTime;
    if (this.windGain) {
      this.windGain.gain.setTargetAtTime(0.05 + windFactor * 0.07, now, 0.25);
    }
    if (this.cicadaGain) {
      this.cicadaGain.gain.setTargetAtTime(nearPond ? 0.035 : 0.055, now, 0.35);
    }

    if (this.stepCooldown > 0) this.stepCooldown -= dt;

    this.nextKoelIn -= dt;
    if (this.nextKoelIn <= 0) {
      this.playKoelCall();
      this.nextKoelIn = 9 + Math.random() * 11;
    }
  }

  public playFootstep(surface: 'dust' | 'stone' | 'grass'): void {
    if (this.muted || !this.ctx || !this.masterGain || this.stepCooldown > 0) return;
    this.stepCooldown = 0.26;
    const t = this.ctx.currentTime;

    const bufferSize = Math.floor(this.ctx.sampleRate * 0.075);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      const env = Math.pow(1 - i / bufferSize, surface === 'stone' ? 3 : 1.7);
      data[i] = (Math.random() * 2 - 1) * env;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = surface === 'stone' ? 1250 : surface === 'grass' ? 2100 : 720;
    filter.Q.value = surface === 'stone' ? 2.2 : 1.1;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(surface === 'stone' ? 0.16 : 0.12, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.075);

    src.connect(filter).connect(gain).connect(this.masterGain);
    src.start(t);
  }

  public playJump(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(190, t);
    osc.frequency.exponentialRampToValueAtTime(340, t + 0.11);
    gain.gain.setValueAtTime(0.11, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
    osc.connect(gain).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.14);
  }

  public playMarbleClack(intensity = 1): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc2.type = 'triangle';
    osc.frequency.setValueAtTime(2950 + Math.random() * 350, t);
    osc2.frequency.setValueAtTime(4200 + Math.random() * 450, t);
    const vol = Math.min(0.32, 0.12 + intensity * 0.18);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.065);
    osc.connect(gain);
    osc2.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc2.start(t);
    osc.stop(t + 0.07);
    osc2.stop(t + 0.07);
  }

  public playDandaHit(power = 1): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(460 + power * 180, t);
    osc.frequency.exponentialRampToValueAtTime(110, t + 0.09);
    gain.gain.setValueAtTime(0.26 * Math.max(0.4, power), t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    osc.connect(gain).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.11);
  }

  public playGulelTwang(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(150, t);
    osc.frequency.exponentialRampToValueAtTime(280, t + 0.05);
    osc.frequency.exponentialRampToValueAtTime(115, t + 0.18);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 950;
    gain.gain.setValueAtTime(0.18, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    osc.connect(filter).connect(gain).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.21);
  }

  public playMangoThud(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(165, t);
    osc.frequency.exponentialRampToValueAtTime(52, t + 0.12);
    gain.gain.setValueAtTime(0.24, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    osc.connect(gain).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.15);
  }

  public playSecretChime(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t + idx * 0.075);
      gain.gain.setValueAtTime(0.0001, t + idx * 0.075);
      gain.gain.linearRampToValueAtTime(0.14, t + idx * 0.075 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + idx * 0.075 + 0.34);
      osc.connect(gain).connect(this.masterGain);
      osc.start(t + idx * 0.075);
      osc.stop(t + idx * 0.075 + 0.36);
    });
  }

  public playCycleBell(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    [0, 0.08].forEach((offset) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1680, t + offset);
      gain.gain.setValueAtTime(0.18, t + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.14);
      osc.connect(gain).connect(this.masterGain);
      osc.start(t + offset);
      osc.stop(t + offset + 0.15);
    });
  }

  public playWaterSplash(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(280, t);
    osc.frequency.exponentialRampToValueAtTime(640, t + 0.08);
    osc.frequency.exponentialRampToValueAtTime(180, t + 0.22);
    gain.gain.setValueAtTime(0.2, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    osc.connect(gain).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.25);
  }

  public playKiteSnap(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(620, t);
    osc.frequency.exponentialRampToValueAtTime(140, t + 0.16);
    gain.gain.setValueAtTime(0.2, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
    osc.connect(gain).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.18);
  }

  public playRadioTune(locked: boolean): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = locked ? 'sine' : 'square';
    osc.frequency.setValueAtTime(locked ? 587.33 : 220 + Math.random() * 140, t);
    gain.gain.setValueAtTime(locked ? 0.14 : 0.04, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + (locked ? 0.28 : 0.06));
    osc.connect(gain).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + (locked ? 0.3 : 0.07));
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }

  private ensureContext(): void {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0;
    this.masterGain.connect(this.ctx.destination);

    // Pink-ish noise loop for warm afternoon breeze in neem trees
    const len = this.ctx.sampleRate * 3;
    const noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const ch = noiseBuf.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      ch[i] = (b0 + b1 + b2 + white * 0.08) * 0.35;
    }

    const windSrc = this.ctx.createBufferSource();
    windSrc.buffer = noiseBuf;
    windSrc.loop = true;
    const windFilter = this.ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 390;
    windFilter.Q.value = 0.7;
    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0.06;
    windSrc.connect(windFilter).connect(this.windGain).connect(this.masterGain);
    windSrc.start();

    // Subtle summer cicada shimmer
    const cicadaOsc = this.ctx.createOscillator();
    cicadaOsc.type = 'sawtooth';
    cicadaOsc.frequency.value = 4650;
    const cicadaLfo = this.ctx.createOscillator();
    cicadaLfo.frequency.value = 11.5;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 180;
    cicadaLfo.connect(lfoGain).connect(cicadaOsc.frequency);

    const cicadaFilter = this.ctx.createBiquadFilter();
    cicadaFilter.type = 'bandpass';
    cicadaFilter.frequency.value = 4800;
    cicadaFilter.Q.value = 5.5;
    this.cicadaGain = this.ctx.createGain();
    this.cicadaGain.gain.value = 0.04;
    cicadaOsc.connect(cicadaFilter).connect(this.cicadaGain).connect(this.masterGain);
    cicadaOsc.start();
    cicadaLfo.start();
  }

  private playKoelCall(): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    // Authentic two-syllable rising "ku-hooo" Koel bird call
    const playSyllable = (start: number, f0: number, f1: number, dur: number): void => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f0, start);
      osc.frequency.exponentialRampToValueAtTime(f1, start + dur * 0.75);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.08, start + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0008, start + dur);
      osc.connect(gain).connect(this.masterGain);
      osc.start(start);
      osc.stop(start + dur + 0.02);
    };

    playSyllable(t, 680, 740, 0.14);
    playSyllable(t + 0.18, 760, 1080, 0.34);
  }
}
