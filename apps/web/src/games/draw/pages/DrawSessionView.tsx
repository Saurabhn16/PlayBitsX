import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { PlatformEvents, type SessionDto, type SessionPlayerLeftPayload } from '@bitlobby/contracts';
import {
  DRAW_COLOURS,
  DRAW_SIZES,
  DrawEvents,
  type DrawFeedEvent,
  type DrawPublicState,
  type DrawStateSync,
  type DrawTurnEndedEvent,
} from '@bitlobby/contracts/games/draw';
import { errorMessage } from '../../../infrastructure/api/http-client';
import { useGameSync } from '../../../infrastructure/socket/use-game-sync';
import { useSocketEvent } from '../../../infrastructure/socket/use-socket-event';
import { playSound } from '../../../shared/audio/sounds';
import { matchDuration, ResultBanner } from '../../../shared/components/result-banner';
import { rankPositions, Scoreboard, ScoreboardStrip, type ScoreboardEntry } from '../../../shared/components/scoreboard';
import { toast } from '../../../shared/components/toast';
import { Badge, Button, Card, PageSpinner } from '../../../shared/components/ui';
import type { GameSessionViewProps } from '../../../shared/game-module';
import { cn } from '../../../shared/utilities/format';
import { DrawCanvas, type DrawPen, type DrawTool } from '../components/DrawCanvas';
import { DrawGallery } from '../components/DrawGallery';
import { drawSocket } from '../services/draw.socket';
import { useDrawRelay } from '../services/use-draw-relay';
import { opItem } from '../utilities/canvas';

interface FeedLine {
  id: number;
  tone: 'guess' | 'correct' | 'close' | 'chat' | 'info';
  text: string;
}

const DIFFICULTY_TONE = { easy: 'good', medium: 'warn', hard: 'bad' } as const;

function scoreboard(state: DrawPublicState, session: SessionDto, meId: string) {
  const seats = new Map(session.players.map((p) => [p.user.id, p]));
  const finished = state.phase === 'FINISHED';
  const entries: ScoreboardEntry[] = rankPositions(
    state.players.filter((p) => seats.has(p.id)),
    (p) => p.score,
    (p) => p.status === 'FORFEITED',
  ).map(({ item: p, position }) => ({
    id: p.id,
    user: seats.get(p.id)!.user,
    isMe: p.id === meId,
    connected: seats.get(p.id)!.connected,
    forfeited: p.status === 'FORFEITED',
    position,
    winner: state.winnerIds.includes(p.id),
    turn: !finished && state.drawerId === p.id,
    turnLabel: 'Drawing',
    metric: (
      <span className={cn('text-xs font-semibold', p.guessed ? 'text-emerald-300' : 'text-muted')}>
        {finished ? `${p.score} points` : state.drawerId === p.id ? 'Drawing' : p.guessed ? '✓ Guessed' : state.phase === 'DRAWING' ? 'Guessing…' : 'Waiting'}
      </span>
    ),
    detail: !finished && p.turnPoints > 0 ? `+${p.turnPoints} this turn` : '',
    score: String(p.score),
  }));
  return {
    card: (
      <Scoreboard
        entries={entries}
        live={!finished}
        finished={finished}
        footer={
          <>
            <span>Round</span>
            <span className="font-mono tabular-nums text-ink">
              {Math.min(state.round, state.config.rounds)}/{state.config.rounds}
            </span>
          </>
        }
      />
    ),
    strip: <ScoreboardStrip entries={entries} finished={finished} />,
  };
}

/** "ice cream" masked as "_ _ _   _ _ _ _ _" with letter counts. */
function MaskedWord({ mask }: { mask: string }) {
  const words = mask.split(' ');
  return (
    <span className="flex flex-wrap items-end justify-center gap-x-5 gap-y-1" aria-label={`${words.map((w) => w.length).join(', ')} letters`} data-testid="draw-mask">
      {words.map((w, i) => (
        <span key={i} className="flex items-end gap-1">
          {[...w].map((ch, j) => (
            <span key={j} className="inline-block w-4 border-b-2 border-ink text-center font-mono text-lg font-bold uppercase leading-6 sm:w-5">
              {ch === '_' ? ' ' : ch}
            </span>
          ))}
          <sup className="text-[10px] text-muted">{w.length}</sup>
        </span>
      ))}
    </span>
  );
}

export function DrawSessionView({ session, me, leave, backToRoom, rematch, playerStats, Shell }: GameSessionViewProps) {
  const sync = useGameSync<DrawStateSync>(DrawEvents.gameState, session.id);
  const state = sync?.public;
  const isDrawer = Boolean(state && state.drawerId === me.id);
  const relay = useDrawRelay(session.id, state?.turn ?? 0, state?.phase === 'DRAWING');
  const items = useMemo(() => relay.ops.map(opItem), [relay.ops]);
  const [pen, setPen] = useState<DrawPen>({ tool: 'brush', colour: 0, size: 1 });
  const [guess, setGuess] = useState('');
  const [feed, setFeed] = useState<FeedLine[]>([]);
  const [busy, setBusy] = useState(false);
  const lineId = useRef(0);
  const users = useMemo(() => new Map(session.players.map((p) => [p.user.id, p.user])), [session.players]);
  const nameOf = (id: string) => (id === me.id ? 'You' : (users.get(id)?.displayName ?? 'A player'));
  const push = (tone: FeedLine['tone'], text: string) => setFeed((f) => [...f, { id: ++lineId.current, tone, text }].slice(-80));

  useSocketEvent<DrawFeedEvent>(DrawEvents.feed, (e) => {
    if (e.sessionId !== session.id) return;
    const m = e.data;
    if (m.kind === 'correct') {
      push('correct', `${nameOf(m.playerId)} guessed the word! +${m.points ?? 0}`);
      playSound(m.playerId === me.id ? 'win' : 'move');
    } else if (m.kind === 'close') push('close', `“${m.text}” is close!`);
    else push(m.kind === 'chat' ? 'chat' : 'guess', `${nameOf(m.playerId)}: ${m.text}`);
  });
  useSocketEvent<DrawTurnEndedEvent>(DrawEvents.turnEnded, (e) => {
    if (e.sessionId !== session.id) return;
    const why = e.data.reason === 'ALL_GUESSED' ? 'Everyone got it' : e.data.reason === 'DRAWER_LEFT' ? 'The drawer left' : 'Time is up';
    push('info', `${why}. The word was “${e.data.word}”.`);
  });
  useSocketEvent<SessionPlayerLeftPayload>(PlatformEvents.session.playerLeft, (e) => {
    if (e.sessionId === session.id) push('info', `${nameOf(e.userId)} left the game`);
  });

  const phase = state?.phase;
  const won = state ? state.winnerIds.includes(me.id) : false;
  const previousPhase = useRef(phase);
  useEffect(() => {
    if (phase === 'FINISHED' && previousPhase.current && previousPhase.current !== 'FINISHED') playSound(won ? 'win' : 'lose');
    if (phase === 'CHOOSING' && isDrawer && previousPhase.current !== 'CHOOSING') playSound('turn');
    previousPhase.current = phase;
  }, [phase, won, isDrawer]);

  const feedEnd = useRef<HTMLLIElement>(null);
  useEffect(() => {
    // Newer browsers return a promise here: never hand it to React as a cleanup.
    void feedEnd.current?.scrollIntoView({ block: 'nearest' });
  }, [feed]);

  if (!sync || !state) return <PageSpinner />;
  const mine = state.players.find((p) => p.id === me.id);
  const active = mine?.status === 'ACTIVE';
  const word = sync.private?.word ?? null;
  const choices = sync.private?.choices ?? [];
  const canDraw = isDrawer && state.phase === 'DRAWING';
  const drawer = state.drawerId ? users.get(state.drawerId) : undefined;
  const guessed = Boolean(mine?.guessed);

  async function choose(index: number) {
    setBusy(true);
    try {
      await drawSocket.chooseWord(session.id, index);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  async function send(e: FormEvent) {
    e.preventDefault();
    const text = guess.trim();
    if (!text) return;
    setGuess('');
    try {
      await drawSocket.guess(session.id, text);
    } catch (err) {
      playSound('error');
      toast.error(errorMessage(err));
    }
  }

  const title =
    state.phase === 'FINISHED'
      ? 'Game over'
      : state.phase === 'CHOOSING'
        ? isDrawer
          ? 'Pick a word to draw'
          : `${drawer?.displayName ?? '…'} is choosing a word`
        : state.phase === 'REVEAL'
          ? `The word was “${state.word ?? ''}”`
          : isDrawer
            ? 'Your turn to draw'
            : guessed
              ? 'You got it! Watch the others'
              : `Guess what ${drawer?.displayName ?? '…'} is drawing`;

  const placeholder = isDrawer || guessed ? 'Chat with players who guessed' : 'Type your guess';

  return (
    <Shell
      gameId={session.gameId}
      title={title}
      subtitle={
        state.phase !== 'FINISHED' && (
          <p className="text-xs text-muted">
            Round {state.round} of {state.config.rounds} · turn {state.turn} of {state.turnsTotal}
          </p>
        )
      }
      deadline={state.phase === 'FINISHED' ? null : state.phaseEndsAt}
      myTurn={isDrawer && state.phase !== 'REVEAL' && state.phase !== 'FINISHED'}
      headerActions={
        state.phase !== 'FINISHED' &&
        active && (
          <Button variant="ghost" size="sm" onClick={() => window.confirm('Leave the game? You will forfeit.') && void leave()}>
            Leave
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
              subtitle={state.finishReason === 'NOT_ENOUGH_PLAYERS' ? 'Too few players were left to carry on.' : `${state.config.rounds} rounds played.`}
              summary={
                <>
                  {matchDuration(state.startedAt, state.finishedAt) && <>Lasted {matchDuration(state.startedAt, state.finishedAt)} · </>}
                  {state.gallery.length} drawings
                </>
              }
              rows={rankPositions(
                state.players.filter((p) => users.has(p.id)),
                (p) => p.score,
                (p) => p.status === 'FORFEITED',
              ).map(({ item: p, position }) => ({
                id: p.id,
                user: users.get(p.id)!,
                place: position,
                note: p.status === 'FORFEITED' ? 'left' : `${p.score} pts`,
              }))}
              rematch={rematch}
              backToRoom={backToRoom}
            />
            {playerStats}
            <Card title="Gallery">
              <DrawGallery gallery={state.gallery} users={users} />
            </Card>
          </>
        )
      }
      feed={{
        label: 'Guesses',
        content: (
          <Card title="Guesses">
            <ul className="max-h-72 space-y-1 overflow-y-auto text-sm" data-testid="draw-feed" aria-live="polite">
              {feed.length === 0 && <li className="text-muted">Guesses show up here. Correct answers stay hidden.</li>}
              {feed.map((l) => (
                <li
                  key={l.id}
                  className={cn(
                    l.tone === 'correct' && 'font-semibold text-emerald-300',
                    l.tone === 'close' && 'text-amber-300',
                    l.tone === 'chat' && 'text-emerald-200/80',
                    l.tone === 'info' && 'text-sky-300',
                    l.tone === 'guess' && 'text-muted',
                  )}
                >
                  {l.text}
                </li>
              ))}
              <li ref={feedEnd} aria-hidden="true" />
            </ul>
          </Card>
        ),
      }}
      chat={null}
    >
      {state.phase !== 'FINISHED' && (
        <Card className="space-y-3">
          <div className="flex min-h-10 items-center justify-center text-center">
            {state.phase === 'DRAWING' && (isDrawer || guessed) && word ? (
              <p className="text-lg font-black uppercase tracking-wider" data-testid="draw-word">
                {isDrawer ? 'Draw: ' : '✓ '}
                {word}
              </p>
            ) : state.phase === 'DRAWING' && state.mask ? (
              <MaskedWord mask={state.mask} />
            ) : (
              <p className="text-sm text-muted">{state.phase === 'CHOOSING' ? 'A new word is on its way…' : ''}</p>
            )}
          </div>

          <div className="relative mx-auto w-full max-w-[min(48rem,100%)]">
            <DrawCanvas items={items} generation={relay.generation} pen={canDraw ? pen : null} onSend={relay.send} />
            {state.phase === 'CHOOSING' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 rounded-xl bg-surface/85 p-4">
                {isDrawer ? (
                  <>
                    <p className="text-sm font-semibold">Choose what to draw</p>
                    <div className="flex flex-wrap justify-center gap-2" data-testid="draw-choices">
                      {choices.map((c, i) => (
                        <button
                          key={c.word}
                          type="button"
                          disabled={busy}
                          onClick={() => void choose(i)}
                          className="flex min-w-28 flex-col items-center gap-1 rounded-xl border border-line bg-surface-2 px-4 py-3 hover:border-indigo-400 disabled:opacity-60"
                        >
                          <span className="font-bold capitalize">{c.word}</span>
                          <Badge tone={DIFFICULTY_TONE[c.difficulty]}>{c.difficulty}</Badge>
                        </button>
                      ))}
                    </div>
                    <p className="text-xs text-muted">If you don't pick, one is chosen for you.</p>
                  </>
                ) : (
                  <p className="text-sm text-muted">{drawer?.displayName ?? 'The drawer'} is picking a word…</p>
                )}
              </div>
            )}
            {state.phase === 'REVEAL' && (
              <div className="absolute inset-x-0 bottom-0 m-2 rounded-xl bg-surface/90 p-3 text-center" data-testid="draw-reveal">
                <p className="text-lg font-black capitalize">{state.word}</p>
                <p className="text-xs text-muted">
                  {state.players
                    .filter((p) => p.turnPoints > 0)
                    .map((p) => `${nameOf(p.id)} +${p.turnPoints}`)
                    .join(' · ') || 'Nobody scored this turn'}
                </p>
              </div>
            )}
          </div>

          {canDraw && (
            <div className="flex flex-wrap items-center justify-center gap-2" data-testid="draw-tools">
              <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Colour">
                {DRAW_COLOURS.map((hex, i) => (
                  <button
                    key={hex}
                    type="button"
                    role="radio"
                    aria-checked={pen.colour === i && pen.tool !== 'eraser'}
                    aria-label={`Colour ${i + 1}`}
                    onClick={() => setPen((p) => ({ ...p, colour: i, tool: p.tool === 'eraser' ? 'brush' : p.tool }))}
                    className={cn('h-7 w-7 rounded-full border-2', pen.colour === i && pen.tool !== 'eraser' ? 'border-indigo-400 ring-2 ring-indigo-400/40' : 'border-line')}
                    style={{ background: hex }}
                  />
                ))}
              </div>
              <div className="flex gap-1" role="radiogroup" aria-label="Brush size">
                {DRAW_SIZES.map((px, i) => (
                  <button
                    key={px}
                    type="button"
                    role="radio"
                    aria-checked={pen.size === i}
                    aria-label={['Small', 'Medium', 'Large'][i]}
                    onClick={() => setPen((p) => ({ ...p, size: i }))}
                    className={cn('flex h-8 w-8 items-center justify-center rounded-lg border', pen.size === i ? 'border-indigo-400 bg-indigo-500/20' : 'border-line bg-surface-2')}
                  >
                    <span className="rounded-full bg-ink" style={{ width: 4 + i * 5, height: 4 + i * 5 }} />
                  </button>
                ))}
              </div>
              <div className="flex gap-1">
                {(
                  [
                    ['brush', '✏️', 'Brush'],
                    ['eraser', '🧽', 'Eraser'],
                    ['fill', '🪣', 'Fill'],
                  ] as Array<[DrawTool, string, string]>
                ).map(([tool, icon, label]) => (
                  <button
                    key={tool}
                    type="button"
                    aria-pressed={pen.tool === tool}
                    aria-label={label}
                    title={label}
                    onClick={() => setPen((p) => ({ ...p, tool }))}
                    className={cn('h-8 w-9 rounded-lg border text-sm', pen.tool === tool ? 'border-indigo-400 bg-indigo-500/20' : 'border-line bg-surface-2')}
                  >
                    {icon}
                  </button>
                ))}
              </div>
              <Button size="sm" variant="secondary" disabled={relay.ops.length === 0} onClick={() => relay.send(DrawEvents.undo, {})}>
                Undo
              </Button>
              <Button size="sm" variant="ghost" disabled={relay.ops.length === 0} onClick={() => window.confirm('Clear the whole drawing?') && relay.send(DrawEvents.clear, {})}>
                Clear
              </Button>
            </div>
          )}

          {active && (
            <form onSubmit={send} className="mx-auto flex w-full max-w-[min(48rem,100%)] gap-2">
              <input
                value={guess}
                onChange={(e) => setGuess(e.target.value)}
                maxLength={100}
                placeholder={placeholder}
                aria-label={placeholder}
                className="min-w-0 flex-1 rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm"
                data-testid="draw-guess"
                autoComplete="off"
              />
              <Button type="submit" disabled={!guess.trim()}>
                Send
              </Button>
            </form>
          )}
          {!mine && <p className="text-center text-sm text-muted">You are watching this game.</p>}
        </Card>
      )}
    </Shell>
  );
}
