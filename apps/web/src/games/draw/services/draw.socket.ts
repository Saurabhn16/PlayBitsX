import { PlatformEvents, type GameActionAck, type RelaySyncDto } from '@bitlobby/contracts';
import { DrawEvents } from '@bitlobby/contracts/games/draw';
import { emitCommand, emitEvent } from '../../../infrastructure/socket/socket-client';

export const drawSocket = {
  chooseWord: (sessionId: string, index: number) =>
    emitCommand<GameActionAck>(DrawEvents.chooseWord, { sessionId, requestId: crypto.randomUUID(), payload: { index } }),
  guess: (sessionId: string, text: string) => emitCommand<GameActionAck>(DrawEvents.guess, { sessionId, requestId: crypto.randomUUID(), payload: { text } }),
  /** The current drawing, for joining mid-turn or reconnecting. */
  sync: (sessionId: string) => emitCommand<RelaySyncDto>(PlatformEvents.session.relaySync, { sessionId }),
  /** The drawer's canvas: relayed to the other players, not acknowledged. */
  relay: (sessionId: string, event: string, data: unknown) => emitEvent(event, { sessionId, data }),
};
