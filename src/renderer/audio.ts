import type { Player } from '../core/controller';
import { groupStops } from '../core/groups';
import { fileGain, masterGain, panValue } from '../core/levels';
import { clampRegion, playPosition, timeToRegionEnd } from '../core/region';
import type { SlotSettings } from '../core/types';

interface Voice {
  source: AudioBufferSourceNode;
  gain: GainNode;
  panner: StereoPannerNode;
  region: { start: number; end: number };
  loop: boolean;
  /** File position at `posAt` (context time); used to follow live loop changes and draw the playhead. */
  posBase: number;
  posAt: number;
}

/** Far-future stop time: replaces an earlier scheduled stop (the last stop() call wins). */
const NEVER = 1e7;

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
 * Chain per sound:  source → level (file volume × master) → stereo panner → mix bus → limiter → makeup trim → soft ceiling → analyser → output.
 * Master volume lives in each sound's own level node (see setMasterVolume).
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
  /** Playing voices per slot (several in sustain mode). */
  private readonly voices = new Map<string, Voice[]>();
  /** Voices fading out after a stop; Stop All cuts these too. */
  private readonly fading = new Set<Voice>();
  /** Master volume as a gain factor (1 = 100%). */
  private masterLevel = 1;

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

  /**
   * Master volume is applied in each sound's own level node, not on the shared bus.
   * A new sound's node gets its level before the audio thread ever sees it, so the
   * first moment of a sound can never play at a stale master level. (Writes to an
   * already-running node are handed to the audio thread and can land a block late.)
   */
  setMasterVolume(percent: number): void {
    this.masterLevel = masterGain(percent);
    const t = this.ctx.currentTime;
    for (const [id, list] of this.voices) {
      const s = this.settingsOf(id);
      if (!s) continue;
      for (const v of list) v.gain.gain.setTargetAtTime(this.levelOf(s), t, 0.01); // smooth while playing
    }
  }

  private levelOf(s: SlotSettings): number {
    return fileGain(s.volume) * this.masterLevel;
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
    return (this.voices.get(id)?.length ?? 0) > 0;
  }

  /** Where the newest voice of a slot is in its file (seconds), or null when not playing. */
  position(id: string): number | null {
    const v = this.voices.get(id)?.at(-1);
    return v ? playPosition(this.elapsed(v), v.region, v.loop) : null;
  }

  /** Seconds of the region played since the voice started (in loop terms). */
  private elapsed(v: Voice): number {
    return v.posBase - v.region.start + (this.ctx.currentTime - v.posAt);
  }

  start(id: string): void {
    const s = this.settingsOf(id);
    const buffer = s && this.buffers.get(s.file);
    if (!s || !buffer) return;

    // Exclusive group and autokill: starting this key stops the keys they cover.
    const others = [...this.voices.keys()];
    const lookup = Object.fromEntries([id, ...others].map((v) => [v, this.settingsOf(v)]));
    for (const other of groupStops(id, lookup, others)) this.stop(other);

    // Sustain layers a new copy; other modes restart (quick crossfade, no stacking).
    const retrigger = s.mode !== 'sustain' && this.isPlaying(id);
    if (retrigger) this.stop(id, RETRIGGER_SECONDS);

    const ctx = this.ctx;
    const t = ctx.currentTime;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const gain = ctx.createGain();
    if (retrigger) {
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(this.levelOf(s), t + RETRIGGER_SECONDS);
    } else {
      gain.gain.value = this.levelOf(s); // fresh press: full level at once (set before the node is connected)
    }
    const panner = ctx.createStereoPanner();
    panner.pan.value = panValue(s.pan);
    source.connect(gain).connect(panner).connect(this.master);

    const region = clampRegion(s.start, s.end, buffer.duration);
    const voice: Voice = { source, gain, panner, region, loop: s.loop, posBase: region.start, posAt: t };
    this.voices.set(id, [...(this.voices.get(id) ?? []), voice]);

    source.onended = () => {
      source.disconnect();
      gain.disconnect();
      panner.disconnect();
      this.fading.delete(voice);
      const list = this.voices.get(id);
      if (list?.includes(voice)) {
        const rest = list.filter((v) => v !== voice);
        if (rest.length) this.voices.set(id, rest);
        else {
          this.voices.delete(id);
          this.onVoiceChange(id, false);
        }
      }
    };

    // Always started without a duration and stopped explicitly, so loop can be switched live.
    source.loopStart = region.start;
    source.loopEnd = region.end;
    source.loop = s.loop;
    source.start(t, region.start);
    if (!s.loop) source.stop(t + (region.end - region.start));
    this.onVoiceChange(id, true);
  }

  /** Stop a slot. Fades over its fade-out time when that's on, otherwise a quick anti-click fade. */
  stop(id: string, fade?: number): void {
    const list = this.voices.get(id);
    if (!list) return;
    this.voices.delete(id);
    const s = this.settingsOf(id);
    const len = fade ?? (s?.fadeOut ? s.fadeSeconds : FADE_SECONDS);
    for (const v of list) this.fadeOut(v, len);
    this.onVoiceChange(id, false);
  }

  private fadeOut(v: Voice, len: number): void {
    const t = this.ctx.currentTime;
    const g = v.gain.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(0, t + len);
    try {
      v.source.stop(t + len);
    } catch {
      /* already stopped */
    }
    if (len > FADE_SECONDS) this.fading.add(v);
  }

  /** Panic: everything off now, including keys that are fading out. */
  stopAll(): void {
    for (const id of [...this.voices.keys()]) this.stop(id, FADE_SECONDS);
    for (const v of this.fading) this.fadeOut(v, FADE_SECONDS);
    this.fading.clear();
  }

  /** Apply volume/pan/loop changes to a sound that is already playing. */
  updateLive(id: string): void {
    const s = this.settingsOf(id);
    const list = this.voices.get(id);
    if (!list || !s) return;
    const t = this.ctx.currentTime;
    for (const v of list) {
      v.gain.gain.setTargetAtTime(this.levelOf(s), t, 0.01);
      v.panner.pan.setTargetAtTime(panValue(s.pan), t, 0.01);
      if (s.loop !== v.loop) this.setLoop(v, s.loop);
    }
  }

  /** Switch looping on a playing voice: off finishes the current pass at the trim end; on keeps it going. */
  private setLoop(v: Voice, loop: boolean): void {
    const t = this.ctx.currentTime;
    const elapsed = this.elapsed(v);
    v.posBase = playPosition(elapsed, v.region, v.loop);
    v.posAt = t;
    v.loop = loop;
    v.source.loop = loop;
    try {
      v.source.stop(loop ? NEVER : t + timeToRegionEnd(v.posBase - v.region.start, v.region));
    } catch {
      /* already stopped */
    }
  }
}
