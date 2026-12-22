import type { UserSummary } from '@bitlobby/contracts';
import { api } from '../../core/api';
import { useFriendsStore } from '../../core/friends/friends.store';
import { errorMessage } from '../../infrastructure/api/http-client';
import { toast } from '../../shared/components/toast';
import { Avatar, Button, Card, EmptyState } from '../../shared/components/ui';
import { useResource } from '../../shared/hooks/use-resource';

/** Asks first, then blocks. Resolves to whether the player is now blocked. */
export async function blockPlayer(user: UserSummary): Promise<boolean> {
  const question = `Block ${user.displayName}? You will no longer be friends, and neither of you can call, invite or find the other.`;
  if (!window.confirm(question)) return false;
  return change(() => api.blocks.block(user.id), `${user.displayName} is blocked`);
}

export const unblockPlayer = (user: UserSummary) => change(() => api.blocks.unblock(user.id), `${user.displayName} is unblocked`);

async function change(action: () => Promise<void>, success: string): Promise<boolean> {
  try {
    await action();
    toast.success(success);
    void useFriendsStore.getState().load().catch(() => undefined);
    return true;
  } catch (err) {
    toast.error(errorMessage(err));
    return false;
  }
}

/** Settings card listing the players you blocked. */
export function BlockedPlayers() {
  const blocked = useResource(() => api.blocks.list(), []);
  if (!blocked.data) return null;
  return (
    <Card title="Blocked players">
      {blocked.data.length === 0 && <EmptyState>You haven't blocked anyone. You can block a player from their profile.</EmptyState>}
      <ul className="space-y-1">
        {blocked.data.map((user) => (
          <li key={user.id} className="flex items-center gap-3">
            <Avatar user={user} size={30} />
            <span className="min-w-0 flex-1 truncate text-sm">{user.displayName}</span>
            <Button size="sm" variant="secondary" className="min-h-9" onClick={async () => (await unblockPlayer(user)) && void blocked.reload()}>
              Unblock
            </Button>
          </li>
        ))}
      </ul>
    </Card>
  );
}
