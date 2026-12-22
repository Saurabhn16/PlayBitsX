import type { CallEndedPayload, CallStateDto, CallTokenDto, RoomDto, SessionDto } from '@bitlobby/contracts';
import jwt from 'jsonwebtoken';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { callRoomName, callsService } from '../../src/core/calls/calls.service';
import type { RunningServer } from '../../src/server';
import {
  ApiClient,
  closeAll,
  connectSocket,
  createPlayer,
  emitAck,
  emitOk,
  EventRecorder,
  prisma,
  resetDatabase,
  setupRoom,
  startTestServer,
  type TestPlayer,
} from './support/harness';

const LIVEKIT_SECRET = process.env.LIVEKIT_API_SECRET!;

interface LivekitClaims {
  sub: string;
  name: string;
  metadata: string;
  exp: number;
  nbf?: number;
  video: {
    room: string;
    roomJoin: boolean;
    canPublish: boolean;
    canSubscribe: boolean;
    canPublishData: boolean;
    canPublishSources: string[];
    canUpdateOwnMetadata: boolean;
  };
}

let server: RunningServer;
let players: TestPlayer[] = [];
const admin = { removed: [] as Array<[string, string]>, deleted: [] as string[] };

beforeAll(async () => {
  server = await startTestServer();
  callsService.setAdmin({
    removeParticipant: async (room, identity) => void admin.removed.push([room, identity]),
    deleteRoom: async (room) => void admin.deleted.push(room),
    listParticipants: async () => null,
  });
});
afterAll(async () => {
  await server.close();
  await prisma.$disconnect();
});
beforeEach(async () => {
  await resetDatabase();
  admin.removed = [];
  admin.deleted = [];
});
afterEach(() => closeAll(players));

async function roomWith(count: number): Promise<{ room: RoomDto; ps: TestPlayer[] }> {
  const ps = await Promise.all(Array.from({ length: count }, () => createPlayer(server)));
  players.push(...ps);
  return { room: await setupRoom(ps), ps };
}

describe('call tokens', () => {
  it('reports calls as enabled when LiveKit is configured', async () => {
    const p = await createPlayer(server);
    players.push(p);
    expect((await p.api.get('/api/calls/config')).body).toEqual({ enabled: true });
  });

  it('issues a short-lived token scoped to the room with minimal grants', async () => {
    const { room, ps } = await roomWith(2);
    const res = await ps[1]!.api.post<CallTokenDto>(`/api/calls/rooms/${room.id}/token`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ url: 'ws://livekit.test:7880', roomName: callRoomName(res.body.callId), roomId: room.id, identity: ps[1]!.id });
    // Everyone in the room gets the same call.
    expect((await ps[0]!.api.post<CallTokenDto>(`/api/calls/rooms/${room.id}/token`)).body.callId).toBe(res.body.callId);

    const claims = jwt.verify(res.body.token, LIVEKIT_SECRET) as LivekitClaims;
    expect(claims.sub).toBe(ps[1]!.id);
    expect(claims.name).toBe(ps[1]!.auth.user.displayName);
    expect(JSON.parse(claims.metadata)).toEqual({ username: ps[1]!.username, avatarColor: ps[1]!.auth.user.avatarColor });
    expect(claims.video).toMatchObject({
      room: callRoomName(res.body.callId),
      roomJoin: true,
      canPublish: true,
      canSubscribe: true,
      canPublishData: false,
      canUpdateOwnMetadata: false,
    });
    expect(claims.video.canPublishSources.sort()).toEqual(['camera', 'microphone', 'screen_share', 'screen_share_audio']);
    const lifetime = claims.exp - Math.floor(Date.now() / 1000);
    expect(lifetime).toBeGreaterThan(90);
    expect(lifetime).toBeLessThanOrEqual(120);
  });

  it('refuses outsiders, anonymous users, unknown and closed rooms', async () => {
    const { room, ps } = await roomWith(2);
    const outsider = await createPlayer(server);
    players.push(outsider);

    const forbidden = await outsider.api.post(`/api/calls/rooms/${room.id}/token`);
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.error.code).toBe('NOT_ROOM_MEMBER');

    const anonymous = await new ApiClient(server.url).post(`/api/calls/rooms/${room.id}/token`);
    expect(anonymous.status).toBe(401);

    expect((await ps[0]!.api.post('/api/calls/rooms/does-not-exist/token')).status).toBe(404);

    for (const p of ps) await p.api.post(`/api/rooms/${room.id}/leave`);
    const closed = await ps[0]!.api.post(`/api/calls/rooms/${room.id}/token`);
    expect(closed.status).toBe(409);
    expect(closed.body.error.code).toBe('ROOM_CLOSED');
  });
});

describe('call presence', () => {
  it('broadcasts who is in the call, idempotently, and cleans up on disconnect', async () => {
    const { room, ps } = await roomWith(3);
    const [a, b, c] = ps as [TestPlayer, TestPlayer, TestPlayer];
    const seenByC = new EventRecorder<CallStateDto>(c.socket, 'call:state');

    expect(await emitOk(a.socket, 'call:join', { roomId: room.id })).toMatchObject({ roomId: room.id, participantIds: [a.id] });
    await seenByC.next((s) => s.participantIds.length === 1);
    // A duplicate join from the same socket changes nothing.
    expect((await emitOk<CallStateDto>(a.socket, 'call:join', { roomId: room.id })).participantIds).toEqual([a.id]);

    await emitOk(b.socket, 'call:join', { roomId: room.id });
    const both = await seenByC.next((s) => s.participantIds.length === 2);
    expect(both.participantIds.sort()).toEqual([a.id, b.id].sort());
    expect((await emitOk<CallStateDto>(c.socket, 'call:status', { roomId: room.id })).participantIds).toHaveLength(2);

    await emitOk(b.socket, 'call:leave', { roomId: room.id });
    expect((await seenByC.next((s) => s.participantIds.length === 1)).participantIds).toEqual([a.id]);

    a.socket.disconnect();
    expect((await seenByC.next((s) => s.participantIds.length === 0)).participantIds).toEqual([]);
  });

  it('rejects call presence for non-members', async () => {
    const { room } = await roomWith(2);
    const outsider = await createPlayer(server);
    players.push(outsider);
    const join = await emitAck(outsider.socket, 'call:join', { roomId: room.id });
    expect(join).toMatchObject({ ok: false, error: { code: 'NOT_ROOM_MEMBER' } });
    const status = await emitAck(outsider.socket, 'call:status', { roomId: room.id });
    expect(status).toMatchObject({ ok: false, error: { code: 'NOT_ROOM_MEMBER' } });
  });

  it('evicts kicked members from the call, but leaving or closing the room does not end it', async () => {
    const { room, ps } = await roomWith(3);
    const [host, b, c] = ps as [TestPlayer, TestPlayer, TestPlayer];
    for (const p of ps) await emitOk(p.socket, 'call:join', { roomId: room.id });
    const { callId } = await emitOk<CallStateDto>(host.socket, 'call:status', { roomId: room.id });
    const roomName = callRoomName(callId!);

    const endedForB = new EventRecorder<CallEndedPayload>(b.socket, 'call:ended');
    const stateSeenByHost = new EventRecorder<CallStateDto>(host.socket, 'call:state');
    expect((await host.api.post(`/api/rooms/${room.id}/kick`, { userId: b.id })).status).toBe(200);
    expect(await endedForB.next()).toEqual({ callId, roomId: room.id, reason: 'KICKED' });
    expect((await stateSeenByHost.next((s) => !s.participantIds.includes(b.id))).participantIds).toHaveLength(2);
    await expect.poll(() => admin.removed).toContainEqual([roomName, b.id]);

    // A kicked player can no longer get a token.
    expect((await b.api.post(`/api/calls/rooms/${room.id}/token`)).status).toBe(403);
    expect((await b.api.post(`/api/calls/${callId}/token`)).status).toBe(403);

    const endedForC = new EventRecorder<CallEndedPayload>(c.socket, 'call:ended');
    await c.api.post(`/api/rooms/${room.id}/leave`);
    await host.api.post(`/api/rooms/${room.id}/leave`);
    const still = await emitOk<CallStateDto>(c.socket, 'call:status', { callId });
    expect(still.participantIds.sort()).toEqual([host.id, c.id].sort());
    expect(endedForC.received).toEqual([]);

    // The call ends when the last person leaves it.
    await emitOk(host.socket, 'call:leave', { callId });
    expect(admin.deleted).toEqual([]);
    await emitOk(c.socket, 'call:leave', { callId });
    await expect.poll(() => admin.deleted).toEqual([roomName]);
  });
});

describe('calls and gameplay', () => {
  it('joining and leaving a call never changes game state, and the call outlives the game', async () => {
    const { room, ps } = await roomWith(2);
    const [host, guest] = ps as [TestPlayer, TestPlayer];
    const { sessionId } = (await host.api.post<{ sessionId: string }>(`/api/rooms/${room.id}/start`)).body;
    const before = (await host.api.get<SessionDto>(`/api/sessions/${sessionId}`)).body;

    for (const p of ps) await emitOk(p.socket, 'call:join', { roomId: room.id });
    await emitOk(guest.socket, 'call:leave', { roomId: room.id });
    await emitOk(guest.socket, 'call:join', { roomId: room.id });

    const after = (await host.api.get<SessionDto>(`/api/sessions/${sessionId}`)).body;
    expect(after.version).toBe(before.version);
    expect(after.status).toBe('ACTIVE');

    // The game ends (guest forfeits); the call and room membership remain.
    await guest.api.post(`/api/sessions/${sessionId}/leave`);
    await expect.poll(async () => (await host.api.get<SessionDto>(`/api/sessions/${sessionId}`)).body.status).toBe('COMPLETED');
    expect((await emitOk<CallStateDto>(host.socket, 'call:status', { roomId: room.id })).participantIds).toHaveLength(2);
    expect((await guest.api.post(`/api/calls/rooms/${room.id}/token`)).status).toBe(200);
  });

  it('keeps presence when one of two sockets of the same user disconnects', async () => {
    const { room, ps } = await roomWith(2);
    const [a, b] = ps as [TestPlayer, TestPlayer];
    const secondTab = await connectSocket(server.url, a.auth.accessToken);
    try {
      await emitOk(a.socket, 'call:join', { roomId: room.id });
      await emitOk(secondTab, 'call:join', { roomId: room.id });
      a.socket.disconnect();
      await new Promise((r) => setTimeout(r, 200));
      expect((await emitOk<CallStateDto>(b.socket, 'call:status', { roomId: room.id })).participantIds).toEqual([a.id]);
    } finally {
      secondTab.disconnect();
    }
  });
});
