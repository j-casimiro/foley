import { useEffect, useMemo, useRef, useState } from 'react';
import { clampRegion } from '../../core/region';
import { waveformPeaks } from '../../core/waveform';
import { useStore } from '../store-context';

const HEIGHT = 88;
/** Smallest trim (seconds) the handles can be pulled to. */
const MIN_GAP = 0.01;

/**
 * Waveform of the selected key's sound with draggable start/end handles.
 * Outside the trim is dimmed; a line follows the play position.
 */
export function Waveform({ id, file, start, end }: { id: string; file: string; start: number; end: number | null }) {
  const store = useStore();
  const buffer = store.engine.bufferFor(file);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(280);
  const dragging = useRef<'start' | 'end' | null>(null);

  useEffect(() => {
    const el = canvas.current?.parentElement;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => e && setWidth(Math.max(50, Math.floor(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const peaks = useMemo(() => {
    if (!buffer) return [];
    const chans = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
    return waveformPeaks(chans, width);
  }, [buffer, width]);

  const duration = buffer?.duration ?? 0;
  const region = buffer ? clampRegion(start, end, duration) : { start: 0, end: 0 };

  // Draw (and keep redrawing the playhead while the key plays).
  useEffect(() => {
    const c = canvas.current;
    if (!c || !buffer) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = width * dpr;
    c.height = HEIGHT * dpr;
    const g = c.getContext('2d');
    if (!g) return;
    const css = getComputedStyle(c);
    const fg = css.getPropertyValue('--foreground').trim() || '#fafafa';
    const play = css.getPropertyValue('--play').trim() || '#22c55e';
    const x = (t: number) => (t / duration) * width;

    let raf = 0;
    const draw = () => {
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, width, HEIGHT);
      const mid = HEIGHT / 2;
      g.fillStyle = fg;
      peaks.forEach((p, i) => {
        g.globalAlpha = i >= x(region.start) && i <= x(region.end) ? 0.85 : 0.25;
        const top = mid - Math.max(0.5, p.max * mid);
        const bottom = mid - Math.min(-0.5, p.min * mid);
        g.fillRect(i, top, 1, bottom - top);
      });
      g.globalAlpha = 1;
      g.fillStyle = 'rgba(0,0,0,0.35)';
      g.fillRect(0, 0, x(region.start), HEIGHT);
      g.fillRect(x(region.end), 0, width - x(region.end), HEIGHT);
      g.fillStyle = play;
      for (const t of [region.start, region.end]) g.fillRect(Math.min(width - 2, Math.max(0, x(t) - 1)), 0, 2, HEIGHT);
      const pos = store.engine.position(id);
      if (pos !== null) {
        g.fillStyle = fg;
        g.fillRect(x(pos), 0, 1, HEIGHT);
        raf = requestAnimationFrame(draw);
      }
    };
    draw();
    // A stopped key leaves no loop running; redraw once more when it starts.
    return () => cancelAnimationFrame(raf);
  }, [buffer, peaks, width, region.start, region.end, duration, id, store, store.engine.isPlaying(id)]);

  if (!buffer) return null;

  const timeAt = (clientX: number) => {
    const r = canvas.current!.getBoundingClientRect();
    return Math.min(duration, Math.max(0, ((clientX - r.left) / r.width) * duration));
  };
  const apply = (which: 'start' | 'end', t: number) => {
    if (which === 'start') store.updateSelected({ start: Math.min(t, region.end - MIN_GAP) });
    else {
      const e = Math.max(t, region.start + MIN_GAP);
      store.updateSelected({ end: e >= duration - 0.0005 ? null : e });
    }
  };

  return (
    <div className="space-y-1">
      <canvas
        id="waveform"
        ref={canvas}
        title="Drag the green handles to trim · double-click to reset"
        className="block w-full cursor-ew-resize rounded-md border bg-background"
        style={{ height: HEIGHT }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          const t = timeAt(e.clientX);
          dragging.current = Math.abs(t - region.start) <= Math.abs(t - region.end) ? 'start' : 'end';
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            /* synthetic pointer */
          }
          apply(dragging.current, t);
        }}
        onPointerMove={(e) => dragging.current && apply(dragging.current, timeAt(e.clientX))}
        onPointerUp={() => (dragging.current = null)}
        onPointerCancel={() => (dragging.current = null)}
        onDoubleClick={() => store.updateSelected({ start: 0, end: null })}
      />
      <div className="flex justify-between text-[11px] tabular-nums text-muted-foreground">
        <span>start {region.start.toFixed(2)}s</span>
        <span>
          plays {(region.end - region.start).toFixed(2)}s of {duration.toFixed(2)}s
        </span>
        <span>end {region.end.toFixed(2)}s</span>
      </div>
    </div>
  );
}
