import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { errorMessage } from '../../../infrastructure/api/http-client';
import { toast } from '../../../shared/components/toast';
import { Avatar, Badge, Button, Card, EmptyState } from '../../../shared/components/ui';
import { routes } from '../../../shared/constants/routes';
import { api } from '../../api';
import { useCallStore } from '../../calls/call.store';
import { CallFriendButtons } from '../../calls/components/CallFriendButtons';
import { NewCallSheet } from '../../calls/components/NewCallSheet';
import { useFriendsStore } from '../friends.store';
import { FriendSearch } from './FriendSearch';

const presenceLabel = { online: 'Online', in_game: 'In a game', offline: 'Offline' } as const;

export function FriendsPanel() {
  const { friends, incoming, outgoing, loaded, load } = useFriendsStore();
  const callsEnabled = useCallStore((s) => s.enabled);
  const [newCall, setNewCall] = useState(false);

  useEffect(() => {
    if (!loaded) void load().catch(() => undefined);
  }, [loaded, load]);

  async function run(action: () => Promise<unknown>, success?: string) {
    try {
      await action();
      if (success) toast.success(success);
      await load();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  const sorted = [...friends].sort((a, b) => Number(b.presence !== 'offline') - Number(a.presence !== 'offline'));

  return (
    <Card title="Friends" action={<Badge>{friends.filter((f) => f.presence !== 'offline').length} online</Badge>}>
      <FriendSearch />
      {callsEnabled && friends.length > 0 && (
        <Button variant="secondary" className="mb-4 min-h-10 w-full" onClick={() => setNewCall(true)}>
          New call
        </Button>
      )}
      {newCall && <NewCallSheet onClose={() => setNewCall(false)} />}

      {incoming.length > 0 && (
        <div className="mb-4 space-y-2">
          <p className="text-xs font-semibold text-muted">Requests</p>
          {incoming.map((r) => (
            <div key={r.id} className="flex items-center gap-2 rounded-lg bg-surface-2 p-2">
              <Avatar user={r.from} size={28} />
              <span className="flex-1 truncate text-sm">{r.from.displayName}</span>
              <Button size="sm" onClick={() => run(() => api.friends.accept(r.id))}>
                Accept
              </Button>
              <Button size="sm" variant="ghost" onClick={() => run(() => api.friends.dismiss(r.id))}>
                ✕
              </Button>
            </div>
          ))}
        </div>
      )}

      <div className="space-y-1">
        {sorted.length === 0 && <EmptyState>Add friends to invite them to games.</EmptyState>}
        {sorted.map((f) => (
          <div key={f.user.id} className="flex items-center rounded-lg pr-1 hover:bg-white/5">
            <Link to={routes.profile(f.user.username)} className="flex min-w-0 flex-1 items-center gap-3 px-2 py-1.5">
              <Avatar user={f.user} size={30} presence={f.presence} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm">{f.user.displayName}</span>
                <span className="block text-xs text-muted">{presenceLabel[f.presence]}</span>
              </span>
            </Link>
            <CallFriendButtons user={f.user} />
          </div>
        ))}
      </div>

      {outgoing.length > 0 && (
        <p className="mt-4 text-xs text-muted">
          Pending: {outgoing.map((r) => r.to.displayName).join(', ')}
        </p>
      )}
    </Card>
  );
}
