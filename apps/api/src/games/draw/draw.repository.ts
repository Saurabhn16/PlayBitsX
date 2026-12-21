import type { DrawDifficulty, DrawFinishReason, Drawing, DrawTurnEndReason } from '@bitlobby/contracts/games/draw';
import type { GameStateRepository } from '@bitlobby/game-sdk';
import type { Prisma } from '@prisma/client';
import type { DbTransaction } from '../../infrastructure/database/prisma';
import type { DrawGuess, DrawState } from './draw.types';

const toDate = (ms: number | null) => (ms === null ? null : new Date(ms));
const json = (value: unknown) => value as Prisma.InputJsonValue;

function gameRow(state: DrawState) {
  return {
    schemaVersion: state.schemaVersion,
    phase: state.phase,
    rounds: state.config.rounds,
    drawSeconds: state.config.drawSeconds,
    hints: state.config.hints,
    drawOrder: state.order,
    turn: state.turn,
    choices: json(state.choices),
    word: state.word,
    revealed: state.revealed,
    phaseEndsAt: toDate(state.phaseEndsAt),
    drawStartedAt: toDate(state.drawStartedAt),
    guesses: json(state.guesses),
    turnPoints: json(state.turnPoints),
    usedWords: state.usedWords,
    lastTurnReason: state.lastTurnReason,
    startedAt: new Date(state.startedAt),
    finishedAt: toDate(state.finishedAt),
    winnerIds: state.winnerIds,
    finishReason: state.finishReason,
  };
}

/** Draw & Guess persistence over DrawGame, DrawPlayer and DrawTurn (one row per finished turn). */
export const drawRepository: GameStateRepository<DrawState, DbTransaction> = {
  async load(tx, sessionId) {
    const game = await tx.drawGame.findUnique({ where: { sessionId } });
    if (!game) throw new Error(`No Draw & Guess state for session ${sessionId}`);
    const [players, turns] = await Promise.all([
      tx.drawPlayer.findMany({ where: { sessionId }, orderBy: { seat: 'asc' } }),
      tx.drawTurn.findMany({ where: { sessionId }, orderBy: { turn: 'asc' } }),
    ]);
    const state: DrawState = {
      schemaVersion: game.schemaVersion,
      phase: game.phase,
      config: { rounds: game.rounds, drawSeconds: game.drawSeconds as DrawState['config']['drawSeconds'], hints: game.hints },
      players: players.map((p) => ({ id: p.userId, seat: p.seat, status: p.status, score: p.score })),
      order: game.drawOrder,
      turn: game.turn,
      choices: game.choices as unknown as Array<{ word: string; difficulty: DrawDifficulty }>,
      word: game.word,
      revealed: game.revealed,
      phaseEndsAt: game.phaseEndsAt?.getTime() ?? null,
      drawStartedAt: game.drawStartedAt?.getTime() ?? null,
      guesses: game.guesses as unknown as DrawGuess[],
      turnPoints: game.turnPoints as unknown as Record<string, number>,
      turns: turns.map((t) => ({
        turn: t.turn,
        round: t.round,
        drawerId: t.drawerId,
        word: t.word,
        points: t.points as unknown as Record<string, number>,
        drawing: (t.drawing as unknown as Drawing | null) ?? null,
        reason: t.reason as DrawTurnEndReason,
        endedAt: t.endedAt.getTime(),
      })),
      usedWords: game.usedWords,
      lastTurnReason: (game.lastTurnReason as DrawTurnEndReason | null) ?? null,
      startedAt: game.startedAt.getTime(),
      finishedAt: game.finishedAt?.getTime() ?? null,
      winnerIds: game.winnerIds,
      finishReason: (game.finishReason as DrawFinishReason | null) ?? null,
    };
    return state;
  },

  async save(tx, sessionId, { previous, next }) {
    if (!previous) {
      await tx.drawGame.create({ data: { sessionId, ...gameRow(next) } });
      await tx.drawPlayer.createMany({ data: next.players.map((p) => ({ sessionId, userId: p.id, seat: p.seat, status: p.status, score: p.score })) });
      return;
    }

    await tx.drawGame.update({ where: { sessionId }, data: gameRow(next) });
    const before = new Map(previous.players.map((p) => [p.id, p]));
    for (const p of next.players) {
      const prev = before.get(p.id);
      if (prev && prev.status === p.status && prev.score === p.score) continue;
      await tx.drawPlayer.update({ where: { sessionId_userId: { sessionId, userId: p.id } }, data: { status: p.status, score: p.score } });
    }
    const known = new Map(previous.turns.map((t) => [t.turn, t]));
    for (const t of next.turns) {
      const prev = known.get(t.turn);
      if (!prev) {
        await tx.drawTurn.create({
          data: {
            sessionId,
            turn: t.turn,
            round: t.round,
            drawerId: t.drawerId,
            word: t.word,
            points: json(t.points),
            drawing: t.drawing ? json(t.drawing) : undefined,
            reason: t.reason,
            endedAt: new Date(t.endedAt),
          },
        });
      } else if (!prev.drawing && t.drawing) {
        await tx.drawTurn.update({ where: { sessionId_turn: { sessionId, turn: t.turn } }, data: { drawing: json(t.drawing) } });
      }
    }
  },
};
