import fp from 'fastify-plugin';
import { AppError, codeForStatus } from '../lib/errors.js';

/**
 * Error and 404 handlers for the whole app. Clients only ever see
 * `{ "error": "<code>" }`, plus a `detail` an AppError wrote on purpose for
 * them; internals are logged server-side (5xx only).
 */
export default fp(
  async (app) => {
    app.setErrorHandler((err, req, reply) => {
      if (err instanceof AppError) {
        const body = err.detail ? { error: err.code, detail: err.detail } : { error: err.code };
        return reply.code(err.statusCode).send(body);
      }
      const raw = (err as { statusCode?: unknown }).statusCode;
      const status = typeof raw === 'number' && raw >= 400 && raw < 600 ? raw : 500;
      if (status >= 500) req.log.error({ err }, 'request failed');
      return reply.code(status).send({ error: codeForStatus(status) });
    });

    app.setNotFoundHandler((_req, reply) => reply.code(404).send({ error: 'not_found' }));
  },
  { name: 'errors' },
);
