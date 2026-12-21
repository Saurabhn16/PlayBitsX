import type { SquaresSummary } from '@bitlobby/contracts/games/squares';
import { Card } from '../../../shared/components/ui';
import type { GameHistoryViewProps } from '../../../shared/game-module';
import { SeatShape } from '../../../shared/components/seat-shape';
import { SquaresBoard } from './SquaresBoard';

export function SquaresHistoryView({ detail }: GameHistoryViewProps) {
  const summary = detail.summary as unknown as Partial<SquaresSummary>;
  if (!summary.gridSize || !summary.lines || !summary.boxes) return null;
  const seatOf = new Map(detail.standings.map((s, i) => [s.user.id, summary.seats?.[s.user.id] ?? i]));
  return (
    <Card title={`Final board · ${summary.gridSize}×${summary.gridSize}`}>
      <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
        <SquaresBoard gridSize={summary.gridSize} lines={summary.lines} boxes={summary.boxes} seatOf={seatOf} />
        <ul className="space-y-2 text-sm">
          {detail.standings.map((s) => (
            <li key={s.user.id} className="flex items-center gap-2">
              <SeatShape seat={seatOf.get(s.user.id)!} />
              {s.user.displayName}
              <span className="text-muted">{s.score} boxes</span>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}
