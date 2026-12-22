/** Socket.IO room names. Every socket joins its user channel on connect. */
export const channels = {
  user: (userId: string) => `user:${userId}`,
  room: (roomId: string) => `room:${roomId}`,
  call: (callId: string) => `call:${callId}`,
  session: (sessionId: string) => `session:${sessionId}`,
} as const;
