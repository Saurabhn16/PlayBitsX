import { useEffect, useMemo, useRef, useState } from 'react';
import { ErrorCodes } from '@bitlobby/contracts';
import { boxCount, lineCount, type SquaresPublicState } from '@bitlobby/contracts/games/squares';
import type { SessionDto } from '@bitlobby/contracts';
import { ApiError, errorMessage } from '../../../infrastructure/api/http-client';
import { playSound } from '../../../shared/audio/sounds';
import { matchDuration, ResultBanner } from '../../../shared/components/result-banner';
import { rankPositions, Scoreboard, ScoreboardStrip, type ScoreboardEntry } from '../../../shared/components/scoreboard';
import { SeatShape } from '../../../shared/components/seat-shape';
import { toast } from '../../../shared/components/toast';
import { Badge, Button, Card, PageSpinner } from '../../../shared/components/ui';
import { seatStyle } from '../../../shared/constants/seats';
import type { GameSessionViewProps } from '../../../shared/game-module';
import { cn } from '../../../shared/utilities/format';
import { SquaresBoard } from '../components/SquaresBoard';
import { requestSquaresSync, useSquaresSession } from '../hooks/use-squares-session';
import { squaresSocket } from '../services/squares.socket';
import { useSquaresStore } from '../stores/squares.store';

function scoreboard(state: SquaresPublicState, session: SessionDto, meId: string) {
  const users = new Map(session.players.map((p) => [p.user.id, p]));
  const total = boxCount(state.gridSize);
  const finished = state.phase === 'FINISHED';
  const entries: ScoreboardEntry[] = rankPositions(
    state.players.filter((p) => users.has(p.id)),
    (p) => p.boxes,
    (p) => p.status === 'FORFEITED',
    (a, b) => a.seat - b.seat,
  ).map(({ item: p, position }) => {
    const seat = users.get(p.id)!;
    const turn = state.currentPlayerId === p.id;
    return {
      id: p.id,
      user: seat.user,
      isMe: p.id === meId,
      connected: seat.connected,
      forfeited: p.status === 'FORFEITED',
      position,
      winner: state.winnerIds.includes(p.id),
      turn,
      turnLabel: 'Drawing',
      metric: (
        <span className="flex items-center gap-1.5 text-xs font-bold" style={{ color: seatStyle(p.seat).color }}>
          <SeatShape seat={p.seat} size={12} />
          {p.boxes} {p.boxes === 1 ? 'box' : 'boxes'}
        </span>
      ),
      detail: `${Math.round((p.boxes / total) * 100)}% of the board`,
      score: String(p.boxes),
      badges: turn && state.chain > 0 ? <Badge tone="good">Chain ×{state.chain}</Badge> : undefined,
    };
  });
  return {
    card: (
      <Scoreboard
        entries={entries}
        live={state.phase === 'PLAYING'}
        finished={finished}
        footer={
          <>
            <span>Lines drawn</span>
            <span className="font-mono tabular-nums text-ink" data-testid="lines-drawn">
              {state.moveCount} / {lineCount(state.gridSize)}
            </span>
          </>
        }
      />
    ),
    strip: <ScoreboardStrip entries={entries} finished={finished} />,
  };
}

export function SquaresSessionView({ session, me, chat, leave, backToRoom, rematch, playerStats, Shell }: GameSessionViewProps) {
  useSquaresSession(session, me.id);
  const { sync, feed } = useSquaresStore();
  const [pending, setPending] = useState(false);
  const [confirmTaps, setConfirmTaps] = useState<boolean | null>(null);

  // Result sound only when the game ends while watching, not when opening a finished one.
  const phase = sync?.public.phase;
  const won = sync ? sync.public.winnerIds.includes(me.id) : false;
  const previousPhase = useRef(phase);
  useEffect(() => {
    if (phase === 'FINISHED' && previousPhase.current && previousPhase.current !== 'FINISHED') playSound(won ? 'win' : 'lose');
    previousPhase.current = phase;
  }, [phase, won]);

  const seatOf = useMemo(() => new Map((sync?.public.players ?? []).map((p) => [p.id, p.seat])), [sync?.public.players]);

  if (!sync) return <PageSpinner />;
  const state = sync.public;
  const mine = sync.private;
  const users = new Map(session.players.map((p) => [p.user.id, p.user]));
  const meActive = mine?.status === 'ACTIVE';
  const myTurn = state.phase === 'PLAYING' && state.currentPlayerId === me.id && meActive;
  const current = state.currentPlayerId ? users.get(state.currentPlayerId) : undefined;
  const mySeat = seatOf.get(me.id);
  const tapTwice = confirmTaps ?? state.gridSize >= 6;

  async function drawLine(line: number) {
    if (pending || !sync) return;
    setPending(true);
    try {
      await squaresSocket.drawLine(session.id, line, sync.version);
    } catch (err) {
      // A stale action means someone moved first; ask for the latest board.
      if (err instanceof ApiError && err.code === ErrorCodes.STALE_STATE) requestSquaresSync(session.id);
      else {
        playSound('error');
        toast.error(errorMessage(err));
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <Shell
      gameId={session.gameId}
      title={
        state.phase === 'FINISHED'
          ? 'Game over'
          : myTurn
            ? state.chain > 0
              ? 'Box! Go again'
              : 'Your turn — draw a line'
            : `${current?.displayName ?? '…'} is drawing`
      }
      subtitle={
        mySeat !== undefined && (
          <p className="flex items-center gap-1.5 text-xs text-muted">
            You are <SeatShape seat={mySeat} size={12} /> {seatStyle(mySeat).name.toLowerCase()}
          </p>
        )
      }
      deadline={state.phase === 'FINISHED' ? null : state.turnDeadlineAt}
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
      scoreboard={scoreboard(state, session, me.id)}
      banner={
        state.phase === 'FINISHED' && (
          <>
            <ResultBanner
              meId={me.id}
              winnerIds={state.winnerIds}
              subtitle={state.finishReason === 'LAST_PLAYER_STANDING' ? 'Everyone else left the game.' : 'Most boxes on a full board.'}
              summary={
                <>
                  {matchDuration(state.startedAt, state.finishedAt) && <>Lasted {matchDuration(state.startedAt, state.finishedAt)} · </>}
                  {state.moveCount} lines drawn
                </>
              }
              rows={rankPositions(
                state.players.filter((p) => users.has(p.id)),
                (p) => p.boxes,
                (p) => p.status === 'FORFEITED',
              ).map(({ item: p, position }) => ({
                id: p.id,
                user: users.get(p.id)!,
                place: position,
                note: p.status === 'FORFEITED' ? 'forfeit' : `${p.boxes} ${p.boxes === 1 ? 'box' : 'boxes'}`,
              }))}
              rematch={rematch}
              backToRoom={backToRoom}
            />
            {playerStats}
          </>
        )
      }
      feed={{
        label: 'Moves',
        content: (
          <Card title={`Moves · ${state.moveCount}/${lineCount(state.gridSize)}`}>
            {feed.length === 0 ? (
              <p className="text-sm text-muted">Moves will show up here.</p>
            ) : (
              <ul className="max-h-60 space-y-1.5 overflow-y-auto text-xs" data-testid="squares-feed">
                {feed.map((f) => (
                  <li key={f.id} className={cn(f.tone === 'good' ? 'text-emerald-300' : f.tone === 'warn' ? 'text-amber-300' : 'text-muted')}>
                    {f.text}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        ),
      }}
      chat={chat}
    >
      <Card className="flex flex-col items-center gap-4">
        <SquaresBoard
          gridSize={state.gridSize}
          lines={state.lines}
          boxes={state.boxes}
          seatOf={seatOf}
          mySeat={mySeat}
          lastLine={state.lastMove?.line ?? null}
          interactive={myTurn && !pending}
          confirmTaps={tapTwice}
          onDraw={(line) => void drawLine(line)}
        />
        {state.phase === 'PLAYING' && mine && (
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-sm text-muted">
            <span>Close a box to claim it and go again.</span>
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={tapTwice} onChange={(e) => setConfirmTaps(e.target.checked)} /> Tap twice to draw
            </label>
          </div>
        )}
        {!mine && <p className="text-sm text-muted">You are watching this game.</p>}
        {mine?.status === 'FORFEITED' && state.phase !== 'FINISHED' && <Badge tone="bad">You forfeited this game</Badge>}
      </Card>
    </Shell>
  );
}
