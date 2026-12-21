import { DRAW_DEFAULT_CONFIG, DRAW_GAME_ID, DrawConfigSchema } from '@bitlobby/contracts/games/draw';
import { defineGame } from '@bitlobby/game-sdk';
import { drawEngine } from './draw.engine';
import { drawEventBindings, drawRelay } from './draw.events';
import { drawRepository } from './draw.repository';

/** Everything the platform needs to host Draw & Guess. Registered in src/games/index.ts. */
export const drawGame = defineGame({
  id: DRAW_GAME_ID,
  displayName: 'Draw & Guess',
  description: 'Take turns drawing a secret word while everyone races to guess it. Faster guesses score more.',
  version: '1.0.0',
  minPlayers: 3,
  maxPlayers: 10,
  engine: drawEngine,
  configuration: { schema: DrawConfigSchema, defaults: DRAW_DEFAULT_CONFIG },
  supportedFeatures: {
    matchmaking: true,
    invitations: true,
    // Guesses replace chat, so the word cannot leak through it.
    chat: false,
    turnTimer: true,
    rematch: true,
    spectators: false,
  },
  events: drawEventBindings,
  persistence: drawRepository,
  relay: drawRelay,
});
