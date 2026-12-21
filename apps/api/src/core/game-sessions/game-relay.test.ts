import { defineGame, type GameDefinition, type GameRelay } from '@bitlobby/game-sdk';
import { describe, expect, it } from 'vitest';
import { RelayHub } from './game-relay';

// A stand-in game: player "a" may draw while `canvas` is set.
type State = { canvas: string | null };
const relay: GameRelay<State, { type: string }> = {
  events: {
    'x:line': { parse: (d) => d, authorize: (s, p) => s.canvas !== null && p === 'a', buffer: 'append', group: (d) => (d as { id: number }).id },
    'x:undo': { parse: (d) => d, authorize: (_s, p) => p === 'a', buffer: 'undo' },
    'x:clear': { parse: (d) => d, authorize: (_s, p) => p === 'a', buffer: 'clear' },
  },
  bufferKey: (s) => s.canvas,
  archive: (key, messages) => ({ type: `SAVE:${key}:${messages.length}` }),
};
const game = defineGame({ ...({} as GameDefinition<unknown, State, { type: string }>), id: 'x', relay });

describe('relay hub', () => {
  it('buffers what authorised players send, applies undo by group and clear', () => {
    const hub = new RelayHub();
    hub.onState(game, 's', { canvas: '1' }, ['a', 'b'], false);
    expect(hub.apply('s', 'x:line', 'b', { id: 1 })).toBe(false);
    expect(hub.apply('s', 'x:line', 'c', { id: 1 })).toBe(false);
    expect(hub.apply('s', 'x:nope', 'a', {})).toBe(false);
    for (const id of [1, 1, 2, 2]) expect(hub.apply('s', 'x:line', 'a', { id })).toBe(true);
    hub.apply('s', 'x:undo', 'a', {});
    expect(hub.snapshot('s')).toEqual({ key: '1', messages: [1, 1].map((id) => ({ event: 'x:line', from: 'a', data: { id } })) });
    hub.apply('s', 'x:clear', 'a', {});
    expect(hub.snapshot('s').messages).toEqual([]);
  });

  it('keeps the canvas while its key holds, and hands it back when the key changes or the game ends', () => {
    const hub = new RelayHub();
    hub.onState(game, 's', { canvas: '1' }, ['a'], false);
    hub.apply('s', 'x:line', 'a', { id: 1 });
    expect(hub.onState(game, 's', { canvas: '1' }, ['a'], false)).toBeNull();
    const closed = hub.onState(game, 's', { canvas: null }, ['a'], false)!;
    expect(closed.key).toBe('1');
    expect(relay.archive!(closed.key, closed.messages)).toEqual({ type: 'SAVE:1:1' });
    expect(hub.apply('s', 'x:line', 'a', { id: 2 })).toBe(false);
    hub.onState(game, 's', { canvas: '2' }, ['a'], false);
    hub.apply('s', 'x:line', 'a', { id: 3 });
    expect(hub.onState(game, 's', { canvas: '2' }, ['a'], true)?.key).toBe('2');
    expect(hub.get('s')).toBeUndefined();
  });
});
