import { PlatformEvents, type CallStateDto } from '@bitlobby/contracts';
import { useEffect } from 'react';
import { emitCommand } from '../../infrastructure/socket/socket-client';
import { useOnConnect } from '../../infrastructure/socket/use-socket-event';
import { useCallStore } from './call.store';

/**
 * Marks a game room as the page's call context (shows "Join call" and who is
 * in it). The call has its own lifetime: navigating away, leaving the room or
 * finishing the game keeps it running.
 */
export function useCallRoom(roomId: string | undefined): void {
  useEffect(() => {
    if (!roomId) return;
    const { setContext, loadConfig } = useCallStore.getState();
    setContext(roomId);
    void loadConfig();
    return () => {
      if (useCallStore.getState().contextRoomId === roomId) useCallStore.getState().setContext(null);
    };
  }, [roomId]);

  useOnConnect(() => {
    if (!roomId) return;
    emitCommand<CallStateDto>(PlatformEvents.call.status, { roomId })
      .then((state) => useCallStore.getState().applyState(state))
      .catch(() => undefined);
  }, [roomId]);
}
