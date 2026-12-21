/**
 * Listener-side audio preferences for remote participants. They only change
 * what *this* browser plays; nobody else's microphone is affected.
 */
export interface ParticipantAudioPref {
  /** 0–2 (0–200%). */
  volume: number;
  muted: boolean;
}

export const MAX_VOLUME = 2;
export const DEFAULT_AUDIO_PREF: ParticipantAudioPref = { volume: 1, muted: false };

export function clampVolume(volume: number): number {
  if (!Number.isFinite(volume)) return 1;
  return Math.min(Math.max(volume, 0), MAX_VOLUME);
}

/** Gain actually applied: global mute and per-person mute win, the volume is kept for later. */
export function effectiveVolume(pref: ParticipantAudioPref | undefined, allMuted: boolean): number {
  const p = pref ?? DEFAULT_AUDIO_PREF;
  return allMuted || p.muted ? 0 : clampVolume(p.volume);
}

export function withVolume(prefs: Record<string, ParticipantAudioPref>, id: string, volume: number) {
  const current = prefs[id] ?? DEFAULT_AUDIO_PREF;
  // Raising the volume of a locally muted person unmutes them, like most players expect.
  return { ...prefs, [id]: { volume: clampVolume(volume), muted: volume > 0 ? false : current.muted } };
}

export function withMuteToggled(prefs: Record<string, ParticipantAudioPref>, id: string) {
  const current = prefs[id] ?? DEFAULT_AUDIO_PREF;
  return { ...prefs, [id]: { ...current, muted: !current.muted } };
}

export const volumePercent = (volume: number) => `${Math.round(clampVolume(volume) * 100)}%`;
