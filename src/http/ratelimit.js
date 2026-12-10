/**
 * Fixed-window rate limiter keyed by client address. One process, one map; the
 * sweep keeps it from growing without bound.
 */
export function createRateLimiter({ windowMs, max, now = Date.now }) {
  const buckets = new Map();

  function hit(key) {
    const current = now();
    let bucket = buckets.get(key);

    if (!bucket || bucket.resetAt <= current) {
      bucket = { count: 0, resetAt: current + windowMs };
      buckets.set(key, bucket);
    }

    bucket.count += 1;
    const remaining = Math.max(0, max - bucket.count);
    const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - current) / 1000));

    return { allowed: bucket.count <= max, remaining, retryAfter, resetAt: bucket.resetAt };
  }

  function sweep() {
    const current = now();
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= current) buckets.delete(key);
    }
  }

  return { hit, sweep, size: () => buckets.size };
}
