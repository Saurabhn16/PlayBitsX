import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ErrorCodes, PlatformEvents, type SessionDto, type UserSummary } from '@bitlobby/contracts';
import {
  ChessEvents,
  type ChessColour,
  type ChessFinishReason,
  type ChessMoveMadeEvent,
  type ChessMovePayload,
  type ChessPublicState,
  type ChessStateSync,
} from '@bitlobby/contracts/games/chess';
import { Chess } from 'chess.js';
import { ApiError, errorMessage } from '../../../infrastructure/api/http-client';
import { emitCommand } from '../../../infrastructure/socket/socket-client';
import { useGameSync } from '../../../infrastructure/socket/use-game-sync';
import { useSocketEvent } from '../../../infrastructure/socket/use-socket-event';
import { playSound } from '../../../shared/audio/sounds';
import { matchDuration, ResultBanner } from '../../../shared/components/result-banner';
import { Scoreboard, ScoreboardStrip, type ScoreboardEntry } from '../../../shared/components/scoreboard';
import { toast } from '../../../shared/components/toast';
import { Avatar, Button, Card, PageSpinner } from '../../../shared/components/ui';
import type { GameSessionViewProps } from '../../../shared/game-module';
import { cn } from '../../../shared/utilities/format';
import { ChessBoard } from '../components/ChessBoard';
import { ChessClock } from '../components/ChessClock';
import { ChessPieceIcon } from '../components/ChessPiece';
import { TIME_CONTROL_LABELS } from '../components/ChessConfigFields';
import { chessSocket } from '../services/chess.socket';
import { fenAt, material, movePairs } from '../utilities/chess';

const COLOUR_NAME: Record<ChessColour, string> = { w: 'White', b: 'Black' };

function endText(reason: ChessFinishReason | null, loser: string | undefined): string {
  switch (reason) {
    case 'CHECKMATE':
      return 'Checkmate.';
    case 'RESIGNATION':
      return `${loser ?? 'A player'} resigned.`;
    case 'TIMEOUT':
      return `${loser ?? 'A player'} ran out of time.`;
    case 'TIMEOUT_DRAW':
      return 'Time ran out, but mate was impossible: a draw.';
    case 'AGREEMENT':
      return 'Draw agreed.';
    case 'STALEMATE':
      return 'Stalemate: a draw.';
    case 'THREEFOLD':
      return 'The same position three times: a draw.';
    case 'FIFTY_MOVES':
      return 'Fifty moves without a capture or pawn move: a draw.';
    case 'INSUFFICIENT_MATERIAL':
      return 'Not enough pieces left to mate: a draw.';
    case 'LEFT':
      return `${loser ?? 'A player'} left the game.`;
    case 'ABORTED':
      return 'A first move was not made in time. No result is recorded.';
    default:
      return '';
  }
}

function PlayerCard({ user, colour, state, fen, tick }: { user: UserSummary | undefined; colour: ChessColour; state: ChessPublicState; fen: string; tick: boolean }) {
  const { captured, balance } = material(fen, colour);
  const toMove = state.phase === 'PLAYING' && state.turn === colour;
  return (
    <div className={cn('flex w-full max-w-[min(36rem,100%)] items-center gap-3 rounded-xl border px-3 py-2', toMove ? 'border-indigo-400/60 bg-indigo-500/10' : 'border-line bg-surface/60')}>
      {user && <Avatar user={user} size={32} />}
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">
          {user?.displayName ?? '…'} <span className="text-xs font-normal text-muted">{COLOUR_NAME[colour]}</span>
        </p>
        <p className="flex min-h-4 flex-wrap items-center gap-px">
          {captured.map((t, i) => (
            <ChessPieceIcon key={i} type={t} colour={colour === 'w' ? 'b' : 'w'} size={14} />
          ))}
          {balance > 0 && <span className="ml-1 text-xs font-semibold text-muted">+{balance}</span>}
        </p>
      </div>
      {state.clocks && <ChessClock ms={state.clocks[colour]} running={toMove && state.clockRunning} since={state.turnStartedAt} tick={tick} />}
    </div>
  );
}

export function ChessSessionView({ session, me, chat, leave, backToRoom, rematch, playerStats, Shell }: GameSessionViewProps) {
  const sync = useGameSync<ChessStateSync>(ChessEvents.gameState, session.id);
  const [pending, setPending] = useState(false);
  const [flipped, setFlipped] = useState(false);
  const [viewPly, setViewPly] = useState<number | null>(null);
  const [typed, setTyped] = useState('');

  useSocketEvent<ChessMoveMadeEvent>(ChessEvents.moveMade, (e) => {
    if (e.sessionId !== session.id) return;
    playSound(e.data.move.san.includes('x') ? 'capture' : 'move');
    setViewPly(null);
  });

  const phase = sync?.public.phase;
  const won = sync ? sync.public.winnerIds.includes(me.id) : false;
  const previousPhase = useRef(phase);
  useEffect(() => {
    if (phase === 'FINISHED' && previousPhase.current && previousPhase.current !== 'FINISHED') playSound(won ? 'win' : 'lose');
    previousPhase.current = phase;
  }, [phase, won]);

  const state = sync?.public;
  const shownFen = useMemo(() => (state && viewPly !== null ? fenAt(state.moves, viewPly) : (state?.fen ?? '')), [state, viewPly]);
  if (!sync || !state) return <PageSpinner />;

  const myColour = sync.private?.colour ?? null;
  const users = new Map(session.players.map((p) => [p.user.id, p.user]));
  const byColour = (c: ChessColour) => state.players.find((p) => p.colour === c)!;
  const opponent = state.players.find((p) => p.id !== me.id);
  const playing = state.phase === 'PLAYING' && Boolean(myColour);
  const myTurn = playing && state.turn === myColour;
  const orientation: ChessColour = (myColour ?? 'w') === 'w' ? (flipped ? 'b' : 'w') : flipped ? 'w' : 'b';
  const top: ChessColour = orientation === 'w' ? 'b' : 'w';
  const casual = state.config.timeControl === 'none';
  const me_ = state.players.find((p) => p.id === me.id);
  const last = state.moves.at(-1);

  async function run(action: () => Promise<unknown>) {
    if (pending) return;
    setPending(true);
    try {
      await action();
    } catch (err) {
      if (err instanceof ApiError && err.code === ErrorCodes.STALE_STATE) void emitCommand(PlatformEvents.session.sync, { sessionId: session.id }).catch(() => undefined);
      else {
        playSound('error');
        toast.error(errorMessage(err));
      }
    } finally {
      setPending(false);
    }
  }
  const sendMove = (move: ChessMovePayload) => run(() => chessSocket.move(session.id, move, sync.version));

  function typeMove(e: FormEvent) {
    e.preventDefault();
    try {
      const m = new Chess(state!.fen).move(typed.trim());
      setTyped('');
      void sendMove({ from: m.from, to: m.to, promotion: m.promotion as ChessMovePayload['promotion'] });
    } catch {
      toast.error(`"${typed.trim()}" is not a legal move here`);
    }
  }

  const loserName = state.winnerIds[0] ? users.get(state.players.find((p) => p.id !== state.winnerIds[0])!.id)?.displayName : undefined;
  const entries: ScoreboardEntry[] = state.players.map((p) => {
    const user = users.get(p.id)!;
    const { balance } = material(state.fen, p.colour);
    const draw = state.phase === 'FINISHED' && state.winnerIds.length === 0;
    return {
      id: p.id,
      user,
      isMe: p.id === me.id,
      connected: session.players.find((s) => s.user.id === p.id)?.connected ?? true,
      forfeited: p.status === 'FORFEITED',
      position: state.phase !== 'FINISHED' ? null : state.winnerIds.includes(p.id) || draw ? 1 : 2,
      winner: state.winnerIds.includes(p.id),
      turn: state.phase === 'PLAYING' && state.turn === p.colour,
      turnLabel: 'To move',
      metric: <span className="text-xs font-bold">{COLOUR_NAME[p.colour]}</span>,
      detail: balance > 0 ? `Material +${balance}` : balance < 0 ? `Material ${balance}` : 'Material even',
      score: balance > 0 ? `+${balance}` : String(balance),
    };
  });

  return (
    <Shell
      gameId={session.gameId}
      title={
        state.phase === 'FINISHED'
          ? state.finishReason === 'ABORTED'
            ? 'Game aborted'
            : 'Game over'
          : myTurn
            ? state.check
              ? 'Check! Your move'
              : 'Your move'
            : `${users.get(state.currentPlayerId ?? '')?.displayName ?? '…'} is thinking`
      }
      subtitle={
        <p className="text-xs text-muted">
          {TIME_CONTROL_LABELS[state.config.timeControl]}
          {myColour && ` · you play ${COLOUR_NAME[myColour].toLowerCase()}`}
          {state.phase === 'PLAYING' && !state.clockRunning && ' · first moves within 30 s, or the game is aborted'}
        </p>
      }
      deadline={state.phase === 'PLAYING' && (casual || !state.clockRunning) ? state.deadlineAt : null}
      myTurn={myTurn}
      headerActions={
        <Button variant="ghost" size="sm" onClick={() => setFlipped((f) => !f)} aria-label="Flip board">
          ⇅ Flip
        </Button>
      }
      scoreboard={{ card: <Scoreboard entries={entries} live={state.phase === 'PLAYING'} finished={state.phase === 'FINISHED'} />, strip: <ScoreboardStrip entries={entries} finished={state.phase === 'FINISHED'} /> }}
      banner={
        state.phase === 'FINISHED' && (
          <>
            <ResultBanner
              meId={me.id}
              winnerIds={state.winnerIds}
              title={state.finishReason === 'ABORTED' ? 'Game aborted' : state.winnerIds.length === 0 ? '🤝 Draw' : undefined}
              subtitle={endText(state.finishReason, loserName)}
              summary={
                <>
                  {matchDuration(state.startedAt, state.finishedAt) && <>Lasted {matchDuration(state.startedAt, state.finishedAt)} · </>}
                  {Math.ceil(state.moves.length / 2)} moves
                </>
              }
              rows={state.players.map((p) => ({
                id: p.id,
                user: users.get(p.id)!,
                place: state.winnerIds.length === 0 || state.winnerIds.includes(p.id) ? 1 : 2,
                note: COLOUR_NAME[p.colour],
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
          <Card title="Moves">
            {state.moves.length === 0 ? (
              <p className="text-sm text-muted">White moves first.</p>
            ) : (
              <ol className="grid max-h-72 grid-cols-[2rem_1fr_1fr] gap-x-2 gap-y-0.5 overflow-y-auto font-mono text-sm" data-testid="chess-moves">
                {movePairs(state.moves.map((m) => m.san)).map((pair) => (
                  <li key={pair.number} className="contents">
                    <span className="text-muted">{pair.number}.</span>
                    {[pair.white, pair.black].map((san, k) => {
                      const ply = (pair.number - 1) * 2 + k + 1;
                      return san ? (
                        <button
                          key={k}
                          type="button"
                          className={cn('rounded px-1 text-left hover:bg-surface-2', (viewPly ?? state.moves.length) === ply && 'bg-indigo-500/25')}
                          onClick={() => setViewPly(ply === state.moves.length ? null : ply)}
                        >
                          {san}
                        </button>
                      ) : (
                        <span key={k} />
                      );
                    })}
                  </li>
                ))}
              </ol>
            )}
          </Card>
        ),
      }}
      chat={chat}
    >
      <Card className="flex flex-col items-center gap-3">
        <PlayerCard user={users.get(byColour(top).id)} colour={top} state={state} fen={shownFen} tick={false} />
        <ChessBoard
          fen={shownFen}
          orientation={orientation}
          lastMove={viewPly === null && last ? last : viewPly ? state.moves[viewPly - 1] : null}
          moveAs={myTurn && viewPly === null && !pending ? myColour : null}
          onMove={(m) => void sendMove(m)}
        />
        <PlayerCard user={users.get(byColour(orientation).id)} colour={orientation} state={state} fen={shownFen} tick={myColour === orientation} />

        {viewPly !== null && (
          <Button size="sm" variant="secondary" onClick={() => setViewPly(null)}>
            Back to live
          </Button>
        )}

        {playing && opponent && state.drawOfferBy === opponent.id && (
          <div className="flex w-full flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300/50 bg-amber-500/10 px-3 py-2 text-sm" role="alert">
            {users.get(opponent.id)?.displayName} offers a draw.
            <span className="flex gap-2">
              <Button size="sm" onClick={() => void run(() => chessSocket.respondDraw(session.id, true, sync.version))}>
                Accept
              </Button>
              <Button size="sm" variant="ghost" onClick={() => void run(() => chessSocket.respondDraw(session.id, false, sync.version))}>
                Decline
              </Button>
            </span>
          </div>
        )}
        {playing && opponent && state.takebackBy === opponent.id && (
          <div className="flex w-full flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-300/50 bg-sky-500/10 px-3 py-2 text-sm" role="alert">
            {users.get(opponent.id)?.displayName} asks to take back a move.
            <span className="flex gap-2">
              <Button size="sm" onClick={() => void run(() => chessSocket.respondTakeback(session.id, true, sync.version))}>
                Accept
              </Button>
              <Button size="sm" variant="ghost" onClick={() => void run(() => chessSocket.respondTakeback(session.id, false, sync.version))}>
                Decline
              </Button>
            </span>
          </div>
        )}

        {playing && me_ && (
          <div className="flex w-full flex-wrap items-center justify-center gap-2">
            <form onSubmit={typeMove} className="flex items-center gap-2">
              <input
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                placeholder="Type a move, e.g. Nf3"
                aria-label="Type a move"
                className="w-40 rounded-lg border border-line bg-surface-2 px-3 py-1.5 text-sm"
                disabled={!myTurn || pending}
              />
            </form>
            <Button
              size="sm"
              variant="secondary"
              disabled={pending || Boolean(state.drawOfferBy) || state.moves.length < me_.nextDrawOfferAt}
              onClick={() => void run(() => chessSocket.offerDraw(session.id, sync.version))}
            >
              {state.drawOfferBy === me.id ? 'Draw offered' : 'Offer draw'}
            </Button>
            {casual && (
              <Button size="sm" variant="secondary" disabled={pending || Boolean(state.takebackBy) || state.moves.length === 0} onClick={() => void run(() => chessSocket.requestTakeback(session.id, sync.version))}>
                {state.takebackBy === me.id ? 'Takeback asked' : 'Takeback'}
              </Button>
            )}
            <Button
              size="sm"
              variant="danger"
              disabled={pending}
              onClick={() => {
                if (window.confirm('Resign this game?')) void run(() => chessSocket.resign(session.id, sync.version));
              }}
            >
              Resign
            </Button>
            <Button size="sm" variant="ghost" onClick={() => window.confirm('Leave the game? You will lose.') && void leave()}>
              Leave
            </Button>
          </div>
        )}
        {!myColour && <p className="text-sm text-muted">You are watching this game.</p>}
      </Card>
    </Shell>
  );
}
