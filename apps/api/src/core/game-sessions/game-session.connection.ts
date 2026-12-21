import { PlatformEvents, type SessionPlayerConnectionPayload } from '@bitlobby/contracts';
import { prisma } from '../../infrastructure/database/prisma';
import { logger } from '../../infrastructure/logging/logger';
import { socketGateway } from '../../infrastructure/socket/socket.gateway';
import { channels } from '../../shared/constants/channels';
import { platformEvents } from '../events/platform-events';

/**
 * Tells everyone in a running session when a player's connection drops or
 * comes back. Presence only: game state never changes because of it.
 */
export function registerSessionConnectionSubscribers(): void {
  // Users last announced as connected; online ↔ in_game changes are not connection changes.
  const connectedUsers = new Set<string>();

  platformEvents.on('presence.changed', async ({ userId, status }) => {
    const connected = status !== 'offline';
    if (connected === connectedUsers.has(userId)) return;
    if (connected) connectedUsers.add(userId);
    else connectedUsers.delete(userId);
    try {
      const players = await prisma.gamePlayer.findMany({
        where: { userId, status: 'ACTIVE', session: { status: 'ACTIVE' } },
        select: { sessionId: true },
      });
      // A newer change arrived while we were looking up sessions: it announces instead,
      // so a reconnect's "online" is never overtaken by the "offline" before it.
      if (connectedUsers.has(userId) !== connected) return;
      for (const { sessionId } of players) {
        const payload: SessionPlayerConnectionPayload = { sessionId, userId, connected };
        socketGateway.toChannel(channels.session(sessionId), PlatformEvents.session.playerConnection, payload);
      }
    } catch (err) {
      logger.warn({ err, userId }, 'could not announce player connection');
    }
  });
}
