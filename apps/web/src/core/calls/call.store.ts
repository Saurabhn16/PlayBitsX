import { PlatformEvents, type CallDto, type CallRef, type CallStateDto } from '@bitlobby/contracts';
import { create } from 'zustand';
import { ApiError, errorMessage } from '../../infrastructure/api/http-client';
import { emitCommand } from '../../infrastructure/socket/socket-client';
import { registerReset } from '../../infrastructure/state/resettable';
import { toast } from '../../shared/components/toast';
import { api } from '../api';
import { DEFAULT_AUDIO_PREF, withMuteToggled, withVolume, type ParticipantAudioPref } from './call-audio';
import { type PanelLayoutState, defaultPanelLayout, type PanelMode, type Placement, type SizedMode } from './call-panel.geometry';
import type { CallParticipant } from './call-participants';
import type { CallSession, MediaKind } from './call-session';
import { setSoundDucking } from '../../shared/audio/sounds';
import { supportsCalls } from './call-support';

export interface JoinOptions {
  mic?: boolean;
  camera?: boolean;
}

export type CallStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting';

interface CallState {
  /** Whether the server has calls configured (null until known). */
  enabled: boolean | null;
  /** Game room the user is currently looking at (lobby or game). */
  contextRoomId: string | null;
  /** Who is in the call of the context room (from the platform socket). */
  presence: CallStateDto | null;

  /** The call we are in (or connecting/reconnecting to); null until the server has named a room's call. */
  callId: string | null;
  /** The game room that call was opened from, if any. */
  roomId: string | null;
  /** Host, settings, people and invitations of our call, from the server. */
  call: CallDto | null;
  /** Our identity in the call. */
  myId: string | null;
  status: CallStatus;
  participants: CallParticipant[];
  /** Bumped on every media change so video tiles re-attach tracks. */
  version: number;
  lastSpeakerId: string | null;
  pinnedId: string | null;
  mic: boolean;
  camera: boolean;
  screen: boolean;
  /** A local media toggle is in flight. */
  pending: Partial<Record<MediaKind, boolean>>;
  canPlayAudio: boolean;
  audioPrefs: Record<string, ParticipantAudioPref>;
  allMuted: boolean;
  outputDevices: MediaDeviceInfo[];
  outputDeviceId: string | undefined;
  layout: PanelLayoutState;

  loadConfig(): Promise<void>;
  setContext(roomId: string | null): void;
  /** A call changed: ours, or the one of the room on screen. */
  applyState(state: CallStateDto): void;
  /** Details of our call from a REST answer. */
  applyCall(call: CallDto): void;
  join(ref: CallRef, options?: JoinOptions): Promise<void>;
  /** `replaced`: another tab or device of ours took the call over. */
  leave(message?: string, replaced?: boolean): Promise<void>;
  /** Re-join after a page refresh, if this tab was in a call. */
  resume(): Promise<void>;
  /** Re-announce call presence after the platform socket reconnects. */
  announce(): void;
  toggle(kind: MediaKind): Promise<void>;
  startAudio(): Promise<void>;
  setVolume(identity: string, volume: number): void;
  toggleParticipantMute(identity: string): void;
  toggleAllMuted(): void;
  pin(identity: string | null): void;
  setOutputDevice(deviceId: string): Promise<void>;
  setMode(mode: PanelMode): void;
  setPlacement(placement: Placement): void;
  setWidth(mode: SizedMode, width: number): void;
  resetLayout(): void;
}

const ACTIVE_CALL_KEY = 'bitlobby:call';
const AUDIO_PREFS_KEY = 'bitlobby:call-audio';
const LAYOUT_KEY = 'bitlobby:call-panel';
const REJOIN_DELAYS_MS = [1_000, 2_000, 4_000, 8_000, 15_000];
/** Server-side refusals: retrying cannot help. */
const FINAL_ERRORS = new Set([
  'NOT_ROOM_MEMBER',
  'ROOM_CLOSED',
  'NOT_FOUND',
  'CALLS_DISABLED',
  'UNAUTHORIZED',
  'CALL_ENDED',
  'CALL_FULL',
  'CALL_LOCKED',
  'CALL_NOT_ALLOWED',
]);

function readSession<T>(key: string, fallback: T): T {
  try {
    const raw = sessionStorage.getItem(key);
    return raw ? ({ ...fallback, ...JSON.parse(raw) } as T) : fallback;
  } catch {
    return fallback;
  }
}
function writeSession(key: string, value: unknown): void {
  try {
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage may be unavailable (private mode quotas); state still works in memory.
  }
}

function initialLayout(): PanelLayoutState {
  const layout = readSession<PanelLayoutState>(LAYOUT_KEY, defaultPanelLayout(typeof window === 'undefined' ? 1280 : window.innerWidth));
  // Saved by an earlier version whose panel had a full-screen mode (now the call page).
  return ['expanded', 'compact', 'minimized'].includes(layout.mode) ? layout : { ...layout, mode: layout.lastSizedMode };
}

/** The call this tab is in, to rejoin after a refresh, and whether we were muted. */
interface SavedCall {
  callId: string | null;
  mic: boolean;
}
const savedCall = () => readSession<SavedCall>(ACTIVE_CALL_KEY, { callId: null, mic: false });

let session: CallSession | null = null;
/** Increments on every join/leave so stale async work can tell it was superseded. */
let generation = 0;
let rejoinTimer: ReturnType<typeof setTimeout> | undefined;
let refreshQueued = false;

/** The live LiveKit wrapper, for components that attach video tracks. */
export const getCallSession = () => session;

// Development builds expose the session for diagnostics and browser tests.
if (import.meta.env.DEV && typeof window !== 'undefined') {
  (window as unknown as { __bitlobbyCall?: typeof getCallSession }).__bitlobbyCall = getCallSession;
}

const idle = {
  callId: null,
  roomId: null,
  call: null,
  myId: null,
  status: 'idle' as CallStatus,
  participants: [] as CallParticipant[],
  lastSpeakerId: null,
  pinnedId: null,
  mic: false,
  camera: false,
  screen: false,
  pending: {},
  canPlayAudio: true,
  outputDevices: [] as MediaDeviceInfo[],
  outputDeviceId: undefined,
};

export const useCallStore = create<CallState>((set, get) => {
  const refresh = () => {
    if (refreshQueued) return;
    refreshQueued = true;
    // Speaking/mute events can arrive in bursts: render at most once per frame.
    requestAnimationFrame(() => {
      refreshQueued = false;
      if (!session) return;
      set((s) => ({
        participants: session!.participants(),
        lastSpeakerId: session!.lastSpeakerId,
        mic: session!.micEnabled,
        camera: session!.cameraEnabled,
        screen: session!.screenSharing,
        version: s.version + 1,
      }));
    });
  };

  const refreshDevices = async () => {
    if (!session) return;
    const outputDevices = await session.outputDevices();
    set({ outputDevices, outputDeviceId: session?.activeOutputDevice() });
  };

  const teardown = async () => {
    clearTimeout(rejoinTimer);
    const current = session;
    session = null;
    await current?.leave();
  };

  const scheduleRejoin = (callId: string, mic: boolean, attempt: number) => {
    const gen = generation;
    if (attempt >= REJOIN_DELAYS_MS.length) {
      void get().leave('Lost connection to the call. Rejoin when your connection is back.');
      return;
    }
    set({ status: 'reconnecting' });
    const run = async () => {
      if (gen !== generation) return;
      if (!navigator.onLine) {
        window.addEventListener('online', () => void run(), { once: true });
        return;
      }
      const ok = await connect({ callId }, { mic }, gen, true);
      if (!ok && gen === generation) scheduleRejoin(callId, mic, attempt + 1);
    };
    rejoinTimer = setTimeout(() => void run(), REJOIN_DELAYS_MS[attempt]);
  };

  /** Fetches a fresh token and connects. Returns false on a retryable failure. */
  const connect = async (ref: CallRef, { mic = true, camera = false }: JoinOptions, gen: number, retrying: boolean): Promise<boolean> => {
    let created: CallSession | null = null;
    try {
      // The LiveKit SDK is loaded on first join, keeping it out of the main bundle.
      const [token, { CallSession }] = await Promise.all([api.calls.token(ref), import('./call-session')]);
      const { callId } = token;
      if (gen !== generation) {
        // Left while the token was on its way: give the place back.
        if (get().callId !== callId) emitCommand(PlatformEvents.call.leave, { callId }).catch(() => undefined);
        return true;
      }
      set({ callId, roomId: token.roomId, myId: token.identity });
      created = new CallSession({
        onChange: refresh,
        onConnectionChange: (state) => {
          if (session === created) set({ status: state });
        },
        onAudioPlaybackChange: (canPlayAudio) => {
          if (session === created) set({ canPlayAudio });
        },
        onDevicesChange: () => void refreshDevices(),
        onDisconnected: (outcome) => {
          if (session !== created) return;
          session = null;
          if (outcome.kind === 'page-leave') {
            // Keep the rejoin flag so the call resumes after a refresh.
            generation++;
            set({ ...idle });
          } else if (outcome.kind === 'final') {
            void get().leave(outcome.message ?? undefined, outcome.replaced);
          } else {
            set({ participants: [] });
            // Someone who had muted themselves must come back muted.
            scheduleRejoin(callId, savedCall().mic, 0);
          }
        },
      });
      await created.connect(token.url, token.token);
      if (gen !== generation) {
        await created.leave();
        return true;
      }
      session = created;
      session.applyAudio(get().audioPrefs, get().allMuted);
      set({ status: 'connected' });
      writeSession(ACTIVE_CALL_KEY, { callId, mic });
      get().announce();
      refresh();
      void refreshDevices();
      if (mic) await get().toggle('microphone');
      if (camera && session === created) await get().toggle('camera');
      return true;
    } catch (err) {
      await created?.leave();
      if (gen !== generation) return true;
      const code = err instanceof ApiError ? err.code : undefined;
      if (code && FINAL_ERRORS.has(code)) {
        await get().leave(errorMessage(err));
        return true;
      }
      if (!retrying) {
        await get().leave(
          err instanceof ApiError ? errorMessage(err) : "Couldn't connect to the call server. Check your connection and try again.",
        );
        return true;
      }
      return false;
    }
  };

  return {
    enabled: null,
    contextRoomId: null,
    presence: null,
    version: 0,
    audioPrefs: readSession<Record<string, ParticipantAudioPref>>(AUDIO_PREFS_KEY, {}),
    allMuted: false,
    layout: initialLayout(),
    ...idle,

    async loadConfig() {
      if (get().enabled !== null) return;
      try {
        set({ enabled: (await api.calls.config()).enabled && supportsCalls() });
      } catch {
        // Unknown for now; the next room visit asks again.
      }
    },

    setContext(contextRoomId) {
      set((s) => ({ contextRoomId, presence: s.presence?.roomId === contextRoomId ? s.presence : null }));
    },

    applyState(state) {
      if (state.roomId && state.roomId === get().contextRoomId) set({ presence: state });
      if (state.call) get().applyCall(state.call);
    },

    applyCall(call) {
      const { callId, call: before, myId } = get();
      if (call.id !== callId) return;
      set({ call });
      if (!before || before.hostId === call.hostId) return;
      if (call.hostId === myId) toast.info("You're now the host of the call");
      else toast.info(`${call.people.find((p) => p.user.id === call.hostId)?.user.displayName ?? 'Someone else'} is now the host of the call`);
    },

    async join(ref, options = {}) {
      const current = get();
      const same = 'callId' in ref ? current.callId === ref.callId : current.roomId === ref.roomId;
      if (same && current.status !== 'idle') return; // already in (or joining) this call
      if (current.status !== 'idle') await get().leave();
      const gen = ++generation;
      set({ ...idle, ...ref, status: 'connecting' });
      if (!supportsCalls()) {
        await get().leave('This browser does not support voice and video calls.');
        return;
      }
      await connect(ref, options, gen, false);
    },

    async leave(message, replaced = false) {
      const { callId } = get();
      generation++;
      writeSession(ACTIVE_CALL_KEY, null);
      await teardown();
      set({ ...idle });
      if (callId) emitCommand(PlatformEvents.call.leave, { callId, replaced }).catch(() => undefined);
      if (message) toast.error(message);
    },

    async resume() {
      const saved = savedCall();
      if (!saved.callId || get().status !== 'idle') return;
      await get().join({ callId: saved.callId }, { mic: saved.mic });
    },

    announce() {
      const { callId, status } = get();
      if (!callId || status !== 'connected') return;
      emitCommand<CallStateDto>(PlatformEvents.call.join, { callId }).then(get().applyState, (err: unknown) => {
        // The call ended, or we lost our place, while this tab was offline.
        if (err instanceof ApiError && FINAL_ERRORS.has(err.code) && get().callId === callId) void get().leave(err.message);
      });
    },

    async toggle(kind) {
      const current = session;
      if (!current || get().pending[kind]) return;
      set((s) => ({ pending: { ...s.pending, [kind]: true } }));
      try {
        const message = await current.toggle(kind);
        if (message) toast.error(message);
      } finally {
        set((s) => ({ pending: { ...s.pending, [kind]: false } }));
        const { callId } = get();
        if (session === current && callId) writeSession(ACTIVE_CALL_KEY, { callId, mic: current.micEnabled });
        refresh();
      }
    },

    async startAudio() {
      await session?.startAudio().catch(() => undefined);
    },

    setVolume(identity, volume) {
      const audioPrefs = withVolume(get().audioPrefs, identity, volume);
      set({ audioPrefs });
      writeSession(AUDIO_PREFS_KEY, audioPrefs);
      session?.applyAudio(audioPrefs, get().allMuted);
    },

    toggleParticipantMute(identity) {
      const audioPrefs = withMuteToggled(get().audioPrefs, identity);
      set({ audioPrefs });
      writeSession(AUDIO_PREFS_KEY, audioPrefs);
      session?.applyAudio(audioPrefs, get().allMuted);
    },

    toggleAllMuted() {
      const allMuted = !get().allMuted;
      set({ allMuted });
      session?.applyAudio(get().audioPrefs, allMuted);
    },

    pin(identity) {
      set((s) => ({ pinnedId: s.pinnedId === identity ? null : identity }));
    },

    async setOutputDevice(deviceId) {
      if (!session) return;
      const ok = await session.setOutputDevice(deviceId).catch(() => false);
      if (!ok) toast.error("Couldn't switch the audio output device.");
      set({ outputDeviceId: session?.activeOutputDevice() });
    },

    setMode(mode) {
      const layout = get().layout;
      const next: PanelLayoutState =
        mode === 'expanded' || mode === 'compact' ? { ...layout, mode, lastSizedMode: mode } : { ...layout, mode };
      set({ layout: next });
      writeSession(LAYOUT_KEY, next);
    },

    setPlacement(placement) {
      const layout = { ...get().layout, placement };
      set({ layout });
      writeSession(LAYOUT_KEY, layout);
    },

    setWidth(mode, width) {
      const layout = { ...get().layout, widths: { ...get().layout.widths, [mode]: Math.round(width) } };
      set({ layout });
      writeSession(LAYOUT_KEY, layout);
    },

    resetLayout() {
      const layout = defaultPanelLayout(window.innerWidth);
      set({ layout });
      writeSession(LAYOUT_KEY, null);
    },
  };
});

export const audioPrefFor = (prefs: Record<string, ParticipantAudioPref>, identity: string) => prefs[identity] ?? DEFAULT_AUDIO_PREF;

// Back/forward cache: the page was frozen with the call closed; resume it when shown again.
if (typeof window !== 'undefined') {
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) void useCallStore.getState().resume();
  });
}

registerReset(() => {
  void useCallStore.getState().leave();
  writeSession(AUDIO_PREFS_KEY, null);
  writeSession(LAYOUT_KEY, null);
  useCallStore.setState({ enabled: null, contextRoomId: null, presence: null, audioPrefs: {}, allMuted: false });
});

// Game sounds play quieter while the player is on a call.
setSoundDucking(() => useCallStore.getState().status === 'connected');
