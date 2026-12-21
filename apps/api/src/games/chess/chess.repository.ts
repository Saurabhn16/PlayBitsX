import type { ChessColour, ChessConfig, ChessFinishReason } from '@bitlobby/contracts/games/chess';
import type { GameStateRepository } from '@bitlobby/game-sdk';
import type { DbTransaction } from '../../infrastructure/database/prisma';
import type { ChessState } from './chess.types';

const toDate = (ms: number | null) => (ms === null ? null : new Date(ms));

function gameRow(state: ChessState) {
  return {
    schemaVersion: state.schemaVersion,
    phase: state.phase,
    timeControl: state.config.timeControl,
    colourChoice: state.config.colour,
    clockWhite: state.clocks?.w ?? null,
    clockBlack: state.clocks?.b ?? null,
    turnStartedAt: new Date(state.turnStartedAt),
    drawOfferBy: state.drawOfferBy,
    takebackBy: state.takebackBy,
    startedAt: new Date(state.startedAt),
    finishedAt: toDate(state.finishedAt),
    winnerIds: state.winnerIds,
    finishReason: state.finishReason,
  };
}

/** Chess persistence over ChessGame, ChessPlayer and ChessMove. */
export const chessRepository: GameStateRepository<ChessState, DbTransaction> = {
  async load(tx, sessionId) {
    const game = await tx.chessGame.findUnique({ where: { sessionId } });
    if (!game) throw new Error(`No chess state for session ${sessionId}`);
    const [players, moves] = await Promise.all([
      tx.chessPlayer.findMany({ where: { sessionId }, orderBy: { seat: 'asc' } }),
      tx.chessMove.findMany({ where: { sessionId }, orderBy: { ply: 'asc' } }),
    ]);
    const state: ChessState = {
      schemaVersion: game.schemaVersion,
      phase: game.phase,
      config: { timeControl: game.timeControl as ChessConfig['timeControl'], colour: game.colourChoice as ChessConfig['colour'] },
      players: players.map((p) => ({
        id: p.userId,
        seat: p.seat,
        colour: p.colour as ChessColour,
        displayName: p.displayName,
        status: p.status,
        nextDrawOfferAt: p.nextDrawOfferAt,
      })),
      moves: moves.map((m) => ({ from: m.fromSq, to: m.toSq, promotion: m.promotion, san: m.san, at: m.playedAt.getTime() })),
      clocks: game.clockWhite === null || game.clockBlack === null ? null : { w: game.clockWhite, b: game.clockBlack },
      turnStartedAt: game.turnStartedAt.getTime(),
      drawOfferBy: game.drawOfferBy,
      takebackBy: game.takebackBy,
      startedAt: game.startedAt.getTime(),
      finishedAt: game.finishedAt?.getTime() ?? null,
      winnerIds: game.winnerIds,
      finishReason: (game.finishReason as ChessFinishReason | null) ?? null,
    };
    return state;
  },

  async save(tx, sessionId, { previous, next }) {
    if (!previous) {
      await tx.chessGame.create({ data: { sessionId, ...gameRow(next) } });
      await tx.chessPlayer.createMany({
        data: next.players.map((p) => ({ sessionId, userId: p.id, seat: p.seat, colour: p.colour, displayName: p.displayName, status: p.status, nextDrawOfferAt: p.nextDrawOfferAt })),
      });
      return;
    }

    await tx.chessGame.update({ where: { sessionId }, data: gameRow(next) });
    const before = new Map(previous.players.map((p) => [p.id, p]));
    for (const p of next.players) {
      const prev = before.get(p.id);
      if (prev && prev.status === p.status && prev.nextDrawOfferAt === p.nextDrawOfferAt) continue;
      await tx.chessPlayer.update({ where: { sessionId_userId: { sessionId, userId: p.id } }, data: { status: p.status, nextDrawOfferAt: p.nextDrawOfferAt } });
    }
    // A takeback removes the last plies; otherwise moves are only appended.
    if (next.moves.length < previous.moves.length) {
      await tx.chessMove.deleteMany({ where: { sessionId, ply: { gt: next.moves.length } } });
    }
    const kept = Math.min(previous.moves.length, next.moves.length);
    const added = next.moves.slice(kept);
    if (added.length > 0) {
      await tx.chessMove.createMany({
        data: added.map((m, i) => ({
          sessionId,
          ply: kept + i + 1,
          fromSq: m.from,
          toSq: m.to,
          promotion: m.promotion,
          san: m.san,
          playedAt: new Date(m.at),
        })),
      });
    }
  },
};
