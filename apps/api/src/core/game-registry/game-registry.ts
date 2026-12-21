import { ErrorCodes, type GameCatalogEntry } from '@bitlobby/contracts';
import { GameRegistry, type AnyGameDefinition } from '@bitlobby/game-sdk';
import { AppError, Errors, zodIssues } from '../../shared/errors/app-error';
import { ZodError } from 'zod';

/**
 * The platform's single registry. Populated at startup by the composition
 * root (src/games/index.ts); core code only ever reads from it.
 */
export const gameRegistry = new GameRegistry();

export function requireGame(gameId: string): AnyGameDefinition {
  if (!gameRegistry.has(gameId)) throw new AppError(404, ErrorCodes.UNKNOWN_GAME, `Unknown game "${gameId}"`);
  return gameRegistry.get(gameId);
}

/** Validates a game's configuration (defaults applied) with the game's own schema. */
export function parseGameConfig(definition: AnyGameDefinition, raw: unknown): Record<string, unknown> {
  try {
    return definition.configuration.schema.parse({
      ...(definition.configuration.defaults as Record<string, unknown>),
      ...((raw ?? {}) as Record<string, unknown>),
    }) as Record<string, unknown>;
  } catch (err) {
    throw Errors.validation(
      `Invalid ${definition.displayName} configuration`,
      err instanceof ZodError ? zodIssues(err) : (err as Error).message,
    );
  }
}

export function toCatalogEntry(definition: AnyGameDefinition): GameCatalogEntry {
  return {
    id: definition.id,
    displayName: definition.displayName,
    description: definition.description,
    version: definition.version,
    minPlayers: definition.minPlayers,
    maxPlayers: definition.maxPlayers,
    supportedFeatures: { ...definition.supportedFeatures },
    defaultConfig: { ...(definition.configuration.defaults as Record<string, unknown>) },
  };
}
