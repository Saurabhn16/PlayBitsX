import { useEffect, useState } from 'react';
import { useSocketEvent } from './use-socket-event';

/**
 * The latest state snapshot a game pushes for one session, ignoring any that
 * arrive out of order (older version). Resets when the session changes.
 */
export function useGameSync<T extends { sessionId: string; version: number }>(event: string, sessionId: string): T | null {
  const [sync, setSync] = useState<T | null>(null);
  useEffect(() => {
    setSync(null);
  }, [sessionId]);
  useSocketEvent<T>(event, (next) => {
    if (next.sessionId !== sessionId) return;
    setSync((current) => (current && current.sessionId === sessionId && next.version < current.version ? current : next));
  });
  return sync?.sessionId === sessionId ? sync : null;
}
