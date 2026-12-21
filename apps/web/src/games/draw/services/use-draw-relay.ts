import { useCallback, useEffect, useState } from 'react';
import type { RelayMessageDto } from '@bitlobby/contracts';
import { DrawEvents } from '@bitlobby/contracts/games/draw';
import { useOnConnect, useSocketEvent } from '../../../infrastructure/socket/use-socket-event';
import { applyRelay, type CanvasOp } from '../utilities/canvas';
import { drawSocket } from './draw.socket';

export interface DrawRelay {
  ops: CanvasOp[];
  /** Bumps when the drawing is replaced or shrinks, so the canvas repaints in full. */
  generation: number;
  /** The drawer's own message: applied here and relayed to everyone else. */
  send(event: string, data: unknown): void;
}

const RELAYED = [DrawEvents.stroke, DrawEvents.fill, DrawEvents.undo, DrawEvents.clear];

/**
 * The live canvas of one turn: loads the drawing so far when the turn starts
 * (or after reconnecting), then applies relayed strokes as they arrive.
 */
export function useDrawRelay(sessionId: string, turn: number, drawing: boolean): DrawRelay {
  const [canvas, setCanvas] = useState<{ ops: CanvasOp[]; generation: number }>({ ops: [], generation: 0 });

  const apply = useCallback((event: string, data: unknown) => {
    setCanvas((c) => {
      const ops = applyRelay(c.ops, event, data);
      return { ops, generation: ops.length < c.ops.length || event === DrawEvents.clear ? c.generation + 1 : c.generation };
    });
  }, []);

  // A new turn starts blank.
  useEffect(() => {
    setCanvas((c) => ({ ops: [], generation: c.generation + 1 }));
  }, [turn]);

  useOnConnect(() => {
    if (!drawing) return;
    let live = true;
    drawSocket
      .sync(sessionId)
      .then((snapshot) => {
        if (!live || snapshot.key !== String(turn)) return;
        const ops = snapshot.messages.reduce<CanvasOp[]>((acc, m) => applyRelay(acc, m.event, m.data), []);
        setCanvas((c) => ({ ops, generation: c.generation + 1 }));
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [sessionId, turn, drawing]);

  for (const event of RELAYED) {
    // A fixed list: the hooks run in the same order on every render.
    useSocketEvent<RelayMessageDto>(event, (m) => {
      if (m.sessionId === sessionId) apply(event, m.data);
    });
  }

  const send = useCallback(
    (event: string, data: unknown) => {
      apply(event, data);
      drawSocket.relay(sessionId, event, data);
    },
    [apply, sessionId],
  );

  return { ...canvas, send };
}
