import { describe, expect, it } from 'vitest';
import { loginRateKey } from './auth.routes';

describe('loginRateKey', () => {
  it('keys login attempts by client IP and normalized account name', () => {
    expect(loginRateKey('1.2.3.4', { identifier: '  Alice ' })).toBe('1.2.3.4|alice');
    expect(loginRateKey('1.2.3.4', { identifier: 'bob' })).not.toBe(loginRateKey('1.2.3.4', { identifier: 'alice' }));
    expect(loginRateKey('5.6.7.8', { identifier: 'alice' })).not.toBe(loginRateKey('1.2.3.4', { identifier: 'alice' }));
  });

  it('tolerates missing or malformed bodies', () => {
    expect(loginRateKey(undefined, undefined)).toBe('unknown|');
    expect(loginRateKey('1.2.3.4', { identifier: 42 })).toBe('1.2.3.4|');
    expect(loginRateKey('1.2.3.4', { identifier: 'x'.repeat(500) })).toHaveLength('1.2.3.4|'.length + 64);
  });
});
