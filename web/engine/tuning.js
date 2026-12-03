import { PITCH_BASE_HZ, PITCH_MAX_HZ, CLOCK_BASE_HZ, CLOCK_MAX_HZ } from './constants.js';

// Pitch voltage (1 V/oct over 0..10 V, thesis pp.25-27). A 7-bit word is
// divided into equal steps of 1/edo volt. edo is 12, 16, 20 or any value
// between 16 and 20 (AUTHENTIC). Transposition and FM add volts (AUTHENTIC inputs).
export function pitchVolts(word, edo, transposeV = 0, fmV = 0) {
  return word / edo + transposeV + fmV;
}

export function voltsToHz(v) {
  const f = PITCH_BASE_HZ * Math.pow(2, v);
  return f > PITCH_MAX_HZ ? PITCH_MAX_HZ : f;
}

export function pitchToHz(word, edo, transposeV = 0, fmV = 0) {
  return voltsToHz(pitchVolts(word, edo, transposeV, fmV));
}

// Duration clock (RECONSTRUCTED): 7-bit word, 12 steps per octave from 0.1 Hz.
export function clockWordToHz(word) {
  const f = CLOCK_BASE_HZ * Math.pow(2, word / 12);
  return f > CLOCK_MAX_HZ ? CLOCK_MAX_HZ : f;
}

// Inverse helper for UI and MIDI mapping: nearest 7-bit word for a frequency.
export function hzToWord(hz, edo, transposeV = 0) {
  const v = Math.log2(hz / PITCH_BASE_HZ) - transposeV;
  return Math.max(0, Math.min(127, Math.round(v * edo)));
}

export function clampEdo(edo) {
  if (edo === 12) return 12;
  return Math.max(16, Math.min(20, edo));
}
