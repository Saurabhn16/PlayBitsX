import { useEffect, useState } from 'react';
import { useMatch, useNavigate } from 'react-router';
import type { CallInvitationDto } from '@bitlobby/contracts';
import { playSound, vibrate } from '../../../shared/audio/sounds';
import { Avatar, Button } from '../../../shared/components/ui';
import { routes } from '../../../shared/constants/routes';
import { useCurrentUser } from '../../auth/auth.store';
import { api } from '../../api';
import { useCallInvitationsRealtime, useCallInvitationsStore } from '../call-invitations.store';
import { useCallStore } from '../call.store';
import { CameraPreview } from './CameraPreview';

const RING_EVERY_MS = 3_000;

/** Rings on every page. It does not cover the page, so a running game stays playable. */
export function IncomingCalls() {
  useCallInvitationsRealtime(useCurrentUser().id);
  const invitation = useCallInvitationsStore((s) => s.ringing[0]);
  const enabled = useCallStore((s) => s.enabled);
  const onItsPage = useMatch('/calls/:callId')?.params.callId === invitation?.callId;
  const visible = Boolean(enabled && invitation && !onItsPage);

  useEffect(() => {
    if (!visible) return;
    const ring = () => {
      playSound('ring');
      vibrate([200, 100, 200]);
    };
    ring();
    const timer = setInterval(ring, RING_EVERY_MS);
    return () => clearInterval(timer);
  }, [visible, invitation?.id]);

  return visible && invitation ? <IncomingCall key={invitation.id} invitation={invitation} /> : null;
}

function IncomingCall({ invitation }: { invitation: CallInvitationDto }) {
  const navigate = useNavigate();
  const inAnotherCall = useCallStore((s) => s.status !== 'idle' && s.callId !== invitation.callId);
  const { remove } = useCallInvitationsStore.getState();
  const [camera, setCamera] = useState(false);
  const { inviter, kind, people } = invitation;
  const others = people.filter((p) => p.id !== inviter.id);

  const accept = () => {
    remove(invitation.id);
    void useCallStore.getState().join({ callId: invitation.callId }, { camera });
    navigate(routes.call(invitation.callId));
  };
  const decline = () => {
    remove(invitation.id);
    api.calls.decline(invitation.id).catch(() => undefined);
  };

  return (
    <section
      role="alertdialog"
      aria-label={`${inviter.displayName} is calling`}
      data-testid="incoming-call"
      className="fixed inset-x-3 top-[calc(4.25rem+env(safe-area-inset-top))] z-50 mx-auto max-w-sm animate-pop space-y-3 rounded-2xl border border-indigo-400/40 bg-surface p-4 shadow-2xl"
    >
      <div className="flex items-center gap-3">
        <Avatar user={inviter} size={44} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{inviter.displayName}</p>
          <p className="text-sm text-muted">
            {kind === 'VIDEO' ? 'Video call' : 'Voice call'}
            {others.length > 0 && ` with ${others.map((p) => p.displayName).join(', ')}`}
          </p>
        </div>
      </div>
      {kind === 'VIDEO' && (
        <>
          <label className="flex min-h-9 cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" className="h-5 w-5 accent-indigo-500" checked={camera} onChange={(e) => setCamera(e.target.checked)} />
            Join with my camera on
          </label>
          {camera && <CameraPreview />}
        </>
      )}
      {inAnotherCall && <p className="text-xs text-amber-300">Joining leaves your current call.</p>}
      <div className="flex gap-2">
        <Button variant="danger" className="min-h-11 flex-1" onClick={decline}>
          Decline
        </Button>
        <Button className="min-h-11 flex-1 bg-emerald-600 hover:bg-emerald-500" onClick={accept}>
          Join
        </Button>
      </div>
    </section>
  );
}
