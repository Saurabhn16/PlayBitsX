import {
  BingoEmptyPayloadSchema,
  BingoEvents,
  BingoNumberCallPayloadSchema,
  type BingoGameResult,
  type BingoLineCompleted,
  type BingoNumberCalled,
} from '@bitlobby/contracts/games/bingo';
import type { GameEmission, GameEventBindings } from '@bitlobby/game-sdk';
import { rankStandings } from './bingo.rules';
import type { BingoAction, BingoDomainEvent, BingoState } from './bingo.types';

/**
 * Bingo's Socket.IO surface. The platform routes these events through its
 * generic action pipeline; nothing here touches sockets directly.
 */
export const bingoEventBindings: GameEventBindings<BingoAction, BingoDomainEvent, BingoState> = {
  stateEvent: BingoEvents.gameState,

  inbound: {
    [BingoEvents.boardShuffle]: {
      parse: (payload): BingoAction => {
        BingoEmptyPayloadSchema.parse(payload);
        return { type: 'SHUFFLE_BOARD' };
      },
    },
    [BingoEvents.gameStart]: {
      parse: (payload): BingoAction => {
        BingoEmptyPayloadSchema.parse(payload);
        return { type: 'START_GAME' };
      },
    },
    [BingoEvents.numberCall]: {
      parse: (payload): BingoAction => ({ type: 'CALL_NUMBER', number: BingoNumberCallPayloadSchema.parse(payload).number }),
    },
  },

  outbound(event, state): GameEmission[] {
    switch (event.type) {
      case 'NUMBER_CALLED': {
        const payload: BingoNumberCalled = {
          call: { sequence: event.sequence, number: event.number, calledBy: event.calledBy, auto: event.auto },
          nextPlayerId: event.nextPlayerId,
          turnDeadlineAt: event.turnDeadlineAt,
        };
        return [{ event: BingoEvents.numberCalled, to: 'session', payload }];
      }
      case 'LINES_COMPLETED': {
        // Line ids stay private (they reveal board layout); everyone sees the count.
        const payload: BingoLineCompleted = {
          playerId: event.playerId,
          newLines: event.newLineIds.length,
          totalLines: event.totalLines,
        };
        return [{ event: BingoEvents.lineCompleted, to: 'session', payload }];
      }
      case 'GAME_FINISHED': {
        const payload: BingoGameResult = {
          winnerIds: event.winnerIds,
          reason: event.reason,
          standings: rankStandings(state).map(({ playerId, placement, outcome, score }) => ({
            playerId,
            placement,
            outcome,
            score,
          })),
          boards: Object.fromEntries(state.players.map((p) => [p.id, [...p.board]])),
        };
        return [{ event: BingoEvents.gameResult, to: 'session', payload }];
      }
      // Covered by the state sync (and platform `session:player:left`).
      case 'BOARD_SHUFFLED':
      case 'GAME_STARTED':
      case 'PLAYER_FORFEITED':
        return [];
    }
  },
};
