import type { Player } from '../core/controller';
import { groupStops } from '../core/groups';
import { fileGain, masterGain, panValue } from '../core/levels';
import { clampRegion } from '../core/region';
import type { SlotSettings } from '../core/types';

interface Voice {
  source: AudioBufferSourceNode;
  gain: GainNode;
  panner: StereoPannerNode;
}

/** Short fade on stop so cuts don't click. */
const FADE_SECONDS = 0.008;
/**
 * Retrigger crossfade: old voice fades out while the new one fades in, so the
 * two never stack up (which would hit the limiter and dip the level).
 */
const RETRIGGER_SECONDS = 0.003;

/** Limiter settings: starts at -1 dBFS (sounds at 100% pass untouched), fast attack, high ratio. */
const LIMIT_THRESHOLD_DB = -1;
const LIMIT_RATIO = 20;

/** Level where the safety ceiling starts rounding off peaks. */
const CEILING_KNEE = 0.95;

/** Identity below CEILING_KNEE, smooth (tanh) approach to 1.0 above; inputs past ±1 hold at the curve's ends. */
function softCeilingCurve(points = 8193): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(points);
  const room = 1 - CEILING_KNEE;
  for (let i = 0; i < points; i++) {
    const x = (i / (points - 1)) * 2 - 1;
    const a = Math.abs(x);
    curve[i] = a <= CEILING_KNEE ? x : Math.sign(x) * (CEILING_KNEE + room * Math.tanh((a - CEILING_KNEE) / room));
  }
  return curve;
}

/**
 * Chain per sound:  source → file gain → stereo panner → master gain → limiter → makeup trim → soft ceiling → analyser → output.
 * Buffers are decoded once and kept in memory, keyed by file path.
 */
export class AudioEngine implements Player {
  readonly analyser: AnalyserNode;
  /** Taps the signal before the limiter, to show when limiting kicks in. */
  private readonly preLimit: AnalyserNode;
  private readonly preLimitBuf: Float32Array<ArrayBuffer>;
  private readonly master: GainNode;
  private readonly limiter: DynamicsCompressorNode;
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly voices = new Map<string, Voice>();

  /** Called when a slot starts or stops (including when it ends on its own). */
  onVoiceChange: (id: string, playing: boolean) => void = () => {};

  constructor(
    readonly ctx: BaseAudioContext,
    private readonly settingsOf: (id: string) => SlotSettings | undefined,
  ) {
    this.master = ctx.createGain();
    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = LIMIT_THRESHOLD_DB;
    this.limiter.knee.value = 0;
    this.limiter.ratio.value = LIMIT_RATIO;
    this.limiter.attack.value = 0.001;
    this.limiter.release.value = 0.1;

    // DynamicsCompressorNode adds automatic makeup gain (spec: (1 / curve(1.0))^0.6).
    // Undo it so sounds below the threshold play at exactly the level you set.
    const fullRangeDb = LIMIT_THRESHOLD_DB + (0 - LIMIT_THRESHOLD_DB) / LIMIT_RATIO;
    const makeup = Math.pow(1 / Math.pow(10, fullRangeDb / 20), 0.6);
    const trim = ctx.createGain();
    trim.gain.value = 1 / makeup;

    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 1024;

    // The compressor tops out at 20:1, so extreme boosts can still edge past full scale.
    // A soft ceiling catches that: untouched below 0.95, rounded off above, never over 1.0.
    const ceiling = ctx.createWaveShaper();
    ceiling.curve = softCeilingCurve();

    this.master.connect(this.limiter).connect(trim).connect(ceiling).connect(this.analyser).connect(ctx.destination);

    this.preLimit = ctx.createAnalyser();
    this.preLimit.fftSize = 1024;
    this.preLimitBuf = new Float32Array(this.preLimit.fftSize);
    this.master.connect(this.preLimit);
  }

  async decode(file: string, bytes: Uint8Array): Promise<AudioBuffer> {
    // decodeAudioData detaches its input, so give it a private copy.
    const copy = bytes.slice().buffer;
    const buffer = await this.ctx.decodeAudioData(copy);
    this.buffers.set(file, buffer);
    return buffer;
  }

  setBuffer(file: string, buffer: AudioBuffer): void {
    this.buffers.set(file, buffer);
  }

  bufferFor(file: string): AudioBuffer | undefined {
    return this.buffers.get(file);
  }

  /** Drop buffers no slot uses any more. */
  retainOnly(files: Set<string>): void {
    for (const f of this.buffers.keys()) if (!files.has(f)) this.buffers.delete(f);
  }

  setMasterVolume(percent: number): void {
    const gain = this.master.gain;
    const target = masterGain(percent);
    gain.cancelScheduledValues(0);
    if (this.voices.size === 0) {
      // Nothing playing: apply at once. (The audio clock can sit still while idle,
      // so a ramp would only run when the next sound starts — a burst at the old level.)
      gain.value = target;
    } else {
      gain.setTargetAtTime(target, this.ctx.currentTime, 0.01); // smooth while sound plays
    }
  }

  /** Peak level going into the limiter over the last ~20ms (1.0 = full scale). */
  preLimiterPeak(): number {
    this.preLimit.getFloatTimeDomainData(this.preLimitBuf);
    let peak = 0;
    for (const x of this.preLimitBuf) peak = Math.max(peak, Math.abs(x));
    return peak;
  }

  /** True when the signal is above the limiter threshold, i.e. it is being limited. */
  isLimiting(): boolean {
    return this.preLimiterPeak() > Math.pow(10, LIMIT_THRESHOLD_DB / 20);
  }

  isPlaying(id: string): boolean {
    return this.voices.has(id);
  }

  start(id: string): void {
    const s = this.settingsOf(id);
    const buffer = s && this.buffers.get(s.file);
    if (!s || !buffer) return;

    // Exclusive group: starting this key stops the others in its group.
    const others = [...this.voices.keys()];
    const lookup = Object.fromEntries([id, ...others].map((v) => [v, this.settingsOf(v)]));
    for (const other of groupStops(id, lookup, others)) this.stop(other);

    const retrigger = this.voices.has(id);
    if (retrigger) this.stop(id, RETRIGGER_SECONDS);

    const ctx = this.ctx;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const gain = ctx.createGain();
    if (retrigger) {
      const t = ctx.currentTime;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(fileGain(s.volume), t + RETRIGGER_SECONDS);
    } else {
      gain.gain.value = fileGain(s.volume); // fresh press: full level at once
    }
    const panner = ctx.createStereoPanner();
    panner.pan.value = panValue(s.pan);
    source.connect(gain).connect(panner).connect(this.master);

    const region = clampRegion(s.start, s.end, buffer.duration);
    const voice: Voice = { source, gain, panner };
    this.voices.set(id, voice);

    source.onended = () => {
      source.disconnect();
      gain.disconnect();
      panner.disconnect();
      if (this.voices.get(id) === voice) {
        this.voices.delete(id);
        this.onVoiceChange(id, false);
      }
    };

    if (s.loop) {
      source.loop = true;
      source.loopStart = region.start;
      source.loopEnd = region.end;
      source.start(0, region.start);
    } else {
      source.start(0, region.start, region.end - region.start);
    }
    this.onVoiceChange(id, true);
  }

  stop(id: string, fade = FADE_SECONDS): void {
    const v = this.voices.get(id);
    if (!v) return;
    this.voices.delete(id);
    const t = this.ctx.currentTime;
    v.gain.gain.cancelScheduledValues(t);
    v.gain.gain.setValueAtTime(v.gain.gain.value, t);
    v.gain.gain.linearRampToValueAtTime(0, t + fade);
    try {
      v.source.stop(t + fade);
    } catch {
      /* already stopped */
    }
    this.onVoiceChange(id, false);
  }

  stopAll(): void {
    for (const id of [...this.voices.keys()]) this.stop(id);
  }

  /** Apply volume/pan changes to a sound that is already playing. */
  updateLive(id: string): void {
    const v = this.voices.get(id);
    const s = this.settingsOf(id);
    if (!v || !s) return;
    const t = this.ctx.currentTime;
    v.gain.gain.setTargetAtTime(fileGain(s.volume), t, 0.01);
    v.panner.pan.setTargetAtTime(panValue(s.pan), t, 0.01);
  }
}
