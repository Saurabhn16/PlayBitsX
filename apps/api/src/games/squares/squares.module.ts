import { SQUARES_DEFAULT_CONFIG, SQUARES_GAME_ID, SquaresConfigSchema } from '@bitlobby/contracts/games/squares';
import { defineGame } from '@bitlobby/game-sdk';
import { squaresEngine } from './squares.engine';
import { squaresEventBindings } from './squares.events';
import { squaresRepository } from './squares.repository';

/** Everything the platform needs to host Connect Square. Registered in src/games/index.ts. */
export const squaresGame = defineGame({
  id: SQUARES_GAME_ID,
  displayName: 'Connect Square',
  description: 'Take turns joining dots. Close a box to claim it and go again — most boxes when the grid is full wins.',
  version: '1.0.0',
  minPlayers: 2,
  maxPlayers: 4,
  engine: squaresEngine,
  configuration: { schema: SquaresConfigSchema, defaults: SQUARES_DEFAULT_CONFIG },
  supportedFeatures: {
    matchmaking: true,
    invitations: true,
    chat: true,
    turnTimer: true,
    rematch: true,
    spectators: false,
  },
  events: squaresEventBindings,
  persistence: squaresRepository,
});
