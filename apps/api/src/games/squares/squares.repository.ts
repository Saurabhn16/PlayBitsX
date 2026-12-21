import type { SquaresFinishReason } from '@bitlobby/contracts/games/squares';
import type { GameStateRepository } from '@bitlobby/game-sdk';
import type { DbTransaction } from '../../infrastructure/database/prisma';
import type { SquaresState } from './squares.types';

const toDate = (ms: number | null) => (ms === null ? null : new Date(ms));

function gameRow(state: SquaresState) {
  return {
    schemaVersion: state.schemaVersion,
    phase: state.phase,
    gridSize: state.gridSize,
    requestedGridSize: state.config.gridSize,
    turnTimeLimitSeconds: state.config.turnTimeLimitSeconds,
    turnIndex: state.turnIndex,
    chain: state.chain,
    turnDeadlineAt: toDate(state.turnDeadlineAt),
    startedAt: new Date(state.startedAt),
    finishedAt: toDate(state.finishedAt),
    winnerIds: state.winnerIds,
    finishReason: state.finishReason,
  };
}

/**
 * Connect Square persistence over SquaresGame, SquaresPlayer and SquaresMove.
 * Moves are append-only; box owners are derived from them on load.
 */
export const squaresRepository: GameStateRepository<SquaresState, DbTransaction> = {
  async load(tx, sessionId) {
    const game = await tx.squaresGame.findUnique({ where: { sessionId } });
    if (!game) throw new Error(`No Connect Square state for session ${sessionId}`);
    const [players, moves] = await Promise.all([
      tx.squaresPlayer.findMany({ where: { sessionId }, orderBy: { seat: 'asc' } }),
      tx.squaresMove.findMany({ where: { sessionId }, orderBy: { sequence: 'asc' } }),
    ]);
    const snapshot: SquaresState = {
      schemaVersion: game.schemaVersion,
      phase: game.phase,
      config: { gridSize: game.requestedGridSize, turnTimeLimitSeconds: game.turnTimeLimitSeconds },
      gridSize: game.gridSize,
      players: players.map((p) => ({ id: p.userId, seat: p.seat, status: p.status, consecutiveTimeouts: p.consecutiveTimeouts })),
      turnIndex: game.turnIndex,
      moves: moves.map((m) => ({ line: m.line, playerId: m.playerId, boxes: m.boxes, auto: m.auto, at: m.drawnAt.getTime() })),
      chain: game.chain,
      turnDeadlineAt: game.turnDeadlineAt?.getTime() ?? null,
      startedAt: game.startedAt.getTime(),
      finishedAt: game.finishedAt?.getTime() ?? null,
      winnerIds: game.winnerIds,
      finishReason: (game.finishReason as SquaresFinishReason | null) ?? null,
    };
    return snapshot;
  },

  async save(tx, sessionId, { previous, next }) {
    if (!previous) {
      await tx.squaresGame.create({ data: { sessionId, ...gameRow(next) } });
      await tx.squaresPlayer.createMany({
        data: next.players.map((p) => ({ sessionId, userId: p.id, seat: p.seat, status: p.status, consecutiveTimeouts: p.consecutiveTimeouts })),
      });
      return;
    }

    await tx.squaresGame.update({ where: { sessionId }, data: gameRow(next) });
    const before = new Map(previous.players.map((p) => [p.id, p]));
    for (const p of next.players) {
      const prev = before.get(p.id);
      if (prev && prev.status === p.status && prev.consecutiveTimeouts === p.consecutiveTimeouts) continue;
      await tx.squaresPlayer.update({
        where: { sessionId_userId: { sessionId, userId: p.id } },
        data: { status: p.status, consecutiveTimeouts: p.consecutiveTimeouts },
      });
    }
    const added = next.moves.slice(previous.moves.length);
    if (added.length > 0) {
      await tx.squaresMove.createMany({
        data: added.map((m, i) => ({
          sessionId,
          sequence: previous.moves.length + i + 1,
          line: m.line,
          playerId: m.playerId,
          boxes: m.boxes,
          auto: m.auto,
          drawnAt: new Date(m.at),
        })),
      });
    }
  },
};
