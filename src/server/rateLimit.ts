/**
 * Fixed-window limiter: at most `limit` calls per `windowMs` for one key.
 * In-process memory is enough for the single dev API process.
 * shortcut: counters live in one process and sweep only above 1,000 keys, upgrade to a
 * shared store (Redis, or express-rate-limit) when the API runs on more than one instance.
 */
export function createRateLimiter(limit: number, windowMs: number) {
  const hits = new Map<string, { count: number; resetAt: number }>();

  return (key: string, now = Date.now()): boolean => {
    if (hits.size > 1000) {
      for (const [entryKey, entry] of hits) if (now >= entry.resetAt) hits.delete(entryKey);
    }

    const current = hits.get(key);
    if (!current || now >= current.resetAt) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return true;
    }
    if (current.count >= limit) return false;
    current.count += 1;
    return true;
  };
}
