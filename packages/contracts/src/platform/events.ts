/**
 * Platform-owned Socket.IO events. Game modules own `<gameId>:*` events and
 * declare them in their own contracts (see ./games/<id>).
 */
export const PlatformEvents = {
  presence: {
    /** server → client: a friend's presence changed */
    update: 'presence:update',
  },
  clock: {
    /** client → server (ack `ClockSyncDto`): server time, for skew-free countdowns */
    sync: 'clock:sync',
  },
  friend: {
    requestReceived: 'friend:request:received',
    requestAccepted: 'friend:request:accepted',
    removed: 'friend:removed',
  },
  notification: {
    new: 'notification:new',
  },
  matchmaking: {
    join: 'matchmaking:join',
    leave: 'matchmaking:leave',
    status: 'matchmaking:status',
    matched: 'matchmaking:matched',
  },
  invitation: {
    received: 'invitation:received',
    updated: 'invitation:updated',
  },
  room: {
    subscribe: 'room:subscribe',
    unsubscribe: 'room:unsubscribe',
    updated: 'room:updated',
    kicked: 'room:kicked',
    /** A member declined the rematch: everyone goes back to the room lobby. */
    rematchDeclined: 'room:rematch:declined',
  },
  session: {
    subscribe: 'session:subscribe',
    unsubscribe: 'session:unsubscribe',
    sync: 'session:sync',
    /** The buffered relay messages of the current canvas (late joiners, reconnects). */
    relaySync: 'session:relay:sync',
    started: 'session:started',
    playerLeft: 'session:player:left',
    /** A player's connection dropped or came back (presence, not game state). */
    playerConnection: 'session:player:connection',
    ended: 'session:ended',
  },
  call: {
    /** client → server: announce being connected to / leaving a call (by call or room id) */
    join: 'call:join',
    leave: 'call:leave',
    /** client → server: who is currently in the room's call (ack: CallStateDto) */
    status: 'call:status',
    /** server → call channel (full details) and room channel (who is there): the call changed */
    state: 'call:state',
    /** server → user: a call is over for you (removed, ended, joined another) */
    ended: 'call:ended',
    /** server → user: someone is calling you */
    invited: 'call:invited',
    /** server → inviter and invitee: an invitation was answered, missed, cancelled or closed */
    invitationUpdated: 'call:invitation:updated',
  },
  chat: {
    send: 'chat:send',
    message: 'chat:message',
  },
} as const;

/** Every namespace the platform owns. Game ids may not collide with these. */
export const PLATFORM_EVENT_NAMESPACES = Object.keys(PlatformEvents);
