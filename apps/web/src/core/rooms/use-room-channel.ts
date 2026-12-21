import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { PlatformEvents, type RoomDto, type RoomKickedPayload } from '@bitlobby/contracts';
import { emitCommand } from '../../infrastructure/socket/socket-client';
import { useOnConnect, useSocketEvent } from '../../infrastructure/socket/use-socket-event';
import { toast } from '../../shared/components/toast';
import { api } from '../api';
import { routes } from '../../shared/constants/routes';

/** Live room state: subscribes on every (re)connect and applies `room:updated`. */
export function useRoomChannel(roomId: string, onError?: (err: Error) => void) {
  const [room, setRoom] = useState<RoomDto | null>(null);
  const navigate = useNavigate();

  // Show the room straight away over HTTP; the socket snapshot (fresher) wins if it came first.
  useEffect(() => {
    let live = true;
    api.rooms.get(roomId).then(
      (r) => live && setRoom((current) => current ?? r),
      () => undefined, // the socket subscribe reports access errors
    );
    return () => {
      live = false;
    };
  }, [roomId]);

  useOnConnect(() => {
    emitCommand<RoomDto>(PlatformEvents.room.subscribe, { roomId }).then(setRoom, (err: Error) => onError?.(err));
    return () => {
      void emitCommand(PlatformEvents.room.unsubscribe, { roomId }).catch(() => undefined);
    };
  });
  useSocketEvent<RoomDto>(PlatformEvents.room.updated, (next) => {
    if (next.id === roomId) setRoom(next);
  });
  useSocketEvent<RoomKickedPayload>(PlatformEvents.room.kicked, (payload) => {
    if (payload.roomId !== roomId) return;
    toast.error('You were removed from the room');
    navigate(routes.home);
  });

  return { room, setRoom };
}
