import { PlatformEvents, type CallEndedPayload, type CallStateDto } from '@bitlobby/contracts';
import { useEffect } from 'react';
import { useMatch } from 'react-router';
import { useOnConnect, useSocketEvent } from '../../../infrastructure/socket/use-socket-event';
import { toast } from '../../../shared/components/toast';
import { cn } from '../../../shared/utilities/format';
import { useCallStore } from '../call.store';
import { useCallPeople } from '../use-call-people';
import { HeadsetIcon } from './call-icons';
import { CallPanel } from './CallPanel';
import { IncomingCalls } from './IncomingCall';
import { usePanelBounds } from './use-panel-bounds';

const ENDED_MESSAGES: Record<CallEndedPayload['reason'], string | undefined> = {
  LEFT_ROOM: undefined,
  KICKED: 'You were removed from the room, so you left its call.',
  ROOM_CLOSED: 'The room closed, so its call ended.',
  REMOVED: 'The host removed you from the call.',
  ENDED: 'The host ended the call.',
  JOINED_ELSEWHERE: 'You joined another call, so you left this one.',
};

/** Only a reminder: being alone never ends a call. */
const ALONE_REMINDER_MS = 10 * 60_000;

/**
 * App-wide call host: keeps the call alive across pages, reacts to platform
 * signals (removed, ended, socket reconnect, page refresh), rings incoming calls
 * and shows the floating call panel, or a "join call" button for the current room.
 */
export function CallDock() {
  const status = useCallStore((s) => s.status);
  const enabled = useCallStore((s) => s.enabled);
  const contextRoomId = useCallStore((s) => s.contextRoomId);
  const callId = useCallStore((s) => s.callId);
  const pageCallId = useMatch('/calls/:callId')?.params.callId;
  const alone = useCallPeople().length === 1 && status === 'connected';

  useEffect(() => {
    if (!alone) return;
    const timer = setTimeout(() => toast.info("You're still in a call on your own. Leave it if you're done."), ALONE_REMINDER_MS);
    return () => clearTimeout(timer);
  }, [alone]);

  useEffect(() => {
    const { loadConfig, resume } = useCallStore.getState();
    void loadConfig().then(() => {
      if (useCallStore.getState().enabled) void resume();
    });
  }, []);

  useSocketEvent<CallEndedPayload>(PlatformEvents.call.ended, (payload) => {
    const { callId: current, call, myId, leave } = useCallStore.getState();
    if (payload.callId !== current) return;
    const endedByMe = payload.reason === 'ENDED' && call?.hostId === myId;
    void leave(endedByMe ? undefined : ENDED_MESSAGES[payload.reason]);
  });
  useSocketEvent<CallStateDto>(PlatformEvents.call.state, (state) => useCallStore.getState().applyState(state));
  // A new socket connection has no call presence yet; announce it again.
  useOnConnect(() => useCallStore.getState().announce());

  const onItsPage = callId !== null && callId === pageCallId;
  return (
    <>
      <IncomingCalls />
      {status !== 'idle' && !onItsPage && <CallPanel />}
      {status === 'idle' && enabled && contextRoomId && <JoinCallButton roomId={contextRoomId} />}
    </>
  );
}

function JoinCallButton({ roomId }: { roomId: string }) {
  const bounds = usePanelBounds();
  const placement = useCallStore((s) => s.layout.placement);
  const presence = useCallStore((s) => s.presence);
  const join = useCallStore((s) => s.join);
  const inCall = presence?.roomId === roomId ? presence.participantIds.length : 0;

  const top = placement.corner.startsWith('top');
  const left = placement.corner.endsWith('left');
  const style = {
    [top ? 'top' : 'bottom']: top ? bounds.top : window.innerHeight - bounds.bottom,
    [left ? 'left' : 'right']: left ? bounds.left : window.innerWidth - bounds.right,
  };

  return (
    <button
      type="button"
      data-testid="call-join"
      onClick={() => void join({ roomId })}
      style={style}
      className={cn(
        'fixed z-40 flex items-center gap-2 rounded-full border border-indigo-400/40 bg-gradient-to-r from-indigo-600 to-fuchsia-600 py-2 pr-4 pl-3 text-sm font-semibold text-white',
        'shadow-[0_10px_30px_-8px_rgba(99,102,241,0.8)] transition-transform hover:scale-[1.03] active:scale-95',
      )}
    >
      <span className="relative text-lg">
        <HeadsetIcon />
        {inCall > 0 && <span className="absolute -top-0.5 -right-0.5 h-2 w-2 animate-[call-live_1.6s_ease-in-out_infinite] rounded-full bg-emerald-400" />}
      </span>
      <span>
        Join call
        {inCall > 0 && <span className="ml-1 font-normal text-white/80">· {inCall} in call</span>}
      </span>
    </button>
  );
}
