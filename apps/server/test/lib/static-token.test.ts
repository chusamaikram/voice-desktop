import { describe, expect, it } from 'vitest';
import { isAuthorized } from '../../src/lib/static-token.js';
import { TOKEN } from '../helpers/index.js';

describe('isAuthorized', () => {
  it('accepts the exact bearer token', () => {
    expect(isAuthorized(`Bearer ${TOKEN}`, TOKEN)).toBe(true);
    expect(isAuthorized(`bearer ${TOKEN}`, TOKEN)).toBe(true);
  });
  it('rejects missing, malformed and wrong tokens', () => {
    expect(isAuthorized(undefined, TOKEN)).toBe(false);
    expect(isAuthorized(TOKEN, TOKEN)).toBe(false);
    expect(isAuthorized('Bearer ', TOKEN)).toBe(false);
    expect(isAuthorized(`Bearer ${TOKEN}x`, TOKEN)).toBe(false);
  });
});
