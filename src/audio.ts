// All sound is synthesized with the Web Audio API: no audio files, so nothing
// to license and the game still runs offline from a single HTML file.

const PENTATONIC = [0, 2, 4, 7, 9];
const MUTED_KEY = "updraft.muted";

// localStorage throws when storage is blocked; the mute setting is a nicety.
function loadMuted(): boolean {
  try {
    return localStorage.getItem(MUTED_KEY) === "1";
  } catch {
    return false;
  }
}

export class Sound {
  private ctx?: AudioContext;
  private master?: GainNode;
  private noiseBuffer?: AudioBuffer;
  private windGain?: GainNode;
  private windFilter?: BiquadFilterNode;
  muted = loadMuted();

  /** Must be called from a user gesture (browsers block audio until then). */
  unlock(): void {
    if (!this.ctx) {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.8;
      this.master.connect(ctx.destination);
      this.noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      this.startWind();
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    try {
      localStorage.setItem(MUTED_KEY, this.muted ? "1" : "0");
    } catch {
      // Storage blocked: mute still applies for this session.
    }
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.8, this.ctx.currentTime, 0.02);
    return this.muted;
  }

  private startWind(): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer!;
    src.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = "bandpass";
    this.windFilter.frequency.value = 400;
    this.windFilter.Q.value = 0.7;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    src.connect(this.windFilter).connect(this.windGain).connect(this.master!);
    src.start();
  }

  /** speed01: 0 = slow, 1 = top speed. */
  setWind(speed01: number, on: boolean): void {
    if (!this.ctx || !this.windGain || !this.windFilter) return;
    const now = this.ctx.currentTime;
    this.windGain.gain.setTargetAtTime(on ? 0.025 + speed01 * 0.09 : 0, now, 0.15);
    this.windFilter.frequency.setTargetAtTime(300 + speed01 * 1400, now, 0.15);
  }

  private tone(freq: number, dur: number, type: OscillatorType, gain: number, delay = 0, slideTo?: number): void {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(gain, t + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(env).connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private burst(dur: number, gain: number, freq: number): void {
    if (!this.ctx || !this.master || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(freq, t);
    filter.frequency.exponentialRampToValueAtTime(80, t + dur);
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(gain, t);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter).connect(env).connect(this.master);
    src.start(t, Math.random());
    src.stop(t + dur);
  }

  private note(index: number): number {
    const octave = Math.floor(index / PENTATONIC.length);
    const midi = 69 + 12 * Math.min(octave, 2) + PENTATONIC[index % PENTATONIC.length];
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  ring(combo: number): void {
    const f = this.note(Math.max(0, combo - 1));
    this.tone(f, 0.28, "triangle", 0.2);
    this.tone(f * 2, 0.16, "sine", 0.06, 0.01);
  }

  shard(): void {
    this.tone(1900 + Math.random() * 300, 0.07, "sine", 0.06);
  }

  miss(): void {
    this.tone(330, 0.25, "square", 0.05, 0, 150);
  }

  storm(): void {
    this.burst(0.45, 0.5, 900);
    this.tone(110, 0.45, "sine", 0.35, 0, 40);
  }

  bump(): void {
    this.tone(160, 0.18, "sine", 0.25, 0, 70);
  }

  cloudNine(): void {
    [0, 2, 4, 5, 7, 9].forEach((step, i) => {
      this.tone(this.note(5 + step), 0.22, "triangle", 0.14, i * 0.06);
    });
  }

  cloudNineEnd(): void {
    this.tone(880, 0.3, "sine", 0.08, 0, 440);
  }

  count(final: boolean): void {
    this.tone(final ? 1046 : 660, final ? 0.35 : 0.14, "square", 0.08);
  }

  tick(): void {
    this.tone(1300, 0.03, "square", 0.035);
  }

  finish(): void {
    [0, 4, 7, 12].forEach((s, i) => this.tone(523 * Math.pow(2, s / 12), 0.4, "triangle", 0.12, i * 0.09));
  }

  select(): void {
    this.tone(990, 0.05, "square", 0.05);
  }
}
