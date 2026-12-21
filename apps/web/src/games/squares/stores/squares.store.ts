import type { SquaresStateSync } from '@bitlobby/contracts/games/squares';
import { create } from 'zustand';

export interface SquaresFeedItem {
  id: string;
  text: string;
  tone: 'info' | 'good' | 'warn';
}

interface SquaresSessionState {
  sessionId: string | null;
  sync: SquaresStateSync | null;
  feed: SquaresFeedItem[];
  reset(sessionId: string): void;
  /** Applies a server snapshot unless it is older than the one held. */
  applySync(sync: SquaresStateSync): boolean;
  pushFeed(item: Omit<SquaresFeedItem, 'id'>): void;
}

let feedId = 0;

export const useSquaresStore = create<SquaresSessionState>((set, get) => ({
  sessionId: null,
  sync: null,
  feed: [],
  reset(sessionId) {
    set({ sessionId, sync: null, feed: [] });
  },
  applySync(sync) {
    const { sessionId, sync: current } = get();
    if (sync.sessionId !== sessionId) return false;
    if (current && sync.version < current.version) return false;
    set({ sync });
    return true;
  },
  pushFeed(item) {
    set({ feed: [{ ...item, id: String(++feedId) }, ...get().feed].slice(0, 40) });
  },
}));
