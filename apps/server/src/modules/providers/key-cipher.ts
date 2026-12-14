import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

/** One stored provider key. Only last4 is ever shown to admins. */
export type EncryptedKey = {
  ciphertext: string;
  iv: string;
  tag: string;
  last4: string;
  updatedAt: string;
};

export type KeyCipher = {
  encrypt(provider: string, plain: string, now?: Date): EncryptedKey;
  /** Throws if the data, provider binding or secret don't match. */
  decrypt(provider: string, key: EncryptedKey): string;
};

export class KeySecretError extends Error {}

/**
 * AES-256-GCM with a 32-byte secret from PROVIDER_KEYS_SECRET (base64). The
 * provider id is authenticated data, so a stored Groq key can't be replayed
 * as another provider's key.
 */
export function createKeyCipher(secretBase64: string): KeyCipher {
  const secret = Buffer.from(secretBase64, 'base64');
  if (secret.length !== 32) {
    throw new KeySecretError('PROVIDER_KEYS_SECRET must be 32 bytes, base64-encoded');
  }
  const aad = (provider: string) => Buffer.from(`voice-provider-key:v1:${provider}`);

  return {
    encrypt(provider, plain, now = new Date()) {
      const iv = randomBytes(12);
      const c = createCipheriv('aes-256-gcm', secret, iv);
      c.setAAD(aad(provider));
      const ciphertext = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
      return {
        ciphertext: ciphertext.toString('base64'),
        iv: iv.toString('base64'),
        tag: c.getAuthTag().toString('base64'),
        last4: plain.slice(-4),
        updatedAt: now.toISOString(),
      };
    },
    decrypt(provider, key) {
      const d = createDecipheriv('aes-256-gcm', secret, Buffer.from(key.iv, 'base64'));
      d.setAAD(aad(provider));
      d.setAuthTag(Buffer.from(key.tag, 'base64'));
      return Buffer.concat([d.update(Buffer.from(key.ciphertext, 'base64')), d.final()]).toString(
        'utf8',
      );
    },
  };
}
