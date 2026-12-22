import { useState, type FormEvent } from 'react';
import { api } from '../../core/api';
import { AlertSettings } from '../../core/alerts/AlertSettings';
import { useAuthStore, useCurrentUser } from '../../core/auth/auth.store';
import { errorMessage } from '../../infrastructure/api/http-client';
import { toast } from '../../shared/components/toast';
import { Avatar, Button, Card, Input } from '../../shared/components/ui';
import { cn } from '../../shared/utilities/format';
import { BlockedPlayers } from '../profile/BlockedPlayers';

const COLORS = ['#6366f1', '#ec4899', '#f59e0b', '#10b981', '#06b6d4', '#8b5cf6', '#ef4444', '#84cc16'];

export function SettingsPage() {
  const user = useCurrentUser();
  const setUser = useAuthStore((s) => s.setUser);
  const [displayName, setDisplayName] = useState(user.displayName);
  const [bio, setBio] = useState(user.bio ?? '');
  const [avatarColor, setAvatarColor] = useState(user.avatarColor);
  const [busy, setBusy] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      setUser(await api.profiles.updateMe({ displayName, bio: bio.trim() || null, avatarColor }));
      toast.success('Profile saved');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <h1 className="text-2xl font-bold">Settings</h1>
      <Card title="Profile">
        <form onSubmit={save} className="space-y-4">
          <div className="flex items-center gap-4">
            <Avatar user={{ ...user, displayName, avatarColor }} size={56} />
            <div className="flex flex-wrap gap-2">
              {COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={`Colour ${c}`}
                  onClick={() => setAvatarColor(c)}
                  className={cn('h-7 w-7 rounded-full border-2', c === avatarColor ? 'border-white' : 'border-transparent')}
                  style={{ background: c }}
                />
              ))}
            </div>
          </div>
          <Input label="Display name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={32} required />
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-muted">Bio</span>
            <textarea
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              maxLength={280}
              rows={3}
              className="w-full rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm outline-none focus:border-indigo-400"
            />
          </label>
          <p className="text-xs text-muted">
            Signed in as {user.email} (@{user.username})
          </p>
          <Button type="submit" busy={busy}>
            Save
          </Button>
        </form>
      </Card>
      <AlertSettings />
      <BlockedPlayers />
    </div>
  );
}
