import { useState, type ReactNode } from 'react';
import { playSound, vibrate } from '../../shared/audio/sounds';
import { Button, Card } from '../../shared/components/ui';
import { usePreferences } from '../../shared/preferences';

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: ReactNode; checked: boolean; onChange(v: boolean): void }) {
  return (
    <label className="flex items-start justify-between gap-4">
      <span>
        <span className="block text-sm font-medium">{label}</span>
        {hint && <span className="block text-xs text-muted">{hint}</span>}
      </span>
      <input type="checkbox" role="switch" className="mt-1 h-5 w-5 accent-indigo-500" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

/** Sounds, vibration and your-turn notifications, saved on this device. */
export function AlertSettings() {
  const prefs = usePreferences();
  const canNotify = typeof window !== 'undefined' && 'Notification' in window;
  const canVibrate = typeof navigator !== 'undefined' && 'vibrate' in navigator;
  const [permission, setPermission] = useState(canNotify ? Notification.permission : 'denied');

  async function setNotifications(on: boolean) {
    if (on && canNotify && Notification.permission === 'default') setPermission(await Notification.requestPermission());
    prefs.update({ turnNotifications: on && (!canNotify || Notification.permission === 'granted') });
  }

  return (
    <Card title="Game alerts">
      <div className="space-y-4" data-testid="alert-settings">
        <Toggle label="Sounds" hint="Your turn, moves and results" checked={prefs.sound} onChange={(sound) => prefs.update({ sound })} />
        <div className="flex items-center gap-3">
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            aria-label="Volume"
            disabled={!prefs.sound}
            value={prefs.volume}
            onChange={(e) => prefs.update({ volume: Number(e.target.value) })}
            className="flex-1 accent-indigo-500"
          />
          <Button variant="secondary" size="sm" disabled={!prefs.sound} onClick={() => playSound('turn')}>
            Test
          </Button>
        </div>
        {canVibrate && (
          <Toggle
            label="Vibrate on your turn"
            checked={prefs.vibration}
            onChange={(vibration) => {
              prefs.update({ vibration });
              if (vibration) vibrate(80);
            }}
          />
        )}
        <Toggle
          label="Notify me when it's my turn"
          hint={
            !canNotify
              ? 'This browser does not support notifications.'
              : permission === 'denied'
                ? 'Notifications are blocked for this site in your browser settings.'
                : 'Only while PlayBits is in a background tab.'
          }
          checked={prefs.turnNotifications}
          onChange={(on) => void setNotifications(on)}
        />
      </div>
    </Card>
  );
}
