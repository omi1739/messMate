/**
 * Lightweight in-memory rate limiter for auth and signup endpoints.
 *
 * Uses a bounded Map so an IP-spray attack cannot exhaust server memory. In a
 * single-instance self-hosted deployment this blocks brute-force bursts; on a
 * multi-instance deployment, pair with edge/proxy rate limiting.
 */

const MAX_BUCKETS = 10_000;
const buckets = new Map();

function pruneExpired(now) {
  if (buckets.size < MAX_BUCKETS) return;
  for (const [key, entry] of buckets) {
    if (entry.resetAt <= now) buckets.delete(key);
  }
  // If still full under heavy spray, drop oldest entries (Map preserves insertion order).
  while (buckets.size >= MAX_BUCKETS) {
    const oldest = buckets.keys().next().value;
    if (oldest === undefined) break;
    buckets.delete(oldest);
  }
}

/**
 * Checks whether a key is currently blocked without incrementing it, or
 * consumes one attempt when `consume` is true.
 */
export function checkRateLimit(key, { limit = 10, windowMs = 15 * 60 * 1000, consume = true } = {}) {
  const now = Date.now();
  const existing = buckets.get(key);

  if (!existing || existing.resetAt <= now) {
    if (!consume) return { allowed: true, remaining: limit, retryAfterSeconds: 0 };
    pruneExpired(now);
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: Math.max(0, limit - 1), retryAfterSeconds: 0 };
  }

  if (existing.count >= limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  if (consume) {
    existing.count += 1;
  }

  return {
    allowed: true,
    remaining: Math.max(0, limit - existing.count),
    retryAfterSeconds: 0,
  };
}

export function resetRateLimit(key) {
  buckets.delete(key);
}

/** Best-effort client IP extraction from Request or Next.js Headers. */
export function requestIp(headersLike) {
  if (!headersLike || typeof headersLike.get !== "function") return "unknown";
  const forwarded = headersLike.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim() || "unknown";
  return (
    headersLike.get("x-real-ip") ??
    headersLike.get("cf-connecting-ip") ??
    "unknown"
  );
}

