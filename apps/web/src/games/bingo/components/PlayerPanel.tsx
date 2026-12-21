import type { SessionDto } from '@bitlobby/contracts';
import { BINGO_LETTERS, BINGO_MAX_NUMBER, type BingoPublicPlayer, type BingoPublicState } from '@bitlobby/contracts/games/bingo';
import { rankPositions, Scoreboard, ScoreboardStrip, type ScoreboardEntry } from '../../../shared/components/scoreboard';
import { Badge } from '../../../shared/components/ui';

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

/** Live order: winners, then most lines, forfeits last; seat breaks ties. */
function bingoEntries(state: BingoPublicState, session: SessionDto, meId: string): ScoreboardEntry[] {
  const seats = new Map(session.players.map((p) => [p.user.id, p]));
  const ranked = rankPositions(
    state.players.filter((p) => seats.has(p.id)),
    (p) => (state.winnerIds.includes(p.id) ? 1000 : p.completedLines),
    (p) => p.status === 'FORFEITED',
    (a, b) => a.seat - b.seat,
  );
  return ranked.map(({ item: p, position }) => {
    const seat = seats.get(p.id)!;
    return {
      id: p.id,
      user: seat.user,
      isMe: p.id === meId,
      connected: seat.connected,
      forfeited: p.status === 'FORFEITED',
      position,
      winner: state.winnerIds.includes(p.id),
      turn: state.phase === 'PLAYING' && state.currentPlayerId === p.id,
      turnLabel: 'Calling',
      metric: <LineLetters lines={p.completedLines} target={state.config.winningLines} />,
      detail: lineKinds(p.lines) || undefined,
      score: `${p.completedLines}/${state.config.winningLines}`,
      badges: (
        <>
          {state.phase === 'SETUP' && state.startingPlayerId === p.id && <Badge tone="brand">Calls first</Badge>}
          {p.id === state.hostId && state.phase === 'SETUP' && <Badge>Host</Badge>}
        </>
      ),
    };
  });
}

/** Bingo's live scoreboard: the card for wide screens and the strip for phones. */
export function bingoScoreboard(state: BingoPublicState, session: SessionDto, meId: string) {
  const entries = bingoEntries(state, session, meId);
  const finished = state.phase === 'FINISHED';
  return {
    card: (
      <Scoreboard
        entries={entries}
        live={state.phase === 'PLAYING'}
        finished={finished}
        footer={
          <>
            <span>Numbers called</span>
            <span className="font-mono tabular-nums text-ink" data-testid="numbers-called">
              {state.calls.length} / {BINGO_MAX_NUMBER}
            </span>
          </>
        }
      />
    ),
    strip: <ScoreboardStrip entries={entries} finished={finished} />,
  };
}
