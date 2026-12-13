import { describe, expect, it } from 'vitest';
import { requireRole } from '../../src/middleware/require-role.js';
import { AppError } from '../../src/lib/errors.js';
import { DEV_USER } from '../../src/modules/auth/auth.types.js';
import { ALICE } from '../helpers/fakes.js';

const run = async (user: unknown) => {
  try {
    await requireRole('admin').call(null as never, { user } as never, null as never);
    return 200;
  } catch (e) {
    return e instanceof AppError ? e.statusCode : 500;
  }
};

describe('requireRole', () => {
  const base = { id: ALICE, email: null, plan: 'free', isDev: false };
  it('401 without a user, 403 for users and dev, passes admins', async () => {
    expect(await run(null)).toBe(401);
    expect(await run({ ...base, role: 'user' })).toBe(403);
    expect(await run({ ...DEV_USER })).toBe(403);
    expect(await run({ ...base, role: 'admin' })).toBe(200);
  });
});
