import { PlatformEvents, type InvitationDto } from '@bitlobby/contracts';
import { create } from 'zustand';
import { registerReset } from '../../infrastructure/state/resettable';
import { useSocketEvent } from '../../infrastructure/socket/use-socket-event';
import { toast } from '../../shared/components/toast';
import { api } from '../api';

interface InvitationsState {
  incoming: InvitationDto[];
  load(): Promise<void>;
  remove(id: string): void;
}

export const useInvitationsStore = create<InvitationsState>((set, get) => ({
  incoming: [],
  async load() {
    set({ incoming: await api.invitations.incoming() });
  },
  remove(id) {
    set({ incoming: get().incoming.filter((i) => i.id !== id) });
  },
}));
registerReset(() => useInvitationsStore.setState({ incoming: [] }));

export function useInvitationsRealtime(currentUserId: string): void {
  useSocketEvent<InvitationDto>(PlatformEvents.invitation.received, (invitation) => {
    toast.info(`${invitation.inviter.displayName} invited you to play`);
    useInvitationsStore.setState((s) => ({ incoming: [invitation, ...s.incoming.filter((i) => i.id !== invitation.id)] }));
  });
  useSocketEvent<InvitationDto>(PlatformEvents.invitation.updated, (invitation) => {
    if (invitation.status !== 'PENDING') useInvitationsStore.getState().remove(invitation.id);
    if (invitation.inviter.id === currentUserId && invitation.status === 'DECLINED') {
      toast.info(`${invitation.invitee.displayName} declined your invitation`);
    }
  });
}
