import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Spinner } from '../../../shared/components/ui';
import { cn } from '../../../shared/utilities/format';
import {
  CHROME,
  MINIMIZED_SIZE,
  clampPoint,
  fitWidth,
  handleCorner,
  panelHeight,
  placementFor,
  positionFor,
  resizedWidth,
  type Bounds,
  type Point,
  type Size,
  type SizedMode,
} from '../call-panel.geometry';
import { orderParticipants, pickMainParticipant, type CallParticipant } from '../call-participants';
import { supportsScreenShare } from '../call-support';
import { useCallStore } from '../call.store';
import {
  CameraIcon,
  CameraOffIcon,
  CompactIcon,
  ExitFullscreenIcon,
  ExpandIcon,
  FullscreenIcon,
  GripIcon,
  HeadsetIcon,
  LeaveCallIcon,
  MicIcon,
  MicOffIcon,
  MinimizeIcon,
  PeopleIcon,
  ResetIcon,
  ScreenIcon,
  SpeakerOffIcon,
} from './call-icons';
import { ParticipantAudioList } from './ParticipantAudioList';
import { usePanelBounds } from './use-panel-bounds';
import { usePointerDrag } from './use-pointer-drag';
import { VideoTile } from './VideoTile';

const PANEL_SHELL =
  'fixed z-40 flex flex-col overflow-hidden rounded-2xl border border-indigo-400/25 bg-[#0b1124]/95 text-ink shadow-[0_18px_50px_-12px_rgba(0,0,0,0.75),0_0_0_1px_rgba(99,102,241,0.15)] backdrop-blur-md';

/** Floating in-game call UI: expanded, compact, minimized bubble or fullscreen. */
export function CallPanel() {
  const bounds = usePanelBounds();
  const layout = useCallStore((s) => s.layout);
  const participants = useCallStore((s) => s.participants);
  const pinnedId = useCallStore((s) => s.pinnedId);
  const lastSpeakerId = useCallStore((s) => s.lastSpeakerId);

  const ordered = useMemo(() => orderParticipants(participants), [participants]);
  const main = pickMainParticipant(ordered, pinnedId, lastSpeakerId);
  const others = ordered.filter((p) => p.identity !== main?.identity);

  if (layout.mode === 'fullscreen') return <FullscreenCall participants={ordered} />;
  if (layout.mode === 'minimized') return <MinimizedBubble bounds={bounds} participants={ordered} />;
  return <FloatingPanel bounds={bounds} mode={layout.mode} main={main} others={others} all={ordered} />;
}

/** Drag-to-move with corner docking for a box of the given size. */
function useDockedPosition(size: Size, bounds: Bounds) {
  const placement = useCallStore((s) => s.layout.placement);
  const setPlacement = useCallStore((s) => s.setPlacement);
  const docked = positionFor(placement, size, bounds);
  const [drag, setDrag] = useState<{ origin: Point; point: Point } | null>(null);

  const onPointerDown = usePointerDrag({
    onStart: () => setDrag({ origin: docked, point: docked }),
    onMove: ({ dx, dy }) =>
      setDrag((d) => (d ? { ...d, point: clampPoint({ x: d.origin.x + dx, y: d.origin.y + dy }, size, bounds) } : d)),
    onEnd: ({ dx, dy }, moved) => {
      if (moved) setPlacement(placementFor({ x: docked.x + dx, y: docked.y + dy }, size, bounds));
      setDrag(null);
    },
  });
  return { position: drag?.point ?? docked, dragging: drag !== null, onPointerDown };
}

interface FloatingPanelProps {
  bounds: Bounds;
  mode: SizedMode;
  main: CallParticipant | undefined;
  others: CallParticipant[];
  all: CallParticipant[];
}

function FloatingPanel({ bounds, mode, main, others, all }: FloatingPanelProps) {
  const status = useCallStore((s) => s.status);
  const storedWidth = useCallStore((s) => s.layout.widths[mode]);
  const corner = useCallStore((s) => s.layout.placement.corner);
  const pinnedId = useCallStore((s) => s.pinnedId);
  const canPlayAudio = useCallStore((s) => s.canPlayAudio);
  const { setMode, setWidth, resetLayout, pin, startAudio } = useCallStore.getState();
  const [peopleOpen, setPeopleOpen] = useState(false);
  const [resizing, setResizing] = useState<{ start: number; width: number } | null>(null);

  const expanded = mode === 'expanded';
  const hasThumbs = expanded && others.length > 0;
  const width = fitWidth(mode, resizing?.width ?? storedWidth, bounds, hasThumbs);
  const size = { width, height: panelHeight(mode, width, hasThumbs) };
  const { position, dragging, onPointerDown } = useDockedPosition(size, bounds);
  const handle = handleCorner(corner);

  const resizeStart = useRef(width);
  const onResizeDown = usePointerDrag({
    onStart: () => {
      resizeStart.current = width;
      setResizing({ start: width, width });
    },
    onMove: ({ dx, dy }) => setResizing({ start: resizeStart.current, width: resizedWidth(resizeStart.current, dx, dy, handle) }),
    onEnd: ({ dx, dy }, moved) => {
      if (moved) setWidth(mode, fitWidth(mode, resizedWidth(resizeStart.current, dx, dy, handle), bounds, hasThumbs));
      setResizing(null);
    },
  });

  const videoHeight = Math.round(width / (16 / 9));
  const busy = status === 'connecting' || status === 'reconnecting';

  return (
    <section
      data-testid="call-panel"
      data-mode={mode}
      aria-label="Room voice and video call"
      className={cn(PANEL_SHELL, !dragging && !resizing && 'transition-[left,top] duration-200 ease-out', (dragging || resizing) && 'select-none')}
      style={{ left: position.x, top: position.y, width: size.width, height: size.height }}
    >
      {expanded && (
        <header
          data-testid="call-drag-handle"
          onPointerDown={onPointerDown}
          className="flex shrink-0 cursor-grab touch-none items-center gap-1.5 border-b border-white/5 bg-gradient-to-r from-indigo-500/25 via-fuchsia-500/10 to-transparent px-2 active:cursor-grabbing"
          style={{ height: CHROME.header }}
        >
          <CallStatusChip count={all.length} />
          <div className="ml-auto flex items-center" data-no-drag>
            <HeaderButton label="Reset call window position" testId="call-reset" onClick={resetLayout}>
              <ResetIcon />
            </HeaderButton>
            <HeaderButton label="Compact view" testId="call-compact" onClick={() => setMode('compact')}>
              <CompactIcon />
            </HeaderButton>
            <HeaderButton label="Minimize call" testId="call-minimize" onClick={() => setMode('minimized')}>
              <MinimizeIcon />
            </HeaderButton>
            <HeaderButton label="Full screen call" testId="call-fullscreen" onClick={() => setMode('fullscreen')}>
              <FullscreenIcon />
            </HeaderButton>
          </div>
        </header>
      )}

      <div
        className={cn('relative shrink-0', !expanded && 'cursor-grab touch-none active:cursor-grabbing')}
        style={{ height: videoHeight }}
        onPointerDown={expanded ? undefined : onPointerDown}
        data-testid={expanded ? undefined : 'call-drag-handle'}
      >
        {main ? (
          <VideoTile
            participant={main}
            main
            pinned={pinnedId === main.identity}
            onSelect={expanded && pinnedId === main.identity ? () => pin(null) : undefined}
            className="rounded-none ring-0"
          />
        ) : (
          <div className="h-full w-full bg-[#0a0f1f]" />
        )}
        {!expanded && (
          <span
            className={cn(
              'pointer-events-none absolute top-1.5 flex items-center gap-1 rounded-full bg-black/60 px-1.5 py-0.5 text-[10px] font-semibold text-white',
              handle === 'top-left' ? 'right-1.5' : 'left-1.5',
            )}
          >
            <span className="h-1.5 w-1.5 animate-[call-live_1.6s_ease-in-out_infinite] rounded-full bg-emerald-400" />
            {all.length}
          </span>
        )}
        {busy && <BusyOverlay status={status} />}
        {!canPlayAudio && !busy && (
          <button
            type="button"
            data-testid="call-enable-audio"
            onClick={() => void startAudio()}
            className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/70 text-xs font-semibold text-white"
          >
            <SpeakerOffIcon className="text-xl" />
            Tap to hear the call
          </button>
        )}
        {peopleOpen && expanded && (
          <div className="absolute inset-0 z-10 overflow-y-auto bg-[#0b1124]/97 p-2" style={{ height: videoHeight + (hasThumbs ? CHROME.thumbnails : 0) }}>
            <ParticipantAudioList participants={all} />
          </div>
        )}
      </div>

      {hasThumbs && (
        <div className="flex shrink-0 gap-1 px-1 py-1" style={{ height: CHROME.thumbnails }} data-testid="call-thumbnails">
          {others.map((p) => (
            <VideoTile key={p.identity} participant={p} pinned={pinnedId === p.identity} onSelect={() => pin(p.identity)} className="min-w-0 flex-1" />
          ))}
        </div>
      )}

      <CallControls
        compact={!expanded}
        peopleOpen={peopleOpen}
        onPeople={() => setPeopleOpen((v) => !v)}
        onExpand={() => setMode('expanded')}
        participantCount={all.length}
      />

      <div
        data-testid="call-resize"
        role="separator"
        aria-label="Resize call window"
        onPointerDown={onResizeDown}
        className={cn(
          'absolute z-20 flex h-5 w-5 touch-none items-center justify-center text-white/50 hover:text-white',
          handle === 'bottom-right' && 'right-0 bottom-0 cursor-nwse-resize',
          handle === 'bottom-left' && 'bottom-0 left-0 -scale-x-100 cursor-nesw-resize',
          handle === 'top-right' && 'top-0 right-0 -scale-y-100 cursor-nesw-resize',
          handle === 'top-left' && 'top-0 left-0 -scale-100 cursor-nwse-resize',
        )}
      >
        <GripIcon className="text-xs" />
      </div>
    </section>
  );
}

function CallStatusChip({ count }: { count: number }) {
  const status = useCallStore((s) => s.status);
  const live = status === 'connected';
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-xs font-semibold tracking-wide">
      <HeadsetIcon className="shrink-0 text-indigo-300" />
      <span className="truncate">Room call</span>
      <span
        className={cn(
          'flex items-center gap-1 rounded-full px-1.5 py-px text-[10px] font-bold uppercase',
          live ? 'bg-emerald-500/15 text-emerald-300' : 'bg-amber-500/15 text-amber-300',
        )}
      >
        <span className={cn('h-1.5 w-1.5 rounded-full', live ? 'animate-[call-live_1.6s_ease-in-out_infinite] bg-emerald-400' : 'bg-amber-400')} />
        {live ? count : status === 'connecting' ? '…' : 'Reconnecting'}
      </span>
    </span>
  );
}

function BusyOverlay({ status }: { status: string }) {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/60 text-xs font-semibold text-white" role="status">
      <Spinner />
      {status === 'connecting' ? 'Joining call…' : 'Reconnecting…'}
    </div>
  );
}

function HeaderButton({ label, testId, onClick, children }: { label: string; testId: string; onClick(): void; children: ReactNode }) {
  return (
    <button
      type="button"
      data-testid={testId}
      aria-label={label}
      title={label}
      onClick={onClick}
      className="flex h-7 w-7 touch-manipulation items-center justify-center rounded-md text-sm text-white/70 hover:bg-white/10 hover:text-white"
    >
      {children}
    </button>
  );
}

interface ControlButtonProps {
  label: string;
  testId: string;
  onClick(): void;
  tone: 'neutral' | 'off' | 'on' | 'danger' | 'selected';
  pressed?: boolean;
  busy?: boolean;
  small?: boolean;
  children: ReactNode;
}

function ControlButton({ label, testId, onClick, tone, pressed, busy, small, children }: ControlButtonProps) {
  return (
    <button
      type="button"
      data-testid={testId}
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      onClick={onClick}
      disabled={busy}
      className={cn(
        'flex min-w-0 flex-1 touch-manipulation items-center justify-center rounded-xl transition-colors disabled:opacity-60',
        small ? 'h-8 text-sm' : 'h-9 max-w-12 text-base',
        tone === 'neutral' && 'bg-white/8 text-white hover:bg-white/15',
        tone === 'off' && 'bg-rose-500/20 text-rose-300 hover:bg-rose-500/30',
        tone === 'on' && 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30',
        tone === 'selected' && 'bg-indigo-500/30 text-indigo-200 hover:bg-indigo-500/40',
        tone === 'danger' && 'bg-rose-600 text-white hover:bg-rose-500',
      )}
    >
      {busy ? <Spinner className="h-4 w-4" /> : children}
    </button>
  );
}

interface CallControlsProps {
  compact: boolean;
  peopleOpen: boolean;
  onPeople(): void;
  onExpand(): void;
  participantCount: number;
  fullscreen?: boolean;
}

export function CallControls({ compact, peopleOpen, onPeople, onExpand, participantCount, fullscreen }: CallControlsProps) {
  const mic = useCallStore((s) => s.mic);
  const camera = useCallStore((s) => s.camera);
  const screen = useCallStore((s) => s.screen);
  const pending = useCallStore((s) => s.pending);
  const connected = useCallStore((s) => s.status === 'connected');
  const { toggle, leave, setMode } = useCallStore.getState();
  const lastSizedMode = useCallStore((s) => s.layout.lastSizedMode);

  return (
    <div
      className={cn('flex shrink-0 items-center justify-center gap-1.5 px-2', fullscreen && 'gap-3')}
      style={{ height: fullscreen ? 64 : compact ? CHROME.compactControls : CHROME.controls }}
      data-no-drag
    >
      <ControlButton
        label={mic ? 'Mute microphone' : 'Unmute microphone'}
        testId="call-mic"
        tone={mic ? 'neutral' : 'off'}
        pressed={!mic}
        busy={pending.microphone || !connected}
        small={compact}
        onClick={() => void toggle('microphone')}
      >
        {mic ? <MicIcon /> : <MicOffIcon />}
      </ControlButton>
      <ControlButton
        label={camera ? 'Turn camera off' : 'Turn camera on'}
        testId="call-camera"
        tone={camera ? 'on' : 'neutral'}
        pressed={camera}
        busy={pending.camera || !connected}
        small={compact}
        onClick={() => void toggle('camera')}
      >
        {camera ? <CameraIcon /> : <CameraOffIcon />}
      </ControlButton>
      {!compact && supportsScreenShare() && (
        <ControlButton
          label={screen ? 'Stop sharing screen' : 'Share screen'}
          testId="call-screen"
          tone={screen ? 'on' : 'neutral'}
          pressed={screen}
          busy={pending.screen || !connected}
          onClick={() => void toggle('screen')}
        >
          <ScreenIcon />
        </ControlButton>
      )}
      {!compact && (
        <ControlButton label="Players and volume" testId="call-people" tone={peopleOpen ? 'selected' : 'neutral'} pressed={peopleOpen} onClick={onPeople}>
          <span className="relative">
            <PeopleIcon />
            <span className="absolute -top-1.5 -right-2 rounded-full bg-indigo-500 px-1 text-[9px] leading-3 font-bold">{participantCount}</span>
          </span>
        </ControlButton>
      )}
      {compact && (
        <ControlButton label="Expand call" testId="call-expand" tone="neutral" small onClick={onExpand}>
          <ExpandIcon />
        </ControlButton>
      )}
      {fullscreen && (
        <ControlButton label="Exit full screen" testId="call-exit-fullscreen" tone="neutral" onClick={() => setMode(lastSizedMode)}>
          <ExitFullscreenIcon />
        </ControlButton>
      )}
      <ControlButton label="Leave call" testId="call-leave" tone="danger" small={compact} onClick={() => void leave()}>
        <LeaveCallIcon />
      </ControlButton>
    </div>
  );
}

function MinimizedBubble({ bounds, participants }: { bounds: Bounds; participants: CallParticipant[] }) {
  const status = useCallStore((s) => s.status);
  const mic = useCallStore((s) => s.mic);
  const lastSizedMode = useCallStore((s) => s.layout.lastSizedMode);
  const setMode = useCallStore((s) => s.setMode);
  const size = { width: MINIMIZED_SIZE, height: MINIMIZED_SIZE };
  const { position, dragging, onPointerDown } = useDockedPosition(size, bounds);
  const speaking = participants.some((p) => !p.isLocal && p.isSpeaking);

  return (
    <button
      type="button"
      data-testid="call-bubble"
      aria-label={`Restore call (${participants.length} in call)`}
      title="Restore call"
      onPointerDown={onPointerDown}
      onClick={() => setMode(lastSizedMode)}
      className={cn(
        'fixed z-40 flex touch-none items-center justify-center rounded-full border border-indigo-400/40 bg-gradient-to-br from-indigo-600 to-fuchsia-700 text-2xl text-white shadow-[0_10px_30px_-6px_rgba(0,0,0,0.7)]',
        !dragging && 'transition-[left,top,box-shadow] duration-200',
        speaking && 'shadow-[0_0_0_3px_rgba(52,211,153,0.9),0_0_26px_rgba(52,211,153,0.5)]',
      )}
      style={{ left: position.x, top: position.y, width: size.width, height: size.height }}
    >
      {status === 'connected' ? <HeadsetIcon /> : <Spinner />}
      <span className="absolute -top-1 -right-1 rounded-full border-2 border-[#0b1124] bg-emerald-500 px-1.5 text-[10px] leading-4 font-bold">
        {participants.length}
      </span>
      {!mic && (
        <span className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full border-2 border-[#0b1124] bg-rose-500 text-[10px]">
          <MicOffIcon />
        </span>
      )}
    </button>
  );
}

function FullscreenCall({ participants }: { participants: CallParticipant[] }) {
  const pinnedId = useCallStore((s) => s.pinnedId);
  const lastSizedMode = useCallStore((s) => s.layout.lastSizedMode);
  const { setMode, pin } = useCallStore.getState();
  const [peopleOpen, setPeopleOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMode(lastSizedMode);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lastSizedMode, setMode]);

  const n = participants.length;
  const grid = n <= 1 ? 'grid-cols-1' : n <= 4 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-2 sm:grid-cols-3';
  return (
    <section
      data-testid="call-panel"
      data-mode="fullscreen"
      aria-label="Room voice and video call, full screen"
      className="fixed inset-0 z-50 flex flex-col bg-[#060914]/97 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] backdrop-blur"
    >
      <div className="flex items-center px-4 py-2">
        <CallStatusChip count={n} />
      </div>
      <div className="flex min-h-0 flex-1 gap-3 px-3">
        <div className={cn('grid min-h-0 flex-1 auto-rows-fr gap-2', grid)}>
          {participants.map((p) => (
            <VideoTile key={p.identity} participant={p} main pinned={pinnedId === p.identity} onSelect={() => pin(p.identity)} />
          ))}
        </div>
        {peopleOpen && (
          <aside className="absolute inset-x-3 bottom-20 max-h-[60%] overflow-y-auto rounded-xl border border-line bg-[#0b1124] p-3 sm:static sm:max-h-none sm:w-72">
            <ParticipantAudioList participants={participants} />
          </aside>
        )}
      </div>
      <CallControls
        compact={false}
        fullscreen
        peopleOpen={peopleOpen}
        onPeople={() => setPeopleOpen((v) => !v)}
        onExpand={() => setMode('expanded')}
        participantCount={n}
      />
    </section>
  );
}
