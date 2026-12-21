import { PlatformEvents, type CallEndedPayload, type CallStateDto } from '@bitlobby/contracts';
import { useEffect } from 'react';
import { useOnConnect, useSocketEvent } from '../../../infrastructure/socket/use-socket-event';
import { cn } from '../../../shared/utilities/format';
import { useCallStore } from '../call.store';
import { HeadsetIcon } from './call-icons';
import { CallPanel } from './CallPanel';
import { usePanelBounds } from './use-panel-bounds';

const ENDED_MESSAGES: Record<CallEndedPayload['reason'], string | undefined> = {
  LEFT_ROOM: undefined,
  KICKED: 'You were removed from the room, so you left its call.',
  ROOM_CLOSED: 'The room closed, so its call ended.',
};

/**
 * App-wide call host: keeps the call alive across pages, reacts to platform
 * signals (left/kicked/closed room, socket reconnect, page refresh) and shows
 * either the floating call panel or a "join call" button for the current room.
 */
export function CallDock() {
  const status = useCallStore((s) => s.status);
  const enabled = useCallStore((s) => s.enabled);
  const contextRoomId = useCallStore((s) => s.contextRoomId);

  useEffect(() => {
    const { loadConfig, resume } = useCallStore.getState();
    void loadConfig().then(() => {
      if (useCallStore.getState().enabled) void resume();
    });
  }, []);

  useSocketEvent<CallEndedPayload>(PlatformEvents.call.ended, (payload) => {
    const { roomId, leave } = useCallStore.getState();
    if (payload.roomId === roomId) void leave(ENDED_MESSAGES[payload.reason]);
  });
  useSocketEvent<CallStateDto>(PlatformEvents.call.state, (state) => useCallStore.getState().setPresence(state));
  // A new socket connection has no call presence yet; announce it again.
  useOnConnect(() => useCallStore.getState().announce());

  if (status !== 'idle') return <CallPanel />;
  if (enabled && contextRoomId) return <JoinCallButton roomId={contextRoomId} />;
  return null;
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
      onClick={() => void join(roomId)}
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
