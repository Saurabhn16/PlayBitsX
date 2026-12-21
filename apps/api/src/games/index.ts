import type { GameRegistry } from '@bitlobby/game-sdk';
import { bingoGame } from './bingo/bingo.module';
import { squaresGame } from './squares/squares.module';

/**
 * Composition root for game modules — the only place the platform learns
 * which games are installed. Adding a game = one import + one entry here.
 */
export const installedGames = [bingoGame, squaresGame];

export function registerInstalledGames(registry: GameRegistry): void {
  for (const game of installedGames) registry.register(game);
}
