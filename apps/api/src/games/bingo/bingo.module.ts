import { BINGO_DEFAULT_CONFIG, BINGO_GAME_ID, BingoConfigSchema } from '@bitlobby/contracts/games/bingo';
import { defineGame } from '@bitlobby/game-sdk';
import { bingoEngine } from './bingo.engine';
import { bingoEventBindings } from './bingo.events';
import { bingoRepository } from './bingo.repository';

/** Everything the platform needs to host Bingo. Registered in src/games/index.ts. */
export const bingoGame = defineGame({
  id: BINGO_GAME_ID,
  displayName: 'Bingo',
  description:
    'Everyone gets a secret 5×5 board of 1–25. Take turns calling numbers — first to complete 5 lines (B-I-N-G-O) wins.',
  version: '1.0.0',
  minPlayers: 2,
  maxPlayers: 5,
  engine: bingoEngine,
  configuration: { schema: BingoConfigSchema, defaults: BINGO_DEFAULT_CONFIG },
  supportedFeatures: {
    matchmaking: true,
    invitations: true,
    chat: true,
    turnTimer: true,
    rematch: true,
    spectators: false,
  },
  events: bingoEventBindings,
  persistence: bingoRepository,
});
