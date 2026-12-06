import { defaultSlot, type SlotSettings } from '../core/types';
import { AudioEngine } from './audio';

/**
 * Renders the real audio chain offline and measures the output, so the signal
 * path (gain, pan, trim, loop, limiter, stop) is verified without anyone listening.
 */

const SR = 48000;

type Fill = (ch: number, t: number) => number;

interface RenderOpts {
  slot?: Partial<SlotSettings>;
  master?: number;
  channels?: 1 | 2;
  fill: Fill;
  seconds?: number;
  /** Start the sound at this time (seconds) instead of 0. */
  startAt?: number;
  /** Stop the sound at this time (seconds). */
  stopAt?: number;
  /** Retrigger (restart) the sound at this time (seconds). */
  retriggerAt?: number;
  /** Other slots on the board (same test buffer). */
  others?: Record<string, Partial<SlotSettings>>;
  /** Extra timed actions on the engine and slot settings. */
  actions?: { at: number; run: (e: AudioEngine, slots: Record<string, SlotSettings>) => void }[];
}

async function render(o: RenderOpts): Promise<AudioBuffer> {
  const seconds = o.seconds ?? 1;
  const ctx = new OfflineAudioContext(2, SR * seconds, SR);
  const slots: Record<string, SlotSettings> = { T: { ...defaultSlot('test', 'test'), ...o.slot } };
  for (const [id, s] of Object.entries(o.others ?? {})) slots[id] = { ...defaultSlot('test', 'test'), ...s };
  const engine = new AudioEngine(ctx, (id) => slots[id]);

  const channels = o.channels ?? 2;
  const buf = ctx.createBuffer(channels, SR, SR);
  for (let ch = 0; ch < channels; ch++) {
    const data = buf.getChannelData(ch);
    for (let i = 0; i < data.length; i++) data[i] = o.fill(ch, i / SR);
  }
  engine.setBuffer('test', buf);
  engine.setMasterVolume(o.master ?? 100);
  if (o.startAt === undefined) engine.start('T');
  else
    void ctx.suspend(o.startAt).then(() => {
      engine.start('T');
      void ctx.resume();
    });
  if (o.retriggerAt !== undefined) {
    void ctx.suspend(o.retriggerAt).then(() => {
      engine.start('T');
      void ctx.resume();
    });
  }
  if (o.stopAt !== undefined) {
    void ctx.suspend(o.stopAt).then(() => {
      engine.stop('T');
      void ctx.resume();
    });
  }
  for (const a of o.actions ?? []) {
    void ctx.suspend(a.at).then(() => {
      a.run(engine, slots);
      void ctx.resume();
    });
  }
  return ctx.startRendering();
}

function window(buf: AudioBuffer, ch: number, from: number, to: number): Float32Array {
  return buf.getChannelData(ch).subarray(Math.floor(from * SR), Math.floor(to * SR));
}
const avg = (a: Float32Array) => a.reduce((s, x) => s + x, 0) / a.length;
const peak = (a: Float32Array) => a.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
const nonSilent = (a: Float32Array) => a.reduce((n, x) => n + (Math.abs(x) > 1e-4 ? 1 : 0), 0);
const near = (v: number, want: number, tol: number) => Math.abs(v - want) <= tol;

export async function runAudioSelfTest(): Promise<{ ok: boolean; details: string[] }> {
  const details: string[] = [];
  let ok = true;
  const check = (name: string, pass: boolean, info: string) => {
    details.push(`${pass ? 'ok  ' : 'FAIL'} ${name}: ${info}`);
    if (!pass) ok = false;
  };

  {
    const b = await render({ fill: () => 0.5 });
    const l = avg(window(b, 0, 0.1, 0.9));
    const r = avg(window(b, 1, 0.1, 0.9));
    check('unity gain (100%, centre)', near(l, 0.5, 0.01) && near(r, 0.5, 0.01), `L=${l.toFixed(3)} R=${r.toFixed(3)} want 0.500`);
  }
  {
    const b = await render({ slot: { volume: 200 }, fill: () => 0.2 });
    const l = avg(window(b, 0, 0.1, 0.9));
    check('per-file volume 200%', near(l, 0.4, 0.01), `L=${l.toFixed(3)} want 0.400`);
  }
  {
    const b = await render({ master: 50, fill: () => 0.4 });
    const l = avg(window(b, 0, 0.2, 0.9));
    check('master volume 50%', near(l, 0.2, 0.01), `L=${l.toFixed(3)} want 0.200`);
  }
  {
    const b = await render({ slot: { pan: -100 }, channels: 1, fill: () => 0.5 });
    const l = avg(window(b, 0, 0.1, 0.9));
    const r = peak(window(b, 1, 0.1, 0.9));
    check('pan -100 (mono file)', near(l, 0.5, 0.01) && r < 0.005, `L=${l.toFixed(3)} R=${r.toFixed(4)} want 0.500 / 0`);
  }
  {
    const b = await render({ slot: { pan: 100 }, fill: () => 0.25 });
    const l = peak(window(b, 0, 0.1, 0.9));
    const r = avg(window(b, 1, 0.1, 0.9));
    check('pan +100 (stereo file)', l < 0.005 && near(r, 0.5, 0.01), `L=${l.toFixed(4)} R=${r.toFixed(3)} want 0 / 0.500`);
  }
  {
    // A loud but legal sound (peak -1.4 dBFS) at 100% must pass through unchanged.
    const b = await render({ fill: (_c, t) => 0.85 * Math.sin(2 * Math.PI * 220 * t) });
    const p = peak(window(b, 0, 0.2, 0.95));
    check('100% volume: near-full-scale sound is not limited', near(p, 0.85, 0.01), `peak=${p.toFixed(3)} want 0.850`);
  }
  {
    const b = await render({ slot: { volume: 300 }, master: 500, fill: (_c, t) => 0.5 * Math.sin(2 * Math.PI * 220 * t) });
    const p = Math.max(peak(window(b, 0, 0.2, 0.95)), peak(window(b, 1, 0.2, 0.95)));
    check('limiter at 300% x 500% (input 7.5x full scale)', p <= 1.0, `peak=${p.toFixed(3)} want <= 1.000`);
  }
  {
    const b = await render({ slot: { start: 0.25, end: 0.5 }, fill: (_c, t) => 0.4 * t });
    const all = b.getChannelData(0);
    const dur = nonSilent(all) / SR;
    const p = peak(all);
    check('trim 0.25s–0.50s', near(dur, 0.25, 0.01) && near(p, 0.2, 0.01), `plays ${dur.toFixed(3)}s peak ${p.toFixed(3)} want 0.250s / 0.200`);
  }
  {
    const b = await render({ slot: { start: 0.25, end: 0.5, loop: true }, fill: (_c, t) => 0.4 * t });
    // Skip the first 150ms: the limiter settles once when a context starts (not per sound).
    const w = window(b, 0, 0.15, 0.95);
    const min = w.reduce((m, x) => Math.min(m, x), 1);
    const p = peak(w);
    check('loop trimmed region', min > 0.09 && p <= 0.21, `range ${min.toFixed(3)}–${p.toFixed(3)} want 0.100–0.200 throughout`);
  }
  {
    const b = await render({ fill: () => 0.5, stopAt: 0.5 });
    const before = avg(window(b, 0, 0.3, 0.45));
    const after = peak(window(b, 0, 0.56, 0.99));
    check('stop fades to silence', near(before, 0.5, 0.01) && after < 1e-4, `before ${before.toFixed(3)} after ${after.toExponential(1)}`);
  }

  {
    // A sound started after 1s of silence must hit full level almost immediately (no limiter fade-in).
    const b = await render({ fill: () => 0.5, startAt: 1, seconds: 2 });
    const at = (t: number) => b.getChannelData(0)[Math.floor(t * SR)] ?? 0;
    const onset = [0.005, 0.01, 0.02].map((dt) => at(1 + dt));
    check(
      'attack after silence (10ms / 20ms after trigger)',
      onset[1]! >= 0.45 && onset[2]! >= 0.48,
      onset.map((v, i) => `${[5, 10, 20][i]}ms=${v.toFixed(3)}`).join(' ') + ' want >= 0.45 by 10ms',
    );
  }

  {
    // Retriggering a playing one-shot must restart instantly: no silent gap at the restart.
    const b = await render({ fill: () => 0.5, retriggerAt: 0.5 });
    const w = window(b, 0, 0.49, 0.53);
    const min = w.reduce((m, x) => Math.min(m, x), 1);
    check('retrigger has no gap (min level around the restart)', min >= 0.45, `min=${min.toFixed(3)} want >= 0.450`);
  }

  {
    // Sustain: a second press layers a new copy on top (levels add up).
    const b = await render({ slot: { mode: 'sustain' }, fill: () => 0.25, seconds: 1, actions: [{ at: 0.5, run: (e) => e.start('T') }] });
    const before = avg(window(b, 0, 0.3, 0.45));
    const after = avg(window(b, 0, 0.6, 0.9));
    check('sustain layers copies', near(before, 0.25, 0.01) && near(after, 0.5, 0.01), `before ${before.toFixed(3)} after ${after.toFixed(3)} want 0.250 / 0.500`);
  }
  {
    // Fade out on: stopping ramps down over fadeSeconds instead of cutting.
    const b = await render({ slot: { fadeOut: true, fadeSeconds: 0.4 }, fill: () => 0.5, stopAt: 0.3 });
    const mid = avg(window(b, 0, 0.49, 0.51));
    const after = peak(window(b, 0, 0.75, 0.99));
    check('fade out over 0.4s', near(mid, 0.25, 0.03) && after < 1e-4, `halfway ${mid.toFixed(3)} after ${after.toExponential(1)} want 0.250 / 0`);
  }
  {
    // Stop All cuts a key that is still fading out.
    const b = await render({ slot: { fadeOut: true, fadeSeconds: 5 }, fill: () => 0.5, stopAt: 0.2, actions: [{ at: 0.4, run: (e) => e.stopAll() }] });
    const after = peak(window(b, 0, 0.45, 0.99));
    check('Stop All cuts a fading key', after < 1e-4, `after ${after.toExponential(1)} want 0`);
  }
  {
    // Turning loop off while playing: the current pass finishes at the trim end, then silence.
    const b = await render({
      slot: { start: 0.25, end: 0.5, loop: true },
      fill: (_c, t) => 0.4 * t,
      actions: [{ at: 0.6, run: (e, s) => ((s.T!.loop = false), e.updateLive('T')) }],
    });
    const still = nonSilent(window(b, 0, 0.62, 0.72));
    const after = peak(window(b, 0, 0.78, 0.99));
    check('loop off while playing stops at the trim end', still > 0 && after < 1e-4, `playing until ~0.75s: ${still > 0} · after ${after.toExponential(1)}`);
  }
  {
    // Loop turned on while a one-shot plays: keeps looping past its normal end.
    const b = await render({
      slot: { start: 0.25, end: 0.5 },
      fill: (_c, t) => 0.4 * t,
      actions: [{ at: 0.1, run: (e, s) => ((s.T!.loop = true), e.updateLive('T')) }],
    });
    const late = nonSilent(window(b, 0, 0.8, 0.95));
    check('loop on while playing keeps it looping', late > 0, `still playing at 0.8s: ${late > 0}`);
  }
  {
    // Autokill: K (not in group 2) stops T (group 2) when it starts.
    const b = await render({
      slot: { group: 2 },
      others: { K: { kills: 2, volume: 0 } },
      fill: () => 0.5,
      actions: [{ at: 0.5, run: (e) => e.start('K') }],
    });
    const before = avg(window(b, 0, 0.3, 0.45));
    const after = peak(window(b, 0, 0.56, 0.99));
    check('autokill stops the killed group', near(before, 0.5, 0.01) && after < 1e-4, `before ${before.toFixed(3)} after ${after.toExponential(1)}`);
  }

  return { ok, details };
}
