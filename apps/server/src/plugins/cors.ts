import fp from 'fastify-plugin';
import cors from '@fastify/cors';

export type CorsOptions = {
  /** Exact origins allowed to call the API from a browser (dashboard, desktop webview). */
  origins: string[];
};

export default fp<CorsOptions>(
  async (app, opts) => {
    const allowed = new Set(opts.origins);
    await app.register(cors, {
      // Requests without an Origin (desktop Rust client, curl, health pings) are not CORS.
      origin: (origin, cb) => cb(null, origin === undefined || allowed.has(origin)),
      methods: ['GET', 'POST', 'PATCH', 'OPTIONS'],
      allowedHeaders: ['authorization', 'content-type'],
      credentials: false,
      maxAge: 600,
    });
  },
  { name: 'cors' },
);
