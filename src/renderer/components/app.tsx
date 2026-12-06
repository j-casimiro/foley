import { cn } from '@/lib/utils';
import { useStore } from '../store-context';
import { Header } from './header';
import { KeyPanel } from './key-panel';
import { Keyboard } from './keyboard';
import { Prompts } from './prompts';

function StatusBar() {
  const { status } = useStore();
  return (
    <footer className="flex items-center gap-4 border-t bg-card/50 px-4 py-1.5 text-xs">
      <span
        id="status"
        className={cn('min-w-0 flex-1 truncate', status.kind === 'error' ? 'text-destructive' : status.kind === 'ok' ? 'text-play' : 'text-muted-foreground')}
      >
        {status.msg}
      </span>
      <span className="shrink-0 text-muted-foreground/70">PaNorth Keys · by Jehu Casimiro · GPLv3</span>
    </footer>
  );
}

export function App() {
  const store = useStore();
  return (
    <div className="grid h-full grid-rows-[auto_1fr_auto]">
      <Header />
      <main className={cn('grid min-h-0', store.panelOpen ? 'grid-cols-[1fr_320px]' : 'grid-cols-1')}>
        <Keyboard />
        {store.panelOpen && <KeyPanel />}
      </main>
      <StatusBar />
      <Prompts />
    </div>
  );
}
