# Sal-Mar Superstar

**Sal-Mar Superstar** is a playable browser reconstruction of the **Sal-Mar Construction** (Salvatore Martirano with Sergio Franco, Richard Borovec and James Divilbiss, University of Illinois, 1969 to 1972): four "orchestras" of digitally programmed analogue voices, driven by shift-register sequences that rewrite other sequences, sounding through 24 loudspeakers. Martirano did not play it note by note. He steered a machine that was already playing, from a panel of 291 lit touch switches that both he and the machine's own logic could set.

The application is called Sal-Mar Superstar (a nod to Har Mar Superstar); the instrument it reconstructs is the Sal-Mar Construction, and the documentation uses that name whenever it means the original machine.

The Sal-Mar Construction has no prior emulation that I could find. Its hardware is unusually well documented in Franco's 1974 PhD thesis, which is the primary source for everything here.

This project is separate from EMMM, FMC2, CLATTER and ACXEL 12 and does not touch them. It shares their look and Slop Factory Core.

## Quick start

Requirements: Node 18 or later and a current browser (Chrome or Edge tested; Firefox and Safari expected to work, see `docs/06-validation.md`).

```bash
npm install
npm run dev
```

Then open the address Vite prints (<http://localhost:5244/>) and press **Power On**. `npm run build` makes a static copy in `dist/` that runs from any web server (`npm run serve` serves it locally).

Play it online at <https://clickysteve.github.io/sal-mar-superstar/>. Every push to `main` rebuilds it and publishes it there (`.github/workflows/pages.yml`).

It looks and behaves like the other Slop Factory instruments (EMMM's 1-bit windows, menus, palettes and keys); `docs/08-slop-factory-integration.md` describes what that involved.

## How to play it

The instrument plays itself. You steer it. The first visit opens a short introduction (Help ▸ Introduction, ⌥I, any time).

* **Steering keys** (computer keyboard rows `Z S X D C V G B H N J M ,` and `Q 2 W 3 E R 5 T 6 Y 7 U I`, or MIDI notes) give the orchestra on the panel *macro information*: they transpose it and restart its phrase. They do not play notes. `[` and `]` shift the octave.
* **← →** (or the A to D buttons in the toolbar) choose the orchestra: the panel is time-shared, as on the original.
* **↑ ↓** move between the four levels: **Supervisor** (the whole machine, clocks, slaving, the 24-speaker ring), **Orchestra** (the touch-switch panel), **Sequence** (the shift registers and recirculating memories, with a live state graph) and **Sound** (each voice's signal chain). See `docs/04-interface.md`.
* **Lamps**: click a lamp to flip that bit. Each field has an **M/A** switch: M, you set it; A, the orchestra's macro generator rewrites it on its own ticks.
* **Draw** on waveshape memories, the clock's sub-audio waveshape, lane cells, or the locator square.
* **Space** switches the sound off and on (the machine keeps its place). **Esc** clears key transpositions (panic).
* **⌘Z / ⇧⌘Z** (Ctrl on Windows and Linux) undo and redo your edits, never the machine's own changes.

| Menu | What is in it |
|---|---|
| File | Patches (pieces and demonstrations); Open ⌘O and Save ⌘S (`.salmar.json`); Store in Browser, Stored Patches, Forget Stored Patch; Export WAV ⌘E |
| Edit | Undo, Redo, Panic |
| View | The four levels, the four orchestras, Interface Size (75 % to 200 %), Palette…, Full Screen ⌥↩ |
| MIDI | Turn MIDI input on, choose the input port, the channel map, Panic |
| Options | Experimental Extensions ⌥X, output (quad studio or 24 loudspeakers), Show Tips, Show Introduction at Start |
| Help | Introduction ⌥I, Keyboard Shortcuts ⌥H or ?, Authenticity Labels, About |

MIDI: channels 1 to 4 address orchestras A to D; other channels address the orchestra on the panel. CC 1 timbre depth, 7 master, 20 tempo window, 21 spatial rate, 22 glissando depth, 23 crescendo depth, 74 smoother perturbation, 91 spring reverb; pitch bend ±2 semitones.

## Pieces

Patches written as music: chosen scales, waveshapes, tempi and rest patterns, which the machine still varies on its own. They are first in the PATCH menu. How they work: `docs/09-pieces.md`.

| Piece | Historical only | What you hear |
|---|---|---|
| Hexatonic Drift | yes | Organ-like chords and lines in the augmented scale, which survives every pitch window, so the macro generators can re-shape the phrases without leaving the mode. |
| Slendro Clockwork | no | Interlocking struck notes in a five-step equal scale (20 steps to the octave), with gong strokes and wood blocks. Invented clock-synced envelopes. |
| Night Shift | yes | Slow pentatonic chords, dark smoothers that open and close, long reverb. |
| Clave Machine | yes | A son clave and conga groove, an A minor bass line and answering phrases, all four orchestras slaved to one pulse. |
| Tempo Canon | yes | One melody at four speeds and in four registers, drifting apart and meeting again. |
| Shifting Loops | yes | One pentatonic cell recirculating at 16, 15, 14 and 13 steps, so it slides against itself. |

## Demo patches

| Patch | Historical only | What it shows |
|---|---|---|
| Construction | yes | All four orchestras at different tempi. Pitch windows of A and C are steered by their macro generators, so the micro sequences are re-centred every few beats. Percussion in A. |
| Pitched Noise (C1C2 = 10) | yes | Memory B in write-through: the PRNG feeds the DAC at the pitch counter's rate, so noise acquires pitch. |
| Self-Rewriting Waveshapes (C1C2 = 00) | yes | Slow timbre envelopes sweep the mixer through both write windows; each memory is rewritten whenever it is silent, so the timbre never repeats. |
| Clock Hierarchy (supervisor AUTO) | yes | Faster clocks slaved to slower ones by the supervisor register, which keeps changing who follows whom. |
| Two Percussion Ensembles | yes | Two 16-instrument ensembles from recirculating pattern and intensity memories of different lengths. |
| Concert Ring (24 speakers) | yes | Each orchestra's sound circulates through the six distribution registers and the commutating matrix. |
| Balanced Modulator (C1C2 = 11) | yes | Both memories written through with identical data: B is phase-inverted, so the mixer becomes a balanced modulator. |
| Analogue Coupling | yes | Voices modulate one another's pitch, smoother, amplitude and mixer. |
| Microtonal Orchestras | yes | 12, 16, 18 and 20 steps per octave at once, with sub-audio glissandi. |
| Vowel ROM (invented contents) | no | The documented vowel ROM with invented contents, and invented clock-synced envelopes. |

`node tools/render.mjs 30` writes 30-second WAV renders of every patch to `renders/`.

## What is authentic and what is not

Every control on screen carries a tag: **AUTH** (from the thesis), **APPROX** (modelled), **RECON** (reconstructed: the building block is documented, the as-built detail is not) or **INV** (invented). In short:

* **Authentic:** the voice architecture (two 32 × 4 memories, the actual DAC resistor values, phase-inverted memory B, the mixer law and its 1 V / 9 V write windows, the four write-control modes, the pitch-tracking maximally flat smoother, the 50 dB attenuator, quad locator), the envelope generator's 8-bit words, slew range and self-clocking, the 74194 feedback generators, window detectors and recirculating memories, macro/micro information biasing, the clock slaving rule, the percussion logic, and the 3-4-5-3-4-5 distribution registers with their 6 × 6 matrix.
* **Reconstructed:** the panel layout, the supervisor and macro-generator logic, clock ranges, what "slaved" means, PRNG length, smoother ratio, and the keyboard's role.
* **Invented:** vowel ROM contents, 15 of the 16 percussion voicings, a few conveniences, and everything under **Extensions**.

The full ledger, with page references, uncertainties and what would resolve them, is `docs/05-authenticity-and-uncertainties.md`.

## Experimental extensions

**Options ▸ Experimental Extensions** (⌥X) opens a hatched strip of features that never existed on the Sal-Mar and are kept apart from the historical engine: orchestras that rewrite each other's timbres by listening to each other, output-to-filter feedback, a resonant smoother, a direct-play polysynth mode, and patch morphing. See `docs/07-extensions.md`.

## Tests and benchmarks

```bash
npm test               # 104 tests: the engine (tuning, write modes, envelopes, aliasing, sequences, routing, stability,
                       # patches, MIDI), the pieces' scales, reference audio, the engine host, undo, keys, files, palettes, MIDI input, WAV export
npm run test:browser   # builds, then 53 checks in headless Chromium (needs Playwright installed)
npm run bench          # real-time factor per patch (4 to 10x real time on one core of a 2.1 GHz Xeon)
node tools/measure.mjs # pitch accuracy, aliasing and envelope timing tables
npm run golden         # re-record the reference audio fingerprints (only after a deliberate change to the sound)
```

Results: `docs/06-validation.md`.

## Project layout

```
web/
  index.html, style.css, app.js     page, menus, toolbar, commands, keys, files, export
  host.js                           EngineHost: the adapter between the shell and the engine (commands, undo)
  worklet.js                        AudioWorklet: runs the engine through EngineHost
  render-worker.js                  offline WAV rendering through EngineHost, encoded by Slop Factory Core
  app/                              audio lifecycle, MIDI input, undo history, keys, preferences, palettes, scale, files
  ui/                               the four views, window frames, menu bar, dialogs, tooltips, help
  engine/                           the instrument (plain ES modules, shared with the tests; unchanged by the integration)
    voice.js        voice module (Fig. 3)
    wavetable.js    DAC, band-limited staircase tables, vowel ROM
    filters.js      smoother (TPT SVF), current splitter
    plf.js          piecewise-linear envelope generator
    fsr.js          74194 feedback generators, lanes, window detector, state graphs
    orchestra.js    clock / sub-audio waveshape, macro generator, panel fields, steering
    percussion.js   percussion ensembles
    spatial.js      24-cell distribution registers and matrix
    reverb.js       spring reverb (approximate)
    machine.js      four orchestras, supervisor, output, patches, snapshot
    presets.js      demo patches
    pieces.js       pieces (patches written as music)
    extensions.js   experimental extensions (invented)
    midi.js         MIDI and keyboard mapping
test/                               node:test suites, reference audio (golden/), the browser test
tools/                              static server, benchmark, measurements, WAV renderer, reference audio
vite.config.js                      build
docs/
  research/01-candidates.md         19 forgotten instruments, assessed on 10 points with sources
  research/02-shortlist.md          scoring and the ranked top five
  03-salmar-reconstruction.md       subsystem-by-subsystem technical reconstruction
  04-interface.md                   interface design
  05-authenticity-and-uncertainties.md
  06-validation.md
  07-extensions.md
  08-slop-factory-integration.md    the family look, Core, standard behaviour, what was checked
  09-pieces.md                      the pieces and the musical moves they use
THIRD_PARTY_NOTICES.md              Slop Factory Core and the typefaces
```

## Sources

* S. Franco, *Hardware Design of a Real-Time Musical System*, Report UIUCDCS-R-74-677, Department of Computer Science, University of Illinois at Urbana-Champaign, 1974. [archive.org/details/hardwaredesignof677fran](https://archive.org/details/hardwaredesignof677fran)
* G. Danner, Sal-Mar restoration notes, via [matrixsynth.com, 2012](https://www.matrixsynth.com/2012/03/sal-mar-construction-restoration.html).
* *The SalMar Construction*, Sub Rosa SR374LP (2014).
* [Salvatore Martirano, Wikipedia](https://en.wikipedia.org/wiki/Salvatore_Martirano), quoting Martirano on the panel and the "zoom lens".

The thesis scans are not redistributed here; the documentation cites page and figure numbers instead.
