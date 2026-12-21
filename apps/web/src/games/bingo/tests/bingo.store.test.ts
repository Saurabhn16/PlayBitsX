import { BINGO_DEFAULT_CONFIG, type BingoStateSync } from '@bitlobby/contracts/games/bingo';
import { beforeEach, describe, expect, it } from 'vitest';
import { useBingoStore } from '../stores/bingo.store';

function sync(version: number, sessionId = 's1'): BingoStateSync {
  return {
    sessionId,
    gameId: 'bingo',
    version,
    public: {
      phase: 'PLAYING',
      hostId: 'a',
      config: BINGO_DEFAULT_CONFIG,
      players: [],
      currentPlayerId: 'a',
      calls: [],
      phaseDeadlineAt: null,
      winnerIds: [],
      finishReason: null,
      startingPlayerId: null,
      startedPlayingAt: null,
      finishedAt: null,
      revealedBoards: null,
    },
    private: null,
  };
}

describe('bingo store', () => {
  beforeEach(() => useBingoStore.getState().reset('s1'));

  it('applies newer snapshots and ignores older ones', () => {
    const store = useBingoStore.getState();
    expect(store.applySync(sync(3))).toBe(true);
    expect(store.applySync(sync(2))).toBe(false);
    expect(useBingoStore.getState().sync?.version).toBe(3);
    expect(store.applySync(sync(3))).toBe(true); // same version re-sync is fine
    expect(store.applySync(sync(5))).toBe(true);
    expect(useBingoStore.getState().sync?.version).toBe(5);
  });

  it('ignores snapshots for other sessions', () => {
    expect(useBingoStore.getState().applySync(sync(9, 'other'))).toBe(false);
    expect(useBingoStore.getState().sync).toBeNull();
  });

  it('caps the feed', () => {
    for (let i = 0; i < 40; i++) useBingoStore.getState().pushFeed({ text: `#${i}`, tone: 'info' });
    expect(useBingoStore.getState().feed).toHaveLength(30);
    expect(useBingoStore.getState().feed[0]!.text).toBe('#39');
  });
});
