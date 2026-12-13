# Authenticity ledger, uncertainties and approximations

Every behaviour of the software is listed here under one of four labels, the same ones used in `03-salmar-reconstruction.md` and on screen as small coloured tags:

* **AUTHENTIC** (AUTH, solid label): taken directly from Franco's 1974 thesis (page or figure given), or independently confirmed.
* **APPROXIMATE** (APPROX, outlined label): the thesis describes the circuit or behaviour, but the software models it in a simplified or estimated way.
* **RECONSTRUCTED** (RECON, dashed outline): the thesis documents the building block and its purpose but not the as-built detail; the software chooses something consistent with the text.
* **INVENTED** (INV, hatched label): needed for a usable instrument, with no documentary basis.

Primary source: S. Franco, *Hardware Design of a Real-Time Musical System*, UIUCDCS-R-74-677, University of Illinois, 1974 (thesis page numbers). Secondary: Martirano's own descriptions quoted on Wikipedia (291 lit touch switches, "zoom lens"); Greg Danner's restoration notes (matrixsynth.com, 2012) for the module count.

No circuit-level accuracy is claimed anywhere. There is no recording of an isolated module to compare against.

---

## 1. Authentic (implemented as documented)

| Element | Source | Where in code |
|---|---|---|
| 4 orchestras × 2 voices; percussion ensembles in two orchestras | §1.4, p. 13; confirmed by Danner | `machine.js`, `orchestra.js` |
| Voice chain order: frequency synthesis → dual waveshape generator → mixer/modulator → filter → attenuator/locator | Fig. 3, p. 16 | `voice.js` |
| 7-bit pitch word; 0 to 10 V; 1 V/octave; about 20 Hz to 20 kHz (from 1 µA to 1 mA and the 640 Hz to 640 kHz counter clock / 32) | pp. 25 to 30 | `tuning.js` |
| 12, 16, 20, or any 16 to 20 equal steps per octave; transposition and FM inputs | p. 26, Fig. 7 | `tuning.js`, `voice.js` |
| Pitch accuracy bound ±0.2 % | p. 33 | `voice.js` (tolerance) |
| Two 32-word × 4-bit memories scanned by a 5-bit counter | pp. 20 to 23, Fig. 6 | `voice.js` |
| Diode-resistor DAC weights 10k, 20k, 39k, 82k (not exactly binary) | Fig. 10 | `wavetable.js` |
| Memory B's DAC wired phase-inverted | p. 41 | `voice.js` |
| Mixer law `vo = (w/10)·vA + (1 − w/10)·vB`, linear 1 to 9 V, smooth saturation beyond | pp. 38 to 39 | `filters.js` (`splitter`) |
| Window detector at 1 V and 9 V; write-control states C1C2 = 00 window, 01 inhibit, 10 B write-through, 11 both write-through (balanced modulator) | pp. 35 to 37, 41 | `voice.js` |
| Memories written only while inaudible, so timbre changes are click-free | §2.5 | `voice.js` |
| Data from a central pseudo-random generator; a central ROM of vowel waveshapes exists | pp. 36 to 37 | `rng.js`, `wavetable.js` |
| Smoother: 2-pole, maximally flat, corner tracks the pitch, perturbation input | Ch. III, Fig. 19 | `voice.js`, `filters.js` |
| Attenuator: 50 dB exponential over 0 to 10 V, squelch at the bottom | §4.1, pp. 53 to 57 | `voice.js` |
| Quad locator by current splitting front/back then left/right | §4.2, Figs. 21, 22 | `voice.js` |
| A spring reverberator per channel, mixed in programmable amounts (existence) | p. 60 | `reverb.js` |
| Envelope generator: 8-bit breakpoint words (4 amplitude, 4 rate); slews 1 V/s to 1 V/ms; decays one octave faster; requests the next word on reaching a breakpoint; usable for any parameter | §4.3, pp. 61 to 66 | `plf.js`, `orchestra.js` |
| Percussion: phase-shift oscillators held below oscillation, 1 ms trigger, smooth decay; 16 instruments; pattern and intensity memories (7489) on a modulus counter (74193) | Ch. V, Figs. 25, 26 | `percussion.js` |
| Bongo component values R1 220k, R2 1M, C1 0.05 µF, network C 3.3 nF | p. 69 | `percussion.js` |
| 24 loudspeakers, 96 gates; six circulating registers of 3, 4, 5, 3, 4, 5 cells; 6 × 6 commutating matrix; gate time constant 12 ms | Ch. VI, Figs. 27 to 29 | `spatial.js` |
| Sequence generator: 74194 universal shift register, hold/right/left/load, feedback = XOR of (Q AND select) | Fig. 33, p. 86 | `fsr.js` |
| Micro sequences 1 to 100 Hz, macro sequences 0.01 to 1 Hz; one-bit information steering between operator and logic | pp. 83 to 85, Fig. 31 | `orchestra.js` (fields, steering) |
| Information biasing: macro sequence supplies the MSBs, micro the LSBs; window detector `L ≤ X ≤ U` (two 7485s) | pp. 88 to 90, Fig. 34 | `orchestra.js`, `fsr.js` |
| Local recirculating 16 × 4 memories on programmable-modulus counters | p. 90 | `fsr.js` (`Lane`) |
| Clocks are waveshape generators at sub-audio rates; the sub-audio waveshape drives crescendi, glissandi, transpositions, timbres | p. 15, p. 17, Fig. 4 | `orchestra.js` (`Clock`) |
| A clock may be slaved only to lower-numbered clocks | Fig. 2, pp. 12 to 13 | `machine.js` (`SLAVE_PAIRS`) |
| Voices modulate one another's pitch, amplitude or timbre in analogue form | p. 15 | `voice.js`, `machine.js` |
| Time-shared panel of lit touch switches, driven by operator or logic | pp. 10 to 12 | `ui/panel.js` |

## 2. Approximate (modelled, not circuit-exact)

| Element | What the software does | Why |
|---|---|---|
| Exponential converter + relaxation oscillator | Ideal exponential phase accumulator | The thesis compensates the converter's error terms; the ideal is the intended behaviour |
| Staircase output of the DACs | Exact Fourier series of the zero-order-hold staircase, truncated to the harmonics below 0.45 fs (up to 48, keeping the first image band), played from cached 512-point tables with Hermite interpolation | Digital rendering of an analogue staircase must band-limit; measured alias power is −105 dB or lower (`06-validation.md`) |
| Writes into memory | Committed when a write window closes, for the addresses scanned during it | The memory is inaudible while written, so the result is statistically the same as per-step writes |
| Write-through path (modes 10, 11) | Sample-and-hold of the PRNG at the counter rate, not band-limited | It is noise; its aliasing changes spectral detail but not the character. Vowel ROM write-through is band-limited |
| Splitter knee shape | Quadratic knee, exactly 0 at ≤ 1 V and 1 at ≥ 9 V | "Smooth" transitions are documented, not their curve |
| Component tolerance | Uniform within ±0.2 %, fixed per voice from a seeded generator | Only the bound is documented |
| OTA smoother | Linear TPT state-variable filter, Q = 0.707; OTA input non-linearity **not modelled** | No operating levels are given; a saturator was measured to cause aliasing |
| Bongo frequency (≈ 197 Hz) and decay (τ ≈ 61 ms) | Estimated from the documented R and C values | Which component sets which quantity is inferred |
| Percussion envelope and onset | `(e^(−t/τ) − θ)/(1 − θ)` with θ = 0.25, mild asymmetric clipping at onset | Shape of the bias recovery is described, not measured |
| Spring reverb | All-pass dispersion chain in a damped delay loop, two springs for stereo | The thesis mentions the reverb but does not describe it |
| 24-speaker hall and quad studio | Folded to stereo: equal-power azimuth panning, rear channels delayed 7 ms and low-passed at 3.2 kHz | A necessary stand-in for physical loudspeakers |
| Envelope slews | Ideal linear ramps | Matches the documented constant-current slew |
| Inter-voice coupling | One sample of delay between voices | Order of computation |
| Spatial gate smoothing | Updated every 16 samples | Control-rate economy; error well under the 12 ms time constant |

## 3. Reconstructed (consistent with the text, not documented in detail)

| Element | Choice | Notes |
|---|---|---|
| Which two orchestras carry percussion | A and C | Not stated |
| Central PRNG | 23-bit maximal LFSR (taps 23, 18), 4 bits per nibble | Length and clocking not given |
| Bit order of the 74194 word | QA = MSB | Not given |
| Rate code direction and law | Code 0 = 1 V/s, code 15 = 1 V/ms, exponential in between | Only the range is given |
| Smoother corner | 12 × the fundamental by default, ±4 octaves perturbation, ratio adjustable 1 to 32 | Ratio not given |
| Squelch threshold | 30 mV | Squelch documented, threshold not |
| Duration clock | Word = 3 macro bits + 4 bits from a tempo lane; rate 0.1 Hz × 2^(word/12), 0.1 to 100 Hz; one tick per counter step | Ranges chosen from the micro/macro rates on p. 83 |
| Sub-audio waveshape use | Smoothed (portamento) and applied, centred on 5 V, with per-orchestra depths to pitch, loudness, mixer and smoother | Uses documented (p. 17); mapping chosen |
| Meaning of "slaved" | Phase reset (hard sync) of the slave on any master tick | Who may slave to whom is authentic |
| Macro generators | 8 bits (two cascaded 4-bit stages), clocked by the orchestra clock ÷ a modulus | "Lower timing rates" (p. 84) |
| Macro-to-field patching | Each steerable field in AUTO takes its own rotation of the macro word on macro ticks | The principle (one-bit steering) is authentic |
| Lock-up guard | Reprogramming a register's feedback while it holds all zeros strobes its parallel load; macro and supervisor registers reload if they reach zero | An XOR register never leaves zero by itself |
| Supervisor | 8-bit feedback register clocked by clock A ÷ N; its low six bits are the slaving matrix in AUTO | Function documented (p. 13), logic not |
| Panel layout and field list | Tempo window, tempo feedback and shift, macro rate; per voice pitch window, pitch feedback, shift, loop length, rests, clock divide, write mode, timbre and loudness feedback; percussion length and feedback; spatial rate | 291 switches existed; their assignment is undocumented |
| Lanes | One generator per lane instead of one central generator plus transfer bus | Same sequences, simpler routing |
| Rejected words | Parameter keeps its previous value | Not stated |
| Lanes per voice | pitch, rhythm (rest when below a threshold), loudness level/rate, timbre level/rate | Chosen to drive the documented modules |
| Distribution matrix joins | Several sources into one register are ORed; none gives 0; reverse shifting uses the transposed matrix; shift clock = orchestra clock ÷ 1 to 16 | Matrix documented, these details not |
| Percussion intensity | 4 bits → 0 to 10 V → the 50 dB attenuator law | "Intensity via a 4-bit DAC into an attenuator" |
| Keyboard and MIDI | Notes give the selected orchestra macro information: transposition (1 V per octave around C4) and a phrase restart (clock reset) | The instrument had no keyboard; this is how a human inserts macro information in real time |
| Zoom levels | Supervisor, Orchestra, Sequence, Sound | Martirano's "zoom lens" description |

## 4. Invented (no documentary basis; kept minimal and labelled)

| Element | Where |
|---|---|
| Vowel ROM contents (five 32 × 4 tables from textbook formants) | `wavetable.js` |
| Voicings of the other 15 percussion instruments | `percussion.js` |
| Clock-synced envelopes (`envSync`) and key gate | `orchestra.js`; off in all historical presets |
| Velocity → loudness offset (up to −4 V, i.e. −20 dB) | `machine.js` |
| 4 ms de-click on rests | `voice.js` |
| "Ideal binary DAC" switch | `voice.js` |
| Master DC blocker and soft limiter | `machine.js` |
| Default memory contents, lane settings, all demo patches and the pieces (they use only documented mechanisms, except the vowel patch and Slendro Clockwork's clock-synced envelopes) | `orchestra.js`, `presets.js`, `pieces.js` |
| All Experimental Extensions (listening orchestras, output-to-smoother feedback, resonant smoother, direct play, patch morph) | `extensions.js`, `07-extensions.md` |

## 5. Documented but not implemented

* The undamped smoother used as a quadrature sine oscillator (p. 44). The resonant-smoother extension goes towards it but is labelled INVENTED.
* The 100 ns strobe that writes new percussion data during play: UI edits apply immediately.
* The central sequence generator and transfer bus (see Lanes above).
* Analogue drift, noise, crosstalk and gate feed-through (> 60 dB rejection documented, not modelled).
* Studio quad output as four discrete channels: the browser renders stereo.

## 6. Open questions and how they could be settled

| Question | What would settle it |
|---|---|
| Layout of the 291 switches and which fields could be steered | Photographs of the panel; Martirano's or Divilbiss's notes; the restored instrument |
| Supervisor logic and the macro generators' wiring | Logic diagrams of the as-built control rack; Danner's restoration documentation |
| Clock ranges, smoother ratio, PRNG length | Measurements on the restored instrument |
| Vowel ROM contents | The ROM itself (or a dump) |
| What "slaved" meant musically | Martirano's performance notes; the 2014 Sub Rosa recording, studied for phrase restarts across orchestras |
| Percussion voicings | Recordings with isolated percussion; component values for the other 15 instruments |
| Spring reverb type | Equipment lists from the UIUC studio |

## 7. OCR and reading notes

* The scan garbles which mixer input is attenuated above 9 V; the transfer function on p. 38 resolves it (A silent near 0 V, B near 10 V).
* Page numbers are the thesis's own; the archive.org PDF page is thesis page + 16.
