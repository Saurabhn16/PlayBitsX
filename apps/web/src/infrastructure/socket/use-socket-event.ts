import { useEffect, useRef } from 'react';
import { useSocketStore } from './socket-client';

/** Subscribes to a server → client event for the component's lifetime. */
export function useSocketEvent<T>(event: string, handler: (payload: T) => void): void {
  const socket = useSocketStore((s) => s.socket);
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    if (!socket) return;
    const listener = (payload: T) => ref.current(payload);
    socket.on(event, listener);
    return () => {
      socket.off(event, listener);
    };
  }, [socket, event]);
}

/**
 * Runs `effect` on every (re)connection and whenever `deps` change, e.g. to
 * (re)subscribe to channels; the returned cleanup runs before the next run.
 */
export function useOnConnect(effect: () => void | (() => void), deps: unknown[] = []): void {
  const socket = useSocketStore((s) => s.socket);
  const connected = useSocketStore((s) => s.connected);
  const ref = useRef(effect);
  ref.current = effect;
  useEffect(() => {
    if (!socket || !connected) return;
    return ref.current() ?? undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [socket, connected, ...deps]);
}
