import { z } from 'zod';

const id = z.string().min(1).max(64);
const gameId = z.string().regex(/^[a-z][a-z0-9-]{1,31}$/, 'Invalid game id');

// ── Auth ────────────────────────────────────────────────────────────
export const UsernameSchema = z
  .string()
  .trim()
  .min(3)
  .max(20)
  .regex(/^[a-zA-Z0-9_]+$/, 'Letters, numbers and underscores only');

export const RegisterSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  username: UsernameSchema,
  displayName: z.string().trim().min(1).max(32).optional(),
  password: z.string().min(8).max(128),
});
export type RegisterInput = z.infer<typeof RegisterSchema>;

export const LoginSchema = z.object({
  /** Email or username */
  identifier: z.string().trim().min(1).max(254),
  password: z.string().min(1).max(128),
});
export type LoginInput = z.infer<typeof LoginSchema>;

// ── Users / profiles ────────────────────────────────────────────────
export const UpdateProfileSchema = z
  .object({
    displayName: z.string().trim().min(1).max(32),
    bio: z.string().trim().max(280).nullable(),
    avatarColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  })
  .partial();
export type UpdateProfileInput = z.infer<typeof UpdateProfileSchema>;

export const UserSearchSchema = z.object({ q: z.string().trim().min(1).max(32) });

// ── Friends ─────────────────────────────────────────────────────────
export const FriendRequestSchema = z.object({ username: UsernameSchema });

// ── Rooms ───────────────────────────────────────────────────────────
export const RoomVisibilitySchema = z.enum(['PUBLIC', 'PRIVATE']);

export const CreateRoomSchema = z.object({
  gameId,
  name: z.string().trim().min(1).max(40).optional(),
  maxPlayers: z.number().int().min(1).max(16).optional(),
  visibility: RoomVisibilitySchema.default('PRIVATE'),
  /** Game-specific configuration; validated by the game module. */
  config: z.record(z.unknown()).default({}),
});
export type CreateRoomInput = z.infer<typeof CreateRoomSchema>;

export const JoinRoomByCodeSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{6}$/, 'Room codes are 6 letters/digits'),
});

export const SetReadySchema = z.object({ ready: z.boolean() });

export const UpdateRoomSettingsSchema = z
  .object({
    name: z.string().trim().min(1).max(40),
    maxPlayers: z.number().int().min(1).max(16),
    visibility: RoomVisibilitySchema,
    config: z.record(z.unknown()),
  })
  .partial();
export type UpdateRoomSettingsInput = z.infer<typeof UpdateRoomSettingsSchema>;

export const KickPlayerSchema = z.object({ userId: id });

export const ListRoomsQuerySchema = z.object({ gameId: gameId.optional() });

// ── Invitations ─────────────────────────────────────────────────────
export const CreateInvitationSchema = z.object({ roomId: id, inviteeId: id });

// ── Calls ───────────────────────────────────────────────────────────
export const MAX_CALL_PARTICIPANTS = 16;

export const CreateCallSchema = z.object({
  kind: z.enum(['VOICE', 'VIDEO']).default('VOICE'),
  inviteeIds: z.array(id).max(MAX_CALL_PARTICIPANTS - 1).default([]),
});
export type CreateCallInput = z.infer<typeof CreateCallSchema>;

export const CallUserSchema = z.object({ userId: id });

export const UpdateCallSchema = z.object({ invitePolicy: z.enum(['EVERYONE', 'HOST']), locked: z.boolean() }).partial();
export type UpdateCallInput = z.infer<typeof UpdateCallSchema>;

/** A call by its id, or the live call of a game room. */
export const CallRefSchema = z.union([z.object({ callId: id }), z.object({ roomId: id })]);
export type CallRef = z.infer<typeof CallRefSchema>;
/** `replaced`: another tab or device of the same person took the call over. */
export const CallLeaveSchema = z.object({ replaced: z.boolean().optional() });

// ── Matchmaking ─────────────────────────────────────────────────────
export const MatchmakingJoinSchema = z.object({
  gameId,
  playerCount: z.number().int().min(1).max(16),
});
export type MatchmakingJoinInput = z.infer<typeof MatchmakingJoinSchema>;

// ── Socket subscriptions ────────────────────────────────────────────
export const RoomRefSchema = z.object({ roomId: id });
export const SessionRefSchema = z.object({ sessionId: id });

/** A relayed message from a client: the game's binding validates `data`. */
export const RelayEnvelopeSchema = z.object({ sessionId: id, data: z.unknown() });

export const ChatSendSchema = z.object({
  roomId: id,
  body: z.string().trim().min(1).max(500),
});

/**
 * Envelope for every game action (`<gameId>:*` client → server events).
 * `requestId` is the idempotency key: retrying with the same id never applies
 * the action twice.
 */
export const GameActionEnvelopeSchema = z.object({
  sessionId: id,
  requestId: z.string().min(8).max(100),
  expectedVersion: z.number().int().nonnegative().optional(),
  payload: z.unknown().optional(),
});
export type GameActionEnvelope<TPayload = unknown> = Omit<z.infer<typeof GameActionEnvelopeSchema>, 'payload'> & {
  payload?: TPayload;
};

// ── Pagination ──────────────────────────────────────────────────────
export const LimitQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const HistoryQuerySchema = z.object({
  gameId: gameId.optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  before: z.string().datetime().optional(),
});
