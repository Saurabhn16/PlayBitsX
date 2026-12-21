import type { GameStateRepository } from '@bitlobby/game-sdk';
import type { DbTransaction } from '../../infrastructure/database/prisma';
import type { BingoFinishReason } from '@bitlobby/contracts/games/bingo';
import type { BingoPlayer, BingoState } from './bingo.types';

const toDate = (ms: number | null) => (ms === null ? null : new Date(ms));
const sameNumbers = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((n, i) => n === b[i]);

function gameRow(state: BingoState) {
  return {
    schemaVersion: state.schemaVersion,
    phase: state.phase,
    hostId: state.hostId,
    winningLines: state.config.winningLines,
    turnTimeLimitSeconds: state.config.turnTimeLimitSeconds,
    setupTimeLimitSeconds: state.config.setupTimeLimitSeconds,
    turnIndex: state.turnIndex,
    phaseDeadlineAt: toDate(state.phaseDeadlineAt),
    startedPlayingAt: toDate(state.startedPlayingAt),
    finishedAt: toDate(state.finishedAt),
    winnerIds: state.winnerIds,
    finishReason: state.finishReason,
  };
}

const cellRows = (board: readonly number[]) => board.map((number, position) => ({ position, number }));

/**
 * Bingo-owned persistence over BingoGame, PlayerBoard, BoardCell,
 * CalledNumber and BingoLineProgress. Writes are diffs between the previous
 * and next engine state, inside the platform's action transaction.
 */
export const bingoRepository: GameStateRepository<BingoState, DbTransaction> = {
  async load(tx, sessionId) {
    const game = await tx.bingoGame.findUnique({ where: { sessionId } });
    if (!game) throw new Error(`No Bingo state for session ${sessionId}`);
    const [boards, calls] = await Promise.all([
      tx.playerBoard.findMany({
        where: { sessionId },
        include: { cells: { orderBy: { position: 'asc' } }, lineProgress: true },
        orderBy: { seat: 'asc' },
      }),
      tx.calledNumber.findMany({ where: { sessionId }, orderBy: { sequence: 'asc' } }),
    ]);

    const snapshot: BingoState = {
      schemaVersion: game.schemaVersion,
      phase: game.phase,
      hostId: game.hostId,
      config: {
        winningLines: game.winningLines,
        turnTimeLimitSeconds: game.turnTimeLimitSeconds,
        setupTimeLimitSeconds: game.setupTimeLimitSeconds,
      },
      players: boards.map(
        (b): BingoPlayer => ({
          id: b.userId,
          seat: b.seat,
          status: b.status,
          board: b.cells.map((c) => c.number),
          completedLines: [...(b.lineProgress?.lineIds ?? [])].sort((x, y) => x - y),
          shuffleCount: b.shuffleCount,
          consecutiveTimeouts: b.consecutiveTimeouts,
        }),
      ),
      turnIndex: game.turnIndex,
      calls: calls.map((c) => ({ number: c.number, calledBy: c.calledById, auto: c.auto, at: c.calledAt.getTime() })),
      phaseDeadlineAt: game.phaseDeadlineAt?.getTime() ?? null,
      startedPlayingAt: game.startedPlayingAt?.getTime() ?? null,
      finishedAt: game.finishedAt?.getTime() ?? null,
      winnerIds: game.winnerIds,
      finishReason: (game.finishReason as BingoFinishReason | null) ?? null,
    };
    return snapshot;
  },

  async save(tx, sessionId, { previous, next, at }) {
    if (!previous) {
      await tx.bingoGame.create({ data: { sessionId, ...gameRow(next) } });
      for (const p of next.players) {
        await tx.playerBoard.create({
          data: {
            sessionId,
            userId: p.id,
            seat: p.seat,
            status: p.status,
            shuffleCount: p.shuffleCount,
            consecutiveTimeouts: p.consecutiveTimeouts,
            cells: { createMany: { data: cellRows(p.board) } },
            lineProgress: { create: { completedLines: p.completedLines.length, lineIds: p.completedLines } },
          },
        });
      }
      return;
    }

    await tx.bingoGame.update({ where: { sessionId }, data: gameRow(next) });

    const boards = await tx.playerBoard.findMany({ where: { sessionId }, select: { id: true, userId: true } });
    const boardIdOf = new Map(boards.map((b) => [b.userId, b.id]));
    const before = new Map(previous.players.map((p) => [p.id, p]));

    for (const p of next.players) {
      const prev = before.get(p.id);
      const boardId = boardIdOf.get(p.id);
      if (!prev || !boardId) throw new Error(`Bingo board missing for player ${p.id}`);

      if (prev.status !== p.status || prev.shuffleCount !== p.shuffleCount || prev.consecutiveTimeouts !== p.consecutiveTimeouts) {
        await tx.playerBoard.update({
          where: { id: boardId },
          data: { status: p.status, shuffleCount: p.shuffleCount, consecutiveTimeouts: p.consecutiveTimeouts },
        });
      }
      if (!sameNumbers(prev.board, p.board)) {
        await tx.boardCell.deleteMany({ where: { boardId } });
        await tx.boardCell.createMany({ data: cellRows(p.board).map((c) => ({ ...c, boardId })) });
      }
      if (!sameNumbers(prev.completedLines, p.completedLines)) {
        const reachedTarget =
          prev.completedLines.length < next.config.winningLines && p.completedLines.length >= next.config.winningLines;
        await tx.bingoLineProgress.update({
          where: { boardId },
          data: {
            completedLines: p.completedLines.length,
            lineIds: p.completedLines,
            ...(reachedTarget ? { reachedTargetAt: at } : {}),
          },
        });
      }
    }

    const newCalls = next.calls.slice(previous.calls.length);
    if (newCalls.length > 0) {
      await tx.calledNumber.createMany({
        data: newCalls.map((c, i) => ({
          sessionId,
          number: c.number,
          sequence: previous.calls.length + i + 1,
          calledById: c.calledBy,
          auto: c.auto,
          calledAt: new Date(c.at),
        })),
      });
      await tx.boardCell.updateMany({
        where: { board: { sessionId }, number: { in: newCalls.map((c) => c.number) }, markedAt: null },
        data: { markedAt: at },
      });
    }
  },
};
