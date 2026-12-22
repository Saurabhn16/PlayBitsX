import { usePreferences } from '../preferences';

export type SoundName = 'turn' | 'move' | 'call' | 'capture' | 'win' | 'lose' | 'tick' | 'error' | 'ring';

/** [frequency Hz, start s, duration s, waveform] — short synthesized cues, no audio files to ship. */
type Note = readonly [number, number, number, OscillatorType?];

const CUES: Record<SoundName, readonly Note[]> = {
  turn: [
    [660, 0, 0.12],
    [880, 0.1, 0.18],
  ],
  move: [[440, 0, 0.07, 'triangle']],
  call: [
    [523, 0, 0.09, 'triangle'],
    [784, 0.07, 0.12, 'triangle'],
  ],
  capture: [
    [330, 0, 0.08, 'square'],
    [220, 0.07, 0.14, 'square'],
  ],
  win: [
    [523, 0, 0.14],
    [659, 0.12, 0.14],
    [784, 0.24, 0.14],
    [1047, 0.36, 0.3],
  ],
  lose: [
    [392, 0, 0.18, 'triangle'],
    [330, 0.16, 0.18, 'triangle'],
    [262, 0.32, 0.32, 'triangle'],
  ],
  tick: [[1200, 0, 0.03, 'square']],
  error: [[180, 0, 0.16, 'sawtooth']],
  ring: [
    [587, 0, 0.18],
    [784, 0.2, 0.18],
    [587, 0.5, 0.18],
    [784, 0.7, 0.28],
  ],
};

let context: AudioContext | null = null;
let ducked: () => boolean = () => false;

/** The platform tells sounds when to play quieter (e.g. during a voice call). */
export function setSoundDucking(isDucked: () => boolean): void {
  ducked = isDucked;
}

/** Browsers refuse sound and vibration until the user has interacted with the page. */
const activated = () => typeof navigator === 'undefined' || navigator.userActivation?.hasBeenActive !== false;

function audio(): AudioContext | null {
  if (typeof window === 'undefined' || !('AudioContext' in window) || !activated()) return null;
  context ??= new AudioContext();
  // Browsers start audio suspended until the page has had a user gesture.
  if (context.state === 'suspended') void context.resume().catch(() => undefined);
  return context;
}

/** Plays a cue at the player's volume; quieter while they are on a call. */
export function playSound(name: SoundName): void {
  const { sound, volume } = usePreferences.getState();
  if (!sound || volume <= 0) return;
  const ctx = audio();
  if (!ctx) return;
  const level = volume * (ducked() ? 0.5 : 1) * 0.25;
  const start = ctx.currentTime + 0.01;
  for (const [frequency, offset, duration, type = 'sine'] of CUES[name]) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0, start + offset);
    gain.gain.linearRampToValueAtTime(level, start + offset + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + offset + duration);
    osc.connect(gain).connect(ctx.destination);
    osc.start(start + offset);
    osc.stop(start + offset + duration + 0.02);
  }
}

export function vibrate(pattern: number | number[]): void {
  if (usePreferences.getState().vibration && typeof navigator !== 'undefined' && 'vibrate' in navigator && activated()) navigator.vibrate(pattern);
}
