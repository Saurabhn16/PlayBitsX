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
