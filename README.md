# Foley

A keyboard soundboard for live events. Put a sound effect on any key of a full-size keyboard, then press the key to play it: fast, reliable, and built for a DJ or spinner running SFX during a show.

Created by **Jehu Casimiro**.

## Features

- **Full keyboard** with function keys, navigation keys, arrows and numpad: over 90 keys for sounds, plus a **Shift layer** that doubles that.
- **Key modes**
  - **One-shot**: press to play; pressing again restarts it.
  - **Hold**: plays while the key is held down.
  - **Toggle**: first press starts, second press stops.
  - **Sustain**: every press layers another copy on top.
- **Groups**: keys in the same group stop each other, so only one plays at a time. There are 8 groups, shown as a coloured dot on the key.
- **Autokill**: playing a key can stop every key in a chosen group.
- **Per-key settings**: volume (0–300%), pan, loop, and fade out when stopped (with an adjustable length).
- **Waveform trimming**: drag the handles on the waveform to set where a sound starts and ends.
- **Key colours**: each sound gets a random colour. Right-click a key to change its colour, rename it, replace the sound or clear it.
- **Drag and drop**:
  - Drop audio files onto keys.
  - Drag a key onto another key to move its sound there. If that key already has a sound, the two swap.
- **Master volume** up to 500%, with a limiter so the output never clips. The LIMIT light shows when it's working.
- **Board presets** to save and load whole boards by name.
- **Settings presets** to save a key's settings and apply them to other keys.
- **Autosave**: the last session comes back when you reopen the app.
- **Undo** (Ctrl/Cmd+Z) for clearing, assigning and moving sounds.

## Controls

| Action | How |
| --- | --- |
| Play a key | Press it on the keyboard, or double-click it |
| Stop a key | **Alt + key** (Option + key on Mac) |
| Stop everything | **Esc**, or the STOP ALL button |
| Edit a key | Click it. Its settings open in the side panel |
| Key menu (colour, rename, clear) | Right-click the key |
| Clear the selected key | **Del** |
| Undo | **Ctrl+Z** / **Cmd+Z** |
| Save | **Ctrl+S** / **Cmd+S** |
| Shift layer | Hold Shift, or use the Normal / Shift switch |
| Volume or pan back to default | Double-click the slider |
| Reset the trim | Double-click the waveform |

Supported audio formats: WAV, MP3, OGG, FLAC, M4A/AAC, Opus, WebM.

## Running from source

You need [Node.js](https://nodejs.org/) 20 or newer.

```bash
npm install
npm start
```

### Tests

```bash
npm test          # unit tests
npm run smoke     # builds the app and drives the real window: audio and UI checks
npm run typecheck
```

### Windows build

```bash
npm run dist:win
```

This creates `release/Foley-<version>-windows-x64.zip`. To use it on Windows:

1. Unzip it.
2. Open the folder and run `Foley.exe`.

The build isn't code-signed, so Windows SmartScreen may warn the first time. Click **More info**, then **Run anyway**.

## Built with

Electron, React, TypeScript, Tailwind CSS, shadcn/ui and the Web Audio API.

## License

Copyright © 2026 Jehu Casimiro

This program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version.

This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the [LICENSE](LICENSE) file for details.
