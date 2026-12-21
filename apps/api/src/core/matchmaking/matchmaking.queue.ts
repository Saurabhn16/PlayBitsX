export interface QueueEntry {
  userId: string;
  socketId: string;
  gameId: string;
  playerCount: number;
  queuedAt: number;
}

const bucketKey = (gameId: string, playerCount: number) => `${gameId}:${playerCount}`;

/**
 * FIFO matchmaking buckets per (game, desired player count). A bucket that
 * reaches its player count yields a match. One entry per user at a time.
 * Pure data structure: no I/O, no locking (callers serialise access).
 */
export class MatchmakingQueue {
  private readonly buckets = new Map<string, QueueEntry[]>();
  private readonly byUser = new Map<string, QueueEntry>();

  entryFor(userId: string): QueueEntry | undefined {
    return this.byUser.get(userId);
  }

  enqueue(entry: QueueEntry): { matched: QueueEntry[] | null; bucket: QueueEntry[] } {
    if (this.byUser.has(entry.userId)) throw new Error(`${entry.userId} is already queued`);
    const key = bucketKey(entry.gameId, entry.playerCount);
    const bucket = this.buckets.get(key) ?? [];
    bucket.push(entry);
    this.buckets.set(key, bucket);
    this.byUser.set(entry.userId, entry);

    if (bucket.length < entry.playerCount) return { matched: null, bucket: [...bucket] };
    const matched = bucket.splice(0, entry.playerCount);
    for (const m of matched) this.byUser.delete(m.userId);
    if (bucket.length === 0) this.buckets.delete(key);
    return { matched, bucket: [...bucket] };
  }

  /** Removes a user; returns the remaining entries of the bucket they left. */
  removeUser(userId: string): QueueEntry[] | null {
    const entry = this.byUser.get(userId);
    if (!entry) return null;
    this.byUser.delete(userId);
    const key = bucketKey(entry.gameId, entry.playerCount);
    const bucket = (this.buckets.get(key) ?? []).filter((e) => e.userId !== userId);
    if (bucket.length) this.buckets.set(key, bucket);
    else this.buckets.delete(key);
    return bucket;
  }

  /** Removes whatever entry the socket owns (disconnect). */
  removeSocket(socketId: string): { userId: string; remaining: QueueEntry[] } | null {
    for (const entry of this.byUser.values()) {
      if (entry.socketId === socketId) return { userId: entry.userId, remaining: this.removeUser(entry.userId) ?? [] };
    }
    return null;
  }

  size(): number {
    return this.byUser.size;
  }

  clear(): void {
    this.buckets.clear();
    this.byUser.clear();
  }
}
