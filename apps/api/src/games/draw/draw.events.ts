import {
  DrawChooseWordPayloadSchema,
  DrawEmptySchema,
  DrawEvents,
  DrawFillSchema,
  DrawGuessPayloadSchema,
  DrawStrokeSchema,
  type DrawGameResult,
  type DrawTurnEnded,
} from '@bitlobby/contracts/games/draw';
import type { GameEmission, GameEventBindings, GameRelay } from '@bitlobby/game-sdk';
import { currentDrawer, drawingFromMessages, rankStandings } from './draw.rules';
import type { DrawAction, DrawDomainEvent, DrawState } from './draw.types';

/** Draw & Guess actions, routed through the platform's generic action pipeline. */
export const drawEventBindings: GameEventBindings<DrawAction, DrawDomainEvent, DrawState> = {
  stateEvent: DrawEvents.gameState,

  inbound: {
    [DrawEvents.chooseWord]: { parse: (payload): DrawAction => ({ type: 'CHOOSE_WORD', ...DrawChooseWordPayloadSchema.parse(payload) }) },
    [DrawEvents.guess]: { parse: (payload): DrawAction => ({ type: 'GUESS', ...DrawGuessPayloadSchema.parse(payload) }) },
  },

  outbound(event, state): GameEmission[] {
    switch (event.type) {
      case 'FEED':
        return event.to === 'all'
          ? [{ event: DrawEvents.feed, to: 'session', payload: event.message }]
          : event.to.map((playerId) => ({ event: DrawEvents.feed, to: { playerId }, payload: event.message }));
      case 'TURN_ENDED': {
        const { turn, word, drawerId, points, reason } = event.record;
        const payload: DrawTurnEnded = { turn: turn + 1, word, drawerId, points, reason };
        return [{ event: DrawEvents.turnEnded, to: 'session', payload }];
      }
      case 'GAME_FINISHED': {
        const payload: DrawGameResult = {
          winnerIds: event.winnerIds,
          reason: event.reason,
          standings: rankStandings(state).map(({ playerId, placement, outcome, score }) => ({ playerId, placement, outcome, score })),
        };
        return [{ event: DrawEvents.gameResult, to: 'session', payload }];
      }
      case 'PLAYER_FORFEITED':
        return [];
    }
  },
};

const drawerOnly = (state: DrawState, playerId: string) => state.phase === 'DRAWING' && currentDrawer(state) === playerId;

/** The drawer's canvas: relayed live, buffered per turn, saved into the turn when it ends. */
export const drawRelay: GameRelay<DrawState, DrawAction> = {
  events: {
    [DrawEvents.stroke]: {
      parse: (data) => DrawStrokeSchema.parse(data),
      authorize: drawerOnly,
      buffer: 'append',
      group: (data) => (data as { id: number }).id,
    },
    [DrawEvents.fill]: { parse: (data) => DrawFillSchema.parse(data), authorize: drawerOnly, buffer: 'append' },
    [DrawEvents.undo]: { parse: (data) => DrawEmptySchema.parse(data ?? {}), authorize: drawerOnly, buffer: 'undo' },
    [DrawEvents.clear]: { parse: (data) => DrawEmptySchema.parse(data ?? {}), authorize: drawerOnly, buffer: 'clear' },
  },
  bufferKey: (state) => (state.phase === 'DRAWING' ? String(state.turn) : null),
  archive: (key, messages) => ({ type: 'SAVE_DRAWING', turn: Number(key), drawing: drawingFromMessages(messages) }),
};
