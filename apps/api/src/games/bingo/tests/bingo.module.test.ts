import { BingoEvents } from '@bitlobby/contracts/games/bingo';
import { GameRegistry } from '@bitlobby/game-sdk';
import { describe, expect, it } from 'vitest';
import { bingoEventBindings } from '../bingo.events';
import { bingoGame } from '../bingo.module';
import { act, player, startedGame } from './helpers';

describe('Bingo module registration', () => {
  it('registers with the platform registry as a 2–5 player game', () => {
    const registry = new GameRegistry();
    registry.register(bingoGame);
    const def = registry.get('bingo');
    expect(def.minPlayers).toBe(2);
    expect(def.maxPlayers).toBe(5);
    expect(def.configuration.schema.parse({})).toEqual(def.configuration.defaults);
  });

  it('maps inbound socket events to engine actions and validates payloads', () => {
    const { inbound } = bingoEventBindings;
    expect(Object.keys(inbound).sort()).toEqual(
      [BingoEvents.boardShuffle, BingoEvents.gameStart, BingoEvents.numberCall].sort(),
    );
    expect(inbound[BingoEvents.numberCall]!.parse({ number: 7 })).toEqual({ type: 'CALL_NUMBER', number: 7 });
    expect(() => inbound[BingoEvents.numberCall]!.parse({ number: 0 })).toThrow();
    expect(() => inbound[BingoEvents.numberCall]!.parse({ number: '7' })).toThrow();
    expect(inbound[BingoEvents.boardShuffle]!.parse({})).toEqual({ type: 'SHUFFLE_BOARD' });
    expect(() => inbound[BingoEvents.gameStart]!.parse({ extra: 1 })).toThrow();
  });

  it('maps domain events to namespaced outbound events without leaking line ids', () => {
    const { state, clock, random } = startedGame(2);
    const t = act(state, { type: 'CALL_NUMBER', number: 13 }, player('p1'), clock.ctx(random));
    const emissions = t.events.flatMap((e) => bingoEventBindings.outbound(e, t.state));
    expect(emissions[0]).toMatchObject({ event: BingoEvents.numberCalled, to: 'session' });
    expect(emissions.every((e) => e.event.startsWith('bingo:'))).toBe(true);

    const lineEmission = bingoEventBindings.outbound(
      { type: 'LINES_COMPLETED', playerId: 'p1', newLineIds: [3], totalLines: 1 },
      t.state,
    )[0]!;
    expect(lineEmission.payload).toEqual({ playerId: 'p1', newLines: 1, totalLines: 1 });
  });
});
