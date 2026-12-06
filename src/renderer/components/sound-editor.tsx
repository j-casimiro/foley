import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { FADE_MAX, FADE_MIN } from '../../core/types';
import { useStore } from '../store-context';
import { NumberField } from './number-field';
import { Waveform } from './waveform';

/** Fixed height, so selecting a key never makes the keyboard jump. */
const STRIP_HEIGHT = 'h-[176px]';

/**
 * Strip under the keyboard for the selected key's sound: waveform trim on the
 * left (it gets the width), level and playback switches on the right.
 */
export function SoundEditor() {
  const store = useStore();
  const id = store.selectedId();
  const s = store.selectedSlot();
  const buffer = s ? store.engine.bufferFor(s.file) : undefined;

  if (!id || !s) {
    return (
      <div className={`${STRIP_HEIGHT} flex shrink-0 items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground`}>
        {store.selected ? 'This key is empty. Drop an audio file on it to trim and adjust it here.' : 'Click a key to trim and adjust its sound here.'}
      </div>
    );
  }

  return (
    <div id="soundEditor" className={`${STRIP_HEIGHT} grid shrink-0 grid-cols-[minmax(0,1fr)_300px] gap-5 rounded-lg border bg-card/50 p-3`}>
      <div className="min-w-0 space-y-1.5">
        <div className="flex items-baseline justify-between gap-2">
          <span className="truncate text-sm font-medium">{s.name}</span>
          <span className="shrink-0 text-xs text-muted-foreground">Trim: drag the green handles · double-click to reset</span>
        </div>
        {buffer ? (
          <Waveform id={id} file={s.file} start={s.start} end={s.end} />
        ) : (
          <p className="pt-6 text-center text-sm text-muted-foreground">{store.missing.has(s.file) ? '⚠ File could not be loaded.' : 'Loading…'}</p>
        )}
      </div>

      <div className="flex flex-col justify-between">
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <Label htmlFor="volNum" className="w-9 text-xs text-muted-foreground" title="Double-click the slider for 100%">
              Vol
            </Label>
            <Slider
              id="volSlider"
              min={0}
              max={300}
              step={1}
              mark={100}
              title="Volume 0–300% · double-click for 100%"
              onDoubleClick={() => store.updateSelected({ volume: 100 })}
              value={[s.volume]}
              onValueChange={([v]) => v !== undefined && store.updateSelected({ volume: v })}
            />
            <NumberField id="volNum" className="shrink-0" min={0} max={300} value={s.volume} onCommit={(v) => v !== null && store.updateSelected({ volume: v })} />
            <span className="w-3 text-xs text-muted-foreground">%</span>
          </div>
          <div className="flex items-center gap-2">
            <Label htmlFor="panNum" className="w-9 text-xs text-muted-foreground" title="Double-click the slider to centre">
              Pan
            </Label>
            <Slider
              id="panSlider"
              min={-100}
              max={100}
              step={1}
              mark={0}
              origin={0}
              title="Pan −100 left … +100 right · double-click to centre"
              onDoubleClick={() => store.updateSelected({ pan: 0 })}
              value={[s.pan]}
              onValueChange={([v]) => v !== undefined && store.updateSelected({ pan: v })}
            />
            <NumberField id="panNum" className="shrink-0" min={-100} max={100} value={s.pan} onCommit={(v) => v !== null && store.updateSelected({ pan: v })} />
            <span className="w-3" />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Switch id="loop" checked={s.loop} onCheckedChange={(loop) => store.updateSelected({ loop })} />
          <Label htmlFor="loop" className="mr-auto">
            Loop
          </Label>
          <Switch id="fadeOut" checked={s.fadeOut} onCheckedChange={(fadeOut) => store.updateSelected({ fadeOut })} />
          <Label htmlFor="fadeOut">Fade out</Label>
          <NumberField
            id="fadeSecs"
            className="w-16 shrink-0"
            min={FADE_MIN}
            max={FADE_MAX}
            step={0.1}
            disabled={!s.fadeOut}
            value={s.fadeSeconds}
            onCommit={(v) => v !== null && store.updateSelected({ fadeSeconds: v })}
          />
          <span className="text-xs text-muted-foreground">s</span>
        </div>
      </div>
    </div>
  );
}
