import { describe, expect, it } from 'vitest';
import {
  buildDeepgramUrl,
  parseDeepgramMessage,
} from '../../../src/modules/stt/deepgram.client.js';

describe('parseDeepgramMessage', () => {
  it('maps Results to segments', () => {
    const raw = JSON.stringify({
      type: 'Results',
      is_final: true,
      channel: { alternatives: [{ transcript: 'hi there' }] },
    });
    expect(parseDeepgramMessage(raw)).toEqual({
      kind: 'segment',
      segment: { text: 'hi there', isFinal: true },
    });
  });
  it('treats missing is_final as interim', () => {
    const raw = JSON.stringify({
      type: 'Results',
      channel: { alternatives: [{ transcript: 'a' }] },
    });
    expect(parseDeepgramMessage(raw)).toMatchObject({ segment: { isFinal: false } });
  });
  it('maps errors and ignores others', () => {
    expect(parseDeepgramMessage('{"type":"Error","description":"bad"}')).toEqual({
      kind: 'error',
      message: 'bad',
    });
    expect(parseDeepgramMessage('{"type":"Metadata"}').kind).toBe('ignore');
    expect(parseDeepgramMessage('not json').kind).toBe('ignore');
  });
  it('builds the listen URL', () => {
    const u = new URL(buildDeepgramUrl('nova-3', 16000, 'en'));
    expect(u.host).toBe('api.deepgram.com');
    expect(u.searchParams.get('encoding')).toBe('linear16');
    expect(u.searchParams.get('sample_rate')).toBe('16000');
    expect(u.searchParams.get('interim_results')).toBe('true');
  });
});
