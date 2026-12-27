/**
 * Synthesised sound effects.
 *
 * Every effect is a few oscillator notes rather than an audio file: nothing to
 * download, nothing to decode, and it keeps working offline. The AudioContext
 * is created on first play, which always follows a click or key press, because
 * browsers only allow audio to start from a gesture.
 */

let context = null;

function audio() {
  if (context) return context;
  const Ctor = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  if (!Ctor) return null;
  try {
    context = new Ctor();
  } catch {
    return null;
  }
  return context;
}

/** One enveloped note; `to` turns it into a slide over its length. */
function tone(ctx, { freq, at = 0, length = 0.12, gain = 0.08, type = 'sine', to = null }) {
  const t0 = ctx.currentTime + at;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, t0 + length);
  // A short attack keeps the first sample from clicking; the exponential decay
  // is what makes the note sound struck rather than held.
  amp.gain.setValueAtTime(0.0001, t0);
  amp.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + length);
  osc.connect(amp);
  amp.connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + length + 0.02);
}

const EFFECTS = {
  /** A right digit goes in: one soft pluck. */
  place(ctx) {
    tone(ctx, { freq: 587.33, length: 0.12, gain: 0.08 });
    tone(ctx, { freq: 1174.66, length: 0.06, gain: 0.025 });
  },
  /** A pencil mark toggles: a quieter, higher tick. */
  note(ctx) {
    tone(ctx, { freq: 880, length: 0.05, gain: 0.04, type: 'triangle' });
  },
  /** A wrong digit: two low notes falling, plainly different from a place. */
  wrong(ctx) {
    tone(ctx, { freq: 196, length: 0.13, gain: 0.1, type: 'triangle' });
    tone(ctx, { freq: 155.56, at: 0.11, length: 0.18, gain: 0.1, type: 'triangle' });
  },
  /** Something is cleared: a short downward slide. */
  erase(ctx) {
    tone(ctx, { freq: 440, to: 220, length: 0.1, gain: 0.05, type: 'triangle' });
  },
  /** A hint arrives: a gentle two-note chime. */
  hint(ctx) {
    tone(ctx, { freq: 783.99, length: 0.09, gain: 0.05 });
    tone(ctx, { freq: 1046.5, at: 0.09, length: 0.14, gain: 0.05 });
  },
  /** The puzzle is solved: a rising C-major arpeggio. */
  win(ctx) {
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, n) =>
      tone(ctx, { freq, at: n * 0.11, length: n === 3 ? 0.42 : 0.13, gain: 0.08 }),
    );
  },
};

/** Play a named effect. Unknown names and missing audio support are no-ops. */
export function playSound(name) {
  const effect = EFFECTS[name];
  if (!effect) return;
  const ctx = audio();
  if (!ctx) return;
  if (ctx.state === 'suspended') ctx.resume?.();
  effect(ctx);
}
