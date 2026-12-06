import { useEffect, useState } from 'react';
import { FolderOpen, Play, Square, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { clampRegion } from '../../core/region';
import type { KeyMode } from '../../core/types';
import { useStore } from '../store-context';
import { MAX_GROUP } from '../../core/groups';
import { cn } from '@/lib/utils';
import { GROUP_COLORS, MODE_BADGE } from './keyboard';
import { NumberField } from './number-field';
import { Waveform } from './waveform';
import { FADE_MAX, FADE_MIN } from '../../core/types';

/** Keeps focus off menus after they close, so Space/Enter can't reopen them mid-show. */
const noRefocus = (e: Event) => e.preventDefault();

function Field({ label, htmlFor, children }: { label: string; htmlFor?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor} className="text-xs text-muted-foreground">
        {label}
      </Label>
      {children}
    </div>
  );
}

function NameInput({ value, disabled, onCommit }: { value: string; disabled: boolean; onCommit: (v: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <Input
      id="soundName"
      className="h-8"
      value={text}
      disabled={disabled}
      placeholder="Name"
      onChange={(e) => setText(e.target.value)}
      onBlur={() => onCommit(text)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
      }}
    />
  );
}

export function KeyPanel() {
  const store = useStore();
  const [preset, setPreset] = useState<string>('');

  useEffect(() => {
    if (!store.presets.some((p) => p.name === preset)) setPreset(store.presets[0]?.name ?? '');
  }, [store.presets, preset]);

  const code = store.selected;
  const id = store.selectedId();
  const s = store.selectedSlot();
  const shift = store.shownShift();

  if (!code || !id) {
    return (
      <aside className="border-l bg-card/50 p-4">
        <h2 id="panelTitle" className="text-sm font-semibold">
          No key selected
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">Click a key to edit it.</p>
      </aside>
    );
  }

  const buffer = s ? store.engine.bufferFor(s.file) : undefined;
  let info = '';
  if (s && store.missing.has(s.file)) info = '⚠ File could not be loaded.';
  else if (s && store.loading.has(s.file)) info = 'Loading…';
  else if (s && buffer) {
    const r = clampRegion(s.start, s.end, buffer.duration);
    if (r.adjusted) info = '⚠ Trim was out of range and has been adjusted.';
  }
  const playing = store.engine.isPlaying(id);
  const off = !s;

  return (
    <aside className="space-y-4 overflow-auto border-l bg-card/50 p-4">
      <div>
        <h2 id="panelTitle" className="text-sm font-semibold">
          {shift ? 'Shift + ' : ''}Key {store.label(code)}
        </h2>
        {!s && <p className="mt-1 text-sm text-muted-foreground">Empty. Drop an audio file on the key or choose one.</p>}
      </div>

      <div className="space-y-2">
        <NameInput value={s?.name ?? ''} disabled={off} onCommit={(name) => store.updateSelected({ name })} />
        {s && <p className="break-all text-[11px] text-muted-foreground">{s.file}</p>}
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => void store.chooseFile()}>
            <FolderOpen /> Choose…
          </Button>
          <Button id="preview" size="sm" variant="outline" disabled={off} onClick={() => store.togglePreview()}>
            {playing ? <Square /> : <Play />} {playing ? 'Stop' : 'Play'}
          </Button>
          <Button size="sm" variant="ghost" className="text-destructive" disabled={off} onClick={() => store.clearSelected()}>
            <Trash2 /> Clear
          </Button>
        </div>
      </div>

      <Separator />

      <Field label="Mode">
        <Select value={s?.mode ?? 'oneshot'} disabled={off} onValueChange={(v) => store.updateSelected({ mode: v as KeyMode })}>
          <SelectTrigger id="mode" size="sm" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent onCloseAutoFocus={noRefocus}>
            <SelectItem value="oneshot">One-shot — retrigger restarts</SelectItem>
            <SelectItem value="hold">Hold — plays while held</SelectItem>
            <SelectItem value="toggle">Toggle — press start / press stop</SelectItem>
            <SelectItem value="sustain">Sustain — every press layers another copy</SelectItem>
          </SelectContent>
        </Select>
      </Field>

      <Field label="Group (starting a key stops the others in its group)">
        <Select value={String(s?.group ?? 0)} disabled={off} onValueChange={(v) => store.updateSelected({ group: Number(v) })}>
          <SelectTrigger id="group" size="sm" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent onCloseAutoFocus={noRefocus}>
            <SelectItem value="0">No group</SelectItem>
            {Array.from({ length: MAX_GROUP }, (_, i) => i + 1).map((g) => (
              <SelectItem key={g} value={String(g)}>
                <span className={cn('inline-block size-2.5 rounded-sm', GROUP_COLORS[g])} />
                Group {g}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>

      <Field label="Autokill — when played, stop every key in">
        <Select value={String(s?.kills ?? 0)} disabled={off} onValueChange={(v) => store.updateSelected({ kills: Number(v) })}>
          <SelectTrigger id="kills" size="sm" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent onCloseAutoFocus={noRefocus}>
            <SelectItem value="0">Nothing</SelectItem>
            {Array.from({ length: MAX_GROUP }, (_, i) => i + 1).map((g) => (
              <SelectItem key={g} value={String(g)}>
                <span className={cn('inline-block size-2.5 rounded-full', GROUP_COLORS[g])} />
                Group {g}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>

      <Field label="Volume (0–300%) · double-click for 100%" htmlFor="volNum">
        <div className="flex items-center gap-3">
          <Slider
            id="volSlider"
            min={0}
            max={300}
            step={1}
            mark={100}
            disabled={off}
            onDoubleClick={() => store.updateSelected({ volume: 100 })}
            value={[s?.volume ?? 100]}
            onValueChange={([v]) => v !== undefined && store.updateSelected({ volume: v })}
          />
          <NumberField id="volNum" min={0} max={300} disabled={off} value={s?.volume ?? 100} onCommit={(v) => v !== null && store.updateSelected({ volume: v })} />
        </div>
      </Field>

      <Field label="Pan (−100 left … +100 right) · double-click to centre" htmlFor="panNum">
        <div className="flex items-center gap-3">
          <Slider
            id="panSlider"
            min={-100}
            max={100}
            step={1}
            mark={0}
            origin={0}
            disabled={off}
            onDoubleClick={() => store.updateSelected({ pan: 0 })}
            value={[s?.pan ?? 0]}
            onValueChange={([v]) => v !== undefined && store.updateSelected({ pan: v })}
          />
          <NumberField id="panNum" min={-100} max={100} disabled={off} value={s?.pan ?? 0} onCommit={(v) => v !== null && store.updateSelected({ pan: v })} />
        </div>
      </Field>

      {s && buffer && (
        <Field label="Trim — drag the handles on the waveform">
          <Waveform id={id} file={s.file} start={s.start} end={s.end} />
        </Field>
      )}
      {info && <p className="-mt-2 text-xs text-muted-foreground">{info}</p>}

      <div className="flex items-center gap-2">
        <Switch id="loop" disabled={off} checked={s?.loop ?? false} onCheckedChange={(loop) => store.updateSelected({ loop })} />
        <Label htmlFor="loop">Loop the trimmed region</Label>
      </div>

      <div className="flex items-center gap-2">
        <Switch id="fadeOut" disabled={off} checked={s?.fadeOut ?? false} onCheckedChange={(fadeOut) => store.updateSelected({ fadeOut })} />
        <Label htmlFor="fadeOut" className="flex-1">
          Fade out when stopped
        </Label>
        <NumberField
          id="fadeSecs"
          className="w-16"
          min={FADE_MIN}
          max={FADE_MAX}
          step={0.1}
          disabled={off || !s?.fadeOut}
          value={s?.fadeSeconds ?? 1}
          onCommit={(v) => v !== null && store.updateSelected({ fadeSeconds: v })}
        />
        <span className="text-sm text-muted-foreground">s</span>
      </div>

      <Separator />

      <div className="space-y-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Settings presets</h3>
        <div className="flex gap-2">
          <Select value={preset || undefined} onValueChange={setPreset} disabled={store.presets.length === 0}>
            <SelectTrigger id="presetSelect" size="sm" className="min-w-0 flex-1">
              <SelectValue placeholder="No presets yet" />
            </SelectTrigger>
            <SelectContent onCloseAutoFocus={noRefocus}>
              {store.presets.map((p) => (
                <SelectItem key={p.name} value={p.name}>
                  {p.name}
                  <span className="text-muted-foreground">
                    {' '}
                    · {MODE_BADGE[p.mode]} · {p.volume}% · pan {p.pan}
                    {p.loop ? ' · loop' : ''}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button id="presetApply" size="sm" variant="secondary" disabled={off || !preset} onClick={() => store.applyPreset(preset)}>
            Apply
          </Button>
        </div>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={off}
            onClick={async () => {
              const name = await store.savePreset();
              if (name) setPreset(name);
            }}
          >
            Save settings as preset…
          </Button>
          <Button size="sm" variant="ghost" className="text-destructive" disabled={!preset} onClick={() => void store.deletePreset(preset)}>
            Delete
          </Button>
        </div>
      </div>
    </aside>
  );
}
