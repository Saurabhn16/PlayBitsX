import type {
  ChatMessageDto,
  FriendRequestDto,
  InvitationDto,
  MatchmakingMatchedPayload,
  NotificationDto,
  PresenceUpdatePayload,
} from '@bitlobby/contracts';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RunningServer } from '../../src/server';
import {
  ApiClient,
  closeAll,
  createPlayer,
  emitAck,
  emitOk,
  EventRecorder,
  prisma,
  resetDatabase,
  startTestServer,
  type TestPlayer,
} from './support/harness';

let server: RunningServer;
let players: TestPlayer[] = [];

beforeAll(async () => {
  server = await startTestServer();
});
afterAll(async () => {
  await server.close();
  await prisma.$disconnect();
});
beforeEach(resetDatabase);
afterEach(() => closeAll(players));

async function befriend(a: TestPlayer, b: TestPlayer): Promise<void> {
  const request = await a.api.post<FriendRequestDto>('/api/friends/requests', { username: b.username });
  await b.api.post(`/api/friends/requests/${request.body.id}/accept`);
}

describe('auth', () => {
  it('registers, logs in, rotates refresh tokens and detects reuse', async () => {
    const alice = await createPlayer(server, 'alice_auth');
    players = [alice];
    const anon = new ApiClient(server.url);

    expect((await anon.get('/api/users/me')).status).toBe(401);
    expect((await alice.api.get('/api/users/me')).body).toMatchObject({ username: 'alice_auth' });
    expect((await anon.post('/api/auth/register', { email: 'alice_auth@example.test', username: 'other', password: 'longpassword' })).body.error.code).toBe('EMAIL_TAKEN');
    expect((await anon.post('/api/auth/login', { identifier: 'alice_auth', password: 'wrong-password' })).status).toBe(401);
    expect((await anon.post('/api/auth/login', { identifier: 'ALICE_AUTH', password: 'correct-horse-battery' })).status).toBe(200);

    const refreshed = await anon.post('/api/auth/refresh', {}, { cookie: alice.refreshCookie });
    expect(refreshed.status).toBe(200);
    expect(refreshed.body.accessToken).toEqual(expect.any(String));
    // Reusing the rotated token revokes the whole family.
    expect((await anon.post('/api/auth/refresh', {}, { cookie: alice.refreshCookie })).status).toBe(401);
    const newCookie = (refreshed.headers.get('set-cookie') ?? '').split(';')[0]!;
    expect((await anon.post('/api/auth/refresh', {}, { cookie: newCookie })).status).toBe(401);
  });

  it('rejects sockets without a valid token', async () => {
    const { connectSocket } = await import('./support/harness');
    await expect(connectSocket(server.url, 'not-a-token')).rejects.toThrow(/UNAUTHORIZED/);
  });
});

describe('friends, presence and notifications', () => {
  it('handles requests, acceptance, presence updates and removal', async () => {
    const [a, b] = (players = await Promise.all([createPlayer(server), createPlayer(server)])) as [TestPlayer, TestPlayer];
    const received = new EventRecorder<FriendRequestDto>(b.socket, 'friend:request:received');
    const accepted = new EventRecorder(a.socket, 'friend:request:accepted');
    const notifications = new EventRecorder<NotificationDto>(b.socket, 'notification:new');

    const request = await a.api.post<FriendRequestDto>('/api/friends/requests', { username: b.username });
    expect(request.status).toBe(201);
    expect((await received.next()).from.id).toBe(a.id);
    expect((await notifications.next()).type).toBe('FRIEND_REQUEST');
    expect((await b.api.get('/api/friends')).body.incoming).toHaveLength(1);

    await b.api.post(`/api/friends/requests/${request.body.id}/accept`);
    await accepted.next();
    const overview = (await a.api.get('/api/friends')).body;
    expect(overview.friends).toEqual([expect.objectContaining({ user: expect.objectContaining({ id: b.id }), presence: 'online' })]);
    expect((await a.api.post('/api/friends/requests', { username: b.username })).body.error.code).toBe('ALREADY_FRIENDS');

    const presence = new EventRecorder<PresenceUpdatePayload>(a.socket, 'presence:update');
    b.socket.disconnect();
    expect(await presence.next((p) => p.userId === b.id)).toEqual({ userId: b.id, status: 'offline' });

    expect((await a.api.delete(`/api/friends/${b.id}`)).status).toBe(204);
    expect((await a.api.get('/api/friends')).body.friends).toHaveLength(0);

    const list = (await b.api.get('/api/notifications')).body;
    expect(list.unreadCount).toBeGreaterThan(0);
    await b.api.post('/api/notifications/read-all');
    expect((await b.api.get('/api/notifications')).body.unreadCount).toBe(0);
  });
});

describe('invitations and chat', () => {
  it('invites a friend into a room, who joins on accept and can chat', async () => {
    const [host, friend, stranger] = (players = await Promise.all([
      createPlayer(server),
      createPlayer(server),
      createPlayer(server),
    ])) as [TestPlayer, TestPlayer, TestPlayer];
    await befriend(host, friend);
    const room = (await host.api.post('/api/rooms', { gameId: 'bingo' })).body;

    expect((await host.api.post('/api/invitations', { roomId: room.id, inviteeId: stranger.id })).body.error.code).toBe('NOT_FRIENDS');

    const incoming = new EventRecorder<InvitationDto>(friend.socket, 'invitation:received');
    const updates = new EventRecorder<InvitationDto>(host.socket, 'invitation:updated');
    const invite = await host.api.post<InvitationDto>('/api/invitations', { roomId: room.id, inviteeId: friend.id });
    expect(invite.status).toBe(201);
    expect((await incoming.next()).roomCode).toBe(room.code);
    expect((await friend.api.get('/api/invitations')).body).toHaveLength(1);

    expect((await friend.api.post(`/api/invitations/${invite.body.id}/accept`)).body).toEqual({ roomId: room.id });
    expect((await updates.next()).status).toBe('ACCEPTED');
    expect((await host.api.get(`/api/rooms/${room.id}`)).body.members).toHaveLength(2);
    expect((await friend.api.post(`/api/invitations/${invite.body.id}/accept`)).body.error.code).toBe('INVITATION_NOT_PENDING');

    for (const p of [host, friend]) await emitOk(p.socket, 'room:subscribe', { roomId: room.id });
    const messages = new EventRecorder<ChatMessageDto>(host.socket, 'chat:message');
    await emitOk(friend.socket, 'chat:send', { roomId: room.id, body: 'hello!' });
    expect((await messages.next()).body).toBe('hello!');
    expect((await host.api.get(`/api/chat/rooms/${room.id}/messages`)).body).toHaveLength(1);
    expect(await emitAck(stranger.socket, 'chat:send', { roomId: room.id, body: 'hi' })).toMatchObject({
      ok: false,
      error: { code: 'NOT_ROOM_MEMBER' },
    });
    expect(await emitAck(stranger.socket, 'room:subscribe', { roomId: room.id })).toMatchObject({ ok: false });
  });
});

describe('matchmaking', () => {
  it('matches queued players into a private room and starts the session', async () => {
    players = await Promise.all([createPlayer(server), createPlayer(server), createPlayer(server)]);
    const [a, b, c] = players as [TestPlayer, TestPlayer, TestPlayer];
    expect(await emitAck(a.socket, 'matchmaking:join', { gameId: 'bingo', playerCount: 6 })).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION_FAILED' },
    });
    expect(await emitAck(a.socket, 'matchmaking:join', { gameId: 'nope', playerCount: 2 })).toMatchObject({
      ok: false,
      error: { code: 'UNKNOWN_GAME' },
    });

    const matchedA = new EventRecorder<MatchmakingMatchedPayload>(a.socket, 'matchmaking:matched');
    const matchedB = new EventRecorder<MatchmakingMatchedPayload>(b.socket, 'matchmaking:matched');
    expect(await emitOk(a.socket, 'matchmaking:join', { gameId: 'bingo', playerCount: 2 })).toMatchObject({ state: 'queued' });
    expect(await emitAck(a.socket, 'matchmaking:join', { gameId: 'bingo', playerCount: 3 })).toMatchObject({
      ok: false,
      error: { code: 'ALREADY_QUEUED' },
    });
    // c queues for a different size and is not matched.
    await emitOk(c.socket, 'matchmaking:join', { gameId: 'bingo', playerCount: 3 });
    await emitOk(b.socket, 'matchmaking:join', { gameId: 'bingo', playerCount: 2 });

    const match = await matchedA.next();
    expect((await matchedB.next()).sessionId).toBe(match.sessionId);
    const session = (await a.api.get(`/api/sessions/${match.sessionId}`)).body;
    expect(session).toMatchObject({ gameId: 'bingo', status: 'ACTIVE' });
    expect(session.players).toHaveLength(2);
    const room = await prisma.gameRoom.findUniqueOrThrow({ where: { id: match.roomId } });
    expect(room).toMatchObject({ origin: 'MATCHMAKING', status: 'IN_GAME', visibility: 'PRIVATE' });

    // Busy players cannot queue again; leaving the queue works.
    expect(await emitAck(a.socket, 'matchmaking:join', { gameId: 'bingo', playerCount: 2 })).toMatchObject({
      ok: false,
      error: { code: 'PLAYER_IN_ANOTHER_GAME' },
    });
    await emitOk(c.socket, 'matchmaking:leave');
    expect(await emitOk(c.socket, 'matchmaking:status')).toEqual({ state: 'idle' });
  });
});

describe('player search', () => {
  it('ranks the closest usernames first and tolerates typos', async () => {
    const [me, alice, malice, alicia, bob, ...rest] = await Promise.all(
      ['searcher_1', 'alice_x', 'malice', 'alicia', 'bob', 'ana_kk', 'ben_kk'].map((name) => createPlayer(server, name)),
    );
    players = [me!, alice!, malice!, alicia!, bob!, ...rest];
    const search = async (q: string) =>
      (await me!.api.get<{ username: string }[]>(`/api/users/search?q=${encodeURIComponent(q)}`)).body.map((u) => u.username);

    // Prefix, then contains, then the closest typo match.
    expect(await search('alice')).toEqual(['alice_x', 'malice', 'alicia']);
    expect((await search('BOB'))[0]).toBe('bob');
    // Typos: transposed letters and a wrong letter still find the player.
    expect(await search('alcie')).toContain('alice_x');
    expect(await search('bab')).toContain('bob');
    // Swapped letters beat the same number of wrong letters.
    expect((await search('bne_kk'))[0]).toBe('ben_kk');
    // Short queries need an exact substring; the searcher never finds themselves.
    expect(await search('zz')).toEqual([]);
    expect(await search('searcher')).toEqual([]);
    // LIKE wildcards in the query are plain text.
    expect(await search('%')).toEqual([]);
    expect((await search('_')).sort()).toEqual(['alice_x', 'ana_kk', 'ben_kk']);
  });
});

describe('catalog and profiles', () => {
  it('lists registered games and exposes profiles', async () => {
    const [a] = (players = [await createPlayer(server)]) as [TestPlayer];
    const games = (await new ApiClient(server.url).get('/api/games')).body;
    expect(games.map((g: { id: string }) => g.id)).toEqual(['bingo', 'squares', 'ludo', 'chess', 'draw']);
    expect(games[0]).toMatchObject({ minPlayers: 2, maxPlayers: 5 });

    const updated = await a.api.patch('/api/profiles/me', { displayName: 'Ace', bio: 'hi', avatarColor: '#112233' });
    expect(updated.body).toMatchObject({ displayName: 'Ace', bio: 'hi' });
    expect((await a.api.get(`/api/profiles/${a.username}`)).body).toMatchObject({ bio: 'hi', presence: 'online', stats: [] });
    expect((await a.api.get('/api/leaderboards/unknown')).body.error.code).toBe('UNKNOWN_GAME');
  });
});

describe('server clock', () => {
  it('answers clock:sync with the server time', async () => {
    const player = await createPlayer(server, 'clock');
    const before = Date.now();
    const ack = await emitAck<{ now: number }>(player.socket, 'clock:sync', {});
    expect(ack.ok && ack.data.now).toBeGreaterThanOrEqual(before);
    expect(ack.ok && ack.data.now).toBeLessThanOrEqual(Date.now());
  });
});
