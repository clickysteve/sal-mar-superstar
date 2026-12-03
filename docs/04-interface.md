# Interface design: showing the machine, not its front panel

The Sal-Mar's own interface was a long horizontal panel of lit touch switches, time-shared among four orchestras, with no knobs and no keyboard. A performer saw lamps and heard 24 loudspeakers; almost everything that made the sound (wavetables being rewritten in the dark, shift registers cycling, clocks resetting one another) was invisible. The browser instrument keeps the panel, because steering through it *is* the instrument, but surrounds it with views that expose what the panel controlled.

The organising idea is Martirano's own description of the panel as a "zoom lens" from macro to micro parameters. There are four zoom levels (up/down arrow keys):

| Zoom | What you see | What it reveals |
|---|---|---|
| **Supervisor** | The four clocks as boxes that invert on each tick; arcs for the six legal slaving pairs (lower to higher only, Fig. 2), lit when active; each orchestra's macro register; the eight voices with their current note, write mode and level; the percussion instruments lighting as they are struck; the supervisor register; the 24-speaker ring with each orchestra's gate levels | How four independent tempi become one texture; who is resetting whom; where the sound is in the room |
| **Orchestra** | The time-shared touch-switch panel of one orchestra: every field as a row of lamps plus an M/A steering switch; the clock's 32-step sub-audio waveshape with its scan position; the macro generator's state and feedback taps | The documented principle that each switch is driven *either* by the operator *or* by logic: fields in A flicker as the macro generator rewrites them |
| **Sequence** | Every lane of the orchestra (tempo; per voice pitch, rhythm, loudness level and rate, timbre level and rate) as a 16-cell recirculating memory with its modulus boundary, read head, generator register, window and rejected words; how the 7-bit pitch word is assembled from 3 macro and 4 micro bits; a live **state graph** of the selected feedback generator | Why a sequence has the period it has: the graph shows all 16 states, the cycles the current feedback taps create, and which cycle the register is in, so changing one tap visibly rewires the sequence |
| **Sound** | Each voice of the orchestra as its signal chain: pitch word, exponential converter, counter ring, memories A and B (B drawn inverted, as wired), the mixer voltage against its 1 V and 9 V write windows, the mixed staircase and the smoothed waveform, the smoother's response against the voice's harmonics, the loudness envelope history, the locator position | The hidden mechanism of the instrument: a memory in a dashed, hatched frame is being rewritten *because* the mixer has silenced it; when the mixer swings back, a new timbre fades in |

Design rules followed:

* **Lamps, not knobs, for the digital layer.** Every steerable field is a row of bit lamps; clicking toggles a bit. Continuous analogue settings that a performer would have set up rather than played (smoother ratio, locator, sub-audio depths) are sliders on the side.
* **Every claim is tagged.** Small AUTH / APPROX / RECON / INV tags next to controls say how much of that control is documented (see `05-authenticity-and-uncertainties.md`).
* **Animation shows causality, not decoration.** Clock boxes invert on ticks, macro lamps are framed on macro ticks, memories are hatched while written, dashed connectors in the Sound view move with the voice's level.
* **Direct manipulation where the hardware allowed it.** Drag on a memory to draw a waveshape, on the clock bars to draw the sub-audio waveshape, on a lane cell to set its value, on the locator square to place a voice.
* **No direct note playing in historical mode.** Keys give macro information (transposition and a phrase restart) to the orchestra on the panel; a polysynth mode exists only under Extensions.

## In the Slop Factory's clothes

The interface follows EMMM's visual language and the family's conventions (details in `08-slop-factory-integration.md`):

* Each level is a set of **windows** with title tabs: the drawings sit in one, the controls that act on them in others beside it (below it on a narrow screen).
* The **time-shared panel stays the centre**: the A to D buttons and ← → switch which orchestra the panel, the sequence lanes and the signal chains show, and the windows take that orchestra's palette area.
* **1-bit first.** The default palette, Classic, is black and white. Orchestras are told apart by letter and mark shape (A square, B circle, C diamond, D triangle), lamps are framed squares, dither marks the macro bits of the pitch word and the bits of the supervisor register that are not slaving bits, hatching marks a memory being written and the mixer's write windows. Other palettes (View ▸ Palette…) colour each orchestra.
* **One status line** at the bottom: the patch's description, or what just happened (a save, an undo, a refused file, a MIDI port), and the key to the authenticity labels.
* **The keyboard still steers.** Plain keys belong to the machine (macro information, orchestra, level, octave, panic, sound); application commands need ⌘ or ⌥.
