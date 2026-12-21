import { describe, expect, it } from 'vitest';
import type { AnyGameDefinition } from './game-definition';
import { GameRegistrationError, GameRegistry, UnknownGameError } from './game-registry';

function definition(overrides: Partial<AnyGameDefinition> = {}): AnyGameDefinition {
  return {
    id: 'demo',
    displayName: 'Demo',
    description: 'test fixture',
    version: '1.0.0',
    minPlayers: 2,
    maxPlayers: 4,
    engine: {} as AnyGameDefinition['engine'],
    configuration: { schema: { parse: (v: unknown) => v }, defaults: {} },
    supportedFeatures: {
      matchmaking: true,
      invitations: true,
      chat: true,
      turnTimer: false,
      rematch: true,
      spectators: false,
    },
    events: { stateEvent: 'demo:game:state', inbound: { 'demo:move': { parse: (p: unknown) => p } }, outbound: () => [] },
    persistence: { load: async () => ({}), save: async () => undefined },
    ...overrides,
  } as AnyGameDefinition;
}

describe('GameRegistry', () => {
  it('registers and resolves a game', () => {
    const registry = new GameRegistry();
    registry.register(definition());
    expect(registry.has('demo')).toBe(true);
    expect(registry.get('demo').displayName).toBe('Demo');
    expect(registry.list()).toHaveLength(1);
  });

  it('rejects duplicates', () => {
    const registry = new GameRegistry();
    registry.register(definition());
    expect(() => registry.register(definition())).toThrow(GameRegistrationError);
  });

  it('rejects invalid ids and reserved platform namespaces', () => {
    const registry = new GameRegistry();
    expect(() => registry.register(definition({ id: 'Demo' }))).toThrow(/id must match/);
    expect(() => registry.register(definition({ id: 'room' }))).toThrow(/reserved/);
  });

  it('rejects invalid player bounds', () => {
    const registry = new GameRegistry();
    expect(() => registry.register(definition({ minPlayers: 0 }))).toThrow(/minPlayers/);
    expect(() => registry.register(definition({ minPlayers: 3, maxPlayers: 2 }))).toThrow(/maxPlayers/);
  });

  it('requires game events to live in the game namespace', () => {
    const registry = new GameRegistry();
    const events = { stateEvent: 'demo:game:state', inbound: { 'room:hijack': { parse: (p: unknown) => p } }, outbound: () => [] };
    expect(() => registry.register(definition({ events }))).toThrow(/namespaced/);
  });

  it('rejects a default configuration its own schema refuses', () => {
    const registry = new GameRegistry();
    const configuration = {
      schema: {
        parse: () => {
          throw new Error('bad');
        },
      },
      defaults: {},
    };
    expect(() => registry.register(definition({ configuration }))).toThrow(/default configuration/);
  });

  it('throws UnknownGameError for unregistered games', () => {
    expect(() => new GameRegistry().get('nope')).toThrow(UnknownGameError);
  });
});
