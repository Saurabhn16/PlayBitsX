import {
  ConnectionState,
  DisconnectReason,
  MediaDeviceFailure,
  Room,
  RoomEvent,
  Track,
  VideoPresets,
  type Participant,
  type RemoteParticipant,
  type RemoteTrack,
  type VideoTrack,
} from 'livekit-client';
import { effectiveVolume, type ParticipantAudioPref } from './call-audio';
import { parseParticipantMetadata, type CallParticipant } from './call-participants';

import { supportsOutputSelection } from './call-support';

export type MediaKind = 'microphone' | 'camera' | 'screen';
export type VideoSource = 'camera' | 'screen';

/** How an unrequested disconnect should be handled. */
export type DisconnectOutcome =
  /** LiveKit closed the call because the page is unloading: resume after a refresh. */
  | { kind: 'page-leave' }
  /** The server ended it (removed, room gone, joined elsewhere): do not retry. */
  | { kind: 'final'; message: string | null; replaced: boolean }
  /** Connection lost: try to rejoin. */
  | { kind: 'retry' };

export interface CallSessionCallbacks {
  /** Participants, tracks, mute or speaking state changed. */
  onChange(): void;
  onConnectionChange(state: 'connected' | 'reconnecting'): void;
  /** Called once when the connection ends for any reason other than leave(). */
  onDisconnected(outcome: DisconnectOutcome): void;
  onAudioPlaybackChange(canPlay: boolean): void;
  onDevicesChange(): void;
}

/** User-facing text for getUserMedia/getDisplayMedia failures. */
export function describeMediaError(kind: MediaKind, error: unknown): string | null {
  const label = kind === 'screen' ? 'screen sharing' : `your ${kind}`;
  // Closing the browser's screen picker is a choice, not an error.
  if (kind === 'screen' && error instanceof DOMException && error.name === 'NotAllowedError') return null;
  switch (MediaDeviceFailure.getFailure(error)) {
    case MediaDeviceFailure.PermissionDenied:
      return `Access to ${label} is blocked. Allow it in your browser's site settings and try again.`;
    case MediaDeviceFailure.NotFound:
      return kind === 'screen' ? 'Screen sharing is not available on this device.' : `No ${kind} was found on this device.`;
    case MediaDeviceFailure.DeviceInUse:
      return `Your ${kind} is being used by another app.`;
    default:
      return `Couldn't start ${label}.`;
  }
}

/** Text for connections that ended without the user leaving, or null when nothing needs saying. */
export function describeDisconnect(reason: DisconnectReason | undefined): string | null {
  switch (reason) {
    case DisconnectReason.CLIENT_INITIATED:
      return null;
    case DisconnectReason.DUPLICATE_IDENTITY:
      return 'You joined this call from another tab or device, so it ended here.';
    case DisconnectReason.PARTICIPANT_REMOVED:
      return 'You were removed from the call.';
    case DisconnectReason.ROOM_DELETED:
    case DisconnectReason.ROOM_CLOSED:
      return 'The call has ended.';
    case DisconnectReason.SERVER_SHUTDOWN:
      return 'The call server restarted. Rejoin to continue.';
    default:
      return 'The call connection was lost. Rejoin to continue.';
  }
}

const FINAL_DISCONNECTS = new Set<DisconnectReason | undefined>([
  DisconnectReason.DUPLICATE_IDENTITY,
  DisconnectReason.PARTICIPANT_REMOVED,
  DisconnectReason.ROOM_DELETED,
  DisconnectReason.ROOM_CLOSED,
]);

export function classifyDisconnect(reason: DisconnectReason | undefined): DisconnectOutcome {
  // leave() never reports, so a client-initiated close comes from LiveKit's page-leave handler.
  if (reason === DisconnectReason.CLIENT_INITIATED) return { kind: 'page-leave' };
  if (FINAL_DISCONNECTS.has(reason)) {
    return { kind: 'final', message: describeDisconnect(reason), replaced: reason === DisconnectReason.DUPLICATE_IDENTITY };
  }
  return { kind: 'retry' };
}

/**
 * One LiveKit connection. Owns remote audio playback (one element per track,
 * routed through Web Audio so per-person gain can go up to 200%) and cleans up
 * every element and local track on disconnect. Knows nothing about games.
 */
export class CallSession {
  readonly room: Room;
  lastSpeakerId: string | null = null;
  private readonly audioElements = new Map<string, HTMLMediaElement>();
  private readonly joinedAt = new Map<string, number>();
  private readonly audioHost: HTMLElement;
  private prefs: Record<string, ParticipantAudioPref> = {};
  private allMuted = false;
  private leaving = false;
  private ended = false;

  constructor(private readonly callbacks: CallSessionCallbacks) {
    this.room = new Room({
      adaptiveStream: true,
      dynacast: true,
      webAudioMix: true,
      disconnectOnPageLeave: true,
      videoCaptureDefaults: { resolution: VideoPresets.h360.resolution },
      publishDefaults: { simulcast: true },
    });
    this.audioHost = document.createElement('div');
    this.audioHost.hidden = true;
    this.audioHost.dataset.callAudio = '';
    document.body.appendChild(this.audioHost);
    this.wire();
  }

  async connect(url: string, token: string): Promise<void> {
    await this.room.connect(url, token, { autoSubscribe: true });
    this.joinedAt.set(this.room.localParticipant.identity, 0);
    for (const p of this.room.remoteParticipants.values()) this.trackJoin(p);
    // Works when called right after a click; otherwise onAudioPlaybackChange asks for a tap.
    await this.room.startAudio().catch(() => undefined);
    this.callbacks.onAudioPlaybackChange(this.room.canPlaybackAudio);
    this.callbacks.onChange();
  }

  get connected(): boolean {
    return this.room.state === ConnectionState.Connected;
  }

  participants(): CallParticipant[] {
    const local = this.room.localParticipant;
    const list: CallParticipant[] = [this.snapshot(local, true)];
    for (const p of this.room.remoteParticipants.values()) list.push(this.snapshot(p, false));
    return list;
  }

  /** The camera/screen video track to render for a participant, if any. */
  videoTrack(identity: string, source: VideoSource): VideoTrack | undefined {
    const p = this.participant(identity);
    const pub = p?.getTrackPublication(source === 'screen' ? Track.Source.ScreenShare : Track.Source.Camera);
    return pub && !pub.isMuted ? (pub.track as VideoTrack | undefined) : undefined;
  }

  /** Flips a local source; resolves to a user-facing error message, or null. */
  async toggle(kind: MediaKind): Promise<string | null> {
    try {
      if (kind === 'microphone') await this.setMicrophone(!this.micEnabled);
      else if (kind === 'camera') await this.setCamera(!this.cameraEnabled);
      else await this.setScreenShare(!this.screenSharing);
      return null;
    } catch (err) {
      return describeMediaError(kind, err);
    }
  }

  setMicrophone(enabled: boolean): Promise<unknown> {
    return this.room.localParticipant.setMicrophoneEnabled(enabled);
  }

  setCamera(enabled: boolean): Promise<unknown> {
    return this.room.localParticipant.setCameraEnabled(enabled);
  }

  setScreenShare(enabled: boolean): Promise<unknown> {
    return this.room.localParticipant.setScreenShareEnabled(enabled, { audio: true, selfBrowserSurface: 'exclude' });
  }

  get micEnabled(): boolean {
    return this.room.localParticipant.isMicrophoneEnabled;
  }
  get cameraEnabled(): boolean {
    return this.room.localParticipant.isCameraEnabled;
  }
  get screenSharing(): boolean {
    return this.room.localParticipant.isScreenShareEnabled;
  }

  /** Applies listener-side volumes; preferences survive mute-all and republished tracks. */
  applyAudio(prefs: Record<string, ParticipantAudioPref>, allMuted: boolean): void {
    this.prefs = prefs;
    this.allMuted = allMuted;
    for (const p of this.room.remoteParticipants.values()) this.applyVolume(p);
  }

  startAudio(): Promise<void> {
    return this.room.startAudio().finally(() => this.callbacks.onAudioPlaybackChange(this.room.canPlaybackAudio));
  }

  async outputDevices(): Promise<MediaDeviceInfo[]> {
    if (!supportsOutputSelection()) return [];
    return Room.getLocalDevices('audiooutput', false).catch(() => []);
  }

  activeOutputDevice(): string | undefined {
    return this.room.getActiveDevice('audiooutput');
  }

  setOutputDevice(deviceId: string): Promise<boolean> {
    return this.room.switchActiveDevice('audiooutput', deviceId);
  }

  /** Leaves on purpose: no onDisconnected callback. Safe to call more than once. */
  async leave(): Promise<void> {
    this.leaving = true;
    await this.room.disconnect(true).catch(() => undefined);
    this.cleanup();
  }

  private participant(identity: string): Participant | undefined {
    return identity === this.room.localParticipant.identity
      ? this.room.localParticipant
      : this.room.remoteParticipants.get(identity);
  }

  private snapshot(p: Participant, isLocal: boolean): CallParticipant {
    const meta = parseParticipantMetadata(p.metadata);
    return {
      identity: p.identity,
      name: p.name || meta.username || 'Player',
      avatarColor: meta.avatarColor ?? '#6366f1',
      isLocal,
      isSpeaking: p.isSpeaking,
      micEnabled: p.isMicrophoneEnabled,
      cameraEnabled: p.isCameraEnabled && Boolean(p.getTrackPublication(Track.Source.Camera)?.track),
      screenSharing: p.isScreenShareEnabled && Boolean(p.getTrackPublication(Track.Source.ScreenShare)?.track),
      joinedAt: this.joinedAt.get(p.identity) ?? Number.MAX_SAFE_INTEGER,
    };
  }

  private trackJoin(p: RemoteParticipant): void {
    if (!this.joinedAt.has(p.identity)) this.joinedAt.set(p.identity, (p.joinedAt?.getTime() ?? Date.now()) || Date.now());
  }

  private applyVolume(p: RemoteParticipant): void {
    const volume = effectiveVolume(this.prefs[p.identity], this.allMuted);
    p.setVolume(volume, Track.Source.Microphone);
    p.setVolume(volume, Track.Source.ScreenShareAudio);
  }

  private attachAudio(track: RemoteTrack, participant: RemoteParticipant): void {
    const sid = track.sid;
    if (!sid || this.audioElements.has(sid)) return; // never play a track twice
    const element = track.attach();
    element.dataset.participant = participant.identity;
    this.audioHost.appendChild(element);
    this.audioElements.set(sid, element);
    this.applyVolume(participant);
  }

  private detachAudio(track: RemoteTrack): void {
    const sid = track.sid;
    for (const el of track.detach()) el.remove();
    if (sid) {
      this.audioElements.get(sid)?.remove();
      this.audioElements.delete(sid);
    }
  }

  private wire(): void {
    const changed = () => this.callbacks.onChange();
    this.room
      .on(RoomEvent.ParticipantConnected, (p) => {
        this.trackJoin(p);
        changed();
      })
      .on(RoomEvent.ParticipantDisconnected, (p) => {
        this.joinedAt.delete(p.identity);
        if (this.lastSpeakerId === p.identity) this.lastSpeakerId = null;
        changed();
      })
      .on(RoomEvent.TrackSubscribed, (track, _pub, participant) => {
        if (track.kind === Track.Kind.Audio) this.attachAudio(track, participant);
        changed();
      })
      .on(RoomEvent.TrackUnsubscribed, (track) => {
        if (track.kind === Track.Kind.Audio) this.detachAudio(track);
        changed();
      })
      .on(RoomEvent.TrackMuted, changed)
      .on(RoomEvent.TrackUnmuted, changed)
      .on(RoomEvent.TrackPublished, changed)
      .on(RoomEvent.TrackUnpublished, changed)
      .on(RoomEvent.LocalTrackPublished, changed)
      .on(RoomEvent.LocalTrackUnpublished, changed)
      .on(RoomEvent.ParticipantNameChanged, changed)
      .on(RoomEvent.ParticipantMetadataChanged, changed)
      .on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
        const remote = speakers.find((s) => s.identity !== this.room.localParticipant.identity);
        if (remote) this.lastSpeakerId = remote.identity;
        changed();
      })
      .on(RoomEvent.Reconnecting, () => this.callbacks.onConnectionChange('reconnecting'))
      .on(RoomEvent.SignalReconnecting, () => this.callbacks.onConnectionChange('reconnecting'))
      .on(RoomEvent.Reconnected, () => {
        this.callbacks.onConnectionChange('connected');
        changed();
      })
      .on(RoomEvent.AudioPlaybackStatusChanged, () => this.callbacks.onAudioPlaybackChange(this.room.canPlaybackAudio))
      .on(RoomEvent.MediaDevicesChanged, () => this.callbacks.onDevicesChange())
      .on(RoomEvent.Disconnected, (reason) => {
        this.cleanup();
        if (!this.leaving) this.callbacks.onDisconnected(classifyDisconnect(reason));
      });
  }

  private cleanup(): void {
    if (this.ended) return;
    this.ended = true;
    for (const el of this.audioElements.values()) el.remove();
    this.audioElements.clear();
    // Stop any local capture that is still running (camera light off, mic released).
    for (const pub of this.room.localParticipant.trackPublications.values()) pub.track?.stop();
    this.audioHost.remove();
    this.room.removeAllListeners();
  }
}
