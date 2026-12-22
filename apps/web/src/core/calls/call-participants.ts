import type { CallDto } from '@bitlobby/contracts';

/** UI snapshot of one call participant (LiveKit objects stay inside the session). */
export interface CallParticipant {
  identity: string;
  name: string;
  avatarColor: string;
  isLocal: boolean;
  isSpeaking: boolean;
  micEnabled: boolean;
  cameraEnabled: boolean;
  screenSharing: boolean;
  /** Join order, for stable tile ordering. */
  joinedAt: number;
  /** In the call according to the server, but no media connection right now. */
  away?: boolean;
}

/**
 * Everyone in the call: people with a media connection, plus those the server
 * keeps a place for (still connecting, or reconnecting), without duplicates.
 */
export function mergePeople(media: readonly CallParticipant[], call: CallDto | null, myId: string | null): CallParticipant[] {
  const present = new Set(media.map((p) => p.identity));
  const away = (call?.people ?? [])
    .filter((p) => !present.has(p.user.id))
    .map(({ user }): CallParticipant => ({
      identity: user.id,
      name: user.displayName,
      avatarColor: user.avatarColor,
      isLocal: user.id === myId,
      isSpeaking: false,
      micEnabled: false,
      cameraEnabled: false,
      screenSharing: false,
      joinedAt: Number.MAX_SAFE_INTEGER,
      away: true,
    }));
  return [...media, ...away];
}

/** One page of tiles; a page that no longer exists falls back to the last one. */
export function pageOf<T>(items: readonly T[], page: number, size: number): { items: T[]; page: number; pages: number } {
  const pages = Math.max(1, Math.ceil(items.length / size));
  const current = Math.min(Math.max(page, 0), pages - 1);
  return { items: items.slice(current * size, (current + 1) * size), page: current, pages };
}

/**
 * The participant shown large: an explicit pin, else someone sharing their
 * screen, else the last remote speaker still present, else the first remote
 * with a camera, else the first remote, else yourself.
 */
export function pickMainParticipant(
  participants: readonly CallParticipant[],
  pinnedId: string | null,
  lastSpeakerId: string | null,
): CallParticipant | undefined {
  const byId = (id: string | null) => (id ? participants.find((p) => p.identity === id) : undefined);
  const remotes = participants.filter((p) => !p.isLocal);
  return (
    byId(pinnedId) ??
    participants.find((p) => p.screenSharing) ??
    byId(lastSpeakerId) ??
    remotes.find((p) => p.cameraEnabled) ??
    remotes[0] ??
    participants[0]
  );
}

/** Stable order: you first, then remotes by join time. */
export function orderParticipants(participants: readonly CallParticipant[]): CallParticipant[] {
  return [...participants].sort((a, b) => Number(b.isLocal) - Number(a.isLocal) || a.joinedAt - b.joinedAt);
}

export function parseParticipantMetadata(raw: string | undefined): { avatarColor?: string; username?: string } {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as { avatarColor?: string; username?: string }) : {};
  } catch {
    return {};
  }
}
