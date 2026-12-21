import { platformEvents } from '../events/platform-events';
import { gameRegistry } from '../game-registry/game-registry';
import { notificationsService } from './notifications.service';

function ordinal(n: number): string {
  const suffix = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th';
  return `${n}${suffix}`;
}

/** Every finished match leaves a result notification for each player. */
export function registerNotificationSubscribers(): void {
  platformEvents.on('session.ended', async ({ sessionId, gameId, standings }) => {
    const gameName = gameRegistry.has(gameId) ? gameRegistry.get(gameId).displayName : gameId;
    await Promise.all(
      standings.map((s) =>
        notificationsService.notify(s.playerId, {
          type: 'GAME_RESULT',
          title: `${gameName} finished`,
          body:
            s.outcome === 'WIN'
              ? 'You won!'
              : s.outcome === 'FORFEIT'
                ? 'You left before the end'
                : `You placed ${ordinal(s.placement)}`,
          data: { sessionId, gameId, placement: s.placement, outcome: s.outcome },
        }),
      ),
    );
  });
}
