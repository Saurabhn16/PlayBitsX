import type { BingoCall, BingoStateSync } from '@bitlobby/contracts/games/bingo';
import { create } from 'zustand';

export interface BingoFeedItem {
  id: string;
  text: string;
  tone: 'info' | 'good' | 'warn';
}

interface BingoSessionState {
  sessionId: string | null;
  sync: BingoStateSync | null;
  /** Number of the most recent call, for the highlight animation. */
  lastCall: BingoCall | null;
  feed: BingoFeedItem[];
  reset(sessionId: string): void;
  /** Applies a server snapshot unless it is older than the one held. */
  applySync(sync: BingoStateSync): boolean;
  setLastCall(call: BingoCall): void;
  pushFeed(item: Omit<BingoFeedItem, 'id'>): void;
}

let feedId = 0;

export const useBingoStore = create<BingoSessionState>((set, get) => ({
  sessionId: null,
  sync: null,
  lastCall: null,
  feed: [],
  reset(sessionId) {
    set({ sessionId, sync: null, lastCall: null, feed: [] });
  },
  applySync(sync) {
    const { sessionId, sync: current } = get();
    if (sync.sessionId !== sessionId) return false;
    if (current && sync.version < current.version) return false;
    set({ sync });
    return true;
  },
  setLastCall(call) {
    set({ lastCall: call });
  },
  pushFeed(item) {
    set({ feed: [{ ...item, id: String(++feedId) }, ...get().feed].slice(0, 30) });
  },
}));
