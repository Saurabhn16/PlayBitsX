import {
  LudoEvents,
  LudoMovePayloadSchema,
  LudoRollPayloadSchema,
  type LudoDiceRolled,
  type LudoGameResult,
  type LudoMoveMade,
} from '@bitlobby/contracts/games/ludo';
import type { GameEmission, GameEventBindings } from '@bitlobby/game-sdk';
import { rankStandings } from './ludo.rules';
import type { LudoAction, LudoDomainEvent, LudoState } from './ludo.types';

/** Ludo's Socket.IO surface, routed through the platform's generic action pipeline. */
export const ludoEventBindings: GameEventBindings<LudoAction, LudoDomainEvent, LudoState> = {
  stateEvent: LudoEvents.gameState,

  inbound: {
    [LudoEvents.roll]: {
      parse: (payload): LudoAction => {
        LudoRollPayloadSchema.parse(payload ?? {});
        return { type: 'ROLL' };
      },
    },
    [LudoEvents.move]: {
      parse: (payload): LudoAction => ({ type: 'MOVE', token: LudoMovePayloadSchema.parse(payload).token }),
    },
  },

  outbound(event, state): GameEmission[] {
    switch (event.type) {
      case 'DICE_ROLLED': {
        const payload: LudoDiceRolled = { playerId: event.playerId, value: event.value, legalTokens: event.legalTokens, kind: event.kind };
        return [{ event: LudoEvents.diceRolled, to: 'session', payload }];
      }
      case 'MOVE_MADE': {
        const { at: _at, ...move } = event.move;
        const payload: LudoMoveMade = { move: { sequence: event.sequence, ...move }, nextPlayerId: event.nextPlayerId, turnDeadlineAt: event.turnDeadlineAt };
        return [{ event: LudoEvents.moveMade, to: 'session', payload }];
      }
      case 'GAME_FINISHED': {
        const payload: LudoGameResult = {
          winnerIds: event.winnerIds,
          reason: event.reason,
          standings: rankStandings(state).map(({ playerId, placement, outcome, score }) => ({ playerId, placement, outcome, score })),
        };
        return [{ event: LudoEvents.gameResult, to: 'session', payload }];
      }
      // Covered by the state sync (and platform `session:player:left`).
      case 'PLAYER_FORFEITED':
        return [];
    }
  },
};
