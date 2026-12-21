/**
 * Browser capability checks that do not load the LiveKit SDK, so the SDK can
 * be fetched only when a player actually joins a call.
 */
export const supportsCalls = () =>
  typeof window !== 'undefined' && typeof RTCPeerConnection !== 'undefined' && typeof navigator.mediaDevices?.getUserMedia === 'function';

export const supportsScreenShare = () =>
  typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getDisplayMedia === 'function';

/** Remote audio is mixed through Web Audio, so switching outputs needs AudioContext.setSinkId. */
export const supportsOutputSelection = () => typeof AudioContext !== 'undefined' && 'setSinkId' in AudioContext.prototype;
