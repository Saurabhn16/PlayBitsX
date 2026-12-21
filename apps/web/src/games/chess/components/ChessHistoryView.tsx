import type { ChessSummary } from '@bitlobby/contracts/games/chess';
import { Button, Card } from '../../../shared/components/ui';
import type { GameHistoryViewProps } from '../../../shared/game-module';
import { movePairs } from '../utilities/chess';
import { ChessBoard } from './ChessBoard';

export function ChessHistoryView({ detail }: GameHistoryViewProps) {
  const summary = detail.summary as unknown as Partial<ChessSummary>;
  if (!summary.fen || !summary.pgn) return null;
  const download = () => {
    const url = URL.createObjectURL(new Blob([summary.pgn!], { type: 'application/x-chess-pgn' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `playbits-chess-${detail.sessionId}.pgn` });
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <Card title={`Final position · ${summary.result}`}>
      <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
        <ChessBoard fen={summary.fen} orientation="w" size="sm" />
        <div className="min-w-0 flex-1 space-y-3">
          <ol className="flex max-h-48 flex-wrap gap-x-3 gap-y-1 overflow-y-auto font-mono text-xs">
            {movePairs(summary.moves ?? []).map((p) => (
              <li key={p.number}>
                <span className="text-muted">{p.number}.</span> {p.white} {p.black}
              </li>
            ))}
          </ol>
          <Button size="sm" variant="secondary" onClick={download}>
            Download PGN
          </Button>
        </div>
      </div>
    </Card>
  );
}
