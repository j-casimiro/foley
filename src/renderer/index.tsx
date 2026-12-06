import { createRoot } from 'react-dom/client';
import { App } from './components/app';
import { runAudioSelfTest } from './selftest';
import { Store } from './store';
import { StoreProvider } from './store-context';
import { runUiSelfTest } from './uitest';

const store = new Store();

createRoot(document.getElementById('root')!).render(
  <StoreProvider store={store}>
    <App />
  </StoreProvider>,
);

void store.init().then(async () => {
  if (!new URLSearchParams(location.search).has('smoke')) return;
  try {
    const audio = await runAudioSelfTest();
    const ui = await runUiSelfTest(store);
    window.soundboard.smokeResult({ ok: audio.ok && ui.ok, details: [...audio.details, ...ui.details] });
  } catch (e) {
    window.soundboard.smokeResult({ ok: false, details: [`FAIL self-test crashed: ${e instanceof Error ? e.stack : String(e)}`] });
  }
});
