import { useState, type CSSProperties, type DragEvent } from 'react';
import { FolderOpen, Layers, OctagonX, PanelRightClose, PanelRightOpen, Pencil, Play, Square, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuLabel, ContextMenuSeparator, ContextMenuTrigger } from '@/components/ui/context-menu';
import { KEY_COLORS } from '../../core/colors';
import { cn } from '@/lib/utils';
import { GRID_COLS, GRID_ROWS, KEYBOARD, UNIT, type KeyDef } from '../../core/keyboard-layout';
import { slotId, type KeyMode } from '../../core/types';
import { useStore } from '../store-context';
import { SoundEditor } from './sound-editor';

export const MODE_BADGE: Record<KeyMode, string> = { oneshot: '1×', hold: 'HOLD', toggle: 'TGL', sustain: 'SUS' };

/** Group colours (index = group number; 0 = none). */
export const GROUP_COLORS = ['', 'bg-sky-500', 'bg-amber-500', 'bg-fuchsia-500', 'bg-emerald-500', 'bg-rose-500', 'bg-violet-500', 'bg-lime-500', 'bg-orange-500'];

/** Drag payload: the code of the key whose sound is being moved. */
const TILE_MIME = 'application/x-keyboard-board-tile';

const isTileDrag = (e: DragEvent) => e.dataTransfer.types.includes(TILE_MIME);
const isFileDrag = (e: DragEvent) => e.dataTransfer.types.includes('Files');

/**
 * Grid rows (in key heights): F-row, a gap like on a real keyboard, then 5 key rows.
 * The keyboard keeps these proportions so keys stay keycap-shaped at any window size.
 */
const F_ROW = 0.8;
const F_GAP = 0.35;
const KEYBOARD_UNITS_WIDE = GRID_COLS / UNIT;
const KEYBOARD_UNITS_TALL = F_ROW + F_GAP + (GRID_ROWS - 1);
/** Keyboard aspect with square keys (the most squashed we allow). */
const ASPECT = KEYBOARD_UNITS_WIDE / KEYBOARD_UNITS_TALL;
/** Keys may grow up to this much taller than wide to use spare height. */
const MAX_KEY_HEIGHT = 1.5;
const ASPECT_TALL = ASPECT / MAX_KEY_HEIGHT;

const place = (k: KeyDef): CSSProperties => ({
  gridColumn: `${k.col + 1} / span ${k.span}`,
  // Row 0 is the F-row; later rows skip the gap track.
  gridRow: `${k.row === 0 ? 1 : k.row + 2} / span ${k.rowSpan}`,
});

const BASE = 'key @container relative m-[2px] flex min-h-0 min-w-0 select-none flex-col overflow-hidden rounded-md border p-1 text-left';

/** Keys that do something other than play a sound (fixed in place). */
function SpecialKey({ k }: { k: KeyDef }) {
  const store = useStore();
  const shiftOn = store.shownShift();
  const common = { 'data-code': k.code, 'data-kind': k.kind, style: place(k) };

  if (k.kind === 'panic') {
    return (
      <div {...common} title="Stop all sounds (Esc)" onPointerDown={(e) => e.button === 0 && store.panic()} className={cn(BASE, 'cursor-pointer justify-between border-destructive/60 bg-destructive/20 text-destructive active:scale-[0.98]')}>
        <span className="line-clamp-2 text-[10px] font-bold leading-tight @[56px]:text-[11px]">{k.label}</span>
        <OctagonX className="size-3.5 self-end" />
      </div>
    );
  }
  if (k.kind === 'layer') {
    return (
      <div
        {...common}
        title="Show/edit the Shift layer (or hold Shift)"
        onPointerDown={(e) => e.button === 0 && store.setEditShift(!store.editShift)}
        className={cn(BASE, 'cursor-pointer justify-between active:scale-[0.98]', shiftOn ? 'border-primary bg-primary/20' : 'bg-card/60 text-muted-foreground')}
      >
        <span className="line-clamp-2 text-[10px] font-bold leading-tight @[56px]:text-[11px]">{k.label}</span>
        <span className="hidden truncate text-[9px] leading-none @[56px]:block">{shiftOn ? 'Shift layer ON' : 'layer'}</span>
      </div>
    );
  }
  if (k.kind === 'delete') {
    return (
      <div {...common} title="Removes the sound from the selected key" className={cn(BASE, 'justify-between bg-card/40 text-muted-foreground')}>
        <span className="line-clamp-2 text-[10px] font-bold leading-tight [overflow-wrap:anywhere] @[56px]:text-[11px]">{k.label}</span>
        <span className="hidden truncate text-[9px] leading-tight @[56px]:block">clears key</span>
      </div>
    );
  }
  return (
    <div {...common} title="Reserved (modifier key)" className={cn(BASE, 'border-dashed bg-transparent text-muted-foreground/50')}>
      <span className="line-clamp-2 text-[10px] leading-tight [overflow-wrap:anywhere]">{k.label}</span>
    </div>
  );
}

function KeyMenu({ code, id }: { code: string; id: string }) {
  const store = useStore();
  const s = store.session.slot(id);
  const playing = store.engine.isPlaying(id);
  return (
    <ContextMenuContent className="w-52" onCloseAutoFocus={(e) => e.preventDefault()}>
      <ContextMenuLabel className="truncate">
        {store.label(code)}
        {s ? ` · ${s.name}` : ' · empty'}
      </ContextMenuLabel>
      {s ? (
        <>
          <div className="grid grid-cols-6 gap-1 px-2 py-1.5">
            {KEY_COLORS.map((c) => (
              <ContextMenuItem
                key={c}
                data-swatch={c}
                title={c}
                aria-label={`Colour ${c}`}
                onSelect={() => store.setKeyColor(code, c)}
                className={cn('size-6 rounded-full p-0 focus:ring-2 focus:ring-ring', s.color === c && 'ring-2 ring-foreground')}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
          <ContextMenuSeparator />
          <ContextMenuItem onSelect={() => store.playKey(code)}>
            {playing ? <Square /> : <Play />} {playing ? 'Stop' : 'Play'}
          </ContextMenuItem>
          <ContextMenuItem onSelect={() => void store.renameKey(code)}>
            <Pencil /> Rename…
          </ContextMenuItem>
          <ContextMenuItem onSelect={() => void store.chooseFileFor(code)}>
            <FolderOpen /> Replace sound…
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem variant="destructive" onSelect={() => store.clearKey(code)}>
            <Trash2 /> Clear
          </ContextMenuItem>
        </>
      ) : (
        <ContextMenuItem onSelect={() => void store.chooseFileFor(code)}>
          <FolderOpen /> Choose sound…
        </ContextMenuItem>
      )}
    </ContextMenuContent>
  );
}

function SoundKey({ k }: { k: KeyDef }) {
  const store = useStore();
  const [dropping, setDropping] = useState(false);
  const code = k.code;

  const shift = store.shownShift();
  const id = slotId(code, shift);
  const otherId = slotId(code, !shift);
  const s = store.session.slot(id);
  const playing = store.engine.isPlaying(id);
  const otherPlaying = store.engine.isPlaying(otherId);
  const hasOther = !!store.session.slot(otherId);
  const missing = !!s && store.missing.has(s.file);
  const loading = !!s && store.loading.has(s.file);
  const selected = store.selected === code;
  // Assigned keys are tinted with their colour (playing/drop states take over while active).
  const tint: CSSProperties | undefined =
    s && !playing && !dropping && !missing
      ? { backgroundColor: `color-mix(in oklab, ${s.color} 24%, var(--card))`, borderColor: `color-mix(in oklab, ${s.color} 60%, var(--border))` }
      : undefined;

  return (
    <ContextMenu onOpenChange={(open) => open && store.select(code)}>
      <ContextMenuTrigger asChild>
        <div
          data-code={code}
          data-kind="sound"
          data-color={s?.color}
          style={{ ...place(k), ...tint }}
          title={`${s ? `${s.name}\n${s.file}\nDouble-click to play · drag onto another key to move the sound` : 'Drop an audio file here'}\nRight-click for colour, rename and more`}
          draggable={!!s}
          onPointerDown={(e) => {
            if (e.button === 0) store.padDown(code);
          }}
          onDoubleClick={() => store.playKey(code)}
          onDragStart={(e) => {
            e.dataTransfer.setData(TILE_MIME, code);
            e.dataTransfer.effectAllowed = 'move';
          }}
          onDragOver={(e) => {
            if (!isTileDrag(e) && !isFileDrag(e)) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = isTileDrag(e) ? 'move' : 'copy';
            setDropping(true);
          }}
          onDragLeave={() => setDropping(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDropping(false);
            const from = e.dataTransfer.getData(TILE_MIME);
            if (from) {
              store.moveSound(from, code);
              return;
            }
            const file = e.dataTransfer.files[0];
            if (file) void store.assignDropped(code, file);
          }}
          className={cn(
            BASE,
            'cursor-pointer bg-card transition-[background-color,border-color,transform] duration-75 active:scale-[0.98]',
            s && 'assigned bg-secondary',
            playing && 'playing border-play bg-play/25',
            missing && 'missing border-destructive',
            loading && 'loading',
            selected && 'selected ring-2 ring-ring ring-offset-1 ring-offset-background',
            dropping && 'border-primary bg-primary/15',
          )}
        >
          <div className="flex items-start justify-between gap-1">
            <span className="line-clamp-2 shrink-0 text-[10px] font-bold leading-tight [overflow-wrap:anywhere] @[64px]:text-sm @[64px]:leading-none">{store.label(code)}</span>
            {s && (
              <span className="flex min-w-0 items-center gap-1 overflow-hidden">
                <span className="hidden whitespace-nowrap rounded bg-background/60 px-1 py-px text-[9px] font-semibold leading-tight text-muted-foreground @[72px]:inline">
                  {MODE_BADGE[s.mode]}
                  {s.loop ? ' ⟲' : ''}
                </span>
                {s.group > 0 && (
                  <span
                    data-group={s.group}
                    title={`Group ${s.group}`}
                    className={cn('group-dot size-2 shrink-0 rounded-full ring-1 ring-background/60', GROUP_COLORS[s.group])}
                  />
                )}
              </span>
            )}
          </div>
          <div
            className={cn(
              'name mt-1 line-clamp-2 min-h-0 text-[10px] font-medium leading-snug [overflow-wrap:anywhere] @[64px]:line-clamp-3 @[64px]:text-xs',
              missing ? 'text-destructive' : loading ? 'text-warn' : s ? 'text-foreground' : 'text-muted-foreground',
            )}
          >
            {s ? s.name : ''}
          </div>
          {s && (s.volume !== 100 || s.pan !== 0) && (
            <div className="mt-auto hidden truncate pr-2 pt-0.5 text-[9px] tabular-nums text-muted-foreground @[56px]:block">
              {s.volume !== 100 && <span>{s.volume}%</span>}
              {s.volume !== 100 && s.pan !== 0 && <span> · </span>}
              {s.pan !== 0 && <span>{s.pan < 0 ? `L${-s.pan}` : `R${s.pan}`}</span>}
            </div>
          )}
          {hasOther && (
            <span
              title={shift ? 'Has a normal-layer sound' : 'Has a Shift-layer sound'}
              className={cn('absolute bottom-1 right-1 size-1.5 rounded-full', otherPlaying ? 'bg-play' : 'bg-muted-foreground')}
            />
          )}
        </div>
      </ContextMenuTrigger>
      <KeyMenu code={code} id={id} />
    </ContextMenu>
  );
}

export function Keyboard() {
  const store = useStore();
  const shift = store.shownShift();
  return (
    <section className="flex h-full min-h-0 min-w-0 flex-col gap-3 p-4">
      <div className="flex items-center gap-2">
        <Layers className="size-4 text-muted-foreground" />
        <div className="inline-flex rounded-md border p-0.5">
          <Button size="xs" variant={shift ? 'ghost' : 'secondary'} onClick={() => store.setEditShift(false)}>
            Normal
          </Button>
          <Button size="xs" variant={shift ? 'secondary' : 'ghost'} onClick={() => store.setEditShift(true)}>
            Shift
          </Button>
        </div>
        <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
          Click to edit · double-click or press to play · Alt+key stops · drag to move a sound · right-click for colour/rename · Del clears · Ctrl/Cmd+Z undo
        </span>
        <Button id="togglePanel" size="sm" variant="ghost" onClick={() => store.togglePanel()} title={store.panelOpen ? 'Hide the side panel' : 'Show the side panel'}>
          {store.panelOpen ? <PanelRightClose /> : <PanelRightOpen />}
          {store.panelOpen ? 'Hide panel' : 'Show panel'}
        </Button>
      </div>

      {/* Full keyboard: fills the width, keys grow up to 1.5x tall to use the height, centered. */}
      <div id="keyArea" className="flex min-h-0 flex-1 items-center justify-center" style={{ containerType: 'size' }}>
        <div
          id="keyGrid"
          className="grid"
          style={{
            // Fill the width unless that would make keys shorter than square;
            // grow taller to use spare height, up to MAX_KEY_HEIGHT.
            width: `min(100cqw, calc(100cqh * ${ASPECT}))`,
            height: `min(100cqh, calc(100cqw / ${ASPECT_TALL}))`,
            gridTemplateColumns: `repeat(${GRID_COLS}, minmax(0, 1fr))`,
            gridTemplateRows: `${F_ROW}fr ${F_GAP}fr repeat(${GRID_ROWS - 1}, minmax(0, 1fr))`,
          }}
        >
          {KEYBOARD.map((k) =>
            k.kind === 'sound' ? <SoundKey key={k.code} k={k} /> : <SpecialKey key={k.code} k={k} />,
          )}
        </div>
      </div>

      {store.panelOpen && <SoundEditor />}
    </section>
  );
}
