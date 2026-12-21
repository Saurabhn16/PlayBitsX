import type { GameContext } from '@bitlobby/game-sdk';
import { secureRandom } from '../../shared/utilities/random';

export function createGameContext(now = Date.now()): GameContext {
  return { now, random: secureRandom };
}
