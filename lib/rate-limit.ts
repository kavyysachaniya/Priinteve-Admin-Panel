// A small limiter for public forms. It's per server instance, so it slows abuse rather than
// guaranteeing an exact count across a deployment.

const MAX_KEYS = 5000;
const hits = new Map<string, { count: number; resetAt: number }>();

/** True if this request is allowed. */
export function rateLimit(key: string, limit: number, windowMs: number, now = Date.now()): boolean {
  if (hits.size > MAX_KEYS) hits.clear();
  const entry = hits.get(key);
  if (!entry || entry.resetAt <= now) {
    hits.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  entry.count += 1;
  return entry.count <= limit;
}
