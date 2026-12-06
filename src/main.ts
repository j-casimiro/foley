import { app, BrowserWindow, dialog, ipcMain, Menu } from 'electron';
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { boardFileName } from './core/presets';
import { AUDIO_EXTENSIONS, isAudioPath, type SmokeResult } from './shared/api';

const SMOKE = process.argv.includes('--smoke-test');

// Sounds must play on the very first key press, with no click-to-unlock.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
// Self-tests play harsh test tones: keep them off the speakers (audio still renders, so meters work).
if (SMOKE) app.commandLine.appendSwitch('mute-audio');
// Smoke runs use a throwaway profile (must be set before 'ready').
if (SMOKE) app.setPath('userData', path.join(app.getPath('temp'), `keyboard-board-smoke-${process.pid}`));

const dataDir = () => app.getPath('userData');
const boardsDir = () => path.join(dataDir(), 'boards');
const autosavePath = () => path.join(dataDir(), 'autosave.json');
const presetsPath = () => path.join(dataDir(), 'settings-presets.json');

/** Write to a temp file then rename, so a crash mid-write never corrupts the file. */
async function writeAtomic(file: string, text: string): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  await writeFile(tmp, text, 'utf8');
  await rename(tmp, file);
}

async function readIfExists(file: string): Promise<string | null> {
  try {
    return await readFile(file, 'utf8');
  } catch {
    return null;
  }
}

const KEYMAP_FILTERS = [{ name: 'Soundboard keymap', extensions: ['json'] }];

function registerIpc(win: BrowserWindow): void {
  ipcMain.handle('audio:read', async (_e, file: unknown) => {
    if (typeof file !== 'string' || !isAudioPath(file)) throw new Error('Not an audio file');
    return readFile(file);
  });

  ipcMain.handle('audio:pick', async () => {
    const r = await dialog.showOpenDialog(win, {
      properties: ['openFile'],
      filters: [{ name: 'Audio', extensions: AUDIO_EXTENSIONS }],
    });
    return r.canceled ? null : (r.filePaths[0] ?? null);
  });

  ipcMain.handle('keymap:saveAs', async (_e, json: string) => {
    const r = await dialog.showSaveDialog(win, { defaultPath: 'soundboard.json', filters: KEYMAP_FILTERS });
    if (r.canceled || !r.filePath) return null;
    await writeAtomic(r.filePath, json);
    return r.filePath;
  });

  ipcMain.handle('keymap:save', async (_e, file: string, json: string) => writeAtomic(file, json));

  ipcMain.handle('keymap:open', async () => {
    const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: KEYMAP_FILTERS });
    const file = r.filePaths[0];
    if (r.canceled || !file) return null;
    return { path: file, text: await readFile(file, 'utf8') };
  });

  ipcMain.handle('keymap:autosave', async (_e, json: string) => writeAtomic(autosavePath(), json));
  ipcMain.handle('keymap:autoload', async () => readIfExists(autosavePath()));

  ipcMain.handle('presets:load', async () => readIfExists(presetsPath()));
  ipcMain.handle('presets:save', async (_e, json: string) => writeAtomic(presetsPath(), json));

  ipcMain.handle('boards:list', async () => {
    try {
      const files = await readdir(boardsDir());
      return files
        .filter((f) => f.endsWith('.json'))
        .map((f) => f.slice(0, -5))
        .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
    } catch {
      return [];
    }
  });
  ipcMain.handle('boards:save', async (_e, name: string, json: string) =>
    writeAtomic(path.join(boardsDir(), boardFileName(name)), json),
  );
  ipcMain.handle('boards:load', async (_e, name: string) =>
    readFile(path.join(boardsDir(), boardFileName(name)), 'utf8'),
  );
  ipcMain.handle('boards:delete', async (_e, name: string) =>
    rm(path.join(boardsDir(), boardFileName(name)), { force: true }),
  );
}

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1120,
    minHeight: 600,
    backgroundColor: '#111317',
    show: !SMOKE,
    title: 'PaNorth Keys',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // Keep audio timing tight when the window is in the background (Phase 2 global hotkeys).
      backgroundThrottling: false,
    },
  });

  // A dropped file or stray link must never replace the board.
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  registerIpc(win);
  void win.loadFile(path.join(__dirname, 'index.html'), SMOKE ? { query: { smoke: '1' } } : undefined);
  return win;
}

function runSmoke(win: BrowserWindow): void {
  const errors: string[] = [];
  win.webContents.on('console-message', (e) => {
    if (e.level === 'error') errors.push(`renderer console error: ${e.message}`);
  });
  win.webContents.on('render-process-gone', (_e, d) => {
    console.error(`SMOKE FAIL: renderer gone (${d.reason})`);
    app.exit(1);
  });
  const timer = setTimeout(() => {
    console.error('SMOKE FAIL: renderer did not report within 30s');
    app.exit(1);
  }, 30_000);

  ipcMain.once('smoke:result', async (_e, r: SmokeResult) => {
    clearTimeout(timer);
    const shot = process.env.SMOKE_SCREENSHOT;
    if (shot) await writeFile(shot, (await win.webContents.capturePage()).toPNG());
    const ok = r.ok && errors.length === 0;
    for (const line of [...r.details, ...errors]) console.log(`  ${line}`);
    console.log(ok ? 'SMOKE PASS' : 'SMOKE FAIL');
    app.exit(ok ? 0 : 1);
  });
}

void app.whenReady().then(() => {
  // No menu: avoids Ctrl+R reload / Alt menu surprises mid-event.
  Menu.setApplicationMenu(null);
  const win = createWindow();
  if (SMOKE) runSmoke(win);
});

app.on('window-all-closed', () => app.quit());
