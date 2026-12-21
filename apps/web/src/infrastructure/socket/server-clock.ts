import { PlatformEvents, type Ack, type ClockSyncDto } from '@bitlobby/contracts';
import type { Socket } from 'socket.io-client';
import { offsetFrom, setServerClockOffset, type ClockSample } from '../../shared/utilities/server-time';

/** Measures the server clock offset over a few round trips; keeps the previous value if none succeed. */
export async function syncServerClock(socket: Socket, rounds = 3): Promise<void> {
  const samples: ClockSample[] = [];
  for (let i = 0; i < rounds && socket.connected; i++) {
    const sentAt = Date.now();
    try {
      const res = (await socket.timeout(5000).emitWithAck(PlatformEvents.clock.sync, {})) as Ack<ClockSyncDto>;
      if (res.ok) samples.push({ sentAt, receivedAt: Date.now(), serverNow: res.data.now });
    } catch {
      // Timed out: use the samples we have.
    }
  }
  const next = offsetFrom(samples);
  if (next !== null) setServerClockOffset(next);
}
