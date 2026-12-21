import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import type { RoomDto } from '@bitlobby/contracts';
import { errorMessage } from '../../../infrastructure/api/http-client';
import { toast } from '../../../shared/components/toast';
import { Avatar, Button, Card, EmptyState } from '../../../shared/components/ui';
import { routes } from '../../../shared/constants/routes';
import { timeAgo } from '../../../shared/utilities/format';
import { api } from '../../api';
import { useFriendsStore } from '../../friends/friends.store';
import { useGameModules } from '../../game-sessions/game-modules';
import { useInvitationsStore } from '../invitations.store';

export function IncomingInvitations() {
  const { incoming, load, remove } = useInvitationsStore();
  const modules = useGameModules();
  const navigate = useNavigate();

  useEffect(() => {
    void load().catch(() => undefined);
  }, [load]);

  if (incoming.length === 0) return null;

  return (
    <Card title="Invitations">
      <div className="space-y-2">
        {incoming.map((i) => (
          <div key={i.id} className="flex items-center gap-3 rounded-xl bg-surface-2 p-3">
            <Avatar user={i.inviter} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm">
                <b>{i.inviter.displayName}</b> invited you to {modules.get(i.gameId)?.displayName ?? i.gameId}
              </p>
              <p className="text-xs text-muted">
                {i.roomName} · {timeAgo(i.createdAt)}
              </p>
            </div>
            <Button
              size="sm"
              onClick={async () => {
                try {
                  const { roomId } = await api.invitations.accept(i.id);
                  remove(i.id);
                  navigate(routes.room(roomId));
                } catch (err) {
                  toast.error(errorMessage(err));
                  remove(i.id);
                }
              }}
            >
              Join
            </Button>
            <Button size="sm" variant="ghost" onClick={() => api.invitations.decline(i.id).finally(() => remove(i.id))}>
              Decline
            </Button>
          </div>
        ))}
      </div>
    </Card>
  );
}

/** Friends who are online and not yet in the room, with an invite button. */
export function InviteFriends({ room }: { room: RoomDto }) {
  const { friends, loaded, load } = useFriendsStore();
  const [sent, setSent] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!loaded) void load().catch(() => undefined);
  }, [loaded, load]);

  const memberIds = new Set(room.members.map((m) => m.user.id));
  const candidates = friends.filter((f) => !memberIds.has(f.user.id));
  const full = room.members.length >= room.maxPlayers;

  return (
    <Card title="Invite friends">
      {candidates.length === 0 && <EmptyState>No friends to invite yet.</EmptyState>}
      <div className="space-y-1">
        {candidates.map((f) => (
          <div key={f.user.id} className="flex items-center gap-3 px-1 py-1">
            <Avatar user={f.user} size={28} presence={f.presence} />
            <span className="flex-1 truncate text-sm">{f.user.displayName}</span>
            <Button
              size="sm"
              variant="secondary"
              disabled={full || sent.has(f.user.id) || room.status !== 'LOBBY'}
              onClick={async () => {
                try {
                  await api.invitations.create(room.id, f.user.id);
                  setSent(new Set(sent).add(f.user.id));
                  toast.success(`Invited ${f.user.displayName}`);
                } catch (err) {
                  toast.error(errorMessage(err));
                }
              }}
            >
              {sent.has(f.user.id) ? 'Invited' : 'Invite'}
            </Button>
          </div>
        ))}
      </div>
    </Card>
  );
}
