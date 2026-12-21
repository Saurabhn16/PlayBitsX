import type { LudoCapture, LudoFinishReason, LudoNoMoveReason } from '@bitlobby/contracts/games/ludo';
import type { GameStateRepository } from '@bitlobby/game-sdk';
import type { Prisma } from '@prisma/client';
import type { DbTransaction } from '../../infrastructure/database/prisma';
import type { LudoPlayer, LudoState } from './ludo.types';

const toDate = (ms: number | null) => (ms === null ? null : new Date(ms));

function gameRow(state: LudoState) {
  return {
    schemaVersion: state.schemaVersion,
    phase: state.phase,
    turnPhase: state.turnPhase,
    ...state.config,
    turnIndex: state.turnIndex,
    dice: state.dice,
    sixes: state.sixes,
    autoMoveAt: toDate(state.autoMoveAt),
    turnDeadlineAt: toDate(state.turnDeadlineAt),
    startedAt: new Date(state.startedAt),
    finishedAt: toDate(state.finishedAt),
    finishOrder: state.finishOrder,
    winnerIds: state.winnerIds,
    finishReason: state.finishReason,
  };
}

const playerRow = (p: LudoPlayer) => ({
  status: p.status,
  tokens: p.tokens,
  captures: p.captures,
  consecutiveTimeouts: p.consecutiveTimeouts,
  finishedAt: toDate(p.finishedAt),
});

const samePlayer = (a: LudoPlayer, b: LudoPlayer) =>
  a.status === b.status &&
  a.captures === b.captures &&
  a.consecutiveTimeouts === b.consecutiveTimeouts &&
  a.finishedAt === b.finishedAt &&
  a.tokens.every((t, i) => t === b.tokens[i]);

/** Ludo persistence over LudoGame, LudoPlayer and LudoMove (append-only). */
export const ludoRepository: GameStateRepository<LudoState, DbTransaction> = {
  async load(tx, sessionId) {
    const game = await tx.ludoGame.findUnique({ where: { sessionId } });
    if (!game) throw new Error(`No Ludo state for session ${sessionId}`);
    const [players, moves] = await Promise.all([
      tx.ludoPlayer.findMany({ where: { sessionId }, orderBy: { seat: 'asc' } }),
      tx.ludoMove.findMany({ where: { sessionId }, orderBy: { sequence: 'asc' } }),
    ]);
    const state: LudoState = {
      schemaVersion: game.schemaVersion,
      phase: game.phase,
      turnPhase: game.turnPhase,
      config: {
        turnTimeLimitSeconds: game.turnTimeLimitSeconds,
        quickGame: game.quickGame,
        threeSixes: game.threeSixes,
        captureBonus: game.captureBonus,
        overshootBounces: game.overshootBounces,
      },
      players: players.map((p) => ({
        id: p.userId,
        seat: p.seat,
        colour: p.colour,
        status: p.status,
        tokens: p.tokens,
        captures: p.captures,
        consecutiveTimeouts: p.consecutiveTimeouts,
        finishedAt: p.finishedAt?.getTime() ?? null,
      })),
      turnIndex: game.turnIndex,
      dice: game.dice,
      sixes: game.sixes,
      autoMoveAt: game.autoMoveAt?.getTime() ?? null,
      moves: moves.map((m) => ({
        playerId: m.playerId,
        roll: m.roll,
        token: m.token,
        from: m.fromPos,
        to: m.toPos,
        captured: m.captured as unknown as LudoCapture[],
        kind: m.kind,
        noMove: (m.noMove as LudoNoMoveReason | null) ?? null,
        bonus: m.bonus,
        finished: m.finished,
        at: m.movedAt.getTime(),
      })),
      turnDeadlineAt: game.turnDeadlineAt?.getTime() ?? null,
      startedAt: game.startedAt.getTime(),
      finishedAt: game.finishedAt?.getTime() ?? null,
      finishOrder: game.finishOrder,
      winnerIds: game.winnerIds,
      finishReason: (game.finishReason as LudoFinishReason | null) ?? null,
    };
    return state;
  },

  async save(tx, sessionId, { previous, next }) {
    if (!previous) {
      await tx.ludoGame.create({ data: { sessionId, ...gameRow(next) } });
      await tx.ludoPlayer.createMany({
        data: next.players.map((p) => ({ sessionId, userId: p.id, seat: p.seat, colour: p.colour, ...playerRow(p) })),
      });
      return;
    }

    await tx.ludoGame.update({ where: { sessionId }, data: gameRow(next) });
    const before = new Map(previous.players.map((p) => [p.id, p]));
    for (const p of next.players) {
      const prev = before.get(p.id);
      if (prev && samePlayer(prev, p)) continue;
      await tx.ludoPlayer.update({ where: { sessionId_userId: { sessionId, userId: p.id } }, data: playerRow(p) });
    }
    const added = next.moves.slice(previous.moves.length);
    if (added.length > 0) {
      await tx.ludoMove.createMany({
        data: added.map((m, i) => ({
          sessionId,
          sequence: previous.moves.length + i + 1,
          playerId: m.playerId,
          roll: m.roll,
          token: m.token,
          fromPos: m.from,
          toPos: m.to,
          captured: m.captured as unknown as Prisma.InputJsonValue,
          kind: m.kind,
          noMove: m.noMove,
          bonus: m.bonus,
          finished: m.finished,
          movedAt: new Date(m.at),
        })),
      });
    }
  },
};
