import type { preValidationAsyncHookHandler } from 'fastify';
import { tooManyRequests, unauthorized } from '../lib/errors.js';
import type { ActiveSessions } from '../modules/stt/active-sessions.js';
import type { UsageService } from '../modules/usage/usage.service.js';

/**
 * Cost control before any provider is called. Use after requireUser.
 * 429 `busy` if the user already has a live dictation, 429 `quota_exceeded`
 * if today's audio minutes are used up. Sets request.quota.
 */
export function requireQuota(deps: {
  usage: UsageService;
  active: ActiveSessions;
}): preValidationAsyncHookHandler {
  return async (req) => {
    const user = req.user;
    if (!user) throw unauthorized();
    if (user.isDev) return;
    if (deps.active.count(user.id) > 0) throw tooManyRequests('busy');
    const remainingMs = await deps.usage.remainingTodayMs(user);
    if (remainingMs <= 0) throw tooManyRequests('quota_exceeded');
    req.quota = { remainingMs };
  };
}
