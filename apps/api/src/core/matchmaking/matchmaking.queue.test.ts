import { describe, expect, it } from 'vitest';
import { MatchmakingQueue, type QueueEntry } from './matchmaking.queue';

const entry = (userId: string, playerCount = 2, gameId = 'g1'): QueueEntry => ({
  userId,
  socketId: `s-${userId}`,
  gameId,
  playerCount,
  queuedAt: Date.now(),
});

describe('MatchmakingQueue', () => {
  it('matches once a bucket reaches its player count, FIFO', () => {
    const q = new MatchmakingQueue();
    expect(q.enqueue(entry('a', 3)).matched).toBeNull();
    expect(q.enqueue(entry('b', 3)).matched).toBeNull();
    const { matched } = q.enqueue(entry('c', 3));
    expect(matched?.map((m) => m.userId)).toEqual(['a', 'b', 'c']);
    expect(q.size()).toBe(0);
  });

  it('keeps buckets separate by game and player count', () => {
    const q = new MatchmakingQueue();
    q.enqueue(entry('a', 2, 'g1'));
    expect(q.enqueue(entry('b', 3, 'g1')).matched).toBeNull();
    expect(q.enqueue(entry('c', 2, 'g2')).matched).toBeNull();
    expect(q.enqueue(entry('d', 2, 'g1')).matched?.map((m) => m.userId)).toEqual(['a', 'd']);
  });

  it('rejects double queueing and supports leaving / disconnects', () => {
    const q = new MatchmakingQueue();
    q.enqueue(entry('a', 3));
    q.enqueue(entry('b', 3));
    expect(() => q.enqueue(entry('a', 2))).toThrow();
    expect(q.removeUser('a')?.map((e) => e.userId)).toEqual(['b']);
    expect(q.removeSocket('s-b')).toEqual({ userId: 'b', remaining: [] });
    expect(q.size()).toBe(0);
  });
});
