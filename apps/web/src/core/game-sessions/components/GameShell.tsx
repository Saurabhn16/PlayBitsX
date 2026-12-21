import { useState, type CSSProperties } from 'react';
import { useSocketStore } from '../../../infrastructure/socket/socket-client';
import { TurnTimer } from '../../../shared/components/turn-timer';
import { Badge } from '../../../shared/components/ui';
import type { GameShellProps } from '../../../shared/game-module';
import { useMediaQuery } from '../../../shared/hooks/use-media-query';
import { cn } from '../../../shared/utilities/format';
import { useTurnAlert } from '../../alerts/use-turn-alert';
import { useGameModule } from '../game-modules';

/**
 * Platform layout for every game session: status header, board, live
 * scoreboard, feed and chat. Wide screens get a side rail; phones get the
 * scoreboard strip above the board and Feed / Chat tabs below it.
 */
export function GameShell(props: GameShellProps) {
  const { gameId, title, subtitle, deadline = null, myTurn = false, headerActions, scoreboard, banner, children, after, feed, chat } = props;
  const module = useGameModule(gameId);
  const connected = useSocketStore((s) => s.connected);
  const wide = useMediaQuery('(min-width: 1024px)');
  const [tab, setTab] = useState<'feed' | 'chat'>('feed');
  const accent = module?.accent ?? '#6366f1';
  useTurnAlert(myTurn, module?.displayName ?? gameId);

  const header = (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest" style={{ color: accent }}>
          {module?.displayName ?? gameId}
        </p>
        <h1 className="text-lg font-bold sm:text-xl" aria-live="polite">
          {title}
        </h1>
        {subtitle}
      </div>
      <div className="flex items-center gap-2">
        {!connected && <Badge tone="warn">Reconnecting…</Badge>}
        <TurnTimer deadline={deadline} />
        {headerActions}
      </div>
    </div>
  );
  const board = (
    <div
      className="rounded-2xl transition-shadow duration-300"
      data-my-turn={myTurn || undefined}
      style={myTurn ? ({ boxShadow: `0 0 0 2px ${accent}, 0 0 36px ${accent}55` } as CSSProperties) : undefined}
    >
      {children}
    </div>
  );

  if (wide) {
    return (
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-5">
          {header}
          {banner}
          {board}
          {after}
        </div>
        <div className="space-y-5">
          {scoreboard.card}
          {feed?.content}
          {chat}
        </div>
      </div>
    );
  }

  // Games that turn chat off (chat = null) show only their feed.
  const tabs = feed && chat ? ([['feed', feed.label], ['chat', 'Chat']] as const) : null;
  return (
    <div className="space-y-4">
      {header}
      {scoreboard.strip}
      {banner}
      {board}
      {after}
      {tabs && (
        <div role="tablist" className="flex rounded-xl bg-surface-2 p-1">
          {tabs.map(([id, label]) => (
            <button
              key={id}
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={cn('flex-1 rounded-lg py-2 text-sm font-medium transition', tab === id ? 'bg-surface text-ink shadow' : 'text-muted')}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {/* Both stay mounted so switching tabs keeps a half-typed message. */}
      {feed && <div hidden={tab !== 'feed'}>{feed.content}</div>}
      <div hidden={Boolean(tabs) && tab !== 'chat'}>{chat}</div>
    </div>
  );
}
