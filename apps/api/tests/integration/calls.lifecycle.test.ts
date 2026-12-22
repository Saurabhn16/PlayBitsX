import type { CallDto, CallEndedPayload, CallInvitationDto, CallPreviewDto, CallStateDto, CallTokenDto, FriendsOverviewDto, NotificationListDto, SessionDto, UserSummary } from '@bitlobby/contracts';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { callRoomName, callsService, GRACE_MS, RING_MS } from '../../src/core/calls/calls.service';
import type { RunningServer } from '../../src/server';
import { closeAll, connectSocket, createPlayer, emitAck, emitOk, EventRecorder, prisma, resetDatabase, setupRoom, startTestServer, type TestPlayer } from './support/harness';

let server: RunningServer;
let players: TestPlayer[] = [];
const admin = { removed: [] as Array<[string, string]>, deleted: [] as string[], present: new Map<string, string[]>() };

beforeAll(async () => {
  server = await startTestServer();
  callsService.setAdmin({
    removeParticipant: async (room, identity) => void admin.removed.push([room, identity]),
    deleteRoom: async (room) => void admin.deleted.push(room),
    listParticipants: async (room) => admin.present.get(room) ?? null,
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
  admin.present.clear();
});
afterEach(() => {
  closeAll(players);
  players = [];
});

const later = (ms: number) => new Date(Date.now() + ms + 1_000);

async function people(count: number): Promise<TestPlayer[]> {
  const ps = await Promise.all(Array.from({ length: count }, () => createPlayer(server)));
  players.push(...ps);
  return ps;
}
async function befriend(a: TestPlayer, ...others: TestPlayer[]): Promise<void> {
  for (const b of others) {
    await a.api.post('/api/friends/requests', { username: b.username });
    await b.api.post('/api/friends/requests', { username: a.username });
  }
}
/** What the web app does: get a token, connect, announce. */
async function enter(p: TestPlayer, callId: string): Promise<CallStateDto> {
  const token = await p.api.post<CallTokenDto>(`/api/calls/${callId}/token`);
  if (token.status !== 200) throw new Error(JSON.stringify(token.body));
  return emitOk<CallStateDto>(p.socket, 'call:join', { callId });
}
/** `host` starts a call and everyone else (their friends) is in it. */
async function callOf(count: number): Promise<{ callId: string; ps: TestPlayer[] }> {
  const ps = await people(count);
  const [host, ...guests] = ps;
  await befriend(host!, ...guests);
  const created = await host!.api.post<CallDto>('/api/calls', { kind: 'VOICE', inviteeIds: guests.map((g) => g.id) });
  expect(created.status).toBe(201);
  for (const p of ps) await enter(p, created.body.id);
  return { callId: created.body.id, ps };
}
const stateFor = (p: TestPlayer, callId: string) => emitOk<CallStateDto>(p.socket, 'call:status', { callId });
const record = (callId: string) => prisma.callSession.findUniqueOrThrow({ where: { id: callId }, include: { participants: true, invitations: true } });

describe('starting a call and inviting', () => {
  it('rings friends; they join, decline or miss it', async () => {
    const [ana, ben, cat, dev] = (await people(4)) as [TestPlayer, TestPlayer, TestPlayer, TestPlayer];
    await befriend(ana, ben, cat, dev);
    const rings = [ben, cat, dev].map((p) => new EventRecorder<CallInvitationDto>(p.socket, 'call:invited'));
    const answers = new EventRecorder<CallInvitationDto>(ana.socket, 'call:invitation:updated');

    const { body: call } = await ana.api.post<CallDto>('/api/calls', { kind: 'VIDEO', inviteeIds: [ben.id, cat.id, dev.id] });
    expect(call).toMatchObject({ kind: 'VIDEO', hostId: ana.id, roomId: null, people: [] });
    const [forBen, forCat] = await Promise.all(rings.map((r) => r.next()));
    expect(forBen).toMatchObject({ callId: call.id, status: 'RINGING', inviter: { id: ana.id }, kind: 'VIDEO' });
    expect((await ben.api.get<CallInvitationDto[]>('/api/calls/invitations')).body).toHaveLength(1);

    await enter(ana, call.id);
    const joined = await enter(ben, call.id);
    expect(joined.participantIds).toEqual([ana.id, ben.id]);
    await answers.next((i) => i.id === forBen!.id && i.status === 'ACCEPTED');
    await cat.api.post(`/api/calls/invitations/${forCat!.id}/decline`);
    await answers.next((i) => i.id === forCat!.id && i.status === 'DECLINED');

    // Dev lets it ring out: a missed call that still lets them in.
    await Promise.all([callsService.sweep(later(RING_MS)), callsService.sweep(later(RING_MS))]);
    await answers.next((i) => i.invitee.id === dev.id && i.status === 'MISSED');
    const missed = (await dev.api.get<NotificationListDto>('/api/notifications')).body.items.filter((n) => n.type === 'MISSED_CALL');
    expect(missed.map((n) => n.data)).toEqual([{ callId: call.id }]);
    expect((await enter(dev, call.id)).participantIds).toHaveLength(3);
  });

  it('refuses strangers, uninvited people and too many rings', async () => {
    const { callId, ps } = await callOf(2);
    const [ana, ben] = ps as [TestPlayer, TestPlayer];
    const [stranger, eli] = (await people(2)) as [TestPlayer, TestPlayer];
    expect((await stranger.api.post(`/api/calls/${callId}/token`)).body.error.code).toBe('CALL_NOT_ALLOWED');
    expect((await stranger.api.get(`/api/calls/${callId}`)).status).toBe(403);
    expect(await emitAck(stranger.socket, 'call:join', { callId })).toMatchObject({ ok: false, error: { code: 'CALL_NOT_ALLOWED' } });
    expect((await ana.api.post(`/api/calls/${callId}/invitations`, { userId: stranger.id })).body.error.code).toBe('NOT_FRIENDS');
    expect((await ana.api.post('/api/calls', { inviteeIds: [stranger.id] })).status).toBe(403);

    // Any participant may invite their own friends; the same ring is not doubled.
    await befriend(ben, eli);
    const ring = () => ben.api.post(`/api/calls/${callId}/invitations`, { userId: eli.id });
    expect((await ring()).status).toBe(201);
    const [invitee] = (await ring()).body.invitees;
    expect(invitee).toMatchObject({ user: { id: eli.id }, status: 'RINGING' });
    await eli.api.post(`/api/calls/invitations/${invitee!.invitationId}/decline`);
    expect((await ring()).body.error.code).toBe('CALL_INVITE_LIMIT');
  });

  it('brings a new friend into a running call without touching the others', async () => {
    const { callId, ps } = await callOf(2);
    const [, ben] = ps as [TestPlayer, TestPlayer];
    const [gus] = (await people(1)) as [TestPlayer];
    await befriend(ben, gus);
    const seenByBen = new EventRecorder<CallStateDto>(ben.socket, 'call:state');
    await ben.api.post(`/api/calls/${callId}/invitations`, { userId: gus.id });
    await seenByBen.next((s) => s.call?.invitees[0]?.user.id === gus.id);
    await enter(gus, callId);
    const full = await seenByBen.next((s) => s.participantIds.length === 3);
    expect(full.call?.people.map((p) => p.status)).toEqual(['connected', 'connected', 'connected']);
  });
});

describe('call lifecycle', () => {
  it('stays open for the last person, passes the host role on, and ends when everyone left', async () => {
    const { callId, ps } = await callOf(3);
    const [ana, ben, cat] = ps as [TestPlayer, TestPlayer, TestPlayer];
    await emitOk(ana.socket, 'call:leave', { callId });
    expect((await stateFor(ben, callId)).call?.hostId).toBe(ben.id); // the longest in the call
    await emitOk(ben.socket, 'call:leave', { callId });

    // One person left: nothing ends the call, however long it takes.
    await callsService.sweep(later(24 * 60 * 60_000));
    const alone = await stateFor(cat, callId);
    expect(alone.participantIds).toEqual([cat.id]);
    expect(alone.call?.hostId).toBe(cat.id);
    // A friend who left can come back, and does not take the host role back.
    await enter(ana, callId);
    expect((await stateFor(ana, callId)).call?.hostId).toBe(cat.id);

    await emitOk(ana.socket, 'call:leave', { callId });
    await emitOk(cat.socket, 'call:leave', { callId });
    expect(await record(callId)).toMatchObject({ endReason: 'ALL_LEFT' });
    expect(admin.deleted).toEqual([callRoomName(callId)]);
    expect((await ana.api.post(`/api/calls/${callId}/token`)).body.error.code).toBe('CALL_ENDED');
  });

  it('keeps a lost connection for the grace period, then lets it go', async () => {
    const { callId, ps } = await callOf(2);
    const [ana, ben] = ps as [TestPlayer, TestPlayer];
    const seenByBen = new EventRecorder<CallStateDto>(ben.socket, 'call:state');
    ana.socket.disconnect();
    const lost = await seenByBen.next((s) => s.participantIds.length === 1);
    expect(lost.call?.people.find((p) => p.user.id === ana.id)?.status).toBe('reconnecting');
    expect(lost.call?.hostId).toBe(ana.id); // no handover yet

    const back = await connectSocket(server.url, ana.auth.accessToken);
    expect((await emitOk<CallStateDto>(back, 'call:join', { callId })).participantIds).toHaveLength(2);
    back.disconnect();
    await expect.poll(async () => (await stateFor(ben, callId)).participantIds).toEqual([ben.id]);
    await callsService.sweep(later(GRACE_MS));
    const after = await stateFor(ben, callId);
    expect(after.call?.people).toHaveLength(1);
    expect(after.call?.hostId).toBe(ben.id);

    ben.socket.disconnect();
    await expect.poll(async () => (await record(callId)).participants.every((p) => p.status === 'LEFT' || p.lostAt)).toBe(true);
    expect((await record(callId)).endedAt).toBeNull();
    await callsService.sweep(later(GRACE_MS));
    expect((await record(callId)).endedAt).not.toBeNull();
  });

  it('stops ringing when the caller gives up before anyone joins', async () => {
    const [ana, ben] = (await people(2)) as [TestPlayer, TestPlayer];
    await befriend(ana, ben);
    const { body: call } = await ana.api.post<CallDto>('/api/calls', { inviteeIds: [ben.id] });
    const forBen = new EventRecorder<CallInvitationDto>(ben.socket, 'call:invitation:updated');
    await emitOk(ana.socket, 'call:leave', { callId: call.id });
    expect((await forBen.next()).status).toBe('CLOSED');
    expect((await ben.api.get('/api/calls/invitations')).body).toEqual([]);
  });

  it('keeps the call when another tab takes over, and allows one call per person', async () => {
    const [ana, ben, cat] = (await people(3)) as [TestPlayer, TestPlayer, TestPlayer];
    await befriend(ana, ben, cat);
    const { body: first } = await ana.api.post<CallDto>('/api/calls', {});
    await enter(ana, first.id);
    // The old tab is told by LiveKit before the new one has announced itself.
    await ana.api.post(`/api/calls/${first.id}/token`);
    await emitOk(ana.socket, 'call:leave', { callId: first.id, replaced: true });
    const tab = await connectSocket(server.url, ana.auth.accessToken);
    expect((await emitOk<CallStateDto>(tab, 'call:join', { callId: first.id })).participantIds).toEqual([ana.id]);

    const ended = new EventRecorder<CallEndedPayload>(tab, 'call:ended');
    const { body: second } = await ben.api.post<CallDto>('/api/calls', { inviteeIds: [ana.id] });
    await enter(ben, second.id);
    await enter(ana, second.id);
    expect(await ended.next()).toEqual({ callId: first.id, roomId: null, reason: 'JOINED_ELSEWHERE' });
    expect((await record(first.id)).endedAt).not.toBeNull();
    expect((await stateFor(ana, second.id)).participantIds).toHaveLength(2);
    tab.disconnect();
  });

  it('gives simultaneous joins and leaves one consistent result', async () => {
    const { callId, ps } = await callOf(4);
    const [ana, ...rest] = ps;
    await Promise.all([ana!, ...rest.slice(0, 2)].map((p) => emitOk(p.socket, 'call:leave', { callId })));
    const last = rest[2]!;
    expect((await stateFor(last, callId)).call).toMatchObject({ hostId: last.id, people: [{ user: { id: last.id } }] });
    const { room, members } = await (async () => {
      const members = await people(3);
      return { room: await setupRoom(members), members };
    })();
    const ids = await Promise.all(members.map((m) => m.api.post<CallTokenDto>(`/api/calls/rooms/${room.id}/token`)));
    expect(new Set(ids.map((r) => r.body.callId)).size).toBe(1);
  });
});

describe('host controls', () => {
  it('only the host can remove, lock, restrict inviting and end', async () => {
    const { callId, ps } = await callOf(3);
    const [ana, ben, cat] = ps as [TestPlayer, TestPlayer, TestPlayer];
    for (const res of [
      await ben.api.post(`/api/calls/${callId}/remove`, { userId: cat.id }),
      await ben.api.patch(`/api/calls/${callId}`, { locked: true }),
      await ben.api.post(`/api/calls/${callId}/end`),
    ]) {
      expect(res.body.error.code).toBe('NOT_CALL_HOST');
    }

    const endedForCat = new EventRecorder<CallEndedPayload>(cat.socket, 'call:ended');
    await ana.api.post(`/api/calls/${callId}/remove`, { userId: cat.id });
    expect((await endedForCat.next()).reason).toBe('REMOVED');
    await expect.poll(() => admin.removed).toContainEqual([callRoomName(callId), cat.id]);
    expect((await cat.api.post(`/api/calls/${callId}/token`)).body.error.code).toBe('CALL_NOT_ALLOWED');

    // Only a new invitation from the host lets them back in.
    await befriend(ben, cat);
    expect((await ben.api.post(`/api/calls/${callId}/invitations`, { userId: cat.id })).status).toBe(403);
    expect((await ana.api.post(`/api/calls/${callId}/invitations`, { userId: cat.id })).status).toBe(201);
    await enter(cat, callId);

    const [gus] = (await people(1)) as [TestPlayer];
    await befriend(ben, gus);
    await ana.api.patch(`/api/calls/${callId}`, { invitePolicy: 'HOST' });
    expect((await ben.api.post(`/api/calls/${callId}/invitations`, { userId: gus.id })).body.error.code).toBe('NOT_CALL_HOST');
    await ana.api.patch(`/api/calls/${callId}`, { invitePolicy: 'EVERYONE' });
    await ben.api.post(`/api/calls/${callId}/invitations`, { userId: gus.id });
    await ana.api.patch(`/api/calls/${callId}`, { locked: true });
    expect((await gus.api.post(`/api/calls/${callId}/token`)).body.error.code).toBe('CALL_LOCKED');

    const endedForBen = new EventRecorder<CallEndedPayload>(ben.socket, 'call:ended');
    await ana.api.post(`/api/calls/${callId}/end`);
    expect((await endedForBen.next()).reason).toBe('ENDED');
    expect(await record(callId)).toMatchObject({ endReason: 'HOST_ENDED' });
  });

  it('refuses the seventeenth person', async () => {
    const { callId, ps } = await callOf(2);
    const extras = await Promise.all(
      Array.from({ length: 14 }, (_, i) =>
        prisma.user.create({ data: { email: `x${i}@example.test`, username: `extra${i}`, displayName: `Extra ${i}`, passwordHash: 'x' } }),
      ),
    );
    const [late] = (await people(1)) as [TestPlayer];
    await befriend(ps[0]!, late);
    await ps[0]!.api.post(`/api/calls/${callId}/invitations`, { userId: late.id });
    await prisma.callParticipant.createMany({ data: extras.map((u) => ({ callId, userId: u.id, status: 'JOINED' as const, connectedAt: new Date() })) });
    expect((await late.api.post(`/api/calls/${callId}/token`)).body.error.code).toBe('CALL_FULL');
  });
});

describe('agreement with LiveKit', () => {
  it('disconnects people who should not be there and notices who is gone', async () => {
    const { callId, ps } = await callOf(3);
    const [ana, ben, cat] = ps as [TestPlayer, TestPlayer, TestPlayer];
    await ana.api.post(`/api/calls/${callId}/remove`, { userId: cat.id });
    admin.removed = [];
    await prisma.callParticipant.updateMany({ where: { callId }, data: { connectedAt: new Date(Date.now() - 60_000) } });
    // Cat reconnected with a token that was still valid; Ben's media is gone.
    admin.present.set(callRoomName(callId), [ana.id, cat.id]);
    await callsService.reconcile();
    expect(admin.removed).toEqual([[callRoomName(callId), cat.id]]);
    expect((await stateFor(ana, callId)).call?.people.find((p) => p.user.id === ben.id)?.status).toBe('reconnecting');

    admin.present.set(callRoomName(callId), [ana.id, ben.id]);
    await callsService.reconcile();
    expect((await stateFor(ana, callId)).participantIds).toHaveLength(2);
  });

  it('keeps calls across an API restart', async () => {
    const { callId, ps } = await callOf(2);
    const [ana, ben] = ps as [TestPlayer, TestPlayer];
    callsService.reset();
    expect(await callsService.resume()).toBe(1);
    expect((await stateFor(ana, callId)).participantIds).toEqual([]);
    await emitOk(ana.socket, 'call:join', { callId });
    // Ben's socket has not come back, but LiveKit still has them.
    admin.present.set(callRoomName(callId), [ana.id, ben.id]);
    await callsService.sweep(later(GRACE_MS));
    expect((await stateFor(ana, callId)).participantIds).toHaveLength(2);
  });
});

describe('calls and games stay apart', () => {
  it('leaving the call does not touch the game, and finishing the game does not touch the call', async () => {
    const ps = await people(2);
    const [ana, ben] = ps as [TestPlayer, TestPlayer];
    const room = await setupRoom(ps);
    const { sessionId } = (await ana.api.post<{ sessionId: string }>(`/api/rooms/${room.id}/start`)).body;
    for (const p of ps) await emitOk(p.socket, 'call:join', { roomId: room.id });
    const { callId } = await emitOk<CallStateDto>(ana.socket, 'call:status', { roomId: room.id });

    await emitOk(ben.socket, 'call:leave', { callId });
    const session = (await ana.api.get<SessionDto>(`/api/sessions/${sessionId}`)).body;
    expect(session.status).toBe('ACTIVE');
    expect(session.players.every((p) => p.status === 'ACTIVE')).toBe(true);

    await enter(ben, callId!);
    await ben.api.post(`/api/sessions/${sessionId}/leave`);
    await expect.poll(async () => (await ana.api.get<SessionDto>(`/api/sessions/${sessionId}`)).body.status).toBe('COMPLETED');
    expect((await stateFor(ana, callId!)).participantIds).toHaveLength(2);
  });
});

describe('blocking', () => {
  it('ends the friendship and stops requests, search and ringing in both directions', async () => {
    const [ana, ben] = (await people(2)) as [TestPlayer, TestPlayer];
    await befriend(ana, ben);
    await ana.api.post('/api/calls', { inviteeIds: [ben.id] });
    const forBen = new EventRecorder<CallInvitationDto>(ben.socket, 'call:invitation:updated');
    expect((await ana.api.request('PUT', `/api/blocks/${ben.id}`)).status).toBe(204);
    expect((await forBen.next()).status).toBe('CANCELLED');
    expect((await ana.api.get<UserSummary[]>('/api/blocks')).body.map((u) => u.id)).toEqual([ben.id]);
    expect((await ben.api.get<UserSummary[]>('/api/blocks')).body).toEqual([]);

    for (const [from, to] of [[ana, ben], [ben, ana]] as const) {
      expect((await from.api.get<FriendsOverviewDto>('/api/friends')).body.friends).toEqual([]);
      expect((await from.api.post('/api/friends/requests', { username: to.username })).body.error.code).toBe('BLOCKED');
      expect((await from.api.post('/api/calls', { inviteeIds: [to.id] })).body.error.code).toBe('BLOCKED');
      expect((await from.api.get<UserSummary[]>(`/api/users/search?q=${to.username}`)).body.map((u) => u.id)).not.toContain(to.id);
    }
    await ana.api.delete(`/api/blocks/${ben.id}`);
    expect((await ben.api.post('/api/friends/requests', { username: ana.username })).status).toBe(201);
  });

  it('warns about a blocked person in the call before joining', async () => {
    const { callId, ps } = await callOf(3);
    const [ana, ben, cat] = ps as [TestPlayer, TestPlayer, TestPlayer];
    await emitOk(cat.socket, 'call:leave', { callId });
    await cat.api.request('PUT', `/api/blocks/${ben.id}`);
    const preview = (await cat.api.get<CallPreviewDto>(`/api/calls/${callId}`)).body;
    expect(preview.blockedIds).toEqual([ben.id]);
    expect(preview.call.people.map((p) => p.user.id)).toEqual([ana.id, ben.id]);
  });
});
