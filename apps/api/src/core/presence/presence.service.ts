import type { PresenceStatus } from '@bitlobby/contracts';
import { prisma } from '../../infrastructure/database/prisma';
import { platformEvents } from '../events/platform-events';

interface PresenceEntry {
  sockets: Set<string>;
  inGame: boolean;
}

/**
 * Tracks which users are connected and whether they are in a game.
 * In-memory: correct for a single API instance (see docs/implementation/KNOWN_ISSUES.md).
 */
class PresenceService {
  private readonly entries = new Map<string, PresenceEntry>();

  statusOf(userId: string): PresenceStatus {
    const entry = this.entries.get(userId);
    if (!entry || entry.sockets.size === 0) return 'offline';
    return entry.inGame ? 'in_game' : 'online';
  }

  statusesOf(userIds: readonly string[]): Map<string, PresenceStatus> {
    return new Map(userIds.map((id) => [id, this.statusOf(id)]));
  }

  async connect(userId: string, socketId: string): Promise<void> {
    const before = this.statusOf(userId);
    let entry = this.entries.get(userId);
    if (!entry) {
      entry = { sockets: new Set(), inGame: false };
      this.entries.set(userId, entry);
    }
    const firstSocket = entry.sockets.size === 0;
    entry.sockets.add(socketId);
    if (firstSocket) {
      const active = await prisma.gamePlayer.count({
        where: { userId, status: 'ACTIVE', session: { status: 'ACTIVE' } },
      });
      entry.inGame = active > 0;
    }
    this.publishIfChanged(userId, before);
  }

  disconnect(userId: string, socketId: string): void {
    const entry = this.entries.get(userId);
    if (!entry) return;
    const before = this.statusOf(userId);
    entry.sockets.delete(socketId);
    if (entry.sockets.size === 0) this.entries.delete(userId);
    this.publishIfChanged(userId, before);
  }

  setInGame(userIds: readonly string[], inGame: boolean): void {
    for (const userId of userIds) {
      const entry = this.entries.get(userId);
      if (!entry) continue;
      const before = this.statusOf(userId);
      entry.inGame = inGame;
      this.publishIfChanged(userId, before);
    }
  }

  reset(): void {
    this.entries.clear();
  }

  private publishIfChanged(userId: string, before: PresenceStatus): void {
    const after = this.statusOf(userId);
    if (after !== before) platformEvents.emit('presence.changed', { userId, status: after });
  }
}

export const presenceService = new PresenceService();

export function registerPresenceSubscribers(): void {
  platformEvents.on('session.started', ({ playerIds }) => presenceService.setInGame(playerIds, true));
  platformEvents.on('session.playerLeft', ({ userId }) => presenceService.setInGame([userId], false));
  platformEvents.on('session.ended', ({ standings }) =>
    presenceService.setInGame(
      standings.map((s) => s.playerId),
      false,
    ),
  );
}
