import type { CallKind } from '@bitlobby/contracts';
import { useCallback } from 'react';
import { useNavigate } from 'react-router';
import { errorMessage } from '../../infrastructure/api/http-client';
import { toast } from '../../shared/components/toast';
import { routes } from '../../shared/constants/routes';
import { api } from '../api';
import { useCallStore } from './call.store';

/** Starts a call with friends and opens its page. Resolves to whether it started. */
export function useStartCall(): (kind: CallKind, inviteeIds: string[]) => Promise<boolean> {
  const navigate = useNavigate();
  return useCallback(
    async (kind, inviteeIds) => {
      try {
        const call = await api.calls.create(kind, inviteeIds);
        void useCallStore.getState().join({ callId: call.id }, { camera: kind === 'VIDEO' });
        navigate(routes.call(call.id));
        return true;
      } catch (err) {
        toast.error(errorMessage(err));
        return false;
      }
    },
    [navigate],
  );
}

/** Rings a friend into the call we are in. */
export async function ringIntoCall(userId: string, name: string): Promise<void> {
  const { callId, applyCall } = useCallStore.getState();
  if (!callId) return;
  try {
    applyCall(await api.calls.invite(callId, userId));
    toast.info(`Ringing ${name}…`);
  } catch (err) {
    toast.error(errorMessage(err));
  }
}
