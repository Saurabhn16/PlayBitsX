import type { SessionDto, UserSummary } from '@bitlobby/contracts';
import { BINGO_LETTERS, BINGO_MAX_NUMBER, type BingoPublicPlayer, type BingoPublicState } from '@bitlobby/contracts/games/bingo';
import { Avatar, Badge, Card } from '../../../shared/components/ui';
import { cn } from '../../../shared/utilities/format';

interface Standing {
  player: BingoPublicPlayer;
  user: UserSummary;
  connected: boolean;
  /** 1-based; players level on lines share a position. Null for forfeits. */
  position: number | null;
}

/** Live order: winners, then most lines, forfeits last; seat breaks ties. */
export function standings(state: BingoPublicState, session: SessionDto): Standing[] {
  const seats = new Map(session.players.map((p) => [p.user.id, p]));
  const score = (p: BingoPublicPlayer) => (p.status === 'FORFEITED' ? -1 : state.winnerIds.includes(p.id) ? 1000 : p.completedLines);
  const rows = state.players.flatMap((player) => {
    const seat = seats.get(player.id);
    return seat ? [{ player, user: seat.user, connected: seat.connected }] : [];
  });
  rows.sort((a, b) => score(b.player) - score(a.player) || a.player.seat - b.player.seat);
  return rows.map((r) => ({
    ...r,
    position: r.player.status === 'FORFEITED' ? null : 1 + rows.filter((o) => score(o.player) > score(r.player)).length,
  }));
}

function LineLetters({ lines, target }: { lines: number; target: number }) {
  if (target !== BINGO_LETTERS.length) {
    return (
      <span className="font-mono text-xs font-bold text-amber-300">
        {lines}/{target}
      </span>
    );
  }
  return (
    <span className="flex gap-0.5 font-mono text-xs font-black tracking-widest" aria-label={`${lines} of ${target} lines`}>
      {BINGO_LETTERS.map((letter, i) => (
        <span key={letter} className={i < lines ? 'text-amber-300' : 'text-white/15'}>
          {letter}
        </span>
      ))}
    </span>
  );
}

function lineKinds({ rows, columns, diagonals }: BingoPublicPlayer['lines']): string {
  const part = (n: number, one: string, many: string) => (n ? `${n} ${n === 1 ? one : many}` : null);
  return [part(rows, 'row', 'rows'), part(columns, 'col', 'cols'), part(diagonals, 'diag', 'diags')].filter(Boolean).join(' · ');
}

/** Compact, horizontally scrolling scoreboard for narrow screens. */
export function PlayerStrip({ state, session, meId }: { state: BingoPublicState; session: SessionDto; meId: string }) {
  return (
    <div className="flex gap-2 overflow-x-auto pb-1" data-testid="scoreboard-strip">
      {standings(state, session).map(({ player: p, user, connected, position }) => {
        const isTurn = state.phase === 'PLAYING' && state.currentPlayerId === p.id;
        const won = state.winnerIds.includes(p.id);
        const offline = !connected && p.status === 'ACTIVE' && state.phase !== 'FINISHED';
        return (
          <div
            key={p.id}
            data-player={p.id}
            className={cn(
              'flex shrink-0 items-center gap-2 rounded-xl border px-2.5 py-1.5',
              isTurn ? 'border-indigo-400/80 bg-indigo-500/15' : won ? 'border-emerald-400/60 bg-emerald-500/10' : 'border-line bg-surface-2',
              p.status === 'FORFEITED' && 'opacity-50',
            )}
          >
            <span className="font-mono text-xs text-muted">{position ?? '–'}</span>
            <span className="relative">
              <Avatar user={user} size={26} />
              {offline && <span className="absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border-2 border-surface bg-rose-500" title="Offline" />}
            </span>
            <div className="leading-tight">
              <p className="max-w-24 truncate text-xs font-medium">{p.id === meId ? 'You' : user.displayName}</p>
              <LineLetters lines={p.completedLines} target={state.config.winningLines} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Live scoreboard: position, BINGO progress and line kinds, turn and connection status. */
export function PlayerPanel({ state, session, meId }: { state: BingoPublicState; session: SessionDto; meId: string }) {
  const live = state.phase === 'PLAYING';
  return (
    <Card
      title={
        // LIVE sits by the title: the floating call button docks over the card's right corner.
        <span className="flex items-center gap-2">
          Scoreboard
          {live && (
            <span className="flex items-center gap-1.5 rounded-full bg-rose-500/15 px-2 py-0.5 text-[11px] font-bold tracking-widest text-rose-300">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-rose-400" /> LIVE
            </span>
          )}
        </span>
      }
    >
      <ol className="space-y-2" data-testid="scoreboard">
        {standings(state, session).map(({ player: p, user, connected, position }) => {
          const isTurn = live && state.currentPlayerId === p.id;
          const won = state.winnerIds.includes(p.id);
          const offline = !connected && p.status === 'ACTIVE' && state.phase !== 'FINISHED';
          const kinds = lineKinds(p.lines);
          return (
            <li
              key={p.id}
              data-player={p.id}
              className={cn(
                'flex items-center gap-3 rounded-xl border p-2.5 transition',
                isTurn ? 'border-indigo-400/70 bg-indigo-500/10' : won ? 'border-emerald-400/50 bg-emerald-500/10' : 'border-transparent bg-surface-2',
                p.status === 'FORFEITED' && 'opacity-50',
              )}
            >
              <span className={cn('w-5 text-center font-mono text-sm font-bold', position === 1 ? 'text-amber-300' : 'text-muted')}>{position ?? '–'}</span>
              <span className="relative">
                <Avatar user={user} size={34} />
                {offline && <span className="absolute -right-0.5 -bottom-0.5 h-3 w-3 rounded-full border-2 border-surface bg-rose-500" />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">
                  {user.displayName} {p.id === meId && <span className="text-muted">(you)</span>}
                </p>
                <LineLetters lines={p.completedLines} target={state.config.winningLines} />
                {kinds && <p className="truncate text-[11px] text-muted">{kinds}</p>}
              </div>
              <div className="flex flex-col items-end gap-1">
                {won && <Badge tone="good">Winner</Badge>}
                {p.status === 'FORFEITED' && <Badge tone="bad">Forfeited</Badge>}
                {offline && <Badge tone="warn">Offline</Badge>}
                {isTurn && <Badge tone="brand">Calling</Badge>}
                {state.phase === 'SETUP' && state.startingPlayerId === p.id && <Badge tone="brand">Calls first</Badge>}
                {p.id === state.hostId && state.phase === 'SETUP' && <Badge>Host</Badge>}
                <span className="text-xs tabular-nums text-muted">
                  {p.completedLines}/{state.config.winningLines}
                </span>
              </div>
            </li>
          );
        })}
      </ol>
      <p className="mt-3 flex justify-between border-t border-line pt-3 text-xs text-muted">
        <span>Numbers called</span>
        <span className="font-mono tabular-nums text-ink" data-testid="numbers-called">
          {state.calls.length} / {BINGO_MAX_NUMBER}
        </span>
      </p>
    </Card>
  );
}
