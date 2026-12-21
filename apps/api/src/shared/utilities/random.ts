import { randomBytes, randomInt } from 'node:crypto';

/** Cryptographically strong uniform number in [0, 1). */
export function secureRandom(): number {
  return randomInt(0, 2 ** 32) / 2 ** 32;
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I

export function randomCode(length: number, alphabet = CODE_ALPHABET): string {
  let code = '';
  for (let i = 0; i < length; i++) code += alphabet[randomInt(0, alphabet.length)];
  return code;
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}
