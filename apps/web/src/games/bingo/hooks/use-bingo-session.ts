import { useEffect } from 'react';
import { PlatformEvents, type SessionDto, type SessionPlayerLeftPayload } from '@bitlobby/contracts';
import {
  BingoEvents,
  type BingoGameResultEvent,
  type BingoLineCompletedEvent,
  type BingoNumberCalledEvent,
  type BingoStateSync,
} from '@bitlobby/contracts/games/bingo';
import { emitCommand } from '../../../infrastructure/socket/socket-client';
import { useSocketEvent } from '../../../infrastructure/socket/use-socket-event';
import { useBingoStore } from '../stores/bingo.store';

/**
 * Keeps the Bingo store in sync with one session. The platform page owns the
 * channel subscription (the server answers each subscribe with a snapshot);
 * this hook applies snapshots by version and turns game events into a feed.
 */
export function useBingoSession(session: SessionDto) {
  const sessionId = session.id;
  const nameOf = (id: string) => session.players.find((p) => p.user.id === id)?.user.displayName ?? 'A player';

  useEffect(() => {
    useBingoStore.getState().reset(sessionId);
  }, [sessionId]);

  useSocketEvent<BingoStateSync>(BingoEvents.gameState, (sync) => {
    useBingoStore.getState().applySync(sync);
  });

  useSocketEvent<BingoNumberCalledEvent>(BingoEvents.numberCalled, (e) => {
    if (e.sessionId !== sessionId) return;
    const { call } = e.data;
    const store = useBingoStore.getState();
    store.setLastCall(call);
    store.pushFeed({ text: `${nameOf(call.calledBy)} called ${call.number}${call.auto ? ' (timed out)' : ''}`, tone: call.auto ? 'warn' : 'info' });
  });

  useSocketEvent<BingoLineCompletedEvent>(BingoEvents.lineCompleted, (e) => {
    if (e.sessionId !== sessionId) return;
    const { playerId, newLines, totalLines } = e.data;
    useBingoStore.getState().pushFeed({
      text: `${nameOf(playerId)} completed ${newLines > 1 ? `${newLines} lines` : 'a line'} (${totalLines} total)`,
      tone: 'good',
    });
  });

  useSocketEvent<BingoGameResultEvent>(BingoEvents.gameResult, (e) => {
    if (e.sessionId !== sessionId) return;
    const names = e.data.winnerIds.map(nameOf).join(' & ');
    useBingoStore.getState().pushFeed({ text: `🏆 ${names} won!`, tone: 'good' });
  });

  useSocketEvent<SessionPlayerLeftPayload>(PlatformEvents.session.playerLeft, (e) => {
    if (e.sessionId === sessionId) useBingoStore.getState().pushFeed({ text: `${nameOf(e.userId)} left the game`, tone: 'warn' });
  });
}

/** Asks the server for a fresh snapshot (e.g. after a rejected stale action). */
export function requestBingoSync(sessionId: string): void {
  void emitCommand(PlatformEvents.session.sync, { sessionId }).catch(() => undefined);
}
