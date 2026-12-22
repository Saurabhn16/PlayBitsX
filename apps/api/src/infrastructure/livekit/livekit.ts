import { AccessToken, RoomServiceClient, TrackSource } from 'livekit-server-sdk';
import { env } from '../../config/env';
import { logger } from '../logging/logger';

export interface CallTokenRequest {
  roomName: string;
  identity: string;
  name: string;
  metadata: string;
}

export interface IssuedCallToken {
  url: string;
  token: string;
  expiresAt: Date;
}

/** Server-side LiveKit operations the platform needs. Replaceable in tests. */
export interface LivekitAdmin {
  removeParticipant(roomName: string, identity: string): Promise<void>;
  deleteRoom(roomName: string): Promise<void>;
  /** Identities connected right now; null when LiveKit could not be asked. */
  listParticipants(roomName: string): Promise<string[] | null>;
}

const configured = Boolean(env.LIVEKIT_URL && env.LIVEKIT_API_KEY && env.LIVEKIT_API_SECRET);

function apiUrl(): string {
  return env.LIVEKIT_API_URL ?? env.LIVEKIT_URL!.replace(/^ws(s?):\/\//, 'http$1://');
}

/** LiveKit room-service client that never throws: removal is best effort. */
function createAdmin(): LivekitAdmin {
  if (!configured) return { removeParticipant: async () => undefined, deleteRoom: async () => undefined, listParticipants: async () => null };
  const client = new RoomServiceClient(apiUrl(), env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET);
  const safely = async (op: string, fn: () => Promise<unknown>) => {
    try {
      await fn();
    } catch (err) {
      // The participant/room may already be gone, or LiveKit may be unreachable.
      logger.debug({ err, op }, 'livekit admin call failed');
    }
  };
  return {
    removeParticipant: (roomName, identity) => safely('removeParticipant', () => client.removeParticipant(roomName, identity)),
    deleteRoom: (roomName) => safely('deleteRoom', () => client.deleteRoom(roomName)),
    listParticipants: async (roomName) => {
      try {
        return (await client.listParticipants(roomName)).map((p) => p.identity);
      } catch (err) {
        // LiveKit has no room until the first person connects, and none after the last leaves.
        if ((err as { status?: number }).status === 404) return [];
        logger.warn({ err, roomName }, 'could not list call participants');
        return null;
      }
    },
  };
}

export const livekit = {
  enabled: configured,

  /**
   * Signs a short-lived join token for exactly one room. Grants are minimal:
   * publish mic/camera/screen, subscribe, no data channel, no metadata edits.
   */
  async createToken(request: CallTokenRequest): Promise<IssuedCallToken> {
    if (!configured) throw new Error('LiveKit is not configured');
    const ttlSeconds = env.LIVEKIT_TOKEN_TTL_SECONDS;
    const token = new AccessToken(env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET, {
      identity: request.identity,
      name: request.name,
      metadata: request.metadata,
      ttl: ttlSeconds,
    });
    token.addGrant({
      roomJoin: true,
      room: request.roomName,
      canPublish: true,
      canPublishSources: [TrackSource.MICROPHONE, TrackSource.CAMERA, TrackSource.SCREEN_SHARE, TrackSource.SCREEN_SHARE_AUDIO],
      canSubscribe: true,
      canPublishData: false,
      canUpdateOwnMetadata: false,
    });
    return {
      url: env.LIVEKIT_URL!,
      token: await token.toJwt(),
      expiresAt: new Date(Date.now() + ttlSeconds * 1000),
    };
  },

  admin: createAdmin(),
};
