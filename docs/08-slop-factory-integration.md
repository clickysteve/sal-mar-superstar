# Slop Factory integration

How Sal-Mar Superstar became one of the Slop Factory's instruments: what was studied, what was adopted from EMMM, CLATTER and Slop Factory Core, what was deliberately left out, and how the change was checked to leave the sound alone.

The rule throughout: **the existing engine is the functional source of truth, EMMM is the visual reference, Core is the architectural reference.** The engine in `web/engine/` was not modified; the reconstruction's unusual behaviour (autonomous playing, steering instead of note playing, four orchestras on one time-shared panel) is kept as it was.

## 1. What was studied

| Project | Read | Used for |
|---|---|---|
| EMMM | `src/ui/` (style sheet, menu bar, dialogs, palette, keys table, tooltips, history), README | The visual language and interaction conventions |
| CLATTER Web | its responsive layout, interface scale tokens and breakpoints, palette dialog, tooltip type | How the EMMM look re-flows from phone to wide screen |
| Slop Factory Core (v0.5.0, commit `f567d81`) | every module's types and README | Palettes, WAV export and file naming, MIDI interfaces |
| slopfactory (the catalogue site) | the application list and conventions | Naming, dev server ports |
| FMC2 | not available: the repository could not be reached from this environment | (not studied) |

CLATTER is GPL-3.0 and Sal-Mar Superstar is not, so nothing was copied from it: the conventions (scale tokens, breakpoint classes, the 90 % to 200 % sizes) were reimplemented from their description. Core is MIT and is used as a dependency, unmodified.

## 2. The visual language (from EMMM)

* **1-bit desktop.** A black desktop, white windows with an ink frame, a bold title in a tab with a slanted edge, dithered greys and hatching instead of tints, inverted selections. Type: Tiny5 for controls, Silkscreen for titles, VT323 for numbers and the canvases, IBM Plex Sans for prose and tooltips (as CLATTER).
* **Every view is a set of windows.** Supervisor: *The whole machine*, *Supervisor*, *Orchestras*. Orchestra: the *time-shared panel*, *Duration clock*, *Macro generator*, *Orchestra*. Sequence: *Lanes*, *Lane* (the editor), *State graph*. Sound: one *signal chain* window per voice. The four levels and their drawings are the same as before; only the frame, type and colours changed.
* **Lamps are 1-bit.** A framed square, filled when lit, dithered for bits that belong to the macro layer; no glows.
* **Palettes** come from Core's palette system with the shared roles (desktop, paper, ink, dim, activity, selection) plus Sal-Mar Superstar's own: one **area** per orchestra (so orchestra B's windows, lamps and drawings take B's ink), one for the extensions, and one colour per authenticity label. Built-ins: **Classic** (the family's 1-bit default), Dark, **Colour** (warm paper, an ink per orchestra), **Lamps** (the first interface's amber, cyan, pink and green on a dark panel), and Core's shared presets. Palettes exported from EMMM, CLATTER and the other applications can be imported. All built-ins pass Core's contrast check (tested).
* **Nothing depends on colour.** In Classic every orchestra is black, so orchestras are also told apart by letter and by a mark shape (A square, B circle, C diamond, D triangle) in the drawings, and the four authenticity labels by fill: AUTH solid, APPROX outlined, RECON dashed, INV hatched.

## 3. Standard behaviour

| Area | Behaviour now | Where |
|---|---|---|
| Audio start and stop | The page loads silent with the machine off. **Power On** (toolbar, the introduction, or Space) creates the AudioContext and worklet; afterwards Space switches the sound off and on without resetting the machine (the context is suspended, the engine keeps its place). Failures are explained in a dialog: insecure page, no Web Audio or AudioWorklet, the engine failing to load, the browser refusing sound, the engine stopping. | `app/audio.js` |
| MIDI input | Requested at power on. MIDI ▸ Input chooses one port or all; the choice is remembered; ports come and go while playing. The menu bar shows MIDI OFF, MIDI IN n, MIDI: NO INPUT, MIDI BLOCKED or NO WEB MIDI. | `app/midi-input.js` |
| Keyboard | One table (`app/keys.js`) drives the dispatcher, menu key labels and the Keyboard Shortcuts window. Plain keys belong to the machine: the two letter rows still **steer** it (macro information: transposition and phrase restarts), arrows move between orchestras and levels, `[` `]` octave, Esc panic, Space sound. Application commands use ⌘ (Ctrl) for documents and editing and ⌥ (Alt) for windows, matched by physical key. | `app/keys.js` |
| Patches | Toolbar menu grouped into pieces, documented demonstrations and demonstrations with invented parts, and File ▸ Patches. Loading one is undoable. | `app.js` |
| Save and load | File ▸ Open / Save (⌘O / ⌘S) of `.salmar.json` files, named with Core's file naming; a wrong file gets a message, not a failure. File ▸ Store in Browser, Stored Patches, Forget Stored Patch (the stored patches of the first version are kept). | `app/files.js`, `app/prefs.js` |
| Undo and redo | ⌘Z / ⇧⌘Z (or ⌘Y), Edit menu with the step's name, toolbar buttons. **Only your edits are recorded**: the machine's own changes (macro steering, shift registers, the supervisor) and performance gestures (keys, MIDI notes, panic) are not, so Undo never pulls the autonomous music somewhere else. A drag on one control is one step. | `host.js`, `app/history.js` |
| Tooltips | Every control explains itself in a framed box after a short hover; canvases have tips per hit area. Options ▸ Show Tips. | `ui/tooltip.js` |
| Settings | Interface size (75 % to 200 %), palette, tips, introduction at start, MIDI port, octave, last level and orchestra: preferences kept in this browser, never in a patch. | `app/prefs.js`, `app/scale.js` |
| Full screen | ⌥Enter, View ▸ Full Screen, or the button at the right of the menu bar. | `app.js` |
| Responsive layout | A grid that collapses side panels under the drawings below 1100 logical pixels and re-flows the toolbar at phone width; the interface size changes the breakpoints as a narrower window would. No horizontal scrolling at 390 px (tested). | `style.css`, `app/scale.js` |
| Error handling | Engine command errors, drawing errors and uncaught errors appear in the status line; audio failures and refused files in dialogs. | `app.js` |
| WAV export | File ▸ Export WAV (⌘E): 10 s to 5 min, from the machine as it is now or from the start of the demo patch, rendered in a Worker while the machine keeps playing, encoded by Core. | `render-worker.js` |

## 4. Introduction and first-run guide

On the first visit the **Introduction** opens over the stopped machine: what the Sal-Mar Construction was, why it is unusual, why it plays by itself, how you steer it, the four levels as four cards, and the authenticity labels; its default button is **Power On**. It does not open again unless asked (Help ▸ Introduction, ⌥I, or *Show at start*). With the machine off the stage shows one window, *The machine is off*, with Power On and Introduction.

## 5. Architecture: adapters, not a rewrite

```
 interface (app.js, ui/*)  ──commands──▶  AudioWorklet (worklet.js) ─┐
        ▲                                                           ├─ EngineHost (host.js) ─▶ engine/ (unchanged)
        └──── snapshots, undo records ─── render Worker ────────────┘          ▲
                                          Node tests ──────────────────────────┘
```

* **`host.js` (EngineHost)** is the one adapter between the shell and the engine. It routes every command (set, field, steer, memories, lanes, presets, patches, extensions, morph, notes, panic) to the engine and, for edits, computes the command that undoes it from the engine's state before the change. The AudioWorklet, the WAV render Worker and the Node tests all drive the engine through it, so every interface command is tested without a browser.
* **The engine** is plain ES modules, shared verbatim by the worklet, the Worker and the tests, exactly as before.
* **Build:** Vite, as the other applications (`npm run dev`, `npm run build`). The worklet and the render Worker are bundled as single modules.

### What comes from Slop Factory Core

| Core module | Used for | Why |
|---|---|---|
| `palette` | Roles, built-ins, the palette library and preferences, the style sheet (including the 1-bit fills per area), the palette editor, palette files, contrast checks | The family's palettes, exchangeable with the other applications |
| `export` | `encodeWav16`, `levelStats`, `wavInfo` (tests), `fileName`, `slug` | The same WAV files and file names as the other applications |
| `midi` | The `MidiPortInfo` and `MidiInputPort` shapes | Core defines the MIDI interfaces but does not implement input; `app/midi-input.js` implements the input half in that shape so it can move into Core later |

### What was not adopted, and why

| Core module | Reason |
|---|---|
| `engines`, `dsp` | Core's synthesis engines and DSP would colour the historical output; the Sal-Mar engine models specific circuits (the diode-resistor DAC, the current-splitter mixer, the pitch-tracking smoother) and must stay bit-exact |
| `audio` (the chain worklet, output effects) | Built around Core's own engines and an effects chain; Sal-Mar Superstar has one worklet that runs its own machine. `app/audio.js` follows the same start order and error reporting |
| `render`, `events` | A timeline and an event scheduler for sequenced music; the Sal-Mar has no timeline, it composes in real time from its registers |
| `sampler`, `kits` | Sample playback; the Sal-Mar has none |
| `storage` | A project store for multi-document applications; a patch is one small JSON document here |

### Gaps found in Core (not changed)

* **No shared application shell.** Menu bar, dialogs, tooltips, keys table and interface scale are reimplemented in each application (EMMM, CLATTER and now here). A shared `ui` module would be the largest saving for the next instrument.
* **No MIDI input implementation.** Core has the interfaces only. `app/midi-input.js` is a candidate (port listing, selection, hot-plug, status, no dependencies).

No change to Core was needed, so none was made: the dependency is pinned to a commit and used read-only, and nothing here can affect CLATTER or the other applications.

## 6. How the integration was checked

* **Audio, before and after.** Reference fingerprints (SHA-256 of 4 s of float output and RMS, every demo patch, 48 kHz) were recorded from the engine *before* any integration work (`test/golden/audio.json`, `tools/golden.mjs`). `test/golden.test.mjs` renders every patch the original way and `test/host.test.mjs` renders it through EngineHost (the path the worklet and WAV export now take): both are bit-identical to the reference. In the browser, `npm run test:browser` exports a WAV of a demo patch through the bundled Worker and compares it with the original engine path run from the unbundled sources in the same Chromium: bit-identical. (Chromium and Node differ in a handful of samples by one 16-bit step, because their maths libraries differ; that was already so before.)
* **The engine is untouched:** `git diff 8d8dda1 -- web/engine` is empty.
* **Behaviour:** see `06-validation.md` for the Node tests of every module and the 53 browser checks (first run, four views, every patch, undo, keyboard steering, a fake MIDI device, save and open, extensions, export, palettes, interface size, sound off and on, full screen, phone width).

## 7. Keeping it separate

Sal-Mar Superstar is its own repository and package (`sal-mar-superstar`). It depends on Core as the other applications do and on nothing of EMMM, FMC2, CLATTER or ACXEL 12.
