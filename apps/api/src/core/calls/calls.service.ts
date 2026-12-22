import {
  ErrorCodes,
  MAX_CALL_PARTICIPANTS,
  PlatformEvents,
  type CallConfigDto,
  type CallDto,
  type CallEndedPayload,
  type CallEndedReason,
  type CallInvitationDto,
  type CallParticipantMetadata,
  type CallPreviewDto,
  type CallRef,
  type CallStateDto,
  type CallTokenDto,
  type CreateCallInput,
  type UpdateCallInput,
} from '@bitlobby/contracts';
import type { CallEndReason, CallInvitationStatus, CallParticipant, CallSession } from '@prisma/client';
import { isUniqueViolation, prisma, withTransaction, type DbTransaction, type Prisma } from '../../infrastructure/database/prisma';
import { livekit, type LivekitAdmin } from '../../infrastructure/livekit/livekit';
import { logger } from '../../infrastructure/logging/logger';
import { socketGateway } from '../../infrastructure/socket/socket.gateway';
import { KeyedTimerScheduler } from '../../infrastructure/workers/timer-scheduler';
import { channels } from '../../shared/constants/channels';
import { AppError, Errors } from '../../shared/errors/app-error';
import { KeyedMutex } from '../../shared/utilities/keyed-mutex';
import { blocksService } from '../blocks/blocks.service';
import { platformEvents } from '../events/platform-events';
import { friendsService } from '../friends/friends.service';
import { notificationsService } from '../notifications/notifications.service';
import { toUserSummary, userSummarySelect } from '../users/user.mapper';

/** How long an invitation rings before it becomes a missed call. */
export const RING_MS = 45_000;
/** How long a lost connection (or a token nobody used yet) keeps its place. */
export const GRACE_MS = 60_000;
/** After a decline, the same person cannot be rung again for this long. */
export const DECLINE_COOLDOWN_MS = 60_000;
export const MAX_RINGS_PER_CALL = 3;
/** LiveKit's list may be this much behind someone who has just connected. */
const RECONCILE_SLACK_MS = 5_000;

/** The LiveKit room of a call; the name is derived server-side only. */
export const callRoomName = (callId: string) => `bitlobby-call-${callId}`;

const callInclude = {
  participants: { include: { user: { select: userSummarySelect } } },
  invitations: { include: { invitee: { select: userSummarySelect } }, orderBy: { createdAt: 'desc' } },
} as const satisfies Prisma.CallSessionInclude;
type CallWithPeople = Prisma.CallSessionGetPayload<{ include: typeof callInclude }>;

/** Statuses that let an invited person in while the call is live. */
const OPEN_INVITATION: CallInvitationStatus[] = ['RINGING', 'MISSED'];

/** What a change must tell the outside world once it is committed. */
interface Effects {
  invitationIds: string[];
  removed: Array<{ userId: string; reason: CallEndedReason }>;
  ended: { reason: CallEndReason; userIds: string[] } | null;
}

const isConnected = (p: CallParticipant) => p.status === 'JOINED' && p.lostAt === null;
const isPending = (p: CallParticipant, now: number) => p.status === 'JOINING' && p.tokenAt !== null && p.tokenAt.getTime() > now - GRACE_MS;
const byStay = (a: CallParticipant, b: CallParticipant) => (a.connectedAt?.getTime() ?? 0) - (b.connectedAt?.getTime() ?? 0);
const callEnded = () => Errors.conflict(ErrorCodes.CALL_ENDED, 'This call has ended');

function toCallDto(call: CallWithPeople): CallDto {
  const people = call.participants.filter((p) => p.status === 'JOINED').sort(byStay);
  const present = new Set(call.participants.filter((p) => p.status === 'JOINED' || p.status === 'JOINING').map((p) => p.userId));
  const invitees = new Map<string, CallDto['invitees'][number]>();
  for (const i of call.invitations) {
    // Newest first: only the latest invitation of each person counts.
    if (present.has(i.inviteeId) || invitees.has(i.inviteeId)) continue;
    invitees.set(i.inviteeId, { invitationId: i.id, user: toUserSummary(i.invitee), inviterId: i.inviterId, status: i.status });
  }
  return {
    id: call.id,
    roomId: call.roomId,
    kind: call.kind,
    hostId: call.hostId,
    invitePolicy: call.invitePolicy,
    locked: call.locked,
    maxParticipants: MAX_CALL_PARTICIPANTS,
    startedAt: call.startedAt.toISOString(),
    people: people.map((p) => ({ user: toUserSummary(p.user), status: p.lostAt ? 'reconnecting' : 'connected' })),
    invitees: [...invitees.values()].filter((i) => i.status === 'RINGING' || i.status === 'MISSED' || i.status === 'DECLINED'),
  };
}

/** What room members see: who is there, without invitations or settings. */
function toRoomState(call: CallWithPeople): CallStateDto {
  return { callId: call.id, roomId: call.roomId, participantIds: call.participants.filter(isConnected).sort(byStay).map((p) => p.userId) };
}

const invitationInclude = {
  inviter: { select: userSummarySelect },
  invitee: { select: userSummarySelect },
  call: { select: { kind: true, participants: { where: { status: 'JOINED' }, include: { user: { select: userSummarySelect } } } } },
} as const satisfies Prisma.CallInvitationInclude;

function toInvitationDto(i: Prisma.CallInvitationGetPayload<{ include: typeof invitationInclude }>): CallInvitationDto {
  return {
    id: i.id,
    callId: i.callId,
    kind: i.call.kind,
    inviter: toUserSummary(i.inviter),
    invitee: toUserSummary(i.invitee),
    status: i.status,
    ringUntil: i.ringUntil.toISOString(),
    people: i.call.participants.map((p) => toUserSummary(p.user)),
  };
}

/**
 * Voice and video calls. A call has its own lifetime: it starts when someone
 * starts it and ends when the last person leaves (or the host ends it). It may
 * be opened from a game room, but no room or game decides when it ends, and
 * this module knows nothing about games.
 *
 * Media flows through LiveKit. This service decides who may join, issues
 * short-lived tokens, rings people, hands the host role over, and compares its
 * records with LiveKit's so a crash or a modified client cannot skew them.
 */
class CallsService {
  /** callId → userId → sockets that announced being in the call. */
  private readonly sockets = new Map<string, Map<string, Set<string>>>();
  /** socketId → callIds, for disconnect cleanup. */
  private readonly socketCalls = new Map<string, Set<string>>();
  /** Orders changes and their broadcasts per call. */
  private readonly mutex = new KeyedMutex();
  /** Wake-ups for sweep(); what is due is always read from the database. */
  private readonly timers = new KeyedTimerScheduler();
  private admin: LivekitAdmin = livekit.admin;

  /** Tests replace the LiveKit admin client. */
  setAdmin(admin: LivekitAdmin): void {
    this.admin = admin;
  }

  config(): CallConfigDto {
    return { enabled: livekit.enabled };
  }

  // ── Starting and joining ──────────────────────────────────────────

  /** Starts a call and rings the given friends. The caller still has to join it. */
  async create(userId: string, input: CreateCallInput): Promise<CallDto> {
    this.assertEnabled();
    const inviteeIds = [...new Set(input.inviteeIds)].filter((id) => id !== userId);
    for (const id of inviteeIds) await this.assertMayRing(userId, id);
    const call = await prisma.callSession.create({
      data: { hostId: userId, kind: input.kind, participants: { create: { userId, status: 'JOINING', tokenAt: new Date() } } },
    });
    if (inviteeIds.length > 0) {
      const ids = await this.change(call.id, async (tx, locked) => {
        const created: string[] = [];
        for (const id of inviteeIds) created.push(await this.ring(tx, locked, userId, id));
        return created;
      });
      await this.announceRings(ids);
    }
    this.wakeAt(`joining:${call.id}`, Date.now() + GRACE_MS);
    return this.getDto(call.id);
  }

  /** Lets someone in: checks access, stops their ringing and signs a LiveKit token. */
  async issueToken(userId: string, ref: CallRef): Promise<CallTokenDto> {
    this.assertEnabled();
    const call = await this.withLiveCall(userId, ref, async (tx, locked, fx) => {
      const row = await this.assertCanJoin(tx, locked, userId);
      const tokenAt = new Date();
      // Someone already in the call may be joining again from another tab: they keep their place.
      if (row?.status === 'JOINED') await tx.callParticipant.update({ where: { callId_userId: { callId: locked.id, userId } }, data: { tokenAt } });
      else {
        await tx.callParticipant.upsert({
          where: { callId_userId: { callId: locked.id, userId } },
          create: { callId: locked.id, userId, status: 'JOINING', tokenAt },
          update: { status: 'JOINING', tokenAt, lostAt: null },
        });
      }
      await this.answerInvitations(tx, fx, { callId: locked.id, inviteeId: userId }, 'ACCEPTED');
      return locked;
    });
    this.wakeAt(`joining:${call.id}`, Date.now() + GRACE_MS);

    const user = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { displayName: true, username: true, avatarColor: true },
    });
    const metadata: CallParticipantMetadata = { username: user.username, avatarColor: user.avatarColor };
    const roomName = callRoomName(call.id);
    const issued = await livekit.createToken({ roomName, identity: userId, name: user.displayName, metadata: JSON.stringify(metadata) });
    return {
      callId: call.id,
      roomId: call.roomId,
      url: issued.url,
      token: issued.token,
      roomName,
      identity: userId,
      expiresAt: issued.expiresAt.toISOString(),
    };
  }

  /** A client says it is connected. Idempotent: repeats from the same socket change nothing. */
  async join(userId: string, socketId: string, ref: CallRef): Promise<CallStateDto> {
    const tracked = { callId: '' };
    try {
      const call = await this.withLiveCall(userId, ref, async (tx, locked, fx) => {
        const row = await this.assertCanJoin(tx, locked, userId);
        // Tracked before the commit, so a socket that drops meanwhile is noticed by disconnect().
        this.track(locked.id, userId, socketId);
        tracked.callId = locked.id;
        const now = new Date();
        const here = { status: 'JOINED' as const, lostAt: null, tokenAt: null, leftAt: null };
        await tx.callParticipant.upsert({
          where: { callId_userId: { callId: locked.id, userId } },
          create: { callId: locked.id, userId, ...here, firstJoinedAt: now, connectedAt: now },
          update: {
            ...here,
            firstJoinedAt: row?.firstJoinedAt ?? now,
            connectedAt: row?.status === 'JOINED' && row.connectedAt ? row.connectedAt : now,
          },
        });
        await this.answerInvitations(tx, fx, { callId: locked.id, inviteeId: userId }, 'ACCEPTED');
        return locked;
      });
      await this.leaveOtherCalls(userId, call.id);
      return this.state({ callId: call.id });
    } catch (err) {
      if (tracked.callId) this.untrack(tracked.callId, userId, socketId);
      throw err;
    }
  }

  // ── Leaving ───────────────────────────────────────────────────────

  /**
   * `replaced`: another tab or device of the same person took over the call.
   * That one is about to announce itself, so the place is kept.
   */
  async leave(userId: string, socketId: string, ref: CallRef, replaced = false): Promise<CallStateDto> {
    const callId = await this.liveCallId(ref);
    if (!callId) return { callId: null, roomId: 'roomId' in ref ? ref.roomId : null, participantIds: [] };
    this.untrack(callId, userId, socketId);
    if (this.hasSockets(callId, userId)) return this.state({ callId });
    if (replaced) await this.markLost(callId, userId);
    else {
      await this.ifLive(callId, async (tx) => {
        await tx.callParticipant.updateMany({
          where: { callId, userId, status: { in: ['JOINED', 'JOINING'] } },
          data: { status: 'LEFT', leftAt: new Date(), lostAt: null, tokenAt: null },
        });
      });
    }
    return this.state({ callId });
  }

  /** A socket dropped. The place is kept for a while: the person may be reloading. */
  async disconnect(userId: string, socketId: string): Promise<void> {
    const callIds = [...(this.socketCalls.get(socketId) ?? [])];
    for (const callId of callIds) this.untrack(callId, userId, socketId);
    this.socketCalls.delete(socketId);
    await Promise.all(callIds.map((callId) => this.markLost(callId, userId)));
  }

  /** Host only: ends the call for everyone. */
  async end(userId: string, callId: string): Promise<void> {
    await this.change(callId, async (tx, call, fx) => {
      this.assertHost(call, userId);
      await this.finish(tx, call, fx, 'HOST_ENDED');
    });
  }

  /** Host only: removes someone. They need a new invitation from the host to return. */
  async removePerson(hostId: string, callId: string, userId: string): Promise<CallDto> {
    if (hostId === userId) throw Errors.validation('Leave the call instead');
    await this.change(callId, async (tx, call, fx) => {
      this.assertHost(call, hostId);
      const removed = await tx.callParticipant.updateMany({
        where: { callId, userId, status: { in: ['JOINED', 'JOINING', 'LEFT'] } },
        data: { status: 'REMOVED', leftAt: new Date(), lostAt: null, tokenAt: null },
      });
      if (removed.count === 0) throw Errors.notFound('Participant');
      fx.removed.push({ userId, reason: 'REMOVED' });
    });
    return this.getDto(callId);
  }

  async update(userId: string, callId: string, input: UpdateCallInput): Promise<CallDto> {
    await this.change(callId, async (tx, call) => {
      this.assertHost(call, userId);
      await tx.callSession.update({ where: { id: callId }, data: input });
    });
    return this.getDto(callId);
  }

  /** Someone lost their place in the game room this call was opened in. */
  async evictFromRoomCall(roomId: string, userId: string, reason: 'LEFT_ROOM' | 'KICKED'): Promise<void> {
    const callId = await this.liveCallId({ roomId });
    if (!callId) return;
    await this.ifLive(callId, async (tx, _call, fx) => {
      const out = await tx.callParticipant.updateMany({
        where: { callId, userId, status: { in: ['JOINED', 'JOINING', 'LEFT'] } },
        data: { status: 'OUT', leftAt: new Date(), lostAt: null, tokenAt: null },
      });
      await this.answerInvitations(tx, fx, { callId, inviteeId: userId }, 'CANCELLED');
      if (out.count > 0) fx.removed.push({ userId, reason });
    });
  }

  // ── Invitations ───────────────────────────────────────────────────

  async invite(inviterId: string, callId: string, inviteeId: string): Promise<CallDto> {
    await this.assertMayRing(inviterId, inviteeId);
    const id = await this.change(callId, async (tx, call) => {
      const people = await tx.callParticipant.findMany({ where: { callId } });
      if (!people.some((p) => p.userId === inviterId && p.status === 'JOINED')) {
        throw Errors.forbidden('Join the call before inviting', ErrorCodes.CALL_NOT_ALLOWED);
      }
      if (call.invitePolicy === 'HOST' && call.hostId !== inviterId) {
        throw Errors.forbidden('Only the host can invite to this call', ErrorCodes.NOT_CALL_HOST);
      }
      return this.ring(tx, call, inviterId, inviteeId);
    });
    await this.announceRings([id]);
    return this.getDto(callId);
  }

  async incoming(userId: string): Promise<CallInvitationDto[]> {
    const rows = await prisma.callInvitation.findMany({
      where: { inviteeId: userId, status: 'RINGING', ringUntil: { gt: new Date() }, call: { endedAt: null } },
      include: invitationInclude,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(toInvitationDto);
  }

  async decline(userId: string, invitationId: string): Promise<void> {
    const invitation = await prisma.callInvitation.findUnique({ where: { id: invitationId } });
    if (!invitation || invitation.inviteeId !== userId) throw Errors.notFound('Invitation');
    await this.ifLive(invitation.callId, (tx, _call, fx) => this.answerInvitations(tx, fx, { id: invitationId }, 'DECLINED'));
  }

  /** The inviter or the host takes an invitation back. */
  async cancelInvitation(userId: string, invitationId: string): Promise<void> {
    const invitation = await prisma.callInvitation.findUnique({ where: { id: invitationId } });
    if (!invitation) throw Errors.notFound('Invitation');
    await this.ifLive(invitation.callId, async (tx, call, fx) => {
      if (invitation.inviterId !== userId && call.hostId !== userId) throw Errors.notFound('Invitation');
      await this.answerInvitations(tx, fx, { id: invitationId }, 'CANCELLED');
    });
  }

  /** Blocking someone voids open invitations between the two. */
  async cancelInvitationsBetween(a: string, b: string): Promise<void> {
    const rows = await prisma.callInvitation.findMany({
      where: {
        status: { in: OPEN_INVITATION },
        OR: [
          { inviterId: a, inviteeId: b },
          { inviterId: b, inviteeId: a },
        ],
      },
      select: { id: true, callId: true },
    });
    for (const { id, callId } of rows) {
      await this.ifLive(callId, (tx, _call, fx) => this.answerInvitations(tx, fx, { id }, 'CANCELLED'));
    }
  }

  // ── Reading ───────────────────────────────────────────────────────

  async preview(userId: string, callId: string): Promise<CallPreviewDto> {
    const call = await prisma.callSession.findUnique({ where: { id: callId }, include: callInclude });
    if (!call) throw Errors.notFound('Call');
    // Who may look comes first: whether a call still runs is nobody else's business.
    await this.assertStanding(prisma, call, userId);
    if (call.endedAt) throw callEnded();
    const dto = toCallDto(call);
    const blockedIds = await blocksService.blockedAmong(
      userId,
      dto.people.map((p) => p.user.id),
    );
    return { call: dto, blockedIds };
  }

  async status(userId: string, ref: CallRef): Promise<CallStateDto> {
    if ('roomId' in ref) await this.assertRoomMember(userId, ref.roomId);
    else {
      const call = await prisma.callSession.findUnique({ where: { id: ref.callId } });
      if (!call) throw Errors.notFound('Call');
      await this.assertStanding(prisma, call, userId);
    }
    const state = await this.state(ref);
    // Details are for people in the call.
    if (!state.call?.people.some((p) => p.user.id === userId)) delete state.call;
    return state;
  }

  // ── Upkeep ────────────────────────────────────────────────────────

  /**
   * Applies everything that has become due: rings that ran out, lost
   * connections past their grace period, and calls nobody is in.
   */
  async sweep(now = new Date()): Promise<void> {
    const graceStart = new Date(now.getTime() - GRACE_MS);
    const [rings, waiting] = await Promise.all([
      prisma.callInvitation.findMany({ where: { status: 'RINGING', ringUntil: { lte: now } }, select: { id: true, callId: true } }),
      prisma.callSession.findMany({
        where: {
          endedAt: null,
          participants: { some: { OR: [{ status: 'JOINED', lostAt: { lte: graceStart } }, { status: 'JOINING', tokenAt: { lte: graceStart } }] } },
        },
        select: { id: true },
      }),
    ]);
    for (const { id, callId } of rings) {
      await this.guard('missed call', async () => {
        // Sweeps can overlap; only the one that ends the ringing notifies.
        const done = { missed: false };
        await this.ifLive(callId, async (tx, _call, fx) => {
          await this.answerInvitations(tx, fx, { id, status: 'RINGING' }, 'MISSED');
          done.missed = fx.invitationIds.includes(id);
        });
        if (done.missed) await this.notifyMissed(id);
      });
    }
    for (const { id: callId } of waiting) {
      await this.guard('lost connections', async () => {
        const present = await this.admin.listParticipants(callRoomName(callId));
        await this.ifLive(
          callId,
          async (tx) => {
            const rows = await tx.callParticipant.findMany({ where: { callId, status: { in: ['JOINED', 'JOINING'] } } });
            for (const row of rows) {
              const since = row.status === 'JOINED' ? row.lostAt : row.tokenAt;
              if (!since || since > graceStart) continue;
              const key = { callId_userId: { callId, userId: row.userId } };
              // Their media is still up even though our socket is not: they are in the call.
              if (present?.includes(row.userId)) await tx.callParticipant.update({ where: key, data: this.presentAgain(row, now) });
              else await tx.callParticipant.update({ where: key, data: { status: 'LEFT', leftAt: now, lostAt: null, tokenAt: null } });
            }
          },
          now,
        );
      });
    }
  }

  /**
   * Compares every live call with LiveKit's list of who is connected: people we
   * do not know (or removed) are disconnected, people LiveKit lost are marked
   * as reconnecting. Then sweeps.
   */
  async reconcile(): Promise<void> {
    const calls = await prisma.callSession.findMany({ where: { endedAt: null }, select: { id: true } });
    for (const { id: callId } of calls) {
      await this.guard('reconcile', async () => {
        const asked = Date.now();
        const present = await this.admin.listParticipants(callRoomName(callId));
        if (!present) return;
        const rows = await prisma.callParticipant.findMany({ where: { callId } });
        const byUser = new Map(rows.map((r) => [r.userId, r]));
        const strangers = present.filter((id) => !['JOINED', 'JOINING'].includes(byUser.get(id)?.status ?? 'OUT'));
        await Promise.all(strangers.map((id) => this.admin.removeParticipant(callRoomName(callId), id)));

        const settled = (r: CallParticipant) => (r.connectedAt?.getTime() ?? 0) < asked - RECONCILE_SLACK_MS;
        const lost = rows.filter((r) => isConnected(r) && !present.includes(r.userId) && settled(r));
        const back = rows.filter((r) => present.includes(r.userId) && (r.status === 'JOINING' || (r.status === 'JOINED' && r.lostAt)));
        if (lost.length === 0 && back.length === 0) return;
        const now = new Date();
        await this.ifLive(callId, async (tx) => {
          for (const r of lost) await tx.callParticipant.updateMany({ where: { callId, userId: r.userId, status: 'JOINED', lostAt: null }, data: { lostAt: now } });
          for (const r of back) await tx.callParticipant.updateMany({ where: { callId, userId: r.userId, status: r.status }, data: this.presentAgain(r, now) });
        });
        if (lost.length > 0) this.wakeAt(`lost:${callId}`, now.getTime() + GRACE_MS);
      });
    }
    await this.sweep();
  }

  /** After a restart nobody has announced themselves yet: everyone gets the grace period to do so. */
  async resume(): Promise<number> {
    const now = new Date();
    await prisma.callParticipant.updateMany({ where: { status: 'JOINED', lostAt: null, call: { endedAt: null } }, data: { lostAt: now } });
    const live = await prisma.callSession.count({ where: { endedAt: null } });
    if (live > 0) this.wakeAt('resume', now.getTime() + GRACE_MS);
    return live;
  }

  stopTimers(): void {
    this.timers.cancelAll();
  }

  /** Clears in-memory state (tests). */
  reset(): void {
    this.sockets.clear();
    this.socketCalls.clear();
    this.timers.cancelAll();
  }

  // ── Access ────────────────────────────────────────────────────────

  private assertEnabled(): void {
    if (!livekit.enabled) throw new AppError(503, ErrorCodes.CALLS_DISABLED, 'Voice and video calls are not configured on this server');
  }

  private assertHost(call: CallSession, userId: string): void {
    if (call.hostId !== userId) throw Errors.forbidden('Only the host of the call can do that', ErrorCodes.NOT_CALL_HOST);
  }

  /** The room must exist, be open, and the user must be a member. */
  private async assertRoomMember(userId: string, roomId: string): Promise<void> {
    const room = await prisma.gameRoom.findUnique({
      where: { id: roomId },
      select: { status: true, members: { where: { userId }, select: { userId: true } } },
    });
    if (!room) throw Errors.notFound('Room');
    if (room.status === 'CLOSED') throw Errors.conflict(ErrorCodes.ROOM_CLOSED, 'This room is closed');
    if (room.members.length === 0) throw Errors.forbidden('Only players in this room can join its call', ErrorCodes.NOT_ROOM_MEMBER);
  }

  /** Has any right to this call: is or was in it, is invited, or is a member of its room. */
  private async assertStanding(db: DbTransaction, call: CallSession, userId: string): Promise<CallParticipant | null> {
    const row = await db.callParticipant.findUnique({ where: { callId_userId: { callId: call.id, userId } } });
    if (row?.status === 'REMOVED') throw Errors.forbidden('The host removed you from this call', ErrorCodes.CALL_NOT_ALLOWED);
    if (row && row.status !== 'OUT') return row;
    const invited = await db.callInvitation.count({ where: { callId: call.id, inviteeId: userId, status: { in: OPEN_INVITATION } } });
    if (invited > 0) return row;
    const member = call.roomId
      ? await db.roomMember.count({ where: { roomId: call.roomId, userId, room: { status: { not: 'CLOSED' } } } })
      : 0;
    if (member === 0) throw Errors.forbidden('You need an invitation to join this call', ErrorCodes.CALL_NOT_ALLOWED);
    return row;
  }

  private async assertCanJoin(tx: DbTransaction, call: CallSession, userId: string): Promise<CallParticipant | null> {
    const row = await this.assertStanding(tx, call, userId);
    if (row?.status === 'JOINED' || row?.status === 'JOINING') return row;
    if (call.locked && row?.status !== 'LEFT') throw Errors.forbidden('The host locked this call', ErrorCodes.CALL_LOCKED);
    const now = Date.now();
    const people = await tx.callParticipant.findMany({ where: { callId: call.id } });
    if (people.filter((p) => p.status === 'JOINED' || isPending(p, now)).length >= MAX_CALL_PARTICIPANTS) {
      throw Errors.conflict(ErrorCodes.CALL_FULL, `This call is full (${MAX_CALL_PARTICIPANTS})`);
    }
    return row;
  }

  private async assertMayRing(inviterId: string, inviteeId: string): Promise<void> {
    if (inviterId === inviteeId) throw Errors.validation('You cannot call yourself');
    await blocksService.assertNoneBetween(inviterId, inviteeId);
    if (!(await friendsService.areFriends(inviterId, inviteeId))) {
      throw Errors.forbidden('You can only call friends', ErrorCodes.NOT_FRIENDS);
    }
  }

  // ── Changing a call ───────────────────────────────────────────────

  /**
   * The only way a call changes: one at a time per call, under a row lock.
   * Afterwards the call is settled (host handover, end when empty), and once
   * committed everyone concerned is told.
   */
  private change<T>(callId: string, fn: (tx: DbTransaction, call: CallSession, fx: Effects) => Promise<T>, now = new Date()): Promise<T> {
    return this.mutex.runExclusive(callId, async () => {
      const { value, call, fx } = await withTransaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "CallSession" WHERE "id" = ${callId} FOR UPDATE`;
        const call = await tx.callSession.findUnique({ where: { id: callId } });
        if (!call || call.endedAt) throw callEnded();
        const fx: Effects = { invitationIds: [], removed: [], ended: null };
        const value = await fn(tx, call, fx);
        if (!fx.ended) await this.settle(tx, call, fx, now);
        return { value, call, fx };
      });
      await this.afterCommit(call, fx);
      return value;
    });
  }

  /** Like change(), but a call that is already over is fine. */
  private async ifLive(callId: string, fn: (tx: DbTransaction, call: CallSession, fx: Effects) => Promise<void>, now?: Date): Promise<void> {
    try {
      await this.change(callId, fn, now);
    } catch (err) {
      if (!(err instanceof AppError) || err.code !== ErrorCodes.CALL_ENDED) throw err;
    }
  }

  /** Runs a change on a call by id, or on the room's live call (opening one if needed). */
  private async withLiveCall<T>(userId: string, ref: CallRef, fn: (tx: DbTransaction, call: CallSession, fx: Effects) => Promise<T>): Promise<T> {
    if ('callId' in ref) return this.change(ref.callId, fn);
    await this.assertRoomMember(userId, ref.roomId);
    for (let attempt = 1; ; attempt++) {
      const callId = (await this.liveCallId(ref)) ?? (await this.openRoomCall(userId, ref.roomId));
      try {
        return await this.change(callId, fn);
      } catch (err) {
        // The last person left between the lookup and the lock: open a new call.
        if (attempt >= 3 || !(err instanceof AppError) || err.code !== ErrorCodes.CALL_ENDED) throw err;
      }
    }
  }

  private async openRoomCall(userId: string, roomId: string): Promise<string> {
    try {
      const call = await prisma.callSession.create({
        data: { roomId, hostId: userId, participants: { create: { userId, status: 'JOINING', tokenAt: new Date() } } },
      });
      return call.id;
    } catch (err) {
      const existing = isUniqueViolation(err) ? await this.liveCallId({ roomId }) : null;
      if (!existing) throw err;
      return existing;
    }
  }

  private async liveCallId(ref: CallRef): Promise<string | null> {
    if ('callId' in ref) return ref.callId;
    const call = await prisma.callSession.findFirst({ where: { roomId: ref.roomId, endedAt: null }, select: { id: true } });
    return call?.id ?? null;
  }

  /** Ends an empty call; passes the host role on when the host is gone. */
  private async settle(tx: DbTransaction, call: CallSession, fx: Effects, now: Date): Promise<void> {
    const people = await tx.callParticipant.findMany({ where: { callId: call.id } });
    const joined = people.filter((p) => p.status === 'JOINED').sort(byStay);
    const pending = people.filter((p) => isPending(p, now.getTime()));
    if (joined.length === 0 && pending.length === 0) return this.finish(tx, call, fx, 'ALL_LEFT');
    if ([...joined, ...pending].some((p) => p.userId === call.hostId)) return;
    const next = joined.find(isConnected) ?? joined[0];
    if (next) await tx.callSession.update({ where: { id: call.id }, data: { hostId: next.userId } });
  }

  private async finish(tx: DbTransaction, call: CallSession, fx: Effects, reason: CallEndReason): Promise<void> {
    const now = new Date();
    const here = { callId: call.id, status: { in: ['JOINED' as const, 'JOINING' as const] } };
    const people = await tx.callParticipant.findMany({ where: here, select: { userId: true } });
    await tx.callParticipant.updateMany({ where: here, data: { status: 'LEFT', leftAt: now, lostAt: null, tokenAt: null } });
    await this.answerInvitations(tx, fx, { callId: call.id }, 'CLOSED');
    await tx.callSession.update({ where: { id: call.id }, data: { endedAt: now, endReason: reason } });
    fx.ended = { reason, userIds: people.map((p) => p.userId) };
  }

  /** Moves the matching open invitations to a final (or missed) status. */
  private async answerInvitations(tx: DbTransaction, fx: Effects, where: Prisma.CallInvitationWhereInput, status: CallInvitationStatus): Promise<void> {
    const open = await tx.callInvitation.findMany({ where: { AND: [where, { status: { in: OPEN_INVITATION } }] }, select: { id: true } });
    if (open.length === 0) return;
    const ids = open.map((i) => i.id);
    await tx.callInvitation.updateMany({ where: { id: { in: ids } }, data: { status, respondedAt: new Date() } });
    fx.invitationIds.push(...ids);
  }

  /** Creates (or finds) a ringing invitation. Returns its id. */
  private async ring(tx: DbTransaction, call: CallSession, inviterId: string, inviteeId: string): Promise<string> {
    if (call.locked) throw Errors.forbidden('The host locked this call', ErrorCodes.CALL_LOCKED);
    const people = await tx.callParticipant.findMany({ where: { callId: call.id } });
    const row = people.find((p) => p.userId === inviteeId);
    if (row?.status === 'JOINED') throw Errors.conflict(ErrorCodes.CONFLICT, 'They are already in this call');
    if (row?.status === 'REMOVED') {
      if (call.hostId !== inviterId) throw Errors.forbidden('The host removed this person from the call', ErrorCodes.CALL_NOT_ALLOWED);
      await tx.callParticipant.update({ where: { callId_userId: { callId: call.id, userId: inviteeId } }, data: { status: 'OUT' } });
    }
    const now = Date.now();
    if (people.filter((p) => p.status === 'JOINED' || isPending(p, now)).length >= MAX_CALL_PARTICIPANTS) {
      throw Errors.conflict(ErrorCodes.CALL_FULL, `This call is full (${MAX_CALL_PARTICIPANTS})`);
    }
    const earlier = await tx.callInvitation.findMany({ where: { callId: call.id, inviteeId }, orderBy: { createdAt: 'desc' } });
    const latest = earlier[0];
    if (latest?.status === 'RINGING') return latest.id;
    if (earlier.length >= MAX_RINGS_PER_CALL) {
      throw new AppError(429, ErrorCodes.CALL_INVITE_LIMIT, "You've already rung them several times. They can still join if they were invited");
    }
    if (latest?.status === 'DECLINED' && latest.respondedAt && latest.respondedAt.getTime() > now - DECLINE_COOLDOWN_MS) {
      throw new AppError(429, ErrorCodes.CALL_INVITE_LIMIT, 'They just declined. Try again in a minute');
    }
    const created = await tx.callInvitation.create({ data: { callId: call.id, inviterId, inviteeId, ringUntil: new Date(now + RING_MS) } });
    this.wakeAt(`ring:${created.id}`, now + RING_MS);
    return created.id;
  }

  /** One call per person: joining one leaves any other. */
  private async leaveOtherCalls(userId: string, callId: string): Promise<void> {
    const others = await prisma.callParticipant.findMany({
      where: { userId, callId: { not: callId }, status: { in: ['JOINED', 'JOINING'] }, call: { endedAt: null } },
      select: { callId: true },
    });
    for (const other of others) {
      await this.ifLive(other.callId, async (tx, _call, fx) => {
        await tx.callParticipant.updateMany({
          where: { callId: other.callId, userId, status: { in: ['JOINED', 'JOINING'] } },
          data: { status: 'LEFT', leftAt: new Date(), lostAt: null, tokenAt: null },
        });
        fx.removed.push({ userId, reason: 'JOINED_ELSEWHERE' });
      });
    }
  }

  private async markLost(callId: string, userId: string): Promise<void> {
    const now = new Date();
    await this.ifLive(callId, async (tx) => {
      if (this.hasSockets(callId, userId)) return; // back already
      await tx.callParticipant.updateMany({ where: { callId, userId, status: 'JOINED', lostAt: null }, data: { lostAt: now } });
    });
    this.wakeAt(`lost:${callId}:${userId}`, now.getTime() + GRACE_MS);
  }

  private presentAgain(row: CallParticipant, now: Date) {
    return { status: 'JOINED' as const, lostAt: null, tokenAt: null, firstJoinedAt: row.firstJoinedAt ?? now, connectedAt: row.connectedAt ?? now };
  }

  // ── Telling people ────────────────────────────────────────────────

  private async getDto(callId: string): Promise<CallDto> {
    const call = await prisma.callSession.findUnique({ where: { id: callId }, include: callInclude });
    if (!call) throw Errors.notFound('Call');
    if (call.endedAt) throw callEnded();
    return toCallDto(call);
  }

  private async state(ref: CallRef): Promise<CallStateDto> {
    const where = 'callId' in ref ? { id: ref.callId, endedAt: null } : { roomId: ref.roomId, endedAt: null };
    const call = await prisma.callSession.findFirst({ where, include: callInclude });
    if (!call) return { callId: null, roomId: 'roomId' in ref ? ref.roomId : null, participantIds: [] };
    return { ...toRoomState(call), call: toCallDto(call) };
  }

  private async afterCommit(call: CallSession, fx: Effects): Promise<void> {
    for (const { userId, reason } of fx.removed) {
      this.sockets.get(call.id)?.delete(userId);
      socketGateway.leaveUser(userId, channels.call(call.id));
      socketGateway.toUser(userId, PlatformEvents.call.ended, { callId: call.id, roomId: call.roomId, reason } satisfies CallEndedPayload);
    }
    if (fx.ended) {
      this.sockets.delete(call.id);
      if (fx.ended.reason === 'HOST_ENDED') {
        const payload: CallEndedPayload = { callId: call.id, roomId: call.roomId, reason: 'ENDED' };
        socketGateway.toUsers(fx.ended.userIds, PlatformEvents.call.ended, payload);
      }
      if (call.roomId) {
        const empty: CallStateDto = { callId: null, roomId: call.roomId, participantIds: [] };
        socketGateway.toChannel(channels.room(call.roomId), PlatformEvents.call.state, empty);
      }
    } else {
      const state = await this.state({ callId: call.id });
      socketGateway.toChannel(channels.call(call.id), PlatformEvents.call.state, state);
      if (call.roomId) {
        const { call: _details, ...summary } = state;
        socketGateway.toChannel(channels.room(call.roomId), PlatformEvents.call.state, summary);
      }
    }
    if (fx.invitationIds.length > 0) {
      const rows = await prisma.callInvitation.findMany({ where: { id: { in: fx.invitationIds } }, include: invitationInclude });
      for (const row of rows) socketGateway.toUsers([row.inviterId, row.inviteeId], PlatformEvents.call.invitationUpdated, toInvitationDto(row));
    }
    if (fx.ended) await this.admin.deleteRoom(callRoomName(call.id));
    else await Promise.all(fx.removed.map(({ userId }) => this.admin.removeParticipant(callRoomName(call.id), userId)));
  }

  private async announceRings(invitationIds: string[]): Promise<void> {
    const rows = await prisma.callInvitation.findMany({ where: { id: { in: invitationIds }, status: 'RINGING' }, include: invitationInclude });
    for (const row of rows) socketGateway.toUser(row.inviteeId, PlatformEvents.call.invited, toInvitationDto(row));
  }

  private async notifyMissed(invitationId: string): Promise<void> {
    const row = await prisma.callInvitation.findUnique({ where: { id: invitationId }, include: invitationInclude });
    if (row?.status !== 'MISSED') return;
    await notificationsService.notify(row.inviteeId, {
      type: 'MISSED_CALL',
      title: 'Missed call',
      body: `${row.inviter.displayName} called you`,
      data: { callId: row.callId },
    });
  }

  // ── Sockets and timers ────────────────────────────────────────────

  private track(callId: string, userId: string, socketId: string): void {
    const users = this.sockets.get(callId) ?? new Map<string, Set<string>>();
    this.sockets.set(callId, users);
    users.set(userId, (users.get(userId) ?? new Set<string>()).add(socketId));
    this.socketCalls.set(socketId, (this.socketCalls.get(socketId) ?? new Set<string>()).add(callId));
  }

  private untrack(callId: string, userId: string, socketId: string): void {
    this.socketCalls.get(socketId)?.delete(callId);
    const users = this.sockets.get(callId);
    const sockets = users?.get(userId);
    sockets?.delete(socketId);
    if (sockets?.size === 0) users!.delete(userId);
    if (users?.size === 0) this.sockets.delete(callId);
  }

  private hasSockets(callId: string, userId: string): boolean {
    return (this.sockets.get(callId)?.get(userId)?.size ?? 0) > 0;
  }

  private wakeAt(key: string, at: number): void {
    this.timers.schedule(key, at + 50, () => this.guard('sweep', () => this.sweep()));
  }

  /** Upkeep must go on when one call fails. */
  private async guard(what: string, task: () => Promise<void>): Promise<void> {
    try {
      await task();
    } catch (err) {
      logger.error({ err, what }, 'call upkeep failed');
    }
  }
}

export const callsService = new CallsService();

export function registerCallSubscribers(): void {
  // Being kicked from a room ends your place in the call that was opened there. Leaving does
  // not, except in a quick match, whose call is between strangers.
  platformEvents.on('room.memberRemoved', async ({ roomId, userId, reason }) => {
    if (reason !== 'KICKED') {
      const room = await prisma.gameRoom.findUnique({ where: { id: roomId }, select: { origin: true } });
      if (room?.origin !== 'MATCHMAKING') return;
    }
    await callsService.evictFromRoomCall(roomId, userId, reason === 'KICKED' ? 'KICKED' : 'LEFT_ROOM');
  });
  platformEvents.on('user.blocked', ({ blockerId, blockedId }) => callsService.cancelInvitationsBetween(blockerId, blockedId));
}
