import type { DrawSummary } from '@bitlobby/contracts/games/draw';
import { Card } from '../../../shared/components/ui';
import type { GameHistoryViewProps } from '../../../shared/game-module';
import { DrawGallery } from './DrawGallery';

export function DrawHistoryView({ detail }: GameHistoryViewProps) {
  const summary = detail.summary as unknown as Partial<DrawSummary>;
  if (!summary.gallery) return null;
  const users = new Map(detail.standings.map((s) => [s.user.id, s.user]));
  return (
    <Card title="Gallery">
      <DrawGallery gallery={summary.gallery} users={users} />
    </Card>
  );
}
