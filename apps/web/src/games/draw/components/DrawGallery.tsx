import type { UserSummary } from '@bitlobby/contracts';
import type { DrawGalleryItem } from '@bitlobby/contracts/games/draw';
import { Button } from '../../../shared/components/ui';
import { downloadDrawing } from '../utilities/canvas';
import { DrawingImage } from './DrawCanvas';

/** Every drawing of the game with its word; each can be saved as a PNG. */
export function DrawGallery({ gallery, users }: { gallery: readonly DrawGalleryItem[]; users: ReadonlyMap<string, UserSummary> }) {
  if (gallery.length === 0) return <p className="text-sm text-muted">No drawings were made.</p>;
  return (
    <ul className="grid grid-cols-2 gap-3 lg:grid-cols-3" data-testid="draw-gallery">
      {gallery.map((g) => (
        <li key={g.turn} className="space-y-1.5 rounded-xl border border-line bg-surface-2/50 p-2">
          {g.drawing ? <DrawingImage items={g.drawing.items} label={`Drawing of ${g.word}`} /> : <div className="aspect-[4/3] rounded-lg bg-white/80" />}
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="min-w-0 truncate">
              <span className="font-semibold capitalize">{g.word}</span>
              <span className="text-muted"> · {users.get(g.drawerId)?.displayName ?? 'A player'}</span>
            </span>
            {g.drawing && (
              <Button size="sm" variant="ghost" onClick={() => downloadDrawing(g.drawing!, `playbits-${g.word.replace(/\s+/g, '-')}`)} aria-label={`Save drawing of ${g.word}`}>
                Save
              </Button>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
