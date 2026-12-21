import {
  ChessEmptyPayloadSchema,
  ChessEvents,
  ChessMovePayloadSchema,
  ChessRespondPayloadSchema,
  type ChessGameResult,
  type ChessMoveMade,
} from '@bitlobby/contracts/games/chess';
import type { GameEmission, GameEventBindings } from '@bitlobby/game-sdk';
import { rankStandings } from './chess.rules';
import type { ChessAction, ChessDomainEvent, ChessState } from './chess.types';

const empty = (type: 'RESIGN' | 'OFFER_DRAW' | 'REQUEST_TAKEBACK') => ({
  parse: (payload: unknown): ChessAction => {
    ChessEmptyPayloadSchema.parse(payload ?? {});
    return { type };
  },
});

/** Chess's Socket.IO surface, routed through the platform's generic action pipeline. */
export const chessEventBindings: GameEventBindings<ChessAction, ChessDomainEvent, ChessState> = {
  stateEvent: ChessEvents.gameState,

  inbound: {
    [ChessEvents.move]: { parse: (payload): ChessAction => ({ type: 'MOVE', ...ChessMovePayloadSchema.parse(payload) }) },
    [ChessEvents.resign]: empty('RESIGN'),
    [ChessEvents.offerDraw]: empty('OFFER_DRAW'),
    [ChessEvents.requestTakeback]: empty('REQUEST_TAKEBACK'),
    [ChessEvents.respondDraw]: { parse: (payload): ChessAction => ({ type: 'RESPOND_DRAW', ...ChessRespondPayloadSchema.parse(payload) }) },
    [ChessEvents.respondTakeback]: { parse: (payload): ChessAction => ({ type: 'RESPOND_TAKEBACK', ...ChessRespondPayloadSchema.parse(payload) }) },
  },

  outbound(event, state): GameEmission[] {
    switch (event.type) {
      case 'MOVE_MADE': {
        const payload: ChessMoveMade = { ply: event.ply, move: event.move, playerId: event.playerId };
        return [{ event: ChessEvents.moveMade, to: 'session', payload }];
      }
      case 'GAME_FINISHED': {
        const payload: ChessGameResult = {
          winnerIds: event.winnerIds,
          reason: event.reason,
          standings: rankStandings(state).map(({ playerId, placement, outcome, score }) => ({ playerId, placement, outcome, score })),
        };
        return [{ event: ChessEvents.gameResult, to: 'session', payload }];
      }
      // Offers, takebacks and forfeits are covered by the state sync.
      case 'OFFER_CHANGED':
      case 'PLAYER_FORFEITED':
        return [];
    }
  },
};
