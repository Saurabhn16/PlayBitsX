import { useEffect, useRef } from 'react';
import { cn } from '../../../shared/utilities/format';
import type { CallParticipant } from '../call-participants';
import { getCallSession, useCallStore } from '../call.store';
import { MicOffIcon, PinIcon, ScreenIcon } from './call-icons';

/** Animated bars shown while someone talks. */
export function SpeakingBars({ active, className }: { active: boolean; className?: string }) {
  return (
    <span className={cn('inline-flex h-3 shrink-0 items-end gap-[2px]', className)} aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className={cn('w-[3px] origin-bottom rounded-full bg-emerald-300', active ? 'animate-[call-bars_0.9s_ease-in-out_infinite]' : 'h-1 opacity-40')}
          style={active ? { animationDelay: `${i * 0.15}s`, height: '100%' } : undefined}
        />
      ))}
    </span>
  );
}

export function ParticipantAvatar({ participant, size }: { participant: CallParticipant; size: number }) {
  return (
    <span
      className={cn(
        'inline-flex items-center justify-center rounded-full font-bold text-white shadow-lg transition-shadow',
        participant.isSpeaking && 'shadow-[0_0_0_3px_rgba(52,211,153,0.85),0_0_24px_rgba(52,211,153,0.45)]',
      )}
      style={{ width: size, height: size, background: participant.avatarColor, fontSize: size * 0.42 }}
    >
      {participant.name.slice(0, 1).toUpperCase()}
    </span>
  );
}

type AttachableTrack = NonNullable<ReturnType<NonNullable<ReturnType<typeof getCallSession>>['videoTrack']>>;

/** Owns its <video> element, so a remounted element always gets the track attached again. */
function TrackVideo({ track, className }: { track: AttachableTrack; className: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    track.attach(el);
    return () => {
      track.detach(el);
    };
  }, [track]);
  return <video ref={ref} autoPlay playsInline muted className={className} />;
}

interface VideoTileProps {
  participant: CallParticipant;
  /** Main tile: prefers a screen share and shows the full name bar. */
  main?: boolean;
  pinned?: boolean;
  onSelect?(): void;
  className?: string;
}

export function VideoTile({ participant, main = false, pinned = false, onSelect, className }: VideoTileProps) {
  // Re-render on media changes so the current track is picked up after republish/reconnect.
  useCallStore((s) => s.version);
  const showScreen = main && participant.screenSharing;
  const source = showScreen ? 'screen' : 'camera';
  const track = participant.cameraEnabled || showScreen ? getCallSession()?.videoTrack(participant.identity, source) : undefined;

  const avatarSize = main ? 56 : 28;
  const Wrapper = onSelect ? 'button' : 'div';
  return (
    <Wrapper
      type={onSelect ? 'button' : undefined}
      onClick={onSelect}
      data-participant={participant.identity}
      data-speaking={participant.isSpeaking || undefined}
      aria-label={onSelect ? `Show ${participant.name} large` : undefined}
      className={cn(
        'group relative isolate block h-full w-full overflow-hidden rounded-lg bg-[#0a0f1f] text-left',
        'ring-1 ring-white/10 transition-[box-shadow] duration-150',
        participant.isSpeaking && 'ring-2 ring-emerald-400 shadow-[0_0_18px_rgba(52,211,153,0.35)]',
        onSelect && 'cursor-pointer hover:ring-white/30',
        participant.away && 'opacity-50',
        className,
      )}
    >
      {track ? (
        <TrackVideo
          track={track}
          className={cn(
            'h-full w-full',
            showScreen ? 'object-contain' : 'object-cover',
            participant.isLocal && !showScreen && '-scale-x-100',
          )}
        />
      ) : (
        <span
          className="flex h-full w-full items-center justify-center"
          style={{ background: `radial-gradient(circle at 50% 40%, ${participant.avatarColor}55, transparent 70%)` }}
        >
          <ParticipantAvatar participant={participant} size={avatarSize} />
        </span>
      )}

      <span
        className={cn(
          'absolute inset-x-0 bottom-0 flex items-center gap-1 bg-gradient-to-t from-black/80 to-transparent text-white',
          main ? 'px-2 pt-4 pb-1.5 text-xs' : 'px-1 pt-3 pb-0.5 text-[10px]',
        )}
      >
        {participant.away ? null : !participant.micEnabled ? (
          <MicOffIcon className="shrink-0 text-rose-400" aria-label="Microphone off" />
        ) : (
          <SpeakingBars active={participant.isSpeaking} className={main ? '' : 'h-2'} />
        )}
        <span className="truncate font-semibold">
          {participant.name}
          {participant.isLocal && <span className="font-normal text-white/60"> (you)</span>}
          {participant.away && main && <span className="font-normal text-white/60"> · reconnecting…</span>}
        </span>
        {participant.screenSharing && <ScreenIcon className="ml-auto shrink-0 text-sky-300" aria-label="Sharing screen" />}
        {pinned && <PinIcon className={cn('shrink-0 text-amber-300', !participant.screenSharing && 'ml-auto')} aria-label="Pinned" />}
      </span>
    </Wrapper>
  );
}
