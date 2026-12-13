# Pieces

The demo patches each show one mechanism. The pieces are patches written as music: they choose scales, waveshapes, tempi and rest patterns so that the machine plays something tuneful, while it still varies the music on its own. They live in `web/engine/pieces.js` and appear first in the PATCH menu and in File ▸ Patches.

Nothing in the engine was added for them. Every move is one the machine already has:

| Move | Mechanism | Label |
|---|---|---|
| A scale or melody in a pitch memory | Lanes in LOOP mode recirculate their 16-word memory instead of taking generator output (p.90) | RECONSTRUCTED (lane design) |
| Chosen waveshapes | Waveshape memories loaded with a shape, writes inhibited (C1C2 = 01, pp.35-37) | AUTHENTIC mode |
| Rhythms | Rest memories in LOOP mode; a rest gates the attenuator, so rests articulate notes | RECONSTRUCTED |
| Musical tempo ratios | Duration words 12 steps apart run at double speed; 7 steps apart, at 1.498 : 1 (almost 3 : 2), so voices drift slowly | RECONSTRUCTED clock law |
| One shared pulse | The supervisor's manual slaving matrix restarts the slaves on every tick of the master (p.13) | AUTHENTIC rule |
| Concert pitch | The pitch converter counts up from 20 Hz; a transposition of half a step puts its 12-step grid on A = 440 Hz | APPROXIMATE base frequency |

| Piece | Historical only | The idea |
|---|---|---|
| Hexatonic Drift | yes | A pitch window is 16 steps: an octave and a major third. The augmented scale (C D# E G G# B) maps onto itself under a major third, so one set of memories sounds in key in every window, and the macro generators can re-shape phrase lengths freely. |
| Slendro Clockwork | no | At 20 steps per octave every fourth step is slendro (five equal steps to the octave), and a 16-step window moves exactly four of them, so the piece cannot leave the scale. B and C interlock on one slaved pulse; both percussion ensembles mark the cycle. Its struck notes use the clock-synced envelopes, which are INVENTED. |
| Night Shift | yes | Very slow clocks and loudness ramps, dark smoothers opened by the sub-audio waveshapes, and only pentatonic notes, so any combination of the eight voices is consonant. |
| Clave Machine | yes | B, C and D slaved to A. Ensemble A plays a son clave over a shaker, C a conga tumbao; an A minor bass line, held chords and answering phrases. |
| Tempo Canon | yes | One melody in all four orchestras at tempo ratios 1 : 2 : ½ : 1.5, in four registers (the last a fifth up), drifting apart and meeting again, as in a player-piano canon. |
| Shifting Loops | yes | One pulse, one eight-note cell, but pitch memories recirculating at 16, 15, 14 and 13 steps (and 12, 11, 10 and 9 in the second voices) and rest memories of other lengths, so the pattern slides against itself. |

Each voice starts on the first note of its pitch memory. Patch files now store each voice's current pitch word, so a saved piece, or any patch saved mid-performance, reopens on the notes it was playing. Older patch files without it load as before.

`test/pieces.test.mjs` checks that each 12-step piece sounds only the notes of its scale for 20 seconds, that Slendro Clockwork stays on its 5-step grid, that each voice starts on its first note, and that a saved piece reopens on the same notes. Reference audio for the pieces was recorded when they were written (`test/golden/audio.json`); the ten demo patches still match the references recorded before the Slop Factory integration.
