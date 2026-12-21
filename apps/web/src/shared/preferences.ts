import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface AlertPreferences {
  /** Game sounds on/off and their volume (0–1). */
  sound: boolean;
  volume: number;
  /** Short vibration when it becomes your turn (phones). */
  vibration: boolean;
  /** System notification when it becomes your turn while the tab is in the background. */
  turnNotifications: boolean;
}

interface PreferencesState extends AlertPreferences {
  update(patch: Partial<AlertPreferences>): void;
}

/** Per-device alert settings, kept in localStorage. */
export const usePreferences = create<PreferencesState>()(
  persist(
    (set) => ({
      sound: true,
      volume: 0.6,
      vibration: true,
      turnNotifications: false,
      update: (patch) => set(patch),
    }),
    { name: 'playbits:alerts', version: 1 },
  ),
);
