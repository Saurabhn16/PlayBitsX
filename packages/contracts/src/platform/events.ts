/**
 * Platform-owned Socket.IO events. Game modules own `<gameId>:*` events and
 * declare them in their own contracts (see ./games/<id>).
 */
export const PlatformEvents = {
  presence: {
    /** server → client: a friend's presence changed */
    update: 'presence:update',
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
  },
  session: {
    subscribe: 'session:subscribe',
    unsubscribe: 'session:unsubscribe',
    sync: 'session:sync',
    started: 'session:started',
    playerLeft: 'session:player:left',
    ended: 'session:ended',
  },
  chat: {
    send: 'chat:send',
    message: 'chat:message',
  },
} as const;

/** Every namespace the platform owns. Game ids may not collide with these. */
export const PLATFORM_EVENT_NAMESPACES = Object.keys(PlatformEvents);
