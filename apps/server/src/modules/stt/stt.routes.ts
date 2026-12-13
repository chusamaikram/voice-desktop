import type { FastifyPluginAsync, preValidationAsyncHookHandler } from 'fastify';
import type { Enhancer } from '../enhance/enhance.types.js';
import { DictationSession, type ServerMessage } from './stt.session.js';
import type { SttUpstreamFactory } from './stt.types.js';

export type SttRoutesOptions = {
  /** Auth hook; runs before the WebSocket upgrade. */
  authenticate: preValidationAsyncHookHandler;
  upstreamFactory: SttUpstreamFactory;
  enhancer: Enhancer | null;
  maxSessionSeconds: number;
};

const sttRoutes: FastifyPluginAsync<SttRoutesOptions> = async (app, opts) => {
  /** One WebSocket per dictation. Protocol: see stt.session.ts. */
  app.get('/stream', { websocket: true, preValidation: opts.authenticate }, (socket, req) => {
    const send = (msg: ServerMessage) => {
      if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(msg));
    };
    const session = new DictationSession({
      upstreamFactory: opts.upstreamFactory,
      enhancer: opts.enhancer,
      maxSessionMs: opts.maxSessionSeconds * 1000,
      log: req.log,
      send,
      close: () => socket.close(1000),
    });
    socket.on('message', (data, isBinary) => {
      const buf = Array.isArray(data) ? Buffer.concat(data) : Buffer.from(data as ArrayBuffer);
      if (isBinary) session.onAudio(buf);
      else session.onText(buf.toString('utf8'));
    });
    socket.on('close', () => session.onClientClose());
    socket.on('error', () => session.onClientClose());
  });
};

export default sttRoutes;
