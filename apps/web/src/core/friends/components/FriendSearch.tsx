import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import type { UserSummary } from '@bitlobby/contracts';
import { errorMessage } from '../../../infrastructure/api/http-client';
import { toast } from '../../../shared/components/toast';
import { Avatar, Badge, Button, Input } from '../../../shared/components/ui';
import { routes } from '../../../shared/constants/routes';
import { api } from '../../api';
import { useFriendsStore } from '../friends.store';

const DEBOUNCE_MS = 250;

/** Search-as-you-type for players; the server ranks the closest usernames first and tolerates typos. */
export function FriendSearch() {
  const { friends, incoming, outgoing, load } = useFriendsStore();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<UserSummary[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const latest = useRef(0);

  useEffect(() => {
    const q = query.trim();
    const ticket = ++latest.current;
    if (!q) {
      setResults(null);
      setSearching(false);
      return;
    }
    setSearching(true);
    const timer = setTimeout(() => {
      const show = (users: UserSummary[]) => {
        if (ticket !== latest.current) return; // a newer query is on its way
        setResults(users);
        setSearching(false);
      };
      api.users.search(q).then(show, () => show([]));
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query]);

  const friendIds = new Set(friends.map((f) => f.user.id));
  const requestedIds = new Set(outgoing.map((r) => r.to.id));
  const incomingByUser = new Map(incoming.map((r) => [r.from.id, r.id]));

  async function run(userId: string, action: () => Promise<unknown>, success: string) {
    setPendingId(userId);
    try {
      await action();
      toast.success(success);
      await load();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setPendingId(null);
    }
  }
  const add = (user: UserSummary) => run(user.id, () => api.friends.request(user.username), `Friend request sent to ${user.displayName}`);

  // Enter adds the player whose username matches exactly.
  function submit(e: FormEvent) {
    e.preventDefault();
    const exact = results?.find((u) => u.username.toLowerCase() === query.trim().toLowerCase());
    if (exact && !friendIds.has(exact.id) && !requestedIds.has(exact.id) && !incomingByUser.has(exact.id)) void add(exact);
  }

  function action(user: UserSummary) {
    if (friendIds.has(user.id)) return <Badge tone="good">Friends</Badge>;
    if (requestedIds.has(user.id)) return <Badge>Requested</Badge>;
    const requestId = incomingByUser.get(user.id);
    if (requestId) {
      return (
        <Button size="sm" busy={pendingId === user.id} onClick={() => run(user.id, () => api.friends.accept(requestId), `You are now friends with ${user.displayName}`)}>
          Accept
        </Button>
      );
    }
    return (
      <Button size="sm" busy={pendingId === user.id} onClick={() => void add(user)}>
        Add
      </Button>
    );
  }

  return (
    <div className="mb-4">
      <form onSubmit={submit} className="relative" role="search">
        <Input
          type="search"
          placeholder="Search players by username"
          aria-label="Search players by username"
          autoComplete="off"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          maxLength={32}
        />
      </form>
      {query.trim() && (
        <div className="mt-2 rounded-xl border border-line bg-surface-2/60 p-1" aria-live="polite">
          {searching && !results && <p className="px-2 py-1.5 text-xs text-muted">Searching…</p>}
          {results?.length === 0 && !searching && <p className="px-2 py-1.5 text-xs text-muted">No players found</p>}
          {results && results.length > 0 && (
            <ul aria-label="Search results" className="max-h-72 space-y-0.5 overflow-y-auto">
              {results.map((user) => (
                <li key={user.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-white/5">
                  <Link to={routes.profile(user.username)} className="flex min-w-0 flex-1 items-center gap-2">
                    <Avatar user={user} size={28} />
                    <span className="min-w-0">
                      <span className="block truncate text-sm">{user.displayName}</span>
                      <span className="block truncate text-xs text-muted">@{user.username}</span>
                    </span>
                  </Link>
                  {action(user)}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
