import type { CallKind, UserSummary } from '@bitlobby/contracts';
import { useState } from 'react';
import { Spinner } from '../../../shared/components/ui';
import { useCallStore } from '../call.store';
import { ringIntoCall, useStartCall } from '../use-start-call';
import { CameraIcon, HeadsetIcon } from './call-icons';

const BUTTON = 'flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-lg text-muted hover:bg-white/10 hover:text-ink disabled:opacity-50';

/**
 * Voice and video call buttons for one friend. During a call there is one
 * button instead, which rings them into it, so a tap never drops the call.
 */
export function CallFriendButtons({ user }: { user: UserSummary }) {
  const enabled = useCallStore((s) => s.enabled);
  const callId = useCallStore((s) => s.callId);
  const here = useCallStore((s) => s.call?.people.some((p) => p.user.id === user.id) ?? false);
  const startCall = useStartCall();
  const [busy, setBusy] = useState<CallKind | null>(null);
  if (!enabled || here) return null;

  const run = async (kind: CallKind, action: () => Promise<unknown>) => {
    setBusy(kind);
    await action();
    setBusy(null);
  };

  if (callId) {
    const label = `Ring ${user.displayName} into your call`;
    return (
      <button type="button" className={BUTTON} aria-label={label} title={label} disabled={busy !== null} onClick={() => void run('VOICE', () => ringIntoCall(user.id, user.displayName))}>
        {busy ? <Spinner className="h-4 w-4" /> : <HeadsetIcon />}
      </button>
    );
  }
  return (
    <span className="flex shrink-0">
      {(['VOICE', 'VIDEO'] as const).map((kind) => {
        const label = `${kind === 'VOICE' ? 'Voice' : 'Video'} call ${user.displayName}`;
        return (
          <button key={kind} type="button" className={BUTTON} aria-label={label} title={label} disabled={busy !== null} onClick={() => void run(kind, () => startCall(kind, [user.id]))}>
            {busy === kind ? <Spinner className="h-4 w-4" /> : kind === 'VOICE' ? <HeadsetIcon /> : <CameraIcon />}
          </button>
        );
      })}
    </span>
  );
}
