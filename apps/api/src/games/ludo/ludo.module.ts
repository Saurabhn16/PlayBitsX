import { LUDO_DEFAULT_CONFIG, LUDO_GAME_ID, LudoConfigSchema } from '@bitlobby/contracts/games/ludo';
import { defineGame } from '@bitlobby/game-sdk';
import { ludoEngine } from './ludo.engine';
import { ludoEventBindings } from './ludo.events';
import { ludoRepository } from './ludo.repository';

/** Everything the platform needs to host Ludo. Registered in src/games/index.ts. */
export const ludoGame = defineGame({
  id: LUDO_GAME_ID,
  displayName: 'Ludo',
  description: 'Roll, race your four tokens around the board and home. A 6 brings a token out and rolls again; land on a rival to send them back.',
  version: '1.0.0',
  minPlayers: 2,
  maxPlayers: 4,
  engine: ludoEngine,
  configuration: { schema: LudoConfigSchema, defaults: LUDO_DEFAULT_CONFIG },
  supportedFeatures: {
    matchmaking: true,
    invitations: true,
    chat: true,
    turnTimer: true,
    rematch: true,
    spectators: false,
  },
  events: ludoEventBindings,
  persistence: ludoRepository,
});
