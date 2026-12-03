# Phase 3: The Shortlist

## Scoring

Each criterion scored 1 (poor) to 5 (excellent). "Contribution" asks whether a modern implementation would add something that does not already exist. Scores are judgements based on `01-candidates.md`.

| Candidate | Originality of architecture | Obscurity | Surviving documentation | Feasibility | Sound potential | Visual potential | Real-time performance | Contribution | **Total /40** |
|---|---|---|---|---|---|---|---|---|---|
| **Sal-Mar Construction** | 5 | 5 | 5 | 4 | 4 | 5 | 5 | 5 | **38** |
| **Le Caine Serial Sound Structure Generator** | 4 | 5 | 2 | 3 | 3 | 4 | 4 | 5 | **30** |
| **GROOVE** | 4 | 3 | 4 | 4 | 3 | 3 | 4 | 4 | **29** |
| **MUSYS / EMS Putney** | 4 | 3 | 4 | 3 | 3 | 3 | 3 | 4 | **27** |
| **Subharchord** | 4 | 4 | 3 | 5 | 4 | 3 | 3 | 1 | **27** |
| Triadex Muse | 4 | 2 | 5 | 5 | 2 | 4 | 3 | 1 | 26 |
| Martinetta / Variophon | 4 | 4 | 4 | 5 | 4 | 2 | 4 | 1 | 28 |
| CEMS | 4 | 4 | 2 | 2 | 3 | 4 | 4 | 4 | 27 |
| HYBRID IV | 4 | 5 | 1 | 1 | 3 | 3 | 4 | 5 | 26 |
| Electronium | 5 | 3 | 1 | 1 | 3 | 4 | 4 | 3 | 24 |

The Martinetta scores 28 but is excluded from the top five because the University of Vienna's virtual Martinetta already does the job. The Subharchord ties MUSYS at 27; it stays in fifth place because its sound is so distinctive, while its "contribution" score of 1 is noted honestly.

---

## 1. Sal-Mar Construction (1969 to 1972): the winner

**Why it wins.** It is the only candidate where (a) the architecture is genuinely strange, (b) it has no emulation, and (c) a primary engineering document survives with circuit values, word lengths and control modes. It is the answer to "how the hell did someone come up with this": a 1972 machine with wavetable oscillators whose tables are secretly rewritten by noise while you can't hear them, four orchestras with clocks that can be slaved in a strict hierarchy, shift-register sequences that reprogram other shift-register sequences, and sound that circulates through 24 loudspeakers by shifting bits.

**What a modern recreation lets you do.**
* Touch a lit switch to take a parameter away from the machine, or release it to the logic and watch the light start flickering as the machine drives it (the documented manual/automatic steering).
* Choose an XOR feedback tap pattern for a 4-bit shift register and see the state graph of the 16 possible words: which states form a 15-step cycle, which form short loops, which are dead. Hear the pitch sequence the cycle produces, then reverse shift direction to hear the same family run "backwards" into a different cycle.
* Set a pitch window (3 macro bits) above a micro sequence (4 bits), so a looping 16-step phrase transposes as a block, as Franco specified.
* Slave clock 2 to clocks 0 and 1, so its subdivisions restart on their beats, then hand that slaving decision to the machine.
* Sweep a voice's mixer from wavetable A to B; while A is silent it gets rewritten from the pseudo-random generator, so every sweep lands on a new timbre. Switch to "write-through" mode to inject the generator directly as pitched noise whose colour tracks the note.
* Send a sound round 24 virtual speakers by circulating a bit pattern through six short shift registers whose chaining you rewire on a 6×6 matrix.
* Retune the whole machine from 12 to 16, 20 or any non-integer 16 to 20 tones per octave.

## 2. Le Caine's Serial Sound Structure Generator (1966 to 1970)

**Why second.** The idea is beautiful and unbuilt in software: independent serial cycles of 4 to 13 values for pitch, duration, attack and timbre, with live retrograde, inversion and transposition of the pitch series. But the circuits are undocumented, so any build would be a labelled reinterpretation.

**What a recreation lets you do.** Set four "wheels" of different lengths (say 7 pitches, 5 durations, 4 attacks, 3 timbres) and hear the phrase take 420 events to repeat. Flip the pitch wheel to retrograde-inversion mid-phrase. Transpose the whole series with portamento between rows.

## 3. GROOVE (1968 to 1970)

**Why third.** Well documented and conceptually important: performance gestures recorded as editable "functions of time" at 100 Hz on 14 control lines, then replayed and edited while the analogue voices play. Its novelty today is lower, since DAW automation absorbed the idea.

**What a recreation lets you do.** Record four knob gestures and a 3-D joystick path while a voice plays, then loop them, scale them in time, and edit individual functions with a "conductor" overlay that bends tempo. Running at the original 100 Hz scan rate would make the zipper texture of 1970 audible.

## 4. MUSYS (c. 1969 to 1979)

**Why fourth.** A real, documented language for driving an analogue studio from PDP-8s, with only a non-real-time simulator today. The strangeness is in the language rather than the sound.

**What a recreation lets you do.** Live-code terse 1970s device/data programs (`O1 56 A1 12 E1 13 T1 14`) against emulated EMS-style oscillators and envelope shapers, with the device bus visualised.

## 5. Subharchord (1959 to 1968)

**Why fifth.** Subharmonic division with 16-step ratio switches on four oscillators is distinctive and fully reconstructable, but subharmonic synthesis now exists commercially, so the contribution is small.

**What a recreation lets you do.** Play undertone chords: each key sounds a fundamental and up to four divided tones (f/2 to f/16), with formant filters, giving minor-leaning "undertone" harmonies that no harmonic synthesizer produces.

---

## Decision

The Sal-Mar Construction proceeds to Phase 4. The evidence is strong enough to reconstruct its sound engine at circuit-behaviour level and its control system at the level of documented building blocks, with the panel patching labelled as reconstruction.
