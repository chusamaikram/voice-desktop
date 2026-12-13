import { describe, expect, it } from 'vitest';
import {
  assertPublicHost,
  checkBaseUrl,
  isPrivateAddress,
} from '../../../src/modules/providers/safe-url.js';

describe('custom base URL checks', () => {
  it('accepts public https URLs and normalises them', () => {
    expect(checkBaseUrl('https://api.example.com/v1/')).toEqual({
      url: 'https://api.example.com/v1',
    });
  });

  it.each([
    'http://api.example.com/v1',
    'https://127.0.0.1/v1',
    'https://[::1]/v1',
    'https://10.0.0.5/v1',
    'https://localhost/v1',
    'https://metadata.internal/v1',
    'https://intranet/v1',
    'https://user:pass@api.example.com/v1',
    'https://api.example.com/v1?x=1',
    'https://api.example.com:8443/v1',
    'not a url',
  ])('rejects %s', (url) => {
    expect(checkBaseUrl(url)).toHaveProperty('error');
  });

  it('classifies private and public addresses', () => {
    for (const ip of [
      '127.0.0.1',
      '10.1.2.3',
      '172.16.0.1',
      '192.168.1.1',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '::1',
      'fd00::1',
      'fe80::1',
      '::ffff:10.0.0.1',
    ]) {
      expect(isPrivateAddress(ip), ip).toBe(true);
    }
    for (const ip of ['8.8.8.8', '1.1.1.1', '2606:4700::1111']) {
      expect(isPrivateAddress(ip), ip).toBe(false);
    }
  });

  it('refuses a public-looking name that resolves to a private address (DNS rebinding)', async () => {
    const privateDns = async () => [{ address: '169.254.169.254' }];
    await expect(assertPublicHost('https://evil.example.com/v1', privateDns)).rejects.toThrow();
    const mixed = async () => [{ address: '8.8.8.8' }, { address: '10.0.0.1' }];
    await expect(assertPublicHost('https://evil.example.com/v1', mixed)).rejects.toThrow();
    const ok = async () => [{ address: '8.8.8.8' }];
    await expect(assertPublicHost('https://api.example.com/v1', ok)).resolves.toBeUndefined();
  });
});
