/**
 * Live dictations per user, to cap concurrency (cost control). In memory:
 * correct for one server instance; move to Redis/Postgres before scaling out.
 */
export class ActiveSessions {
  private readonly counts = new Map<string, number>();

  constructor(private readonly maxPerUser = 1) {}

  count(userId: string): number {
    return this.counts.get(userId) ?? 0;
  }

  /** Returns a release function, or null if the user is at the limit. */
  tryAcquire(userId: string): (() => void) | null {
    const n = this.count(userId);
    if (n >= this.maxPerUser) return null;
    this.counts.set(userId, n + 1);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const left = this.count(userId) - 1;
      if (left <= 0) this.counts.delete(userId);
      else this.counts.set(userId, left);
    };
  }
}
