// Documented constants of the Sal-Mar Construction.
// Source: S. Franco, "Hardware Design of a Real-Time Musical System",
// UIUCDCS-R-74-677, University of Illinois, 1974. Page numbers are the thesis's own.
// Labels: AUTHENTIC / APPROXIMATE / RECONSTRUCTED / INVENTED (see docs/05).

export const N_ORCHESTRAS = 4;            // p.10 AUTHENTIC
export const VOICES_PER_ORCHESTRA = 2;    // p.13 AUTHENTIC
export const PERC_ORCHESTRAS = [0, 2];    // p.13 "two of the orchestras" RECONSTRUCTED (which two)
export const PERC_INSTRUMENTS = 16;       // p.13 AUTHENTIC

// Waveshape generator (pp.34-35, Figs. 6, 10)
export const WAVE_SAMPLES = 32;           // AUTHENTIC
export const WAVE_LEVELS = 16;            // 4 bits, AUTHENTIC
// Diode-resistor DAC resistors, MSB first (Fig. 10). AUTHENTIC.
export const DAC_RESISTORS = [10e3, 20e3, 39e3, 82e3];

// Pitch (pp.25-33)
export const PITCH_BITS = 7;              // AUTHENTIC
export const PITCH_BASE_HZ = 20;          // 640 Hz counter min / 32. APPROXIMATE
export const PITCH_MAX_HZ = 20000;        // Zener clamp ~20 kHz. AUTHENTIC
export const PITCH_ACCURACY = 0.002;      // +/-0.2 %. AUTHENTIC bound
export const EDO_MODES = [12, 16, 20];    // plus variable 16..20. AUTHENTIC

// Mixer (pp.38-41): linear 1..9 V, smooth saturation. AUTHENTIC; knee width APPROXIMATE.
export const MIX_LIN_LO = 1.0;
export const MIX_LIN_HI = 9.0;
export const KNEE = 0.12;
export const WINDOW_LO = 1.0;             // LM301 window thresholds, p.35. AUTHENTIC
export const WINDOW_HI = 9.0;

// Smoother (Ch. III): 2-pole maximally flat; tracks pitch. Ratio RECONSTRUCTED.
export const SMOOTHER_RATIO = 12;         // corner = 12 x fundamental by default
export const SMOOTHER_Q = Math.SQRT1_2;   // AUTHENTIC (maximally flat)

// Attenuator (pp.53-60)
export const ATTEN_RANGE_DB = 50;         // AUTHENTIC
export const SQUELCH_V = 0.03;            // "a few tens of millivolts". APPROXIMATE

// Envelope generator (pp.61-66)
export const ATTACK_MIN_VPS = 1;          // 1 V/s .. 1 V/ms. AUTHENTIC
export const ATTACK_MAX_VPS = 1000;
export const DECAY_FACTOR = 2;            // decays one octave faster. AUTHENTIC

// Distribution (Ch. VI)
export const N_SPEAKERS = 24;             // AUTHENTIC
export const REGISTER_LENGTHS = [3, 4, 5, 3, 4, 5]; // Fig. 27. AUTHENTIC
export const GATE_TAU = 0.012;            // 12 ms. AUTHENTIC

// Percussion (Ch. V)
export const PERC_TRIGGER_S = 0.001;      // 1 ms one-shot. AUTHENTIC

// Clocks (RECONSTRUCTED range from 1-100 Hz micro / 0.01-1 Hz macro rates, pp.9, 84)
export const CLOCK_BASE_HZ = 0.1;
export const CLOCK_MAX_HZ = 100;
