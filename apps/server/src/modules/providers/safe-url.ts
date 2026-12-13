import { lookup as dnsLookup } from 'node:dns/promises';
import { isIP } from 'node:net';

export type Lookup = (host: string) => Promise<{ address: string }[]>;

export const defaultLookup: Lookup = (host) => dnsLookup(host, { all: true, verbatim: true });

/**
 * Shape check for an admin-entered OpenAI-compatible base URL: https, a real
 * hostname (no IP literals, no localhost/internal names), no credentials,
 * query or fragment. Returns the normalised URL or an error for the admin.
 */
export function checkBaseUrl(raw: string): { url: string } | { error: string } {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return { error: 'Base URL must be a full https:// URL' };
  }
  if (u.protocol !== 'https:') return { error: 'Base URL must use https://' };
  if (u.username || u.password) return { error: 'Base URL must not contain credentials' };
  if (u.search || u.hash) return { error: 'Base URL must not have ? or # parts' };
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (isIP(host)) return { error: 'Use a hostname, not an IP address' };
  if (
    !host.includes('.') ||
    host === 'localhost' ||
    /\.(localhost|local|internal|intranet|lan|home|corp)$/.test(host)
  ) {
    return { error: 'Base URL must be a public hostname' };
  }
  if (u.port && u.port !== '443') return { error: 'Base URL must use the standard https port' };
  if (raw.length > 300) return { error: 'Base URL is too long' };
  return { url: `${u.origin}${u.pathname.replace(/\/+$/, '')}` };
}

/** True for loopback, private, link-local, CGNAT, multicast and other non-public ranges. */
export function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a = 0, b = 0] = ip.split('.').map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  const v6 = ip.toLowerCase();
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(v6);
  if (mapped?.[1]) return isPrivateAddress(mapped[1]);
  return (
    v6 === '::' ||
    v6 === '::1' ||
    v6.startsWith('fc') ||
    v6.startsWith('fd') ||
    v6.startsWith('fe8') ||
    v6.startsWith('fe9') ||
    v6.startsWith('fea') ||
    v6.startsWith('feb') ||
    v6.startsWith('ff')
  );
}

/** Resolves the host and refuses if any address is non-public (SSRF guard). */
export async function assertPublicHost(url: string, lookup: Lookup = defaultLookup): Promise<void> {
  const host = new URL(url).hostname;
  let addrs: { address: string }[];
  try {
    addrs = await lookup(host);
  } catch {
    throw new Error('host does not resolve');
  }
  if (addrs.length === 0 || addrs.some((a) => isPrivateAddress(a.address))) {
    throw new Error('host is not public');
  }
}
