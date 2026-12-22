import { MAX_CALL_PARTICIPANTS, type CallKind } from '@bitlobby/contracts';
import { useState } from 'react';
import { Sheet } from '../../../shared/components/sheet';
import { Avatar, Button, EmptyState } from '../../../shared/components/ui';
import { useFriendsStore } from '../../friends/friends.store';
import { useCallStore } from '../call.store';
import { useStartCall } from '../use-start-call';
import { CameraIcon, HeadsetIcon } from './call-icons';

/** Picks several friends and starts a voice or video call with them. */
export function NewCallSheet({ onClose }: { onClose(): void }) {
  const friends = useFriendsStore((s) => s.friends);
  const busyElsewhere = useCallStore((s) => s.status !== 'idle');
  const startCall = useStartCall();
  const [chosen, setChosen] = useState<string[]>([]);
  const [starting, setStarting] = useState<CallKind | null>(null);
  const full = chosen.length >= MAX_CALL_PARTICIPANTS - 1;

  const start = async (kind: CallKind) => {
    setStarting(kind);
    if (await startCall(kind, chosen)) onClose();
    else setStarting(null);
  };

  return (
    <Sheet title={<h2 className="text-lg font-bold">New call</h2>} onClose={onClose}>
      {friends.length === 0 ? (
        <EmptyState>Add friends to call them.</EmptyState>
      ) : (
        <>
          <ul className="space-y-1">
            {friends.map(({ user, presence }) => {
              const checked = chosen.includes(user.id);
              return (
                <li key={user.id}>
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-1 py-1.5 hover:bg-white/5">
                    <Avatar user={user} size={32} presence={presence} />
                    <span className="min-w-0 flex-1 truncate text-sm">{user.displayName}</span>
                    <input
                      type="checkbox"
                      className="h-5 w-5 accent-indigo-500"
                      checked={checked}
                      disabled={!checked && full}
                      onChange={() => setChosen(checked ? chosen.filter((id) => id !== user.id) : [...chosen, user.id])}
                    />
                  </label>
                </li>
              );
            })}
          </ul>
          <div className="sticky -bottom-5 mt-3 space-y-2 bg-surface py-3">
            {busyElsewhere && <p className="text-xs text-amber-300">Starting a new call leaves your current one.</p>}
            <div className="flex gap-2">
              <Button className="min-h-11 flex-1" disabled={chosen.length === 0 || starting !== null} busy={starting === 'VOICE'} onClick={() => void start('VOICE')}>
                <HeadsetIcon /> Voice call
              </Button>
              <Button
                variant="secondary"
                className="min-h-11 flex-1"
                disabled={chosen.length === 0 || starting !== null}
                busy={starting === 'VIDEO'}
                onClick={() => void start('VIDEO')}
              >
                <CameraIcon /> Video call
              </Button>
            </div>
          </div>
        </>
      )}
    </Sheet>
  );
}
