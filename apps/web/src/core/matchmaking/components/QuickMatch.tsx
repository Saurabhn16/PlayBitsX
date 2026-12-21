import { useState } from 'react';
import type { GameCatalogEntry } from '@bitlobby/contracts';
import { errorMessage } from '../../../infrastructure/api/http-client';
import { readJson, writeJson } from '../../../infrastructure/storage/local-storage';
import { toast } from '../../../shared/components/toast';
import { Button, Spinner } from '../../../shared/components/ui';
import { cn } from '../../../shared/utilities/format';
import { useMatchmakingStore } from '../matchmaking.store';

/** Pick a table size and queue. Works for any game that supports matchmaking. */
export function QuickMatch({ game }: { game: GameCatalogEntry }) {
  const storageKey = `matchmaking:${game.id}:players`;
  const [count, setCount] = useState(() => readJson(storageKey, game.minPlayers));
  const { status, join, leave } = useMatchmakingStore();
  const queuedHere = status.state === 'queued' && status.gameId === game.id;
  const sizes = Array.from({ length: game.maxPlayers - game.minPlayers + 1 }, (_, i) => game.minPlayers + i);

  if (!game.supportedFeatures.matchmaking) return null;

  if (queuedHere) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-indigo-400/40 bg-indigo-500/10 px-3 py-2">
        <Spinner className="h-4 w-4 text-indigo-300" />
        <span className="flex-1 text-sm">
          Finding a {status.playerCount}-player game… <span className="text-muted">({status.waiting}/{status.playerCount})</span>
        </span>
        <Button size="sm" variant="ghost" onClick={() => void leave()}>
          Cancel
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex overflow-hidden rounded-lg border border-line">
        {sizes.map((n) => (
          <button
            key={n}
            onClick={() => {
              setCount(n);
              writeJson(storageKey, n);
            }}
            className={cn('px-3 py-1.5 text-sm', n === count ? 'bg-brand text-white' : 'text-muted hover:bg-white/5')}
          >
            {n}P
          </button>
        ))}
      </div>
      <Button
        disabled={status.state === 'queued'}
        onClick={async () => {
          try {
            await join(game.id, count);
          } catch (err) {
            toast.error(errorMessage(err));
          }
        }}
      >
        Quick match
      </Button>
    </div>
  );
}
