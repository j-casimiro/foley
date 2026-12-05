import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { SoundboardApi } from './shared/api';

const api: SoundboardApi = {
  readAudioFile: (path) => ipcRenderer.invoke('audio:read', path),
  pathForFile: (file) => webUtils.getPathForFile(file),
  pickAudioFile: () => ipcRenderer.invoke('audio:pick'),

  saveKeymapAs: (json) => ipcRenderer.invoke('keymap:saveAs', json),
  saveKeymap: (path, json) => ipcRenderer.invoke('keymap:save', path, json),
  openKeymap: () => ipcRenderer.invoke('keymap:open'),
  autosave: (json) => ipcRenderer.invoke('keymap:autosave', json),
  autoload: () => ipcRenderer.invoke('keymap:autoload'),

  loadSettingsPresets: () => ipcRenderer.invoke('presets:load'),
  saveSettingsPresets: (json) => ipcRenderer.invoke('presets:save', json),

  listBoards: () => ipcRenderer.invoke('boards:list'),
  saveBoard: (name, json) => ipcRenderer.invoke('boards:save', name, json),
  loadBoard: (name) => ipcRenderer.invoke('boards:load', name),
  deleteBoard: (name) => ipcRenderer.invoke('boards:delete', name),

  smokeResult: (result) => ipcRenderer.send('smoke:result', result),
};

contextBridge.exposeInMainWorld('soundboard', api);
