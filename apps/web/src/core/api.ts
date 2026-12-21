import type {
  CallConfigDto,
  CallTokenDto,
  ChatMessageDto,
  CreateRoomInput,
  CurrentUser,
  FriendRequestDto,
  FriendsOverviewDto,
  GameCatalogEntry,
  HistoryDetailDto,
  HistoryEntryDto,
  InvitationDto,
  LeaderboardDto,
  NotificationListDto,
  ProfileDto,
  RematchResultDto,
  RoomDto,
  RoomListItemDto,
  SessionDto,
  UpdateProfileInput,
  UpdateRoomSettingsInput,
  UserSummary,
} from '@bitlobby/contracts';
import { http } from '../infrastructure/api/http-client';

/** Typed REST endpoints of the platform core, grouped by module. */
export const api = {
  games: {
    catalog: () => http.get<GameCatalogEntry[]>('/api/games'),
  },
  users: {
    me: () => http.get<CurrentUser>('/api/users/me'),
    search: (q: string) => http.get<UserSummary[]>(`/api/users/search?q=${encodeURIComponent(q)}`),
  },
  profiles: {
    get: (username: string) => http.get<ProfileDto>(`/api/profiles/${encodeURIComponent(username)}`),
    updateMe: (input: UpdateProfileInput) => http.patch<CurrentUser>('/api/profiles/me', input),
  },
  friends: {
    overview: () => http.get<FriendsOverviewDto>('/api/friends'),
    request: (username: string) => http.post<FriendRequestDto | { accepted: true }>('/api/friends/requests', { username }),
    accept: (id: string) => http.post<void>(`/api/friends/requests/${id}/accept`),
    dismiss: (id: string) => http.delete<void>(`/api/friends/requests/${id}`),
    remove: (userId: string) => http.delete<void>(`/api/friends/${userId}`),
  },
  notifications: {
    list: () => http.get<NotificationListDto>('/api/notifications'),
    read: (id: string) => http.post<void>(`/api/notifications/${id}/read`),
    readAll: () => http.post<void>('/api/notifications/read-all'),
  },
  invitations: {
    incoming: () => http.get<InvitationDto[]>('/api/invitations'),
    create: (roomId: string, inviteeId: string) => http.post<InvitationDto>('/api/invitations', { roomId, inviteeId }),
    accept: (id: string) => http.post<{ roomId: string }>(`/api/invitations/${id}/accept`),
    decline: (id: string) => http.post<void>(`/api/invitations/${id}/decline`),
  },
  rooms: {
    listPublic: (gameId?: string) => http.get<RoomListItemDto[]>(`/api/rooms${gameId ? `?gameId=${gameId}` : ''}`),
    mine: () => http.get<RoomDto[]>('/api/rooms/mine'),
    get: (id: string) => http.get<RoomDto>(`/api/rooms/${id}`),
    create: (input: Partial<CreateRoomInput> & { gameId: string }) => http.post<RoomDto>('/api/rooms', input),
    joinByCode: (code: string) => http.post<RoomDto>('/api/rooms/join', { code }),
    join: (id: string) => http.post<RoomDto>(`/api/rooms/${id}/join`),
    leave: (id: string) => http.post<void>(`/api/rooms/${id}/leave`),
    ready: (id: string, ready: boolean) => http.post<RoomDto>(`/api/rooms/${id}/ready`, { ready }),
    settings: (id: string, input: UpdateRoomSettingsInput) => http.patch<RoomDto>(`/api/rooms/${id}/settings`, input),
    kick: (id: string, userId: string) => http.post<RoomDto>(`/api/rooms/${id}/kick`, { userId }),
    start: (id: string) => http.post<{ sessionId: string }>(`/api/rooms/${id}/start`),
    rematch: (id: string) => http.post<RematchResultDto>(`/api/rooms/${id}/rematch`),
    declineRematch: (id: string) => http.post<RoomDto>(`/api/rooms/${id}/rematch/decline`),
    messages: (id: string) => http.get<ChatMessageDto[]>(`/api/chat/rooms/${id}/messages`),
  },
  sessions: {
    get: (id: string) => http.get<SessionDto>(`/api/sessions/${id}`),
    active: () => http.get<SessionDto | null>('/api/sessions/active'),
    leave: (id: string) => http.post<void>(`/api/sessions/${id}/leave`),
  },
  leaderboards: {
    get: (gameId: string) => http.get<LeaderboardDto>(`/api/leaderboards/${gameId}`),
  },
  history: {
    list: () => http.get<HistoryEntryDto[]>('/api/history'),
    detail: (sessionId: string) => http.get<HistoryDetailDto>(`/api/history/${sessionId}`),
  },
  calls: {
    config: () => http.get<CallConfigDto>('/api/calls/config'),
    token: (roomId: string) => http.post<CallTokenDto>(`/api/calls/rooms/${roomId}/token`),
  },
};
