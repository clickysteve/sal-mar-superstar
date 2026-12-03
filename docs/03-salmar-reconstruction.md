# Phase 4: Technical Reconstruction of the Sal-Mar Construction

This document maps every subsystem of the Sal-Mar Construction, as described in Sergio Franco's 1974 thesis, onto the software reconstruction in `web/engine/`. Each section states what the source says (with page and figure numbers), what the reconstruction does, the DSP method, and an authenticity label.

**Primary source:** Franco, S., *Hardware Design of a Real-Time Musical System*, Report UIUCDCS-R-74-677, Department of Computer Science, University of Illinois at Urbana-Champaign, 1974 (thesis dated October 1974; 95 numbered pages). Scanned at [archive.org/details/hardwaredesignof677fran](https://archive.org/details/hardwaredesignof677fran). Page numbers below are the thesis's own.

**Authenticity labels** used here and in `05-authenticity-and-uncertainties.md`:

* **AUTHENTIC**: behaviour, ranges or word lengths taken directly from the thesis.
* **APPROXIMATE**: the thesis describes the circuit, but the software necessarily models it (e.g. band-limiting, idealised transistors) or a value has to be estimated from documented components.
* **RECONSTRUCTED**: the thesis documents the building blocks and their purpose but not their exact interconnection on the as-built instrument; the software chooses an interconnection consistent with the text.
* **INVENTED**: needed to make a working instrument, with no documentary basis. Kept minimal and listed.

---

## 1. System organisation

**Source (§1.4, pp. 10 to 19; Figs. 1 to 5).**
* Four "orchestras" that "can play together and interact in a variety of ways and at different levels" (p. 10).
* Each orchestra has two general-purpose voices; two of the orchestras also have a 16-instrument percussion ensemble (p. 13).
* One control panel of touch-sensitive switches with lamps, time-shared among the four orchestras via a multiplexer/demultiplexer (pp. 10 to 12). Switch states are set "in a mutually exclusive manner, either by the operator or by the system, and the proper information routing is done by the operator" (p. 12).
* Each orchestra's timing comes from its own digitally controlled oscillator ("clock"); clocks can be slaved hierarchically (pp. 12 to 13, Fig. 2).
* A "supervisor control unit" makes cross-orchestra decisions such as automatic slaving; its timing is "derived from a combination of the four clocks" (p. 13).
* Voices can modulate one another in analogue form: "one waveshape may be used to modulate the amplitude, the pitch, or the timbre of another" (p. 15).
* Output: quadraphonic studio mode, or a 24-loudspeaker concert mode with 96 audio gates (4 orchestras × 24 speakers) (pp. 17 to 19, Fig. 5).

Danner's restoration notes independently report "4 sub-audio oscillators, 8 audio oscillators, and 2 percussion generators" in the surviving instrument, matching the thesis.

**Reconstruction.** `Machine` holds four `Orchestra` objects (A to D, numbered 0 to 3 as in Fig. 2). Orchestras A and C carry percussion ensembles. *Which* two orchestras had percussion is not stated: RECONSTRUCTED.

## 2. Voice module

**Source (Fig. 3, p. 16):** Frequency Synthesis → dual Digital Waveshape Generator → Programmable Mixer/Modulator → Programmable Filter → Programmable Attenuator/Locator → quadraphonic outputs.

### 2.1 Pitch control (§2.2, p. 25; Fig. 7)

* "Seven bits of information yield 128 different pitches which, in the basic mode of operation, implement an equitempered scale of 12 tones per octave." **AUTHENTIC**
* "The system can operate also with 16, 20, or a variable number of equitempered tones per octave. The variable number can be any integer or non-integer value between 16 and 20." **AUTHENTIC**
* Inputs for "uniform pitch transposition and for frequency modulation." **AUTHENTIC**
* Pitch voltage 0 to +10 V; dynamic range "about 3 decades, or 10 octaves" (p. 27); exponential current 1 µA to 1 mA; counter clock 640 Hz to 640 kHz; 5-bit counter (p. 30). Hence audio range ≈ 20 Hz to 20 kHz, and 10 V spans 10 octaves, i.e. 1 V/octave.

**Reconstruction.** `pitchToHz(word, edo, transposeV, fmV)`:

```
V = word / edo + transposeV + fmV        (volts, 1 V/oct)
f = 20 Hz × 2^V,  clamped to 20 kHz      (Zener clamp, p. 30)
```

The 20 Hz base is derived from the documented 640 Hz counter minimum divided by 32: **APPROXIMATE** (the trim pots R1/R2 set "the width and the base", p. 30, so individual instruments varied). In 12-EDO, 128 steps exceed 10 octaves; the top words hit the clamp, as the hardware would. **AUTHENTIC consequence.**

**Analogue tolerance.** Measured accuracy was "better than ±.2% over the prescribed three decades" (p. 33). An optional per-voice static error, drawn uniformly within ±0.2 % from a seeded generator, is applied. **AUTHENTIC bound, APPROXIMATE distribution.**

### 2.2 Exponential converter and relaxation oscillator (§2.3, §2.4, pp. 25 to 33; Figs. 8, 9)

The circuit (RCA CA3046 pair in a temperature-regulated substrate, bulk-resistance correction, 330 pF timing capacitor, 150 ns one-shot reset, comparator thresholds 6.2 V and 1.9 V) yields `f = I / (4.3 V · C)`, linear in current after compensation. In software this collapses to an ideal exponential phase accumulator running at `32 × f`. **APPROXIMATE** (the documented error terms are compensated in the hardware, so the ideal model is the intended behaviour).

### 2.3 Digital waveshape generator (§2.1, §2.5, pp. 20 to 38; Figs. 6, 10)

* Memory: 32 samples per period, 16 levels per sample (4 bits); two independent memories addressed by the same 5-bit counter (Fig. 6). Each "memory" is a pair of SN7489 16×4 RAMs, the fifth address bit selecting the chip (Fig. 10). **AUTHENTIC**
* DACs: "simple diode-resistor D/A converters" (p. 34). Fig. 10 shows resistors of 10 k, 20 k, 39 k and 82 k: not exactly binary. **AUTHENTIC**, modelled: each bit contributes conductance `1/R`, so code 15 is 0.18784 (normalised to 1.0) and the per-bit weights are 1, 0.5, 0.2564, 0.1220 rather than 1, 0.5, 0.25, 0.125. The resulting small non-monotonic step errors are part of the sound.
* Balanced inputs to the mixer; and memory B's balanced DAC outputs "are wired interchanged to the mixer" (p. 41), i.e. memory B is phase-inverted relative to A in every mode. **AUTHENTIC**, implemented.
* The staircase is smoothed by a programmable low-pass filter whose cut-off tracks pitch (p. 21).

**Writing the memories (pp. 23 to 24, 35 to 37).** The heart of the instrument's timbre system:

| C1 C2 | Behaviour (quoting p. 35 to 37) | Software |
|---|---|---|
| 0 0 | Window detector (LM301 pair, thresholds 1 V and 9 V on mixer voltage *w*) "allows either pair of memories to be updated only when the corresponding output is under complete attenuation by the mixer." | While *w* < 1 V, memory A is written; while *w* > 9 V, memory B is written. Otherwise both read. |
| 0 1 | "Memory-write operations are inhibited altogether." Used for amplitude modulation. | Both read only. |
| 1 0 | Upper pair window-controlled as usual, "the lower memory pair is permanently forced into the write mode", so "the information present at the data inputs can be injected directly into the mixer". With the pseudo-random generator on the data inputs this gives pitched noise. | A as in mode 00; B is write-through: the DAC outputs the live data stream at the counter rate. |
| 1 1 | "Puts both memory pairs into the write mode and causes them to be loaded with the same information", used to set up carrier-suppressed AM. | Both write-through with identical data; on leaving this mode both memories hold the same waveshape. Because B is inverted, setting C1C2 = 01 and *w* = 5 V gives `vo = (2w/10 − 1)·vA`: a balanced modulator. |

*OCR note:* the scanned text garbles which input is attenuated above 9 V. The software follows the mixer transfer function on p. 38 (`vo = (w/10)·vA + (1 − w/10)·vB`): A is silent near 0 V, B near 10 V. **AUTHENTIC by transfer function.**

**Data sources.** "Normally derived from a central, pseudo-random, binary number generator" (p. 36). Alternatively a "central read-only memory" holds vowel waveshapes for speech-like sounds (p. 37). The PRNG's length and clock rate are not given; the software uses a 23-bit maximal LFSR advanced once per nibble drawn, sampled at each counter step of the writing voice. **RECONSTRUCTED.** The vowel ROM's contents are not documented; the software generates five vowel tables (a, e, i, o, u) from textbook formant frequencies, quantised to 32 × 4 bits. **INVENTED** (flagged INV in the UI).

**Band-limited rendering (DSP method).** The hardware staircase has images of the 32-sample spectrum at every multiple of 32 f, which a digital oscillator would alias badly above ~700 Hz. The software computes the exact Fourier series of the zero-order-hold staircase,

```
c_k = (1/32) · X[k mod 32] · sinc(k/32) · e^(−iπk/32),    X = DFT of the 32 stored levels
```

up to harmonic 48 (so the first image band, which the analogue smoother only partly removes, is retained), truncated to below 0.45 × sample rate, and renders it into a 512-point table read with cubic Hermite interpolation. Tables are rebuilt only when memory content becomes audible again (when a write window closes) or when the harmonic limit changes with pitch. **APPROXIMATE** (exact below the truncation; the truncation itself is the approximation).

Write-through noise (modes 10 and 11) is generated as sample-and-hold noise at the counter rate, unbandlimited, then smoothed by the tracking filter. **APPROXIMATE.**

### 2.4 Programmable mixer/modulator (§2.6, pp. 38 to 41; Fig. 11)

* Transfer function `vo = (w/10 V)·vA + (1 − w/10 V)·vB`, *w* from 0 to 10 V. **AUTHENTIC**
* "A control-voltage span of 10 volts slightly overdrives the current splitter"; transitions "from linear to saturating regions occur around 1 V and 9 V respectively, and take place smoothly." **AUTHENTIC**, modelled as a smoothed clamp of `(w − 1)/8` with a quadratic knee 0.12 wide (in normalised units), exactly 0 at or below 1 V and exactly 1 at or above 9 V so that a memory being written is truly silent. **APPROXIMATE shape.**
* A second input adds a modulating signal to *w* (common-base summing transistor Q7). **AUTHENTIC**: the inter-voice coupling and sub-audio waveshape can drive it.
* Two-quadrant multiplier: AM without carrier suppression by default; balanced modulation via the C1C2 = 11 → 01 trick. **AUTHENTIC.**

### 2.5 Programmable filter / "smoother" (Ch. III, pp. 42 to 52; Figs. 12 to 19)

* OTA (CA3080) integrator building blocks; the tone generator's smoother is "a two-pole, maximally-flat, low-pass programmable filter" built from two CA3080s (p. 50, Fig. 19). **AUTHENTIC**
* Corner frequency driven by a dual exponential generator: one input from the pitch voltage "so that the position of the filter corner-frequency, relative to the sampling frequency, is kept constant"; "the other control input is used to perturb or alter this fixed constraint, thereby providing an additional form of spectral control" (p. 52). **AUTHENTIC**
* The ratio of corner to sampling frequency is **not given**. The software defaults the corner to 12 × the fundamental (0.375 × the 32f counter rate), with a perturbation input of ±4 octaves. **RECONSTRUCTED** (default ratio).
* Removing the damping resistor makes the two-integrator filter "a programmable sine-wave oscillator with quadrature outputs" (p. 44). Not used in the voice (the smoother is low-pass only), noted for the extensions.

**DSP method.** Topology-preserving-transform (zero-delay-feedback) state-variable filter, Q = 1/√2 (Butterworth, "maximally flat"). Cut-off clamped to 0.45 × sample rate. The OTA's limited linear input range is **not modelled**: the thesis gives no operating levels to calibrate it, and a memoryless saturator in this position was measured to put aliasing back into the band-limited path (about −35 dB on a 3 kHz pulse). **APPROXIMATE** (linear, no transistor-level OTA model).

### 2.6 Attenuator/locator (§4.1, §4.2, pp. 53 to 61; Figs. 20 to 22)

* Exponential mapping: "0 to 10 V control input range is mapped into an exponential current range of about 50 db." **AUTHENTIC.** Gain in dB = −50 + 5 × V.
* Squelch: shuts off the generator "as soon as the input goes below a few tens of millivolts." **AUTHENTIC**, threshold 30 mV (**APPROXIMATE** value).
* The exponential current is split by front/back and left/right current splitters into four transconductance pairs. Splitting current divides *amplitude* linearly, so a centred source is at 0.25 amplitude in each of four channels (−12 dB), not equal-power. **AUTHENTIC consequence**, kept.
* Splitters overdriven by 10 V with smooth saturation, as for the mixer. **AUTHENTIC**, same knee model.
* Spring reverberator per channel, mixed "in programmable amounts". **AUTHENTIC** that it existed; the software reverb (dispersive all-pass chain in a damped feedback loop) is **APPROXIMATE**.

### 2.7 Envelope / piecewise-linear function generator (§4.3, pp. 61 to 66; Figs. 23, 24)

* Envelopes are joined straight-line segments. Each breakpoint is an 8-bit word: 4 bits amplitude, 4 bits rate. **AUTHENTIC**
* The generator *requests* the next word from the binary sequence generator when it reaches a breakpoint (comparator oscillation → 2-bit counter overflow → request pulse). Envelope timing is therefore self-clocked, not tied to the orchestra clock. **AUTHENTIC**
* Attack slew 1 V/ms to 1 V/s; decay 2 V/ms to 2 V/s ("one-octave discrepancy"). **AUTHENTIC**
* 16 amplitude levels over 50 dB ≈ 3 dB per step. **AUTHENTIC**
* "Piece-wise linear function generators are of far more general applicability": the same device drives any analogue parameter (pp. 66, 82 to 83). Decays faster than attacks only for loudness; other uses omit the offset. **AUTHENTIC**

**Reconstruction.** `PLF` class: target = amplitude nibble × 10/15 V; rate code 0 to 15 mapped exponentially from 1 V/s (code 0) to 1 V/ms (code 15). Which end of the code is fast is not stated: **RECONSTRUCTED**. When the output reaches the target it requests a new word from its sequence lanes (one lane for amplitude, one for rate). Each voice has two PLFs: loudness and timbre (mixer *w*). An optional "clock sync" forces a new request on each orchestra clock tick so loudness articulates with pitch changes: **INVENTED** convenience, off in the "historical" presets.

## 3. Percussion ensembles (Ch. V, pp. 67 to 71; Figs. 25, 26)

* Each instrument: a trigger/envelope driver and a transistor phase-shift oscillator held below oscillation; a trigger biases it into oscillation, then the bias capacitor recharges and the oscillation decays smoothly to zero. **AUTHENTIC**
* Bongo component values: R1 = 220 k, R2 = 1 M, R3 = 2.2 M, R4 = 100 k, R5 = 150 k; C1 = 0.05 µF, C2 = C3 = C4 = 0.0033 µF, C5 = 750 pF. Family: bass drums, tom-toms, bongos, claves, wood-blocks, congas, castanets. **AUTHENTIC**
* Ensemble control: two 16×4 RAMs (7489) addressed by a variable-modulus counter (74193) stepped by the orchestra duration clock. Lower RAM: which instrument (4-to-16 decoder, 74155 pair). Upper RAM: intensity via a 4-bit DAC into an attenuator/locator. A 1 ms one-shot trigger; a 100 ns one-shot strobes new data into memory during play. **AUTHENTIC**

**Reconstruction.** Damped oscillator with amplitude `a(t) = max(0, (e^(−t/τ) − θ)/(1 − θ))` and a short asymmetric soft-clip at onset to mimic the transistor driven hard into oscillation. For the bongo, τ is estimated from the documented R and C values and the frequency from a three-section RC phase-shift network: `f ≈ 1 / (2π · 100 kΩ · 3.3 nF · √6) ≈ 197 Hz`. Which resistor sits in the phase network is an inference: **APPROXIMATE**. The other 15 instruments' tunings and decays are **INVENTED** within the documented family. Pattern and intensity memories, modulus counter, single trigger per step: **AUTHENTIC**.

## 4. Sound distribution (Ch. VI, pp. 72 to 81; Figs. 27 to 30)

* 24 loudspeakers, each with four input channels (one per orchestra) → 96 audio gates. **AUTHENTIC**
* Each orchestra has its own distribution system, a 24-cell circular shift register with parallel load; "shifting a bit pattern around the register causes an identical sound pattern to move around the loudspeaker chain." **AUTHENTIC**
* "The shift-register is broken down into six shorter registers" (Fig. 27 shows lengths 3, 4, 5, 3, 4, 5) joined by "a 6 × 6 interconnection matrix. When the (i,j)-th bit of the matrix is at logic one, the serial output from the i-th register is diverted to the serial input of the j-th register." **AUTHENTIC**
* Gates are transconductance pairs slowed by an RC network: "switching time-constant ... ≈ 12 ms", control feed-through more than 60 dB down. **AUTHENTIC**

**Reconstruction.** If several registers feed one input, their outputs are ORed; an input with no source receives 0. **RECONSTRUCTED.** Shift clock: the orchestra clock divided by a programmable 1 to 16. **RECONSTRUCTED.** Gates: one-pole smoothing, τ = 12 ms. **AUTHENTIC.** In concert mode, each orchestra's voices go to that orchestra's bus (the thesis assigns orchestras to buses by "initialization of the directional control inputs", p. 76). The 24 speakers are rendered as a virtual ring around the listener, folded to stereo by azimuth panning with a darker, slightly delayed path for rear speakers. **APPROXIMATE** (a necessary stand-in for 24 physical speakers).

## 5. Control system (Ch. VII, pp. 82 to 90; Figs. 31 to 34; also §1.3, §1.4)

### 5.1 Control philosophy (AUTHENTIC)

* "All control functions are specified in purely digital form" as binary word sequences, "spaced in time at determinate, but not necessarily uniform, time intervals" (p. 83).
* Microstructural sequences (1 to 100 Hz) drive sound modules and are generated by the system. Macrostructural sequences (0.01 to 1 Hz) reprogram the micro generators and are given to the operator, or delegated to automatic macro generators via one-bit "information steering" data selectors (pp. 83 to 85, Fig. 31).
* "Sequences controlling other sequences" (p. 9).

### 5.2 Programmable sequence generator (Fig. 33, p. 86)

* A 74194 4-bit bidirectional universal shift register with parallel load and mode inputs S0/S1 (hold, shift right, shift left, load). Each output QA to QD is NANDed with a "feedback function select" bit; the four NAND outputs go through an XOR tree back to both serial inputs (L and R). **AUTHENTIC**
* Logically: `feedback = (QA∧sA) ⊕ (QB∧sB) ⊕ (QC∧sC) ⊕ (QD∧sD)` (four inversions cancel in the XOR tree). Sequence periods are bounded by 2ⁿ − 1 = 15. Left and right shifts give different sequence families; parallel load selects which sequence of a family runs. **AUTHENTIC**
* Bit order of the output word (QA as MSB) is **RECONSTRUCTED**.

### 5.3 Information biasing (pp. 88 to 90; Fig. 34)

* Word split into most-significant bits from a macro sequence and least-significant bits from a micro sequence: the micro sequence plays inside a "window" positioned by the macro bits. **AUTHENTIC.** The software forms 7-bit pitch words as 3 macro bits + 4 micro bits.
* Programmable window detector (two 7485 comparators): asserts only if `L ≤ X ≤ U`. **AUTHENTIC.** What the system does with a rejected word is not stated; the software holds the previous word. **RECONSTRUCTED.**

### 5.4 Local recirculating memories (p. 90)

"Only a centralized set of devices of this type is used. The related sequences are then transferred to local memories, where they are recirculated ... read/write IC memories addressed by programmable-modulus counters." **AUTHENTIC.**

**Reconstruction (`Lane`).** Each controlled parameter is a *lane*: a 16 × 4 recirculating memory with a modulus counter (1 to 16), fed either LIVE from a sequence generator (each new word also written into the memory) or recirculating its LOOP. The thesis's single central generator plus transfer bus is simplified to one generator per lane: **RECONSTRUCTED** (same sequences, simpler routing).

### 5.5 Clocks (pp. 12 to 13, 15 to 17; Figs. 2, 4)

* Four digitally-controlled clocks, "nothing else but waveshape generators as in the voice modules", with scaled capacitors for sub-audio rates (p. 15). Fig. 4: sequence → programmable binary sequence generator → sub-audio frequency synthesis → sub-audio waveshape generator → duration clock + sub-audio waveshape. The sub-audio waveshape controls "crescendi, glissandi, transpositions, timbres, portamento" (p. 17). **AUTHENTIC**
* Slaving rule (conceived by Martirano): clock *k* may be slaved to any one or combination of lower-numbered clocks, never higher (Fig. 2). Manual or automatic, chosen by 2-to-1 data selectors. **AUTHENTIC**

**Reconstruction.** Each clock is a voice-like oscillator: a 7-bit duration word (3 macro bits + 4 from a tempo lane) sets the counter rate `R = 0.1 Hz × 2^(word/12)`, clamped to 0.1 to 100 Hz. Each counter step is one duration-clock tick; the 32-step sub-audio waveshape therefore spans 32 ticks. The range is chosen from the thesis's 1 to 100 Hz figure for micro events and 0.01 to 1 Hz for macro events: **RECONSTRUCTED**. "Slaving" is implemented as phase reset (hard sync) of the slave on any master tick: **RECONSTRUCTED** (the rule of *who* may slave to *whom* is authentic; the meaning of "slaved" is not specified).

### 5.6 Macro generators, steering and the panel

* Each orchestra has a macro sequence generator clocked by its clock divided by a programmable modulus. **RECONSTRUCTED** ("lower timing rates", p. 84).
* Every panel field (pitch window, lane taps, lane shift mode, lane modulus, tempo window, rests) has a one-bit steering selector: MANUAL (the operator's switches) or AUTO (loaded from the macro word on macro ticks, each field taking a different rotation of the word). In AUTO the field's lamps flicker as the logic rewrites them, which is the documented behaviour of a switch "driven both manually and logically". **RECONSTRUCTED** mapping, **AUTHENTIC** principle.
* The supervisor holds the six slaving bits (0→1, 0→2, 0→3, 1→2, 1→3, 2→3) in an 8-bit feedback shift register (two cascaded 4-bit stages) clocked by clock A divided by a modulus. **RECONSTRUCTED.**
* The panel is time-shared: the UI shows one orchestra's switches at a time, with an orchestra selector, as the hardware did (p. 12). **AUTHENTIC.** The as-built panel had 291 switches (Martirano); its exact layout is undocumented, so the software panel's layout is **RECONSTRUCTED** from the fields above.
* Martirano's "zoom lens" (macro to micro) is realised as four zoom levels in the UI: Supervisor, Orchestra (macro), Sequence (micro), Sound (module). **RECONSTRUCTED** realisation of a documented idea.

## 6. Control-rate versus audio-rate processes

| Process | Rate in hardware | Rate in software |
|---|---|---|
| Waveshape scan | 640 Hz to 640 kHz counter | Band-limited table at audio rate |
| Write-through noise | counter rate | Sample-and-hold at counter rate (max: sample rate) |
| Mixer, smoother, attenuator | analogue continuous | Per sample |
| Inter-voice modulation | analogue continuous | Per sample, one-sample delay between voices |
| Envelope / PLF slews | analogue continuous; requests asynchronous | Per sample; requests evaluated per sample |
| Duration clocks, lanes, percussion steps | 0.1 to 100 Hz (inferred) | Event-accurate per sample |
| Macro and supervisor ticks | 0.01 to 1 Hz | Event-accurate per sample |
| Spatial gate smoothing | RC, 12 ms | One-pole, updated per sample block of 16 |

## 7. Polyphony and voice allocation

The Sal-Mar has eight fixed voices plus 32 percussion instruments, with **no voice allocation**: voices belong to orchestras and are driven by sequences, not keys. The browser instrument keeps that. Keyboard and MIDI input are mapped onto the *macro* layer (see §8), which is a reconstruction of how a human could enter macro information through touch switches in real time. A direct-play "voice" mode, where keys play voices as an ordinary polysynth, is offered only under **Extensions** (INVENTED, separated from the historical mode).

## 8. User interface and performance controls

**Historical:** a horizontal panel of lit touch switches, no knobs, no keyboard (Martirano: "no moving parts"), with lamps for monitoring the system.

**Modern mapping (RECONSTRUCTED/INVENTED, see `05-authenticity-and-uncertainties.md`):**
* Computer keyboard / MIDI note: sets the selected orchestra's pitch window (macro MSB bits) and transposition, i.e. the operator inserts macro information. Velocity sets the loudness ceiling.
* Left/right arrow keys (or the A to D buttons) select the orchestra on the time-shared panel; MIDI channels 1 to 4 address orchestras A to D directly. Up/down arrows change zoom level. (Number keys are left to the keyboard's sharps.)
* MIDI CC: 1 timbre (sub-audio mixer depth), 74 smoother perturbation, 20 tempo window, 21 spatial rate, 22 glissando depth, 23 crescendo depth, 7 master, 91 spring reverb; pitch bend adds ±2 semitones of transposition.
* Mouse/touch: every switch on the panel; steering M/A per field.

## 9. What can and cannot be faithfully reconstructed

| Area | Status |
|---|---|
| Voice signal chain (wavetable format, DAC weights, mixer law, write modes, filter type and tracking, exponential loudness, squelch, quad splitting) | Faithful to circuit behaviour |
| Envelope generator (8-bit breakpoints, slews, request mechanism) | Faithful |
| Sequence generator (74194 + XOR feedback), window detector, modulus loops | Faithful at logic level |
| Percussion control logic | Faithful; instrument voicings mostly invented |
| Spatial distribution (24 gates, 3-4-5-3-4-5 registers, 6×6 matrix, 12 ms gates) | Faithful logic; 24-speaker room approximated in stereo |
| Clock hierarchy rule | Faithful rule; "slaving" semantics reconstructed |
| Panel layout, the 291-switch assignment, supervisor logic, the macro-to-field patching | Reconstructed from documented blocks |
| Central PRNG length, vowel ROM contents, sub-audio clock ranges, smoother ratio | Reconstructed or invented |
| Exact analogue noise, drift and OTA distortion | Approximated |

No circuit-level accuracy is claimed. There is no surviving recording that isolates a single module, so there is nothing to null-test against; validation (see `06-validation.md`) is against the thesis's stated specifications.
