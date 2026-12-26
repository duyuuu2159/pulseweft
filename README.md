> **Development has moved.** [Open the maintained project](https://github.com/duyuuu2159/duyu-offline/tree/main/apps/pulseweft). This repository preserves the original versions and history.

# Pulseweft

**Sketch a beat, keep the project and take the loop into your DAW.**

[中文](README.zh-CN.md) · [Example project](examples/night-train.json) · [Engine details](docs/architecture.md) · [MIT](LICENSE)

![Six track step sequencer showing the Night Train pattern](docs/studio.png)

Open **index.html** from an extracted checkout, or double-click the standalone
**pulseweft.html** if you have the release file. No server, sample pack,
account, network or build step. Press **Play** to hear *Night Train*.

**Language links.** Open `pulseweft.html?lang=zh-CN` or append `?lang=en` to the editor URL to choose the initial UI language. Without a recognised value the usual default applies. The language switch stays available.

## A one-minute session

1. Pick a preset from the pattern title. Click a pad to toggle it. Shift-click
   or hold to cycle soft, medium and accent. Bars inside the pad show velocity.
2. Select a voice to pan it or change its level. **M** mutes and **S** solos;
   mute always wins. Adjust tempo (50–200 BPM) and swing (50–75%).
3. Try **Variation**. A seeded pulse distribution keeps the kick downbeat
   and the snare backbeat, retaining your mix. **Clear** erases hits only.
   Undo or redo up to 100 edits during a session.
4. **Export → JSON** to keep the editable project. Use **Open** to restore it.
   **WAV** saves a rendered stereo loop. **MIDI** sends timing and velocity
   to a channel-10 drum kit; MIDI does not reproduce our synthesis or pan.

The mobile view switches between steps 1–8 and 9–16. Switch between English
and Chinese from the header. Local autosave is best effort: browsers can
block storage or associate it with a specific file location. Keep a JSON copy.

| Action | Key |
| --- | --- |
| Play or stop from the pattern area | Space |
| Move between focused pads | Arrows |
| Set off / soft / hit / accent | 0–3 |
| Variation | R |
| Undo / redo | Ctrl or Cmd + Z / Shift + Z |
| Export | Ctrl or Cmd + S |

## Render from Node

Node 20+ and no runtime packages. A destination must not already exist.
The input limit is 64 KiB, the length is 1–16 identical bars (default 1).

~~~sh
node src/render.js examples/night-train.json demo.wav 4
node src/render.js examples/night-train.json demo.mid 4
node tools/standalone.cjs pulseweft.html
npm test
~~~

From another CommonJS program:

~~~js
const W = require("./src/rhythm");
const beat = W.variation(W.preset(0), 42);
const bytes = W.wav(beat, 2);  // Uint8Array
console.log(W.events(beat).length, bytes.length);
~~~

The single-bar format is intentionally small. The [complete fixture](examples/night-train.json)
includes a `pulseweft/1` format tag, a name, tempo, swing and six ordered tracks:
kick, snare, clap, hat, shaker, tom. Each has 16 integer steps (0–3), volume
(0–100), pan (−100 to 100), mute and solo booleans. Unknown fields are dropped.
This is not a MIDI importer or a multi-pattern song arranger.

## Test the actual studio

The optional browser integration test needs `playwright-core` and an installed
Chromium-family browser. Point `BROWSER_EXE` at its executable. With the test
driver on the Node resolution path, run `node tests/browser.cjs`. Optionally set
`STUDIO_PATH` to an absolute standalone HTML path. The test measures Web Audio
output, compares downloads with the renderer and inspects eleven viewport
widths. It also runs with blocked local storage. The app itself has no external
dependencies. See [contributing](CONTRIBUTING.md).
