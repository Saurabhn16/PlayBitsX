/** REST and socket payload shapes shared by api and web. Dates are ISO strings. */

export type PresenceStatus = 'online' | 'in_game' | 'offline';

export interface UserSummary {
  id: string;
  username: string;
  displayName: string;
  avatarColor: string;
}

export interface CurrentUser extends UserSummary {
  email: string;
  bio: string | null;
  createdAt: string;
}

export interface AuthResponse {
  user: CurrentUser;
  accessToken: string;
  /** Seconds until the access token expires. */
  expiresIn: number;
}

// ── Game catalog ────────────────────────────────────────────────────
export interface GameFeaturesDto {
  matchmaking: boolean;
  invitations: boolean;
  chat: boolean;
  turnTimer: boolean;
  rematch: boolean;
  spectators: boolean;
}

export interface GameCatalogEntry {
  id: string;
  displayName: string;
  description: string;
  version: string;
  minPlayers: number;
  maxPlayers: number;
  supportedFeatures: GameFeaturesDto;
  defaultConfig: Record<string, unknown>;
}

// ── Rooms ───────────────────────────────────────────────────────────
export type RoomStatus = 'LOBBY' | 'IN_GAME' | 'CLOSED';
export type RoomVisibility = 'PUBLIC' | 'PRIVATE';
export type RoomOrigin = 'CUSTOM' | 'MATCHMAKING';

export interface RoomMemberDto {
  user: UserSummary;
  seat: number;
  isReady: boolean;
  isHost: boolean;
  joinedAt: string;
}

export interface RoomDto {
  id: string;
  code: string;
  gameId: string;
  name: string;
  hostId: string;
  status: RoomStatus;
  visibility: RoomVisibility;
  origin: RoomOrigin;
  minPlayers: number;
  maxPlayers: number;
  config: Record<string, unknown>;
  members: RoomMemberDto[];
  activeSessionId: string | null;
  createdAt: string;
}

/** Outcome of a rematch vote: still waiting for others, or the new session. */
export type RematchResultDto = { status: 'waiting'; room: RoomDto } | { status: 'started'; sessionId: string };

export interface RoomListItemDto {
  id: string;
  code: string;
  gameId: string;
  name: string;
  host: UserSummary;
  playerCount: number;
  maxPlayers: number;
  createdAt: string;
}

export interface RoomKickedPayload {
  roomId: string;
}

export interface RematchDeclinedPayload {
  roomId: string;
  /** The member who declined. */
  userId: string;
}

// ── Sessions ────────────────────────────────────────────────────────
export type SessionStatus = 'ACTIVE' | 'COMPLETED' | 'ABANDONED';
export type GameOutcomeDto = 'WIN' | 'LOSS' | 'DRAW' | 'FORFEIT';

export interface SessionPlayerDto {
  user: UserSummary;
  seat: number;
  status: 'ACTIVE' | 'LEFT';
  /** Has at least one open connection; kept live by `session:player:connection`. */
  connected: boolean;
}

/** Server epoch milliseconds at the moment the server answered. */
export interface ClockSyncDto {
  now: number;
}

export interface SessionPlayerConnectionPayload {
  sessionId: string;
  userId: string;
  connected: boolean;
}

export interface SessionDto {
  id: string;
  roomId: string;
  gameId: string;
  gameVersion: string;
  status: SessionStatus;
  version: number;
  config: Record<string, unknown>;
  players: SessionPlayerDto[];
  startedAt: string;
  endedAt: string | null;
}

export interface SessionStartedPayload {
  sessionId: string;
  roomId: string;
  gameId: string;
}

export interface SessionPlayerLeftPayload {
  sessionId: string;
  userId: string;
}

export interface StandingDto {
  user: UserSummary;
  placement: number;
  outcome: GameOutcomeDto;
  score: number;
  stats: Record<string, unknown>;
}

export interface SessionEndedPayload {
  sessionId: string;
  roomId: string;
  gameId: string;
  endReason: string;
  standings: StandingDto[];
}

/** Sent on the game's state event (e.g. `bingo:game:state`). */
export interface GameStateSync<TPublic, TPrivate> {
  sessionId: string;
  gameId: string;
  version: number;
  public: TPublic;
  /** null for viewers that are not seated players. */
  private: TPrivate | null;
}

/** Envelope for every other outbound game event (e.g. `bingo:number:called`). */
export interface GameEventEnvelope<T> {
  sessionId: string;
  gameId: string;
  version: number;
  data: T;
}

export interface GameActionAck {
  version: number;
  duplicate: boolean;
}

// ── Social ──────────────────────────────────────────────────────────
export interface FriendDto {
  user: UserSummary;
  since: string;
  presence: PresenceStatus;
}

export interface FriendRequestDto {
  id: string;
  from: UserSummary;
  to: UserSummary;
  createdAt: string;
}

export interface FriendsOverviewDto {
  friends: FriendDto[];
  incoming: FriendRequestDto[];
  outgoing: FriendRequestDto[];
}

export interface PresenceUpdatePayload {
  userId: string;
  status: PresenceStatus;
}

export interface FriendRemovedPayload {
  userId: string;
}

export interface NotificationDto {
  id: string;
  type: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationListDto {
  items: NotificationDto[];
  unreadCount: number;
}

export type InvitationStatus = 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'CANCELLED' | 'EXPIRED';

export interface InvitationDto {
  id: string;
  roomId: string;
  roomCode: string;
  roomName: string;
  gameId: string;
  inviter: UserSummary;
  invitee: UserSummary;
  status: InvitationStatus;
  createdAt: string;
  expiresAt: string;
}

// ── Matchmaking ─────────────────────────────────────────────────────
export type MatchmakingStatusDto =
  | { state: 'idle' }
  | { state: 'queued'; gameId: string; playerCount: number; waiting: number; queuedAt: string };

export interface MatchmakingMatchedPayload {
  gameId: string;
  roomId: string;
  sessionId: string;
}

// ── Chat ────────────────────────────────────────────────────────────
export interface ChatMessageDto {
  id: string;
  roomId: string;
  user: UserSummary;
  body: string;
  createdAt: string;
}

// ── Profiles, leaderboards, history ─────────────────────────────────
export interface PlayerGameStatsDto {
  gameId: string;
  gamesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
  forfeits: number;
  winRate: number;
  currentWinStreak: number;
  bestWinStreak: number;
  /** Highest score in a single match (Bingo: most lines). */
  bestScore: number;
  lastPlayedAt: string | null;
}

/** Matches two players finished together, across all games; shared wins count for both. */
export interface HeadToHeadDto {
  matches: number;
  viewerWins: number;
  theirWins: number;
}

export interface ProfileDto {
  user: UserSummary;
  bio: string | null;
  memberSince: string;
  presence: PresenceStatus;
  stats: PlayerGameStatsDto[];
  recentMatches: HistoryEntryDto[];
  /** Most frequent opponent; on your own profile only. */
  favouriteOpponent: { user: UserSummary; matches: number } | null;
  /** Your record against this player; on other players' profiles only. */
  headToHead: HeadToHeadDto | null;
}

export interface LeaderboardEntryDto {
  rank: number;
  user: UserSummary;
  gamesPlayed: number;
  wins: number;
  winRate: number;
  bestWinStreak: number;
}

export interface LeaderboardDto {
  gameId: string;
  entries: LeaderboardEntryDto[];
}

export interface HistoryEntryDto {
  sessionId: string;
  gameId: string;
  endedAt: string;
  durationMs: number;
  playerCount: number;
  placement: number;
  outcome: GameOutcomeDto;
  score: number;
  winners: UserSummary[];
}

export interface HistoryDetailDto {
  sessionId: string;
  roomId: string;
  gameId: string;
  gameVersion: string;
  endReason: string;
  startedAt: string;
  endedAt: string;
  durationMs: number;
  standings: StandingDto[];
  summary: Record<string, unknown>;
}

// ── Audio/video calls (LiveKit) ─────────────────────────────────────
export interface CallConfigDto {
  enabled: boolean;
}

/** Short-lived LiveKit credentials for one call. */
export interface CallTokenDto {
  callId: string;
  /** The game room this call was opened from, if any. */
  roomId: string | null;
  /** LiveKit server URL the browser connects to. */
  url: string;
  token: string;
  roomName: string;
  /** LiveKit participant identity (the user id). */
  identity: string;
  expiresAt: string;
}

/** JSON stored in each LiveKit participant's metadata. */
export interface CallParticipantMetadata {
  username: string;
  avatarColor: string;
}

export type CallKind = 'VOICE' | 'VIDEO';
export type CallInvitePolicy = 'EVERYONE' | 'HOST';

export interface CallPersonDto {
  user: UserSummary;
  /** `reconnecting`: connection lost, place kept for a minute. */
  status: 'connected' | 'reconnecting';
}

export type CallInvitationStatus = 'RINGING' | 'ACCEPTED' | 'DECLINED' | 'MISSED' | 'CANCELLED' | 'CLOSED';

/** Someone invited to a call who is not in it (their latest invitation). */
export interface CallInviteeDto {
  invitationId: string;
  user: UserSummary;
  inviterId: string;
  status: CallInvitationStatus;
}

/** A live call. It exists on its own: rooms and games never decide when it ends. */
export interface CallDto {
  id: string;
  roomId: string | null;
  kind: CallKind;
  hostId: string;
  invitePolicy: CallInvitePolicy;
  /** Nobody new can join or be invited. */
  locked: boolean;
  maxParticipants: number;
  startedAt: string;
  people: CallPersonDto[];
  invitees: CallInviteeDto[];
}

/** What someone sees before joining. */
export interface CallPreviewDto {
  call: CallDto;
  /** People in the call whom the viewer has blocked. */
  blockedIds: string[];
}

/** `call` is sent to people in the call only; room members just see who is there. */
export interface CallStateDto {
  /** null when the room has no live call. */
  callId: string | null;
  roomId: string | null;
  /** Everyone connected right now. */
  participantIds: string[];
  call?: CallDto;
}

/** An invitation as the invited person (and the inviter) sees it. */
export interface CallInvitationDto {
  id: string;
  callId: string;
  kind: CallKind;
  inviter: UserSummary;
  invitee: UserSummary;
  status: CallInvitationStatus;
  ringUntil: string;
  /** Who is in the call. */
  people: UserSummary[];
}

export type CallEndedReason =
  /** Left a quick match, whose call is for its players only. */
  | 'LEFT_ROOM'
  /** Kicked from the game room the call was opened in. */
  | 'KICKED'
  | 'ROOM_CLOSED'
  /** Removed by the call's host. */
  | 'REMOVED'
  /** The host ended the call for everyone. */
  | 'ENDED'
  /** The same person joined another call. */
  | 'JOINED_ELSEWHERE';

export interface CallEndedPayload {
  callId: string;
  roomId: string | null;
  reason: CallEndedReason;
}

/** A relayed message as other players receive it. */
export interface RelayMessageDto {
  sessionId: string;
  event: string;
  from: string;
  data: unknown;
}

/** Reply to `session:relay:sync`: the current canvas so far. */
export interface RelaySyncDto {
  key: string | null;
  messages: Array<{ event: string; from: string; data: unknown }>;
}
