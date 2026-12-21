import type { AnyGameDefinition } from './game-definition';

const GAME_ID_PATTERN = /^[a-z][a-z0-9-]{1,31}$/;

/** Platform-reserved socket namespaces a game id may not take. */
const RESERVED_IDS = new Set([
  'friend',
  'notification',
  'presence',
  'matchmaking',
  'invitation',
  'room',
  'session',
  'chat',
  'call',
  'platform',
]);

export class GameRegistrationError extends Error {
  constructor(gameId: string, reason: string) {
    super(`Cannot register game "${gameId}": ${reason}`);
    this.name = 'GameRegistrationError';
  }
}

export class UnknownGameError extends Error {
  constructor(public readonly gameId: string) {
    super(`Game "${gameId}" is not registered`);
    this.name = 'UnknownGameError';
  }
}

export class GameRegistry {
  private readonly games = new Map<string, AnyGameDefinition>();

  register(definition: AnyGameDefinition): void {
    const { id } = definition;
    if (!GAME_ID_PATTERN.test(id)) throw new GameRegistrationError(id, 'id must match ' + GAME_ID_PATTERN);
    if (RESERVED_IDS.has(id)) throw new GameRegistrationError(id, 'id is a reserved platform namespace');
    if (this.games.has(id)) throw new GameRegistrationError(id, 'already registered');
    if (!Number.isInteger(definition.minPlayers) || definition.minPlayers < 1) {
      throw new GameRegistrationError(id, 'minPlayers must be a positive integer');
    }
    if (!Number.isInteger(definition.maxPlayers) || definition.maxPlayers < definition.minPlayers) {
      throw new GameRegistrationError(id, 'maxPlayers must be an integer >= minPlayers');
    }

    const prefix = `${id}:`;
    const owned = [definition.events.stateEvent, ...Object.keys(definition.events.inbound)];
    for (const event of owned) {
      if (!event.startsWith(prefix)) {
        throw new GameRegistrationError(id, `event "${event}" must be namespaced with "${prefix}"`);
      }
    }

    try {
      definition.configuration.schema.parse(definition.configuration.defaults);
    } catch (err) {
      throw new GameRegistrationError(id, `default configuration is invalid (${(err as Error).message})`);
    }

    this.games.set(id, definition);
  }

  has(gameId: string): boolean {
    return this.games.has(gameId);
  }

  get(gameId: string): AnyGameDefinition {
    const definition = this.games.get(gameId);
    if (!definition) throw new UnknownGameError(gameId);
    return definition;
  }

  list(): AnyGameDefinition[] {
    return [...this.games.values()];
  }
}

/** True when an outbound event name belongs to the game's namespace. */
export function isOwnedEvent(gameId: string, event: string): boolean {
  return event.startsWith(`${gameId}:`);
}
