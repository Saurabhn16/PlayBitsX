import { CHESS_DEFAULT_CONFIG, CHESS_GAME_ID, ChessConfigSchema } from '@bitlobby/contracts/games/chess';
import { defineGame } from '@bitlobby/game-sdk';
import { chessEngine } from './chess.engine';
import { chessEventBindings } from './chess.events';
import { chessRepository } from './chess.repository';

/** Everything the platform needs to host Chess. Registered in src/games/index.ts. */
export const chessGame = defineGame({
  id: CHESS_GAME_ID,
  displayName: 'Chess',
  description: 'Classic chess with full rules, clocks from bullet to casual, draw offers and a PGN of every game.',
  version: '1.0.0',
  minPlayers: 2,
  maxPlayers: 2,
  engine: chessEngine,
  configuration: { schema: ChessConfigSchema, defaults: CHESS_DEFAULT_CONFIG },
  supportedFeatures: {
    matchmaking: true,
    invitations: true,
    chat: true,
    turnTimer: true,
    rematch: true,
    spectators: false,
  },
  events: chessEventBindings,
  persistence: chessRepository,
});
