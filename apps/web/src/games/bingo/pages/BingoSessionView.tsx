import { useMemo, useState, type ReactNode } from 'react';
import { ErrorCodes, type UserSummary } from '@bitlobby/contracts';
import type { BingoPublicState } from '@bitlobby/contracts/games/bingo';
import { ApiError, errorMessage } from '../../../infrastructure/api/http-client';
import { useSocketStore } from '../../../infrastructure/socket/socket-client';
import { toast } from '../../../shared/components/toast';
import { Avatar, Badge, Button, Card, PageSpinner } from '../../../shared/components/ui';
import type { GameSessionViewProps } from '../../../shared/game-module';
import { useCountdown } from '../../../shared/hooks/use-countdown';
import { cn, ordinal } from '../../../shared/utilities/format';
import { BingoBoard } from '../components/BingoBoard';
import { CallHistory } from '../components/CallHistory';
import { PlayerPanel, PlayerStrip } from '../components/PlayerPanel';
import { useBingoSession } from '../hooks/use-bingo-session';
import { bingoSocket } from '../services/bingo.socket';
import { useBingoStore } from '../stores/bingo.store';
import { bestCalls, calledNumbers, completedLines } from '../utilities/lines';

export function BingoSessionView({ session, me, chat, leave, backToRoom, rematch, playerStats }: GameSessionViewProps) {
  useBingoSession(session);
  const { sync, lastCall, feed } = useBingoStore();
  const connected = useSocketStore((s) => s.connected);
  const [pending, setPending] = useState<string | null>(null);
  const [showHints, setShowHints] = useState(true);
  const countdown = useCountdown(sync?.public.phaseDeadlineAt ?? null);

  const called = useMemo(() => calledNumbers(sync?.public.calls ?? []), [sync?.public.calls]);
  const board = sync?.private?.board ?? null;
  const hints = useMemo(() => (board && showHints ? bestCalls(board, called) : undefined), [board, called, showHints]);

  if (!sync) return <PageSpinner />;

  const state = sync.public;
  const mine = sync.private;
  const users = new Map(session.players.map((p) => [p.user.id, p.user]));
  const meActive = mine?.status === 'ACTIVE';
  const myTurn = state.phase === 'PLAYING' && state.currentPlayerId === me.id && meActive;
  const current = state.currentPlayerId ? users.get(state.currentPlayerId) : undefined;
  const isHost = state.hostId === me.id;

  async function act(key: string, action: () => Promise<unknown>) {
    if (pending) return;
    setPending(key);
    try {
      await action();
    } catch (err) {
      // A stale action means someone acted first; the server already re-sent the state.
      if (!(err instanceof ApiError && err.code === ErrorCodes.STALE_STATE)) toast.error(errorMessage(err));
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="grid gap-4 sm:gap-6 lg:grid-cols-[1fr_340px]">
      <div className="space-y-4 sm:space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-amber-300">Bingo</p>
            <h1 className="text-lg font-bold sm:text-xl">
              {state.phase === 'SETUP' && 'Arrange your board'}
              {state.phase === 'PLAYING' && (myTurn ? 'Your turn — call a number' : `${current?.displayName ?? '…'} is calling`)}
              {state.phase === 'FINISHED' && 'Game over'}
            </h1>
            {state.phase === 'SETUP' && state.startingPlayerId && (
              <p className="text-xs text-muted" data-testid="first-caller">
                {state.startingPlayerId === me.id ? 'You call first' : `${users.get(state.startingPlayerId)?.displayName ?? '…'} calls first`}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            {!connected && <Badge tone="warn">Reconnecting…</Badge>}
            {countdown !== null && state.phase !== 'FINISHED' && (
              <span
                className={cn(
                  'rounded-lg px-3 py-1.5 font-mono text-lg font-bold tabular-nums',
                  countdown <= 5 ? 'bg-rose-500/20 text-rose-200' : 'bg-surface-2 text-ink',
                )}
              >
                {countdown}s
              </span>
            )}
            {state.phase !== 'FINISHED' && meActive && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  if (window.confirm('Leave the game? You will forfeit.')) void leave();
                }}
              >
                Forfeit
              </Button>
            )}
          </div>
        </div>

        <div className="lg:hidden">
          <PlayerStrip state={state} session={session} meId={me.id} />
        </div>

        {state.phase === 'FINISHED' && <ResultBanner state={state} meId={me.id} users={users} backToRoom={backToRoom} rematch={rematch} />}
        {state.phase === 'FINISHED' && playerStats}

        <Card className="flex flex-col items-center gap-4 sm:gap-5">
          {board ? (
            <BingoBoard
              board={board}
              called={called}
              completedLineIds={mine?.completedLineIds ?? completedLines(board, called)}
              winningLines={state.config.winningLines}
              selectable={myTurn && !pending}
              onSelect={(n) => act('call', () => bingoSocket.callNumber(session.id, n, sync.version))}
              lastCalled={lastCall?.number ?? state.calls.at(-1)?.number ?? null}
              hints={hints}
            />
          ) : (
            <p className="text-sm text-muted">You are spectating this game.</p>
          )}

          {state.phase === 'SETUP' && mine && (
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Button
                variant="secondary"
                busy={pending === 'shuffle'}
                disabled={mine.shufflesRemaining <= 0}
                onClick={() => act('shuffle', () => bingoSocket.shuffle(session.id))}
              >
                🔀 Shuffle ({mine.shufflesRemaining} left)
              </Button>
              {isHost ? (
                <Button busy={pending === 'start'} onClick={() => act('start', () => bingoSocket.start(session.id))}>
                  Start calling
                </Button>
              ) : (
                <span className="text-sm text-muted">Waiting for the host to start…</span>
              )}
            </div>
          )}

          {state.phase === 'PLAYING' && (
            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-sm text-muted">
              <span>
                Goal: <b className="text-ink">{state.config.winningLines}</b> lines · you have{' '}
                <b className="text-amber-300">{mine?.completedLineIds.length ?? 0}</b>
              </span>
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={showHints} onChange={(e) => setShowHints(e.target.checked)} /> Hints
              </label>
            </div>
          )}
          {mine?.status === 'FORFEITED' && state.phase !== 'FINISHED' && <Badge tone="bad">You forfeited this game</Badge>}
        </Card>

        {state.phase === 'FINISHED' && state.revealedBoards && (
          <Card title="Everyone's boards">
            <div className="grid grid-cols-2 gap-4 sm:gap-6 xl:grid-cols-3">
              {state.players
                .filter((p) => p.id !== me.id && state.revealedBoards?.[p.id])
                .map((p) => {
                  const b = state.revealedBoards![p.id]!;
                  return (
                    <div key={p.id} className="space-y-2">
                      <p className="text-sm font-medium">{users.get(p.id)?.displayName}</p>
                      <BingoBoard board={b} called={called} completedLineIds={completedLines(b, called)} winningLines={state.config.winningLines} size="sm" />
                    </div>
                  );
                })}
            </div>
          </Card>
        )}
      </div>

      <div className="space-y-4 sm:space-y-5">
        <div className="hidden lg:block">
          <PlayerPanel state={state} session={session} meId={me.id} />
        </div>
        <CallHistory calls={state.calls} feed={feed} />
        {chat}
      </div>
    </div>
  );
}

function ResultBanner({
  state,
  meId,
  users,
  backToRoom,
  rematch,
}: {
  state: BingoPublicState;
  meId: string;
  users: Map<string, UserSummary>;
  backToRoom(): void;
  rematch: ReactNode;
}) {
  const iWon = state.winnerIds.includes(meId);
  const ranked = [...state.players].sort(
    (a, b) =>
      Number(state.winnerIds.includes(b.id)) - Number(state.winnerIds.includes(a.id)) ||
      Number(a.status === 'FORFEITED') - Number(b.status === 'FORFEITED') ||
      b.completedLines - a.completedLines,
  );
  return (
    <div
      className={cn(
        'rounded-2xl border p-4 animate-pop sm:p-5',
        iWon ? 'border-amber-300/60 bg-gradient-to-r from-amber-500/20 to-orange-500/10' : 'border-line bg-surface/80',
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xl font-black sm:text-2xl">{iWon ? (state.winnerIds.length > 1 ? '🤝 Shared victory!' : '🏆 You won!') : 'Better luck next time'}</p>
          <p className="text-sm text-muted">
            {state.finishReason === 'LAST_PLAYER_STANDING' ? 'Everyone else left the game.' : `First to ${state.config.winningLines} lines.`}
          </p>
          <p className="mt-1 text-xs text-muted" data-testid="match-summary">
            {matchDuration(state) && <>Lasted {matchDuration(state)} · </>}
            {state.calls.length} numbers called
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {rematch}
          <Button variant="secondary" onClick={backToRoom}>
            Back to room
          </Button>
        </div>
      </div>
      <ol className="mt-4 flex flex-wrap gap-3">
        {ranked.map((p, i) => {
          const user = users.get(p.id);
          if (!user) return null;
          return (
            <li key={p.id} className="flex items-center gap-2 rounded-xl bg-black/20 px-3 py-2 text-sm">
              <span className="font-mono text-muted">{state.winnerIds.includes(p.id) ? '1st' : ordinal(i + 1)}</span>
              <Avatar user={user} size={24} />
              {user.displayName}
              <span className="text-xs text-muted">{p.status === 'FORFEITED' ? 'forfeit' : `${p.completedLines} lines`}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** Calling time from the first call phase to the end, as m:ss. */
function matchDuration(state: BingoPublicState): string | null {
  if (!state.startedPlayingAt || !state.finishedAt) return null;
  const seconds = Math.max(0, Math.round((state.finishedAt - state.startedPlayingAt) / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
