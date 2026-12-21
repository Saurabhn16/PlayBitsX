import { useEffect } from 'react';
import { playSound, vibrate } from '../../shared/audio/sounds';
import { usePreferences } from '../../shared/preferences';

/**
 * When it becomes the player's turn: a chime and a short vibration; if the tab
 * is in the background, a "● Your turn" tab title and (opt-in) a notification.
 */
export function useTurnAlert(myTurn: boolean, gameName: string): void {
  useEffect(() => {
    if (!myTurn) return;
    playSound('turn');
    vibrate(80);

    const original = document.title;
    let notification: Notification | null = null;
    if (document.hidden) {
      document.title = `● Your turn — ${original}`;
      if (usePreferences.getState().turnNotifications && 'Notification' in window && Notification.permission === 'granted') {
        notification = new Notification(`Your turn in ${gameName}`, { tag: 'playbits-turn', body: 'Tap to jump back in.' });
        notification.onclick = () => {
          window.focus();
          notification?.close();
        };
      }
    }
    const onVisible = () => {
      if (document.hidden) return;
      document.title = original;
      notification?.close();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      document.title = original;
      notification?.close();
    };
  }, [myTurn, gameName]);
}
