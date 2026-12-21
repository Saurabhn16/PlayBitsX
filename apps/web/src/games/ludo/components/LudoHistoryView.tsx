import type { LudoPublicPlayer, LudoSummary } from '@bitlobby/contracts/games/ludo';
import { SeatShape } from '../../../shared/components/seat-shape';
import { Card } from '../../../shared/components/ui';
import type { GameHistoryViewProps } from '../../../shared/game-module';
import { LudoBoard } from './LudoBoard';

export function LudoHistoryView({ detail }: GameHistoryViewProps) {
  const summary = detail.summary as unknown as Partial<LudoSummary>;
  if (!summary.colours || !summary.tokens) return null;
  const players: LudoPublicPlayer[] = detail.standings.map((s, seat) => ({
    id: s.user.id,
    seat,
    colour: summary.colours![s.user.id] ?? seat,
    status: 'ACTIVE',
    tokens: summary.tokens![s.user.id] ?? [-1, -1, -1, -1],
    home: (summary.tokens![s.user.id] ?? []).filter((t) => t === 56).length,
    captures: summary.captures?.[s.user.id] ?? 0,
    place: null,
  }));
  return (
    <Card title="Final board">
      <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
        <LudoBoard players={players} size="sm" />
        <ul className="space-y-2 text-sm">
          {players.map((p, i) => (
            <li key={p.id} className="flex items-center gap-2">
              <SeatShape seat={p.colour} />
              {detail.standings[i]!.user.displayName}
              <span className="text-muted">
                {p.home}/4 home · {p.captures} {p.captures === 1 ? 'capture' : 'captures'}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}
