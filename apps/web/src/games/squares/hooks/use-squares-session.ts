import { useEffect } from 'react';
import { PlatformEvents, type SessionDto, type SessionPlayerLeftPayload } from '@bitlobby/contracts';
import { SquaresEvents, type SquaresGameResultEvent, type SquaresLineDrawnEvent, type SquaresStateSync } from '@bitlobby/contracts/games/squares';
import { emitCommand } from '../../../infrastructure/socket/socket-client';
import { useSocketEvent } from '../../../infrastructure/socket/use-socket-event';
import { playSound } from '../../../shared/audio/sounds';
import { useSquaresStore } from '../stores/squares.store';

/**
 * Keeps the Connect Square store in sync with one session: applies snapshots
 * by version and turns game events into the move feed and sounds.
 */
export function useSquaresSession(session: SessionDto, meId: string) {
  const sessionId = session.id;
  const nameOf = (id: string) => (id === meId ? 'You' : (session.players.find((p) => p.user.id === id)?.user.displayName ?? 'A player'));

  useEffect(() => {
    useSquaresStore.getState().reset(sessionId);
  }, [sessionId]);

  useSocketEvent<SquaresStateSync>(SquaresEvents.gameState, (sync) => {
    useSquaresStore.getState().applySync(sync);
  });

  useSocketEvent<SquaresLineDrawnEvent>(SquaresEvents.lineDrawn, (e) => {
    if (e.sessionId !== sessionId) return;
    const { move } = e.data;
    const who = nameOf(move.playerId);
    const boxes = move.boxes.length;
    const text =
      boxes > 0
        ? `${who} closed ${boxes === 1 ? 'a box' : `${boxes} boxes`}${e.data.nextPlayerId === move.playerId ? (who === 'You' ? ' and go again' : ' and goes again') : ''}`
        : `${who} drew a line${move.auto ? ' (timed out)' : ''}`;
    useSquaresStore.getState().pushFeed({ text, tone: boxes > 0 ? 'good' : move.auto ? 'warn' : 'info' });
    playSound(boxes > 0 ? 'capture' : 'move');
  });

  useSocketEvent<SquaresGameResultEvent>(SquaresEvents.gameResult, (e) => {
    if (e.sessionId !== sessionId) return;
    useSquaresStore.getState().pushFeed({ text: `🏆 ${e.data.winnerIds.map(nameOf).join(' & ')} won!`, tone: 'good' });
  });

  useSocketEvent<SessionPlayerLeftPayload>(PlatformEvents.session.playerLeft, (e) => {
    if (e.sessionId === sessionId) useSquaresStore.getState().pushFeed({ text: `${nameOf(e.userId)} left the game`, tone: 'warn' });
  });
}

/** Asks the server for a fresh snapshot (e.g. after a rejected stale action). */
export function requestSquaresSync(sessionId: string): void {
  void emitCommand(PlatformEvents.session.sync, { sessionId }).catch(() => undefined);
}
