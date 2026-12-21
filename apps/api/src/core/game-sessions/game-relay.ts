import type { RelaySyncDto } from '@bitlobby/contracts';
import type { AnyGameDefinition, RelayMessage } from '@bitlobby/game-sdk';

/** Most messages one canvas may hold (about 2 minutes of drawing at the rate limit). */
const MAX_MESSAGES = 5_000;

interface Canvas {
  key: string | null;
  messages: RelayMessage[];
}

interface Entry {
  definition: AnyGameDefinition;
  state: unknown;
  participants: Set<string>;
  canvas: Canvas;
}

export interface ClosedCanvas {
  key: string;
  messages: readonly RelayMessage[];
}

/**
 * In-memory relay state per session: the latest committed game state (to
 * authorize senders without a database read) and the current canvas buffer.
 * One process only; a restart loses the canvas in progress.
 */
export class RelayHub {
  private readonly sessions = new Map<string, Entry>();

  get(sessionId: string): Entry | undefined {
    return this.sessions.get(sessionId);
  }

  /** Records a committed state. Returns the canvas it closed, if it had anything on it. */
  onState(definition: AnyGameDefinition, sessionId: string, state: unknown, participantIds: readonly string[], finished: boolean): ClosedCanvas | null {
    if (!definition.relay) return null;
    const key = finished ? null : definition.relay.bufferKey(state);
    const entry = this.sessions.get(sessionId);
    const previous = entry?.canvas;
    const closed = previous && previous.key !== null && previous.key !== key && previous.messages.length > 0 ? { key: previous.key, messages: previous.messages } : null;
    if (finished) {
      this.sessions.delete(sessionId);
      return closed;
    }
    const canvas = previous && previous.key === key ? previous : { key, messages: [] };
    this.sessions.set(sessionId, { definition, state, participants: new Set(participantIds), canvas });
    return closed;
  }

  /** Applies a message to the buffer if the sender may send it now. */
  apply(sessionId: string, event: string, from: string, data: unknown): boolean {
    const entry = this.sessions.get(sessionId);
    const binding = entry?.definition.relay?.events[event];
    if (!entry || !binding || entry.canvas.key === null || !entry.participants.has(from) || !binding.authorize(entry.state, from)) return false;
    const { messages } = entry.canvas;
    switch (binding.buffer) {
      case 'append':
        if (messages.length >= MAX_MESSAGES) return false;
        messages.push({ event, from, data, group: binding.group?.(data) ?? null });
        return true;
      case 'undo': {
        // Removes the last unit: every trailing message of the last group.
        const group = messages.at(-1)?.group ?? null;
        if (group === null) messages.pop();
        else while (messages.length > 0 && messages.at(-1)!.group === group) messages.pop();
        return true;
      }
      case 'clear':
        messages.length = 0;
        return true;
    }
  }

  snapshot(sessionId: string): RelaySyncDto {
    const canvas = this.sessions.get(sessionId)?.canvas;
    return { key: canvas?.key ?? null, messages: (canvas?.messages ?? []).map(({ event, from, data }) => ({ event, from, data })) };
  }

  forget(sessionId: string): void {
    this.sessions.delete(sessionId);
  }
}
