/** Platform error codes. Games may return their own codes (e.g. NOT_YOUR_TURN). */
export const ErrorCodes = {
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  /** Room chat is off while a game that replaces it (e.g. Draw & Guess) is being played. */
  CHAT_DISABLED: 'CHAT_DISABLED',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  RATE_LIMITED: 'RATE_LIMITED',
  INTERNAL: 'INTERNAL',

  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  EMAIL_TAKEN: 'EMAIL_TAKEN',
  USERNAME_TAKEN: 'USERNAME_TAKEN',

  UNKNOWN_GAME: 'UNKNOWN_GAME',
  FEATURE_NOT_SUPPORTED: 'FEATURE_NOT_SUPPORTED',
  CALLS_DISABLED: 'CALLS_DISABLED',
  CALL_ENDED: 'CALL_ENDED',
  CALL_FULL: 'CALL_FULL',
  CALL_LOCKED: 'CALL_LOCKED',
  /** Not invited, or removed by the host. */
  CALL_NOT_ALLOWED: 'CALL_NOT_ALLOWED',
  NOT_CALL_HOST: 'NOT_CALL_HOST',
  /** Rung too often or too soon after a decline. */
  CALL_INVITE_LIMIT: 'CALL_INVITE_LIMIT',
  BLOCKED: 'BLOCKED',

  ROOM_FULL: 'ROOM_FULL',
  ROOM_CLOSED: 'ROOM_CLOSED',
  ROOM_IN_GAME: 'ROOM_IN_GAME',
  NOT_ROOM_MEMBER: 'NOT_ROOM_MEMBER',
  NOT_ROOM_HOST: 'NOT_ROOM_HOST',
  NOT_ENOUGH_PLAYERS: 'NOT_ENOUGH_PLAYERS',
  PLAYERS_NOT_READY: 'PLAYERS_NOT_READY',
  PLAYER_IN_ANOTHER_GAME: 'PLAYER_IN_ANOTHER_GAME',

  SESSION_NOT_ACTIVE: 'SESSION_NOT_ACTIVE',
  NOT_A_PARTICIPANT: 'NOT_A_PARTICIPANT',
  PLAYER_NOT_ACTIVE: 'PLAYER_NOT_ACTIVE',
  STALE_STATE: 'STALE_STATE',
  GAME_MISMATCH: 'GAME_MISMATCH',

  ALREADY_FRIENDS: 'ALREADY_FRIENDS',
  NOT_FRIENDS: 'NOT_FRIENDS',
  INVITATION_NOT_PENDING: 'INVITATION_NOT_PENDING',
  ALREADY_QUEUED: 'ALREADY_QUEUED',
} as const;

export type PlatformErrorCode = (typeof ErrorCodes)[keyof typeof ErrorCodes];

export interface ApiErrorBody {
  /** A platform code from ErrorCodes or a game-specific code. */
  code: string;
  message: string;
  details?: unknown;
}

export interface ApiErrorResponse {
  error: ApiErrorBody;
}

/** Socket.IO acknowledgement shape used by every client → server event. */
export type Ack<T> = { ok: true; data: T } | { ok: false; error: ApiErrorBody };
