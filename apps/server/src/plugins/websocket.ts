import fp from 'fastify-plugin';
import websocket from '@fastify/websocket';

/** Max size of one WebSocket frame from the desktop (audio chunks are ~1-4 KB). */
export const MAX_WS_PAYLOAD = 64 * 1024;

export default fp(
  async (app) => {
    await app.register(websocket, { options: { maxPayload: MAX_WS_PAYLOAD } });
  },
  { name: 'websocket' },
);
