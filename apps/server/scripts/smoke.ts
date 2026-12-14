/**
 * End-to-end smoke test against a running server with real providers.
 * Streams a 16-bit mono PCM WAV in real time, like the desktop app does.
 *
 *   npx tsx --env-file=.env scripts/smoke.ts <file.wav> [natural|professional|casual|email]
 *
 * Uses APP_API_TOKEN from the env and SMOKE_URL (default ws://127.0.0.1:3000).
 * This makes paid Deepgram (and Groq, if a style is given) calls.
 */
import { readFileSync } from 'node:fs';
import WebSocket from 'ws';

const [file, style] = process.argv.slice(2);
const token = process.env.APP_API_TOKEN;
const base = process.env.SMOKE_URL ?? 'ws://127.0.0.1:3000';
if (!file || !token) {
  console.error('usage: tsx --env-file=.env scripts/smoke.ts <file.wav> [style]');
  process.exit(2);
}

function readWav(path: string): { rate: number; pcm: Buffer } {
  const buf = readFileSync(path);
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('not a WAV file');
  }
  let off = 12;
  let rate = 0;
  while (off + 8 <= buf.length) {
    const id = buf.toString('ascii', off, off + 4);
    const size = buf.readUInt32LE(off + 4);
    if (id === 'fmt ') {
      const fmt = buf.readUInt16LE(off + 8);
      const channels = buf.readUInt16LE(off + 10);
      rate = buf.readUInt32LE(off + 12);
      const bits = buf.readUInt16LE(off + 22);
      if (fmt !== 1 || channels !== 1 || bits !== 16) throw new Error('need 16-bit mono PCM WAV');
    } else if (id === 'data') {
      return { rate, pcm: buf.subarray(off + 8, off + 8 + size) };
    }
    off += 8 + size + (size % 2);
  }
  throw new Error('no data chunk');
}

const { rate, pcm } = readWav(file);
const chunkBytes = Math.round(rate * 0.04) * 2; // 40 ms
const t0 = performance.now();
const ms = () => `${Math.round(performance.now() - t0)}ms`.padStart(7);

const ws = new WebSocket(`${base}/v1/stt/stream`, {
  headers: { Authorization: `Bearer ${token}` },
});
ws.on('unexpected-response', (_req, res) => {
  console.error(`handshake rejected: HTTP ${res.statusCode}`);
  process.exit(1);
});
ws.on('error', (e) => {
  console.error(`socket error: ${e.message}`);
  process.exit(1);
});

let stopAt = 0;
ws.on('open', async () => {
  console.log(`${ms()} connected; streaming ${(pcm.length / 2 / rate).toFixed(1)}s @ ${rate} Hz`);
  ws.send(
    JSON.stringify({ type: 'start', sampleRate: rate, language: 'en', enhance: style ?? null }),
  );
  for (let i = 0; i < pcm.length; i += chunkBytes) {
    ws.send(pcm.subarray(i, i + chunkBytes));
    await new Promise((r) => setTimeout(r, 40));
  }
  stopAt = performance.now();
  ws.send(JSON.stringify({ type: 'stop' }));
  console.log(`${ms()} stop sent`);
});

ws.on('message', (data) => {
  const msg = JSON.parse(String(data)) as { type: string; [k: string]: unknown };
  if (msg.type === 'partial') console.log(`${ms()} partial: ${String(msg.text)}`);
  else if (msg.type === 'final') {
    console.log(`${ms()} final (+${Math.round(performance.now() - stopAt)}ms after stop)`);
    console.log(`   raw:      ${String(msg.raw)}`);
    console.log(`   text:     ${String(msg.text)}`);
    console.log(
      `   enhanced: ${String(msg.enhanced)}${msg.warning ? ` (${String(msg.warning)})` : ''}`,
    );
  } else console.log(`${ms()} ${JSON.stringify(msg)}`);
});
ws.on('close', () => process.exit(0));
