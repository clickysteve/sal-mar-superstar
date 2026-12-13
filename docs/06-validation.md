# Phase 6: Validation

What was tested, how, and the results, for the engine in `web/engine/` and the browser instrument in `web/`. All numbers below were produced by the commands shown, on a shared cloud VM (4 vCPU Intel Xeon at 2.1 GHz, Node 22, headless Chromium from Playwright).

```bash
npm test                 # 89 unit, property and regression tests (node:test), about 25 s
node tools/measure.mjs   # the measurement tables in this document
npm run bench            # real-time factor per patch
npm run test:browser     # builds, then 53 checks in Chromium (needs Playwright)
node tools/render.mjs 30 # offline WAV renders of every demo patch to renders/
```

## 1. What the tests cover

| Requirement from the brief | Tests (file) |
|---|---|
| Frequency accuracy | 1 V/octave law, EDO divisions, inverse mapping, rendered fundamental within 1 cent at 12, 16, 18, 20 steps, tolerance bound (`tuning.test.mjs`) |
| Modulation behaviour | Write-control modes 00/01/10/11, write windows, inaudibility of the memory being written, balanced-modulator null, smoother tracking (`voice.test.mjs`); envelope slews, decay ratio, self-clocked requests (`plf.test.mjs`); slaving and steering (`machine.test.mjs`) |
| Parameter ranges | Pitch 20 Hz to 20 kHz, clock 0.1 to 100 Hz, attenuator 50 dB and squelch, slew 1 V/s to 1 V/ms, splitter 0 at ≤ 1 V and 1 at ≥ 9 V, DAC non-binary but monotonic |
| Signal routing | Fig. 2 slaving rule, distribution ring visiting all 24 speakers and reversing, matrix fan-out, gate RC, percussion pattern/intensity memories (`percussion-spatial.test.mjs`) |
| Numerical stability | Every preset for 4 s: no NaN, peak ≤ 1, audible; extensions at extreme settings (listening 0.8, feedback 3 oct, Q 8) |
| Aliasing | Least-squares harmonic fit of a 3 kHz pulse: alias < −60 dB; naive staircase reference > −30 dB (`aliasing.test.mjs`) |
| Audio performance | `tools/bench.mjs` (below) |
| MIDI handling | Note on/off, zero-velocity note off, channel to orchestra mapping, CC commands, computer keyboard rows (`midi.test.mjs`) |
| Preset loading and saving | Exact audio and state round trip through JSON for every preset; mid-performance save; version and format checks; determinism for a given seed |
| Browser compatibility | `test/browser/smoke.mjs` in Chromium (below) |
| Audio unchanged by the Slop Factory integration | Reference fingerprints of every patch recorded before the integration (`test/golden/`): the original render path and the EngineHost path (worklet, WAV export) are bit-identical to them (`golden.test.mjs`, `host.test.mjs`); end to end in the browser (below) |
| Interface commands | Every command through EngineHost; undo and redo restore every kind of edit exactly; notes, panic and no-op edits make no undo step; drags merge; unknown commands and files are refused (`host.test.mjs`) |
| Application modules | Undo history, keys table (⌘/Ctrl, ⌥ by physical key, steering keys free), preferences with and without storage, patch files, palettes (Core contrast check on every built-in), interface scale, MIDI input with a fake Web MIDI (all ports, one port, hot-plug, refusal), WAV export through Core within one 16-bit step of the engine (`app.test.mjs`) |

Full list of test names, as reported by `npm test`:

- band-limited voice: alias power below -60 dB at 3 kHz
- a naive (non-band-limited) staircase at the same pitch aliases badly (reference)
- feedback = XOR of (Q AND select): maximal 15-step sequences exist
- no sequence is longer than 2^n - 1 and all-zero is a fixed point
- left and right shifts give different families; hold and load
- window detector asserts only for L <= X <= U (two 7485s)
- lane: LIVE records, LOOP recirculates with programmable modulus
- lane: rejected words hold the previous value
- four orchestras, eight voices, percussion in two orchestras
- slaving only from lower to higher clocks (Fig. 2)
- slaved clock restarts on master ticks
- every preset renders without NaN, within full scale, and audibly
- deterministic: same seed gives identical output
- patch save/load round trip reproduces the sound exactly
- mid-performance save captures the running state
- patch validation
- steering: AUTO fields are rewritten by the macro generator, MANUAL fields are not
- extensions: detaching restores the historical engine exactly
- extensions: direct play tunes voices to equal temperament (A440)
- extensions: listening + feedback + resonance stay numerically stable
- morph interpolates continuous parameters only
- generic setter and getter
- note on/off, running-status zero-velocity note off
- channels 1-4 address orchestras, others the selected one
- control changes produce machine commands
- computer keyboard rows
- 16 instruments; bongo tuned from the documented R and C values
- triggered instrument rings at its frequency and decays smoothly to zero
- intensity 0 is a rest; pattern memory recirculates with its modulus
- distribution registers have lengths 3,4,5,3,4,5 (24 cells)
- ring matrix: a single lit cell visits all 24 speakers and returns
- matrix fan-out duplicates a sound into several registers (OR join)
- audio gates: 12 ms RC
- slew range 1 V/s .. 1 V/ms (thesis p.63)
- attack time: 10 V at 1 V/ms takes 10 ms; decay is one octave faster
- non-envelope PLF has symmetric slews
- breakpoint reached -> request for the next word (self-clocked)
- 1 V/octave from 20 Hz, clamped at 20 kHz (thesis pp.25-30)
- equal divisions: 12, 16, 20 and 16..20 steps per octave
- hzToWord inverts pitchToHz
- duration clock range 0.1 Hz .. 100 Hz
- rendered voice fundamental within 1 cent of the pitch word
- component tolerance stays within the documented 0.2 %
- mixer splitter: fully off below 1 V, fully on above 9 V, monotonic
- C1C2 = 00: memories are written only inside their windows
- a memory being written is inaudible (mixer fully attenuates it)
- C1C2 = 01: no writes at any mixer voltage
- C1C2 = 10: B write-through gives pitched noise, B memory refilled
- C1C2 = 11: balanced modulator, null at 5 V, both memories equal afterwards
- attenuator: 50 dB over 0..10 V, squelch below 30 mV
- smoother corner tracks pitch (constant timbre across pitch)
- diode-resistor DAC (10k/20k/39k/82k) is monotonic but not exactly binary
- band-limited table contains no harmonics above K
- full-band table reproduces the staircase (32 steps) closely
- harmonic budget keeps the highest partial below 0.45 fs
- staircase spectrum: sinc envelope and images of the 32-sample spectrum
- vowel ROM (invented contents) is 5 x 32 x 4 bits

Added with the Slop Factory integration (`golden.test.mjs`, `host.test.mjs`, `app.test.mjs`): reference audio for each of the 10 demo patches plus the file check; the host renders every patch like the reference; a loaded patch renders like its preset; undo and redo of every kind of edit; patch loads undoable; gestures not recorded; errors refused; drag merging; snapshot contents; and the 13 application-module tests listed in the table above.

Added with the pieces (`pieces.test.mjs`, see `docs/09-pieces.md`): each 12-step piece sounds only the notes of its scale over 20 s, Slendro Clockwork stays on its 5-step grid, every voice starts on its first note, a saved piece reopens on the same notes, and the pieces are listed after the demonstrations. Reference audio for the six pieces was added; the ten demo patches' references are unchanged.

Result: **89 pass, 0 fail.**

## 2. Measurements

### Pitch accuracy (sine memory, zero-crossing estimate over 0.75 s)

| word | steps/oct | expected Hz | measured Hz | error (cents) |
|---|---|---|---|---|
| 0 | 12 | 20.000 | 20.000 | 0.000 |
| 24 | 12 | 80.000 | 80.000 | 0.000 |
| 57 | 12 | 538.174 | 538.174 | -0.000 |
| 69 | 12 | 1076.347 | 1076.347 | 0.000 |
| 84 | 12 | 2560.000 | 2559.997 | -0.002 |
| 100 | 12 | 6450.796 | 6450.794 | -0.000 |
| 110 | 12 | 11494.011 | 11494.026 | 0.002 |
| 48 | 16 | 160.000 | 160.000 | 0.000 |
| 64 | 16 | 320.000 | 320.000 | 0.000 |
| 77 | 20 | 288.400 | 288.400 | 0.000 |
| 90 | 18 | 640.000 | 640.000 | 0.000 |

### Aliasing (alias + noise power relative to total, least-squares harmonic fit, 8192 samples)

| waveshape | f (Hz) | band-limited voice (dB) | naive staircase (dB) |
|---|---|---|---|
| 3-level pulse | 320.0 | -120.0 | -120.0 |
| 3-level pulse | 1280.0 | -105.3 | -17.1 |
| 3-level pulse | 3044.4 | -120.0 | -12.8 |
| 3-level pulse | 6450.8 | -120.0 | -8.4 |
| 3-level pulse | 10240.0 | -120.0 | -8.4 |
| sine (4-bit) | 320.0 | -120.0 | -53.7 |
| sine (4-bit) | 1280.0 | -117.3 | -25.4 |
| sine (4-bit) | 3044.4 | -120.0 | -23.0 |
| sine (4-bit) | 6450.8 | -120.0 | -22.4 |
| sine (4-bit) | 10240.0 | -120.0 | -22.3 |

### Envelope slew (piecewise-linear generator, 0 to 10 V and back)

| rate code | attack V/s | attack 0-10 V (ms) | decay 10-0 V (ms) |
|---|---|---|---|
| 0 | 1.0 | 10000.00 | 5000.02 |
| 5 | 10.0 | 1000.02 | 500.02 |
| 10 | 100.0 | 100.02 | 50.02 |
| 15 | 1000.0 | 10.00 | 5.02 |

Notes:
* Pitch error is limited by the zero-crossing estimator; the engine's phase increment is exact to double precision. The documented ±0.2 % component tolerance is switched off for these measurements and on by default in the instrument.
* "Alias" is the power not explained by a least-squares fit of DC plus every harmonic below Nyquist (precision floor −120 dB). At 320 Hz the naive staircase also reads −120 dB because 48000/320 is an integer, so its aliases land exactly on harmonics; at every other pitch it aliases at −8 to −25 dB, while the band-limited voice stays at −105 dB or below.
* Envelope timing: 0 to 10 V at the fastest code takes 10 ms (1 V/ms) and the decay 5 ms, the "one-octave discrepancy" of p. 63.

## 3. Real-time performance

`npm run bench` renders 10 s of each demo patch in 128-sample blocks (the AudioWorklet quantum) at 48 kHz, single-threaded.

| patch | real-time factor | mean ms per block | budget ms per block |
|---|---|---|---|
| construction | 7.4 to 8.0 | 0.33 to 0.36 | 2.667 |
| pitched-noise | 6.4 to 6.8 | 0.39 to 0.42 | 2.667 |
| window-writes | 10.4 to 10.5 | 0.25 to 0.26 | 2.667 |
| hierarchy | 8.4 to 8.8 | 0.30 to 0.32 | 2.667 |
| percussion | 5.2 to 5.3 | 0.50 to 0.51 | 2.667 |
| concert | 8.7 to 9.5 | 0.28 to 0.31 | 2.667 |
| balanced | 6.9 to 7.6 | 0.35 to 0.39 | 2.667 |
| coupling | 5.5 | 0.48 | 2.667 |
| twenty-edo | 4.5 to 4.7 | 0.56 to 0.60 | 2.667 |
| vowels | 5.1 to 5.7 | 0.47 to 0.52 | 2.667 |
| construction + all extensions | 4.1 to 4.2 | 0.64 | 2.667 |

(Ranges are over two runs.) The engine uses 10 % to 24 % of one core on this machine. Tail latencies (99.9th percentile and worst block) are also printed by the tool but are dominated by the VM: an identical fixed workload measured the same way shows a 99.9th percentile 2.3 times its median and a worst case 5 times its median, so the tool's tail figures are upper bounds rather than properties of the engine. Engineering choices that keep the tail short: no allocation in the per-sample path, band-limited tables cached per memory and harmonic budget (a pitch change selects a cached table; only a memory write triggers a new render of about 25 k multiply-adds), transcendental functions recomputed only when their inputs change.

WebAssembly was not used: the engine already runs at 4 to 10 times real time in plain JavaScript, and keeping one source shared verbatim by the Node tests and the AudioWorklet was worth more than the speed-up.

## 4. Browser test

`npm run test:browser` builds the application with Vite, serves `dist/`, launches headless Chromium (Playwright's bundled build) with a fake Web MIDI device, and checks:

| Area | Checks (all ok) |
|---|---|
| First run | The introduction opens by itself, names the four levels, and its Power On starts the machine; after a reload it does not open again and the stage shows *The machine is off* |
| Audio | AudioContext running; engine time advancing; the machine plays by itself (peak about 0.5); Space suspends it (engine time stops) and resumes it (time continues) |
| Four levels | Each view shows its windows and drawing; the time-shared panel shows its fields; authenticity labels present, INV in the Sound view |
| Keys | ↓ zooms in, → selects the next orchestra and the panel takes its palette area; Q and I give orchestra B 0 V and +1 V of transposition; steering is not recorded as an edit; Esc clears it |
| Panel and undo | A lamp click flips the bit in the engine; Ctrl+Z restores it, Ctrl+Shift+Z repeats it; Undo after a patch change returns to the previous patch |
| MIDI | The fake device is listed; MIDI ▸ Input selects it; a note on channel 3 steers orchestra C; CC 7 sets the master level |
| Patches | All 16 patches (6 pieces, 10 demonstrations) load |
| Extensions | Hidden in a historical patch; ⌥X shows them in their own strip with their own palette area; off again leaves no extensions in the patch |
| Files | Ctrl+S saves `concert-ring.salmar.json` holding the patch; Ctrl+O loads it back; a wrong file is refused with a message |
| Export | Export WAV writes 10 s of stereo at the context's rate, not silent |
| **Audio before = after** | A WAV of *Concert Ring* exported in the browser from its start (bundled Worker, EngineHost) is **bit-identical** to the pre-integration engine path (new Machine, reset, build, 128-sample blocks) run from the unbundled sources in the same Chromium. For information the test also compares with Node: 25 of 882,000 samples differ by one 16-bit step, from the two JavaScript engines' maths libraries |
| Look | A palette colours orchestra A; View ▸ Palette… opens Core's palette editor; Interface Size 150 % with no horizontal scroll |
| Shell | ⌥Enter full screen; ⌥H keyboard shortcuts |
| Phone (390 × 844) | Every level fits the width, no toolbar control cut off |
| Console | No errors |

Screenshots are written to `test-results/` (not committed).

### Browser compatibility

| Browser | Status |
|---|---|
| Chromium / Chrome (desktop) | Tested (headless, automated) |
| Firefox | Not tested (no Firefox in this environment). Expected to work: the page uses only standard AudioWorklet with ES-module imports, Canvas 2D, pointer events and Web MIDI (Firefox 108 or later for MIDI) |
| Safari | Not tested. Expected to work for audio (AudioWorklet since Safari 14.1); Safari has no Web MIDI, so the menu bar reports NO WEB MIDI and the computer keyboard still works |
| Mobile | Layout checked at phone width in Chromium (every level, automated); touch input uses pointer events |

`performance.now()` is not exposed in all AudioWorklet scopes, so the in-worklet CPU meter is best-effort; the Node benchmark is the reference.

## 5. Known limitations

* Studio quad output is folded to stereo; concert mode's 24 speakers are virtual.
* The write-through noise path is not band-limited (it is noise; see `05-authenticity-and-uncertainties.md`).
* No comparison against the original hardware or its recording is possible at module level; validation is against the thesis's specifications, not against measured sound.
* The browser test covers Chromium only.
* FMC2 could not be reached from the environment used for the integration, so its conventions were not compared.
