import { useCallback, useEffect, useRef, useState } from 'react';
import { ErrorCodes, PlatformEvents, type SessionDto, type SessionPlayerLeftPayload } from '@bitlobby/contracts';
import {
  LudoEvents,
  type LudoGameResultEvent,
  type LudoMoveMadeEvent,
  type LudoPublicPlayer,
  type LudoPublicState,
  type LudoStateSync,
} from '@bitlobby/contracts/games/ludo';
import { ApiError, errorMessage } from '../../../infrastructure/api/http-client';
import { emitCommand } from '../../../infrastructure/socket/socket-client';
import { useGameSync } from '../../../infrastructure/socket/use-game-sync';
import { useSocketEvent } from '../../../infrastructure/socket/use-socket-event';
import { playSound } from '../../../shared/audio/sounds';
import { matchDuration, ResultBanner } from '../../../shared/components/result-banner';
import { rankPositions, Scoreboard, ScoreboardStrip, type ScoreboardEntry } from '../../../shared/components/scoreboard';
import { SeatShape } from '../../../shared/components/seat-shape';
import { toast } from '../../../shared/components/toast';
import { Badge, Button, Card, PageSpinner } from '../../../shared/components/ui';
import { seatStyle } from '../../../shared/constants/seats';
import type { GameSessionViewProps } from '../../../shared/game-module';
import { cn } from '../../../shared/utilities/format';
import { LudoBoard } from '../components/LudoBoard';
import { LudoDice } from '../components/LudoDice';
import { ludoSocket } from '../services/ludo.socket';

const ORDINAL = ['1st', '2nd', '3rd', '4th'];
/** Finishers first (by place), then by tokens home and distance travelled. */
const standing = (p: LudoPublicPlayer) => (p.place ? 10_000 - p.place : 0) + p.home * 1_000 + p.tokens.reduce((s, t) => s + t + 1, 0);

function scoreboard(state: LudoPublicState, session: SessionDto, meId: string) {
  const seats = new Map(session.players.map((p) => [p.user.id, p]));
  const finished = state.phase === 'FINISHED';
  const entries: ScoreboardEntry[] = rankPositions(
    state.players.filter((p) => seats.has(p.id)),
    standing,
    (p) => p.status === 'FORFEITED',
  ).map(({ item: p, position }) => ({
    id: p.id,
    user: seats.get(p.id)!.user,
    isMe: p.id === meId,
    connected: seats.get(p.id)!.connected,
    forfeited: p.status === 'FORFEITED',
    position,
    winner: state.winnerIds.includes(p.id),
    turn: state.currentPlayerId === p.id,
    turnLabel: state.turnPhase === 'ROLL' ? 'Rolling' : 'Moving',
    metric: (
      <span className="flex items-center gap-1.5 text-xs font-bold" style={{ color: seatStyle(p.colour).color }}>
        <SeatShape seat={p.colour} size={12} />
        {p.home}/4 home
      </span>
    ),
    detail: p.place ? `Finished ${ORDINAL[p.place - 1]}` : `${p.captures} ${p.captures === 1 ? 'capture' : 'captures'}`,
    score: String(p.home),
  }));
  return {
    card: (
      <Scoreboard
        entries={entries}
        live={!finished}
        finished={finished}
        footer={
          <>
            <span>Rolls</span>
            <span className="font-mono tabular-nums text-ink">{state.moveCount}</span>
          </>
        }
      />
    ),
    strip: <ScoreboardStrip entries={entries} finished={finished} />,
  };
}

interface FeedItem {
  id: number;
  text: string;
  tone: 'info' | 'good' | 'warn';
}

export function LudoSessionView({ session, me, chat, leave, backToRoom, rematch, playerStats, Shell }: GameSessionViewProps) {
  const sync = useGameSync<LudoStateSync>(LudoEvents.gameState, session.id);
  const [pending, setPending] = useState(false);
  const [feed, setFeed] = useState<FeedItem[]>([]);
  const feedId = useRef(0);
  const nameOf = useCallback(
    (id: string) => (id === me.id ? 'You' : (session.players.find((p) => p.user.id === id)?.user.displayName ?? 'A player')),
    [me.id, session.players],
  );
  const push = (text: string, tone: FeedItem['tone'] = 'info') => setFeed((f) => [{ id: ++feedId.current, text, tone }, ...f].slice(0, 40));

  useSocketEvent<LudoMoveMadeEvent>(LudoEvents.moveMade, (e) => {
    if (e.sessionId !== session.id) return;
    const m = e.data.move;
    const who = nameOf(m.playerId);
    if (m.token === null) {
      push(m.noMove === 'THREE_SIXES' ? `${who} rolled a third 6 — turn over` : `${who} rolled ${m.roll} — no move${m.kind === 'TIMEOUT' ? ' (timed out)' : ''}`, 'warn');
      return;
    }
    const captured = m.captured.map((c) => nameOf(c.playerId));
    let text = `${who} rolled ${m.roll} and moved`;
    if (captured.length) text += ` — captured ${captured.join(' & ')}!`;
    if (m.finished) text += ' — all tokens home!';
    if (m.kind === 'TIMEOUT') text += ' (timed out)';
    push(text, captured.length || m.finished ? 'good' : 'info');
    if (captured.length) {
      playSound('capture');
      if (m.playerId === me.id) toast.success('Captured!');
      else if (m.captured.some((c) => c.playerId === me.id)) toast.info(`${who} captured your token!`);
    } else playSound('move');
  });
  useSocketEvent<LudoGameResultEvent>(LudoEvents.gameResult, (e) => {
    if (e.sessionId === session.id) push(`🏆 ${e.data.winnerIds.map(nameOf).join(' & ')} won!`, 'good');
  });
  useSocketEvent<SessionPlayerLeftPayload>(PlatformEvents.session.playerLeft, (e) => {
    if (e.sessionId === session.id) push(`${nameOf(e.userId)} left the game`, 'warn');
  });

  const phase = sync?.public.phase;
  const won = sync ? sync.public.winnerIds.includes(me.id) : false;
  const previousPhase = useRef(phase);
  useEffect(() => {
    if (phase === 'FINISHED' && previousPhase.current && previousPhase.current !== 'FINISHED') playSound(won ? 'win' : 'lose');
    previousPhase.current = phase;
  }, [phase, won]);

  const state = sync?.public;
  const mine = state?.players.find((p) => p.id === me.id);
  const myTurn = Boolean(state && state.phase === 'PLAYING' && state.currentPlayerId === me.id && mine?.status === 'ACTIVE');
  const canRoll = myTurn && state?.turnPhase === 'ROLL' && !pending;
  const canMove = myTurn && state?.turnPhase === 'MOVE' && !pending;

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
  const roll = () => canRoll && run(() => ludoSocket.roll(session.id, sync!.version));
  const move = (token: number) => canMove && state!.legalTokens.includes(token) && run(() => ludoSocket.move(session.id, token, sync!.version));

  // Keyboard: Space rolls, 1–4 move that token.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === ' ' && canRoll) {
        e.preventDefault();
        void roll();
      } else if (/^[1-4]$/.test(e.key) && canMove) void move(Number(e.key) - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!sync || !state) return <PageSpinner />;
  const users = new Map(session.players.map((p) => [p.user.id, p.user]));
  const current = state.currentPlayerId ? users.get(state.currentPlayerId) : undefined;
  const currentColour = state.players.find((p) => p.id === state.currentPlayerId)?.colour ?? 0;
  const lastRoll = state.lastMove?.roll ?? null;
  const shownDie = state.dice ?? lastRoll;

  return (
    <Shell
      gameId={session.gameId}
      title={
        state.phase === 'FINISHED'
          ? 'Game over'
          : myTurn
            ? state.turnPhase === 'ROLL'
              ? state.sixes > 0
                ? 'A 6! Roll again'
                : 'Your turn — roll'
              : state.autoMoveAt
                ? 'Moving your only token…'
                : 'Pick a token to move'
            : `${current?.displayName ?? '…'} is ${state.turnPhase === 'ROLL' ? 'rolling' : 'moving'}`
      }
      subtitle={
        mine && (
          <p className="flex items-center gap-1.5 text-xs text-muted">
            You are <SeatShape seat={mine.colour} size={12} /> {seatStyle(mine.colour).name.toLowerCase()}
            {mine.place && <Badge tone="good">Finished {ORDINAL[mine.place - 1]}</Badge>}
          </p>
        )
      }
      deadline={state.phase === 'FINISHED' ? null : state.turnDeadlineAt}
      myTurn={myTurn}
      headerActions={
        state.phase !== 'FINISHED' &&
        mine?.status === 'ACTIVE' && (
          <Button variant="ghost" size="sm" onClick={() => window.confirm('Leave the game? You will forfeit.') && void leave()}>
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
              subtitle={
                state.finishReason === 'LAST_PLAYER_STANDING'
                  ? 'Everyone else left the game.'
                  : state.finishReason === 'QUICK_GAME'
                    ? 'First to get all four tokens home.'
                    : 'Every place decided.'
              }
              summary={
                <>
                  {matchDuration(state.startedAt, state.finishedAt) && <>Lasted {matchDuration(state.startedAt, state.finishedAt)} · </>}
                  {state.moveCount} rolls
                </>
              }
              rows={rankPositions(
                state.players.filter((p) => users.has(p.id)),
                standing,
                (p) => p.status === 'FORFEITED',
              ).map(({ item: p, position }) => ({
                id: p.id,
                user: users.get(p.id)!,
                place: position,
                note: p.status === 'FORFEITED' ? 'forfeit' : `${p.home}/4 home`,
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
            {feed.length === 0 ? (
              <p className="text-sm text-muted">Rolls and moves will show up here.</p>
            ) : (
              <ul className="max-h-60 space-y-1.5 overflow-y-auto text-xs" data-testid="ludo-feed">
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
        <LudoBoard
          players={state.players}
          viewerColour={mine?.colour ?? 0}
          currentPlayerId={state.currentPlayerId}
          movable={canMove && state.dice !== null ? { playerId: me.id, tokens: state.legalTokens, roll: state.dice, bounce: state.config.overshootBounces } : null}
          lastMove={state.lastMove}
          onMove={(token) => void move(token)}
        />
        {state.phase === 'PLAYING' && (
          <div className="flex w-full flex-wrap items-center justify-center gap-4">
            <LudoDice value={shownDie} rollKey={state.moveCount * 2 + (state.dice !== null ? 1 : 0)} colour={seatStyle(currentColour).color} dim={!myTurn} />
            {mine?.status === 'ACTIVE' && (
              <Button size="lg" onClick={() => void roll()} disabled={!canRoll} busy={pending && state.turnPhase === 'ROLL'} data-testid="ludo-roll">
                Roll
              </Button>
            )}
            <p className="w-full text-center text-xs text-muted sm:w-auto">
              {canMove ? 'Tap a glowing token. Keys 1–4 work too.' : canRoll ? 'Press Space to roll.' : 'A 6 brings a token out and rolls again.'}
            </p>
          </div>
        )}
        {!mine && <p className="text-sm text-muted">You are watching this game.</p>}
        {mine?.status === 'FORFEITED' && state.phase !== 'FINISHED' && <Badge tone="bad">You forfeited this game</Badge>}
      </Card>
    </Shell>
  );
}
