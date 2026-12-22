import type { ReactNode } from 'react';
import { MAX_VOLUME, volumePercent } from '../call-audio';
import type { CallParticipant } from '../call-participants';
import { audioPrefFor, useCallStore } from '../call.store';
import { supportsOutputSelection } from '../call-support';
import { cn } from '../../../shared/utilities/format';
import { MicOffIcon, SpeakerIcon, SpeakerOffIcon } from './call-icons';
import { ParticipantAvatar, SpeakingBars } from './VideoTile';

interface ParticipantAudioListProps {
  participants: CallParticipant[];
  badge?(participant: CallParticipant): ReactNode;
  /** Extra control per person, e.g. the host's remove button. */
  action?(participant: CallParticipant): ReactNode;
}

/** Listener-side volume (0–200%) and mute per player, plus mute-all and output device. */
export function ParticipantAudioList({ participants, badge, action }: ParticipantAudioListProps) {
  const audioPrefs = useCallStore((s) => s.audioPrefs);
  const allMuted = useCallStore((s) => s.allMuted);
  const outputDevices = useCallStore((s) => s.outputDevices);
  const outputDeviceId = useCallStore((s) => s.outputDeviceId);
  const { setVolume, toggleParticipantMute, toggleAllMuted, setOutputDevice } = useCallStore.getState();
  const remotes = participants.filter((p) => !p.isLocal);

  return (
    <div className="flex flex-col gap-2 text-xs text-ink" data-testid="call-audio-list">
      <button
        type="button"
        onClick={toggleAllMuted}
        aria-pressed={allMuted}
        className={cn(
          'flex items-center justify-center gap-2 rounded-lg border px-3 py-2 font-semibold transition-colors',
          allMuted ? 'border-rose-400/50 bg-rose-500/15 text-rose-200' : 'border-line bg-white/5 hover:bg-white/10',
        )}
      >
        {allMuted ? <SpeakerOffIcon /> : <SpeakerIcon />}
        {allMuted ? 'Unmute everyone' : 'Mute everyone for me'}
      </button>

      {remotes.length === 0 && <p className="px-1 py-2 text-center text-muted">Nobody else is in the call yet.</p>}

      {remotes.map((p) => {
        const pref = audioPrefFor(audioPrefs, p.identity);
        const silenced = allMuted || pref.muted;
        return (
          <div key={p.identity} className="rounded-lg bg-white/5 px-2 py-1.5" data-testid="call-audio-row" data-participant={p.identity}>
            <div className="flex items-center gap-2">
              <ParticipantAvatar participant={p} size={22} />
              <span className="min-w-0 flex-1 truncate font-semibold">{p.name}</span>
              {badge?.(p)}
              {p.away ? <span className="text-muted">Reconnecting…</span> : p.micEnabled ? <SpeakingBars active={p.isSpeaking} /> : <MicOffIcon className="text-rose-400" aria-label="Microphone off" />}
              <button
                type="button"
                onClick={() => toggleParticipantMute(p.identity)}
                aria-pressed={pref.muted}
                aria-label={pref.muted ? `Unmute ${p.name} for me` : `Mute ${p.name} for me`}
                title={pref.muted ? 'Unmute for me' : 'Mute for me'}
                className={cn(
                  'flex h-8 w-8 items-center justify-center rounded-md text-base',
                  pref.muted ? 'bg-rose-500/20 text-rose-300' : 'text-muted hover:bg-white/10 hover:text-ink',
                )}
              >
                {pref.muted ? <SpeakerOffIcon /> : <SpeakerIcon />}
              </button>
              {action?.(p)}
            </div>
            <label className="mt-1 flex items-center gap-2">
              <span className="sr-only">Volume for {p.name}</span>
              <input
                type="range"
                min={0}
                max={MAX_VOLUME * 100}
                step={5}
                value={Math.round(pref.volume * 100)}
                onChange={(e) => setVolume(p.identity, Number(e.target.value) / 100)}
                className={cn('h-6 min-w-0 flex-1 accent-emerald-400', silenced && 'opacity-50')}
                aria-valuetext={volumePercent(pref.volume)}
              />
              <span className={cn('w-10 text-right tabular-nums', pref.volume > 1 && 'text-amber-300')}>{volumePercent(pref.volume)}</span>
            </label>
          </div>
        );
      })}

      {supportsOutputSelection() && outputDevices.length > 1 && (
        <label className="flex flex-col gap-1 px-1 pt-1">
          <span className="text-muted">Audio output</span>
          <select
            value={outputDeviceId ?? 'default'}
            onChange={(e) => void setOutputDevice(e.target.value)}
            className="rounded-md border border-line bg-surface px-2 py-1.5 text-ink"
          >
            {outputDevices.map((d) => (
              <option key={d.deviceId} value={d.deviceId}>
                {d.label || 'Speaker'}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}
