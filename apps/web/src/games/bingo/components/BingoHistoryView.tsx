import { Card } from '../../../shared/components/ui';
import type { GameHistoryViewProps } from '../../../shared/game-module';
import { completedLines } from '../utilities/lines';
import { BingoBoard } from './BingoBoard';

interface BingoSummary {
  winningLines?: number;
  calledNumbers?: number[];
  boards?: Record<string, number[]>;
}

export function BingoHistoryView({ detail }: GameHistoryViewProps) {
  const summary = detail.summary as BingoSummary;
  const called = new Set(summary.calledNumbers ?? []);
  const boards = summary.boards ?? {};
  const winningLines = summary.winningLines ?? 5;

  return (
    <>
      <Card title={`Call order · ${called.size} numbers`}>
        <p className="font-mono text-sm leading-7 text-ink/80">{(summary.calledNumbers ?? []).join(' · ') || '—'}</p>
      </Card>
      <Card title="Final boards">
        <div className="grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-3">
          {detail.standings.map((s) => {
            const board = boards[s.user.id];
            if (!board) return null;
            return (
              <div key={s.user.id} className="space-y-2">
                <p className="text-sm font-medium">{s.user.displayName}</p>
                <BingoBoard board={board} called={called} completedLineIds={completedLines(board, called)} winningLines={winningLines} size="sm" />
              </div>
            );
          })}
        </div>
      </Card>
    </>
  );
}
