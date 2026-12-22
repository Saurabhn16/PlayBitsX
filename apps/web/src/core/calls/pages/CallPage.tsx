import type { CallDto, CallPreviewDto } from '@bitlobby/contracts';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { ApiError } from '../../../infrastructure/api/http-client';
import { useSocketStore } from '../../../infrastructure/socket/socket-client';
import { Avatar, Button, Card, PageSpinner } from '../../../shared/components/ui';
import { routes } from '../../../shared/constants/routes';
import { useResource } from '../../../shared/hooks/use-resource';
import { cn } from '../../../shared/utilities/format';
import { api } from '../../api';
import { pageOf, type CallParticipant } from '../call-participants';
import { useCallStore } from '../call.store';
import { CallControls, CallStatusChip } from '../components/CallPanel';
import { CallPeoplePanel } from '../components/CallPeoplePanel';
import { CameraPreview } from '../components/CameraPreview';
import { InviteToCall } from '../components/InviteToCall';
import { SpeakerOffIcon } from '../components/call-icons';
import { VideoTile } from '../components/VideoTile';
import { useCallPeople } from '../use-call-people';

const TILES_PER_PAGE = 9;
const PREVIEW_REFRESH_MS = 10_000;

/** A call's own page: what you see before joining, and the full-size call after. */
export function CallPage() {
  const { callId = '' } = useParams();
  const inCall = useCallStore((s) => s.callId === callId && s.status !== 'idle');
  const enabled = useCallStore((s) => s.enabled);
  if (enabled === null) return <PageSpinner />;
  if (!enabled) return <Notice title="Calls aren't available">Voice and video calls don't work on this server or in this browser.</Notice>;
  return inCall ? <LiveCall /> : <BeforeCall key={callId} callId={callId} />;
}

function Notice({ title, children, action }: { title: string; children: string; action?: React.ReactNode }) {
  return (
    <Card className="mx-auto max-w-md text-center">
      <h1 className="text-xl font-bold">{title}</h1>
      <p className="mt-2 text-sm text-muted">{children}</p>
      <div className="mt-4 flex justify-center gap-2">
        {action}
        <Link to={routes.friends} className="rounded-lg border border-line bg-surface-2 px-4 py-2 text-sm font-medium hover:border-indigo-400/60">
          Go to friends
        </Link>
      </div>
    </Card>
  );
}

function BeforeCall({ callId }: { callId: string }) {
  const preview = useResource(() => api.calls.get(callId), [callId]);
  const { reload } = preview;
  useEffect(() => {
    const timer = setInterval(() => void reload(), PREVIEW_REFRESH_MS);
    return () => clearInterval(timer);
  }, [reload]);

  if (preview.error) {
    const code = preview.error instanceof ApiError ? preview.error.code : '';
    if (code === 'CALL_ENDED' || code === 'NOT_FOUND') return <Notice title="This call has ended">Start a new one from your friends list.</Notice>;
    if (code === 'CALL_NOT_ALLOWED') return <Notice title="You can't join this call">{preview.error.message}</Notice>;
    if (!preview.data) {
      return (
        <Notice title="Couldn't load the call" action={<Button onClick={() => void reload()}>Try again</Button>}>
          {preview.error.message}
        </Notice>
      );
    }
  }
  return preview.data ? <Prejoin preview={preview.data} /> : <PageSpinner />;
}

function Prejoin({ preview: { call, blockedIds } }: { preview: CallPreviewDto }) {
  const inAnotherCall = useCallStore((s) => s.status !== 'idle');
  const [mic, setMic] = useState(true);
  const [camera, setCamera] = useState(false);
  const full = call.people.length >= call.maxParticipants;
  const blocked = call.people.filter((p) => blockedIds.includes(p.user.id)).map((p) => p.user.displayName);

  return (
    <Card className="mx-auto max-w-md space-y-4">
      <div>
        <h1 className="text-xl font-bold">{call.kind === 'VIDEO' ? 'Video call' : 'Voice call'}</h1>
        <p className="text-sm text-muted">
          {call.people.length === 0 ? 'Nobody is here yet.' : `In the call: ${call.people.map((p) => p.user.displayName).join(', ')}`}
        </p>
      </div>
      {call.people.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {call.people.map((p) => (
            <Avatar key={p.user.id} user={p.user} size={40} />
          ))}
        </div>
      )}
      {blocked.length > 0 && (
        <p role="alert" className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-200">
          You blocked {blocked.join(' and ')}, who {blocked.length === 1 ? 'is' : 'are'} in this call. If you join, you will hear and see each other.
        </p>
      )}
      <div className="space-y-1 text-sm">
        <label className="flex min-h-10 cursor-pointer items-center gap-2">
          <input type="checkbox" className="h-5 w-5 accent-indigo-500" checked={mic} onChange={(e) => setMic(e.target.checked)} />
          Microphone on
        </label>
        <label className="flex min-h-10 cursor-pointer items-center gap-2">
          <input type="checkbox" className="h-5 w-5 accent-indigo-500" checked={camera} onChange={(e) => setCamera(e.target.checked)} />
          Camera on
        </label>
      </div>
      {camera && <CameraPreview />}
      {call.locked && <p className="text-sm text-amber-300">The host locked this call. Only people who were already in it can join.</p>}
      {full && <p className="text-sm text-amber-300">This call is full ({call.maxParticipants}). You can join when someone leaves.</p>}
      {inAnotherCall && <p className="text-sm text-amber-300">Joining leaves your current call.</p>}
      <Button size="lg" className="w-full" disabled={full} data-testid="call-page-join" onClick={() => void useCallStore.getState().join({ callId: call.id }, { mic, camera })}>
        Join call
      </Button>
    </Card>
  );
}

function LiveCall() {
  const call = useCallStore((s) => s.call);
  const status = useCallStore((s) => s.status);
  const myId = useCallStore((s) => s.myId);
  const pinnedId = useCallStore((s) => s.pinnedId);
  const canPlayAudio = useCallStore((s) => s.canPlayAudio);
  const online = useSocketStore((s) => s.connected);
  const { pin, startAudio } = useCallStore.getState();
  const people = useCallPeople();
  const [peopleOpen, setPeopleOpen] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [page, setPage] = useState(0);

  const pinned = people.find((p) => p.identity === pinnedId) ?? people.find((p) => p.screenSharing);
  const tiles = pageOf(people, page, TILES_PER_PAGE);
  const canInvite = call !== null && !call.locked && (call.invitePolicy === 'EVERYONE' || call.hostId === myId);
  const alone = status === 'connected' && people.length === 1;

  return (
    <section
      data-testid="call-page"
      aria-label="Call"
      className="relative flex h-[calc(100dvh-10rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] min-h-96 flex-col overflow-hidden rounded-2xl border border-indigo-400/25 bg-[#0b1124] md:h-[calc(100dvh-7rem)]"
    >
      <header className="flex items-center gap-2 border-b border-white/5 px-3 py-2">
        <CallStatusChip count={people.length} />
        <span className="ml-auto flex shrink-0 gap-2">
          {call?.roomId && (
            <Link to={routes.room(call.roomId)} className="flex min-h-9 items-center rounded-lg px-2.5 text-xs font-medium text-muted hover:text-ink">
              Game room
            </Link>
          )}
          {canInvite && (
            <Button size="sm" variant="secondary" className="min-h-9" onClick={() => setInviting(true)}>
              Invite
            </Button>
          )}
        </span>
      </header>

      {(status !== 'connected' || !online) && (
        <p role="status" className="bg-amber-500/15 px-3 py-1.5 text-center text-xs font-semibold text-amber-200">
          {status === 'connecting' ? 'Joining…' : 'Reconnecting… your place in the call is kept.'}
        </p>
      )}
      {status === 'connected' && !canPlayAudio && (
        <button type="button" onClick={() => void startAudio()} className="flex items-center justify-center gap-2 bg-indigo-500/25 px-3 py-2.5 text-sm font-semibold">
          <SpeakerOffIcon /> Tap to hear the call
        </button>
      )}

      <div className="flex min-h-0 flex-1">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 p-2 sm:p-3">
          {pinned && people.length > 1 ? (
            <>
              <div className="min-h-0 flex-1">
                <VideoTile participant={pinned} main pinned={pinned.identity === pinnedId} onSelect={() => pin(pinnedId ? null : pinned.identity)} />
              </div>
              <div className="flex h-20 shrink-0 gap-2 overflow-x-auto">
                {people
                  .filter((p) => p !== pinned)
                  .map((p) => (
                    <VideoTile key={p.identity} participant={p} onSelect={() => pin(p.identity)} className="w-32 shrink-0" />
                  ))}
              </div>
            </>
          ) : (
            <TileGrid people={tiles.items} onPin={pin} canPin={people.length > 1} />
          )}
          {alone && call && <Waiting call={call} canInvite={canInvite} onInvite={() => setInviting(true)} />}
          {!pinned && tiles.pages > 1 && (
            <nav aria-label="Pages of people" className="flex shrink-0 items-center justify-center gap-3 text-sm">
              <Button size="sm" variant="secondary" className="min-h-9" disabled={tiles.page === 0} onClick={() => setPage(tiles.page - 1)}>
                Previous
              </Button>
              {tiles.page + 1} / {tiles.pages}
              <Button size="sm" variant="secondary" className="min-h-9" disabled={tiles.page === tiles.pages - 1} onClick={() => setPage(tiles.page + 1)}>
                Next
              </Button>
            </nav>
          )}
        </div>
        {peopleOpen && call && (
          <aside
            aria-label="People in the call"
            className="absolute inset-x-0 bottom-16 z-10 max-h-[70%] overflow-y-auto rounded-t-2xl border border-line bg-[#0b1124] p-3 md:static md:max-h-none md:w-80 md:rounded-none md:border-y-0 md:border-r-0"
          >
            <CallPeoplePanel call={call} people={people} canInvite={canInvite} />
          </aside>
        )}
      </div>

      <div className="border-t border-white/5" data-bottom-controls>
        <CallControls large peopleOpen={peopleOpen} onPeople={() => setPeopleOpen((v) => !v)} participantCount={people.length} />
      </div>
      {inviting && call && <InviteToCall call={call} onClose={() => setInviting(false)} />}
    </section>
  );
}

function TileGrid({ people, onPin, canPin }: { people: CallParticipant[]; onPin(id: string): void; canPin: boolean }) {
  const n = people.length;
  const columns = n <= 1 ? 'grid-cols-1' : n <= 4 ? (n === 2 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-2') : 'grid-cols-2 sm:grid-cols-3';
  return (
    <div className={cn('grid min-h-0 flex-1 auto-rows-fr gap-2', columns)} data-testid="call-tiles">
      {people.map((p) => (
        <VideoTile key={p.identity} participant={p} main onSelect={canPin ? () => onPin(p.identity) : undefined} />
      ))}
    </div>
  );
}

function Waiting({ call, canInvite, onInvite }: { call: CallDto; canInvite: boolean; onInvite(): void }) {
  const ringing = call.invitees.filter((i) => i.status === 'RINGING').map((i) => i.user.displayName);
  return (
    <div role="status" data-testid="call-waiting" className="shrink-0 rounded-xl bg-white/5 p-4 text-center">
      <p className="font-semibold">Waiting for friends</p>
      <p className="mt-1 text-sm text-muted">
        {ringing.length > 0 ? `Ringing ${ringing.join(', ')}…` : 'The call stays open until you leave, and people who were here can come back.'}
      </p>
      {canInvite && (
        <Button className="mt-3 min-h-10" onClick={onInvite}>
          Invite friends
        </Button>
      )}
    </div>
  );
}
