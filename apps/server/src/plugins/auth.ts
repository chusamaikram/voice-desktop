import fp from 'fastify-plugin';

/** Declares the per-request auth slots. Filled by middleware/require-user. */
export default fp(
  async (app) => {
    app.decorateRequest('user', null);
    app.decorateRequest('quota', null);
  },
  { name: 'auth' },
);
