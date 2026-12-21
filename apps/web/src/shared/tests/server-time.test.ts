import { describe, expect, it } from 'vitest';
import { offsetFrom } from '../utilities/server-time';

describe('offsetFrom', () => {
  it('uses the midpoint of the fastest round trip', () => {
    // Device clock 10s behind the server; the second sample has the least network noise.
    expect(
      offsetFrom([
        { sentAt: 1000, receivedAt: 1400, serverNow: 11300 },
        { sentAt: 2000, receivedAt: 2040, serverNow: 12020 },
        { sentAt: 3000, receivedAt: 3200, serverNow: 13050 },
      ]),
    ).toBe(10000);
  });

  it('returns null without samples, so the previous offset is kept', () => {
    expect(offsetFrom([])).toBeNull();
  });
});
