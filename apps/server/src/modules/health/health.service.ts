/** A dependency the server needs before it can take traffic (e.g. the database). */
export type ReadinessCheck = { name: string; check: () => Promise<boolean> };

export type Liveness = { status: 'ok'; uptime: number; version: string };
export type Readiness = { ready: boolean; failed: string[] };

export type HealthServiceOptions = {
  version: string;
  checks: ReadinessCheck[];
  /** Readiness result is reused for this long, so frequent pings cost nothing. */
  cacheMs?: number;
  checkTimeoutMs?: number;
  now?: () => number;
  uptime?: () => number;
};

export type HealthService = {
  liveness(): Liveness;
  readiness(): Promise<Readiness>;
};

const withTimeout = (p: Promise<boolean>, ms: number) =>
  Promise.race([
    p.catch(() => false),
    new Promise<boolean>((resolve) => setTimeout(() => resolve(false), ms).unref()),
  ]);

export function createHealthService(opts: HealthServiceOptions): HealthService {
  const cacheMs = opts.cacheMs ?? 30_000;
  const timeoutMs = opts.checkTimeoutMs ?? 2_000;
  const now = opts.now ?? Date.now;
  const uptime = opts.uptime ?? (() => process.uptime());
  let cached: { at: number; result: Readiness } | null = null;

  return {
    liveness: () => ({ status: 'ok', uptime: Math.floor(uptime()), version: opts.version }),

    async readiness() {
      if (cached && now() - cached.at < cacheMs) return cached.result;
      const results = await Promise.all(
        opts.checks.map(async (c) => ({
          name: c.name,
          ok: await withTimeout(c.check(), timeoutMs),
        })),
      );
      const failed = results.filter((r) => !r.ok).map((r) => r.name);
      const result = { ready: failed.length === 0, failed };
      cached = { at: now(), result };
      return result;
    },
  };
}
