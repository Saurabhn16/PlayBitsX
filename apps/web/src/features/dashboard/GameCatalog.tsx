import { Link, useSearchParams } from 'react-router';
import type { GameCatalogEntry } from '@bitlobby/contracts';
import { api } from '../../core/api';
import { PlayerRecord } from '../../core/game-sessions/components/PlayerRecord';
import { useGameModules, type ClientGameModule } from '../../core/game-sessions/game-modules';
import { QuickMatch } from '../../core/matchmaking/components/QuickMatch';
import { CreateRoomButton } from '../../core/rooms/components/RoomEntry';
import { Avatar, Badge, PageSpinner } from '../../shared/components/ui';
import { Sheet } from '../../shared/components/sheet';
import { routes } from '../../shared/constants/routes';
import { useResource } from '../../shared/hooks/use-resource';

const players = (g: GameCatalogEntry) => (g.minPlayers === g.maxPlayers ? `${g.minPlayers} players` : `${g.minPlayers}–${g.maxPlayers} players`);

function Emblem({ module, size }: { module: ClientGameModule; size: number }) {
  const Art = module.Emblem;
  return (
    <span
      className="grid shrink-0 place-items-center rounded-2xl"
      style={{ width: size, height: size, background: `linear-gradient(140deg, ${module.accent}40, ${module.accent}10)`, color: module.accent }}
    >
      {Art ? <Art size={Math.round(size * 0.62)} /> : <span className="text-xl font-black">{module.displayName[0]}</span>}
    </span>
  );
}

/** Grid of game cards; a card opens its game sheet (kept in the URL so Back closes it). */
export function GameCatalog() {
  const modules = useGameModules();
  const catalog = useResource(() => api.games.catalog(), []);
  const [params, setParams] = useSearchParams();
  const games = (catalog.data ?? []).filter((g) => modules.has(g.id));
  const open = games.find((g) => g.id === params.get('game'));

  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-bold">Play</h1>
      {catalog.loading && !catalog.data && <PageSpinner />}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2" data-testid="game-catalog">
        {games.map((game) => {
          const module = modules.get(game.id)!;
          return (
            <button
              key={game.id}
              data-game={game.id}
              onClick={() => setParams({ game: game.id })}
              className="group flex min-w-0 items-center gap-4 rounded-2xl border border-line bg-surface/80 p-4 text-left transition hover:-translate-y-0.5 hover:border-white/20 focus-visible:outline-2"
              style={{ backgroundImage: `linear-gradient(120deg, ${module.accent}26, transparent 60%)`, outlineColor: module.accent }}
            >
              <Emblem module={module} size={64} />
              <span className="min-w-0 flex-1">
                <span className="block text-lg font-black tracking-tight">{game.displayName}</span>
                <span className="block truncate text-sm text-muted">{module.tagline}</span>
                <span className="mt-1.5 inline-block rounded-full bg-black/25 px-2 py-0.5 text-[11px] font-semibold text-ink/80">{players(game)}</span>
              </span>
              <span className="rounded-xl px-3 py-2 text-sm font-semibold text-white transition group-hover:brightness-110" style={{ background: module.accent }}>
                Play
              </span>
            </button>
          );
        })}
      </div>
      {open && <GameSheet game={open} module={modules.get(open.id)!} onClose={() => setParams({}, { replace: true })} />}
    </section>
  );
}

function GameSheet({ game, module, onClose }: { game: GameCatalogEntry; module: ClientGameModule; onClose(): void }) {
  const leaders = useResource(() => api.leaderboards.get(game.id), [game.id]);
  const top = leaders.data?.entries.slice(0, 3) ?? [];
  return (
    <Sheet
      onClose={onClose}
      title={
        <div className="flex items-center gap-3">
          <Emblem module={module} size={48} />
          <div className="min-w-0">
            <h2 className="text-xl font-black tracking-tight">{game.displayName}</h2>
            <Badge tone="brand">{players(game)}</Badge>
          </div>
        </div>
      }
    >
      <div className="space-y-5" data-testid="game-sheet">
        <ul className="space-y-1 text-sm text-ink/85">
          {module.rules.map((rule) => (
            <li key={rule}>• {rule}</li>
          ))}
        </ul>
        <div className="flex flex-col gap-3">
          <QuickMatch game={game} />
          <CreateRoomButton game={game} />
        </div>
        <PlayerRecord gameId={game.id} />
        {top.length > 0 && (
          <div>
            <div className="mb-2 flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-widest text-muted">Top players</p>
              <Link to={routes.leaderboard(game.id)} className="text-xs text-indigo-300 hover:underline">
                Full leaderboard
              </Link>
            </div>
            <ol className="space-y-1.5">
              {top.map((e) => (
                <li key={e.user.id} className="flex items-center gap-3 rounded-xl bg-surface-2 px-3 py-2 text-sm">
                  <span className="w-4 font-mono text-muted">{e.rank}</span>
                  <Avatar user={e.user} size={24} />
                  <span className="flex-1 truncate">{e.user.displayName}</span>
                  <span className="text-xs tabular-nums text-muted">{e.wins} wins</span>
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
    </Sheet>
  );
}
