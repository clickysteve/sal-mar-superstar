# Phase 7: Experimental extensions

Everything here is **INVENTED**. None of it existed on the Sal-Mar Construction. The extensions live in one module, `web/engine/extensions.js`, attached to the machine only when Options ▸ Experimental Extensions (⌥X) is on; their controls sit in their own hatched strip with their own palette colour. With it off, `machine.extensions` is `null` and the engine runs the historical model; a test checks that switching extensions on and off again leaves the output sample-identical to a machine that never had them.

The idea behind each one is to push an architectural feature of the original a step further, rather than bolt on modern synth features.

## 1. Listening orchestras

An envelope follower (50 ms) on each orchestra's output pushes the **next** orchestra's mixer voltage (A pushes B, B pushes C, C pushes D, D pushes A). Because the Sal-Mar rewrites a waveshape memory whenever the mixer fully silences it, a loud passage in one orchestra drives the next one's mixer through its write windows and makes it **rewrite its timbres**. The orchestras end up changing each other's sound by how loudly they play, a feedback ring through the most distinctive mechanism of the instrument.

Control: *listening orchestras* (0 to 1; the push is up to 10 V per unit of follower level).

## 2. Output-to-smoother feedback

The summed output, soft-clipped, frequency-modulates every voice's smoother corner (up to 4 octaves). Low settings make the filters breathe with the music; high settings produce a self-excited, chaotic filter network in which every voice colours every other.

## 3. Resonant smoother

Lets the 2-pole smoother's Q rise from the historical maximally flat 0.707 to 12. The thesis notes (p. 44) that the undamped smoother becomes a quadrature sine oscillator; this extension approaches that state without claiming to reproduce the circuit.

## 4. Direct play

Turns the computer keyboard and MIDI into a conventional 8-voice polysynth: clocks stop, each key takes the next free voice (oldest stolen), sets its pitch word for 12-tone equal temperament tuned to A440, and drives the loudness envelope generator directly (attack at code 13, release at code 9). The timbre envelope keeps requesting new words by itself, so held notes still drift through the write windows and rewrite their waveshapes. Turning it off restores each voice's previous pitch, tuning and envelope wiring.

## 5. Patch morph

Pick two demo patches and move the slider: continuous parameters (master, reverb, orchestra transposition, level, reverb send, sub-audio depths; per voice transposition, smoother ratio, perturbation, locator, coupling depth, Q) interpolate linearly, while sequences keep running. Discrete settings (fields, modes, memories, lanes) are not morphed; `morphPatches()` takes them from the nearer patch, and `applyContinuous()` applies only the continuous part to the running machine so the morph never resets a sequence.

## Saving

A patch saved with extensions on includes an `extensions` block (`listen`, `feedback`, `resonance`, `directPlay`). Loading such a patch switches extensions on; loading a patch without the block switches them off.
