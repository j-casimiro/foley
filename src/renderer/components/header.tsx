import { useEffect, useRef, useState } from 'react';
import { Download, FolderOpen, OctagonX, Save, Trash2, Upload, Volume2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Slider } from '@/components/ui/slider';
import { useStore } from '../store-context';
import { NumberField } from './number-field';

const noRefocus = (e: Event) => e.preventDefault();

/** Output peak meter + LIMIT light, driven by requestAnimationFrame (no React renders). */
function Meter() {
  const store = useStore();
  const fill = useRef<HTMLDivElement>(null);
  const light = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const analyser = store.engine.analyser;
    const buf = new Float32Array(analyser.fftSize);
    let limitUntil = 0;
    let raf = 0;
    const tick = (now: number) => {
      analyser.getFloatTimeDomainData(buf);
      let peak = 0;
      for (const x of buf) peak = Math.max(peak, Math.abs(x));
      if (fill.current) {
        fill.current.style.width = `${Math.min(100, peak * 100)}%`;
        fill.current.classList.toggle('bg-warn', peak > 0.89);
        fill.current.classList.toggle('bg-play', peak <= 0.89);
      }
      if (store.engine.isLimiting()) limitUntil = now + 400;
      light.current?.classList.toggle('on', now < limitUntil);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [store]);

  return (
    <div className="flex items-center gap-2">
      <div className="h-2.5 w-40 overflow-hidden rounded-full border bg-background">
        <div ref={fill} className="h-full w-0 bg-play" />
      </div>
      <span
        id="limitLight"
        ref={light}
        title="The limiter is reducing the level (volume above 100% is being held back)"
        className="rounded px-1.5 py-0.5 text-[10px] font-bold text-muted-foreground bg-muted [&.on]:bg-destructive [&.on]:text-white"
      >
        LIMIT
      </span>
    </div>
  );
}

export function Header() {
  const store = useStore();
  const src = store.session.source;
  const [board, setBoard] = useState('');

  const current = src?.kind === 'board' ? src.name : '';

  // The picker shows the saved board you're on, or nothing for an unsaved/file board.
  // It changes only when the current board changes (load, save, delete)...
  useEffect(() => {
    setBoard(current);
  }, [current]);

  // ...or when you pick one to load; a pick that gets deleted is dropped.
  useEffect(() => {
    if (board && !store.boards.includes(board)) setBoard(store.boards.includes(current) ? current : '');
  }, [store.boards, board, current]);

  const master = store.session.keymap.masterVolume;

  return (
    <header className="border-b bg-card/50">
      <div className="flex flex-wrap items-center gap-2 px-4 py-2.5">
        <strong className="text-[15px]">PaNorth Keys</strong>
        <span className="text-sm text-muted-foreground">{store.session.displayName()}</span>
        {store.session.dirty && <Badge variant="secondary">unsaved</Badge>}
        <span className="flex-1" />

        <Select value={board} onValueChange={setBoard} disabled={store.boards.length === 0}>
          <SelectTrigger id="boardSelect" size="sm" className="w-48">
            <SelectValue placeholder={store.boards.length ? 'Saved boards…' : 'No saved boards'} />
          </SelectTrigger>
          <SelectContent onCloseAutoFocus={noRefocus}>
            {store.boards.map((b) => (
              <SelectItem key={b} value={b}>
                {b}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button id="boardLoad" size="sm" variant="secondary" disabled={!board} onClick={() => void store.loadBoard(board)}>
          <Upload /> Load
        </Button>
        <Button size="sm" variant="outline" onClick={() => void store.saveBoardAs()}>
          Save board as…
        </Button>
        <Button size="icon-sm" variant="ghost" className="text-destructive" title="Delete this board preset" disabled={!board} onClick={() => void store.deleteBoard(board)}>
          <Trash2 />
        </Button>

        <Separator orientation="vertical" className="mx-1 h-6!" />

        <Button size="sm" onClick={() => void store.save()} title="Ctrl+S">
          <Save /> Save
        </Button>
        <Button size="sm" variant="outline" onClick={() => void store.openFile()}>
          <FolderOpen /> Open file…
        </Button>
        <Button size="sm" variant="outline" onClick={() => void store.exportFile()}>
          <Download /> Export file…
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-4 px-4 pb-3">
        <div className="flex items-center gap-3">
          <Volume2 className="size-4 text-muted-foreground" />
          <span className="text-sm">Master</span>
          <Slider className="w-56" min={0} max={500} step={1} value={[master]} onValueChange={([v]) => v !== undefined && store.setMasterVolume(v)} />
          <NumberField id="masterNum" min={0} max={500} value={master} onCommit={(v) => v !== null && store.setMasterVolume(v)} />
          <span className="text-sm text-muted-foreground">%</span>
        </div>
        <Meter />
        <span className="flex-1" />
        <Button variant="destructive" size="lg" className="font-bold tracking-wide" onClick={() => store.panic()}>
          <OctagonX /> STOP ALL
          <kbd className="ml-1 rounded bg-black/25 px-1.5 py-0.5 text-[10px] font-medium">Esc</kbd>
        </Button>
      </div>
    </header>
  );
}
