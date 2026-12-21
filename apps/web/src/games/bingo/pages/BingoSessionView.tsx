import { useEffect, useMemo, useRef, useState } from 'react';
import { ErrorCodes } from '@bitlobby/contracts';
import { ApiError, errorMessage } from '../../../infrastructure/api/http-client';
import { playSound } from '../../../shared/audio/sounds';
import { matchDuration, ResultBanner } from '../../../shared/components/result-banner';
import { rankPositions } from '../../../shared/components/scoreboard';
import { toast } from '../../../shared/components/toast';
import { Badge, Button, Card, PageSpinner } from '../../../shared/components/ui';
import type { GameSessionViewProps } from '../../../shared/game-module';
import { BingoBoard } from '../components/BingoBoard';
import { CallHistory } from '../components/CallHistory';
import { bingoScoreboard } from '../components/PlayerPanel';
import { useBingoSession } from '../hooks/use-bingo-session';
import { bingoSocket } from '../services/bingo.socket';
import { useBingoStore } from '../stores/bingo.store';
import { bestCalls, calledNumbers, completedLines } from '../utilities/lines';

export function BingoSessionView({ session, me, chat, leave, backToRoom, rematch, playerStats, Shell }: GameSessionViewProps) {
  useBingoSession(session);
  const { sync, lastCall, feed } = useBingoStore();
  const [pending, setPending] = useState<string | null>(null);
  const [showHints, setShowHints] = useState(true);

  const called = useMemo(() => calledNumbers(sync?.public.calls ?? []), [sync?.public.calls]);
  const board = sync?.private?.board ?? null;
  const hints = useMemo(() => (board && showHints ? bestCalls(board, called) : undefined), [board, called, showHints]);

  // Sounds for things other players do; my own turn chime comes from the shell.
  const lastNumber = lastCall?.number ?? null;
  useEffect(() => {
    if (lastNumber !== null) playSound('call');
  }, [lastNumber]);
  const phase = sync?.public.phase;
  const won = sync ? sync.public.winnerIds.includes(me.id) : false;
  // Only a game that finishes while watching it; not one opened after it ended.
  const previousPhase = useRef(phase);
  useEffect(() => {
    if (phase === 'FINISHED' && previousPhase.current && previousPhase.current !== 'FINISHED') playSound(won ? 'win' : 'lose');
    previousPhase.current = phase;
  }, [phase, won]);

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
    <Shell
      gameId={session.gameId}
      title={
        <>
          {state.phase === 'SETUP' && 'Arrange your board'}
          {state.phase === 'PLAYING' && (myTurn ? 'Your turn — call a number' : `${current?.displayName ?? '…'} is calling`)}
          {state.phase === 'FINISHED' && 'Game over'}
        </>
      }
      subtitle={
        state.phase === 'SETUP' &&
        state.startingPlayerId && (
          <p className="text-xs text-muted" data-testid="first-caller">
            {state.startingPlayerId === me.id ? 'You call first' : `${users.get(state.startingPlayerId)?.displayName ?? '…'} calls first`}
          </p>
        )
      }
      deadline={state.phase === 'FINISHED' ? null : (state.phaseDeadlineAt ?? null)}
      myTurn={myTurn}
      headerActions={
        state.phase !== 'FINISHED' &&
        meActive && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              if (window.confirm('Leave the game? You will forfeit.')) void leave();
            }}
          >
            Forfeit
          </Button>
        )
      }
      scoreboard={bingoScoreboard(state, session, me.id)}
      banner={
        state.phase === 'FINISHED' && (
          <>
            <ResultBanner
              meId={me.id}
              winnerIds={state.winnerIds}
              subtitle={state.finishReason === 'LAST_PLAYER_STANDING' ? 'Everyone else left the game.' : `First to ${state.config.winningLines} lines.`}
              summary={
                <>
                  {matchDuration(state.startedPlayingAt, state.finishedAt) && <>Lasted {matchDuration(state.startedPlayingAt, state.finishedAt)} · </>}
                  {state.calls.length} numbers called
                </>
              }
              rows={rankPositions(
                state.players.filter((p) => users.has(p.id)),
                (p) => (state.winnerIds.includes(p.id) ? 1000 : p.completedLines),
                (p) => p.status === 'FORFEITED',
              ).map(({ item: p, position }) => ({
                id: p.id,
                user: users.get(p.id)!,
                place: position,
                note: p.status === 'FORFEITED' ? 'forfeit' : `${p.completedLines} lines`,
              }))}
              rematch={rematch}
              backToRoom={backToRoom}
            />
            {playerStats}
          </>
        )
      }
      after={
        state.phase === 'FINISHED' &&
        state.revealedBoards && (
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
        )
      }
      feed={{ label: 'Called numbers', content: <CallHistory calls={state.calls} feed={feed} /> }}
      chat={chat}
    >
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
    </Shell>
  );
}
