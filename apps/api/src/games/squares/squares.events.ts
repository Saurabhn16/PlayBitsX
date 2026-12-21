import {
  SquaresEvents,
  SquaresLineDrawPayloadSchema,
  type SquaresGameResult,
  type SquaresLineDrawn,
} from '@bitlobby/contracts/games/squares';
import type { GameEmission, GameEventBindings } from '@bitlobby/game-sdk';
import { rankStandings } from './squares.rules';
import type { SquaresAction, SquaresDomainEvent, SquaresState } from './squares.types';

/**
 * Connect Square's Socket.IO surface. The platform routes these events through
 * its generic action pipeline; nothing here touches sockets directly.
 */
export const squaresEventBindings: GameEventBindings<SquaresAction, SquaresDomainEvent, SquaresState> = {
  stateEvent: SquaresEvents.gameState,

  inbound: {
    [SquaresEvents.lineDraw]: {
      parse: (payload): SquaresAction => ({ type: 'DRAW_LINE', line: SquaresLineDrawPayloadSchema.parse(payload).line }),
    },
  },

  outbound(event, state): GameEmission[] {
    switch (event.type) {
      case 'LINE_DRAWN': {
        const payload: SquaresLineDrawn = {
          move: { sequence: event.sequence, line: event.line, playerId: event.playerId, boxes: event.boxes, auto: event.auto },
          nextPlayerId: event.nextPlayerId,
          turnDeadlineAt: event.turnDeadlineAt,
        };
        return [{ event: SquaresEvents.lineDrawn, to: 'session', payload }];
      }
      case 'GAME_FINISHED': {
        const payload: SquaresGameResult = {
          winnerIds: event.winnerIds,
          reason: event.reason,
          standings: rankStandings(state).map(({ playerId, placement, outcome, score }) => ({ playerId, placement, outcome, score })),
        };
        return [{ event: SquaresEvents.gameResult, to: 'session', payload }];
      }
      // Covered by the state sync (and platform `session:player:left`).
      case 'PLAYER_FORFEITED':
        return [];
    }
  },
};
