import fp from 'fastify-plugin';
import rateLimit from '@fastify/rate-limit';

export type SecurityOptions = {
  /** Requests per IP per minute across the API. Routes can opt out (health). */
  rateLimitMax: number;
};

/** Cross-cutting request protection, registered once for every route. */
export default fp<SecurityOptions>(
  async (app, opts) => {
    await app.register(rateLimit, {
      global: true,
      max: opts.rateLimitMax,
      timeWindow: '1 minute',
      // injectWS (tests) has no socket address; behind Render, trustProxy fills req.ip.
      keyGenerator: (req) => req.ip || 'unknown',
    });
  },
  { name: 'security' },
);
