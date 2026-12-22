import { PlatformEvents, type CallInvitationDto } from '@bitlobby/contracts';
import { create } from 'zustand';
import { useOnConnect, useSocketEvent } from '../../infrastructure/socket/use-socket-event';
import { registerReset } from '../../infrastructure/state/resettable';
import { toast } from '../../shared/components/toast';
import { api } from '../api';

interface CallInvitationsState {
  /** Calls ringing right now, newest first. */
  ringing: CallInvitationDto[];
  load(): Promise<void>;
  add(invitation: CallInvitationDto): void;
  remove(id: string): void;
}

export const useCallInvitationsStore = create<CallInvitationsState>((set, get) => ({
  ringing: [],
  async load() {
    set({ ringing: await api.calls.incoming() });
  },
  add(invitation) {
    set({ ringing: [invitation, ...get().ringing.filter((i) => i.id !== invitation.id)] });
  },
  remove(id) {
    set({ ringing: get().ringing.filter((i) => i.id !== id) });
  },
}));
registerReset(() => useCallInvitationsStore.setState({ ringing: [] }));

/** Keeps incoming calls live and tells the caller how their invitations went. */
export function useCallInvitationsRealtime(currentUserId: string): void {
  const { load, add, remove } = useCallInvitationsStore.getState();
  // The server decides when ringing stops; after an interruption, ask what still rings.
  useOnConnect(() => void load().catch(() => undefined));
  useSocketEvent<CallInvitationDto>(PlatformEvents.call.invited, add);
  useSocketEvent<CallInvitationDto>(PlatformEvents.call.invitationUpdated, (invitation) => {
    if (invitation.status !== 'RINGING') remove(invitation.id);
    if (invitation.inviter.id !== currentUserId) return;
    if (invitation.status === 'DECLINED') toast.info(`${invitation.invitee.displayName} declined the call`);
    if (invitation.status === 'MISSED') toast.info(`${invitation.invitee.displayName} didn't answer`);
  });
}
