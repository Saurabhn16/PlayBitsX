import type { CallDto } from '@bitlobby/contracts';
import { Sheet } from '../../../shared/components/sheet';
import { Avatar, Button, EmptyState } from '../../../shared/components/ui';
import { useFriendsStore } from '../../friends/friends.store';
import { ringIntoCall } from '../use-start-call';

const STATUS_TEXT = { RINGING: 'Ringing…', MISSED: "Didn't answer", DECLINED: 'Declined' } as const;

/** Friends who can be rung into the current call. */
export function InviteToCall({ call, onClose }: { call: CallDto; onClose(): void }) {
  const friends = useFriendsStore((s) => s.friends);
  const inCall = new Set(call.people.map((p) => p.user.id));
  const invited = new Map(call.invitees.map((i) => [i.user.id, i.status]));
  const available = friends
    .filter((f) => !inCall.has(f.user.id))
    .sort((a, b) => Number(b.presence !== 'offline') - Number(a.presence !== 'offline'));

  return (
    <Sheet title={<h2 className="text-lg font-bold">Invite to call</h2>} onClose={onClose}>
      {call.locked && <p className="mb-3 text-sm text-amber-300">The call is locked. The host has to unlock it before anyone can be invited.</p>}
      {available.length === 0 ? (
        <EmptyState>{friends.length === 0 ? 'Add friends to call them.' : 'All your friends are already here.'}</EmptyState>
      ) : (
        <ul className="space-y-1">
          {available.map(({ user, presence }) => {
            const status = invited.get(user.id) as keyof typeof STATUS_TEXT | undefined;
            return (
              <li key={user.id} className="flex items-center gap-3 rounded-lg px-1 py-1.5">
                <Avatar user={user} size={32} presence={presence} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">{user.displayName}</span>
                  {status && <span className="block text-xs text-muted">{STATUS_TEXT[status]}</span>}
                </span>
                <Button
                  size="sm"
                  className="min-h-9"
                  disabled={call.locked || status === 'RINGING'}
                  onClick={() => void ringIntoCall(user.id, user.displayName)}
                  aria-label={`Ring ${user.displayName}`}
                >
                  {status && status !== 'RINGING' ? 'Ring again' : 'Ring'}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </Sheet>
  );
}
