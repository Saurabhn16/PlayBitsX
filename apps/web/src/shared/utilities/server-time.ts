let offset = 0;

/** Current server time (epoch ms), so countdowns to server deadlines ignore a wrong device clock. */
export function serverNow(): number {
  return Date.now() + offset;
}

export function setServerClockOffset(ms: number): void {
  offset = ms;
}

export interface ClockSample {
  sentAt: number;
  receivedAt: number;
  serverNow: number;
}

/** Clock offset from the sample with the shortest round trip (the least network noise). */
export function offsetFrom(samples: readonly ClockSample[]): number | null {
  const best = [...samples].sort((a, b) => a.receivedAt - a.sentAt - (b.receivedAt - b.sentAt))[0];
  return best ? best.serverNow - (best.sentAt + best.receivedAt) / 2 : null;
}
