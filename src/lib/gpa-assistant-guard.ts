/**
 * Guard rails for the GPA assistant Server Action (SEC-2026-12-14-398).
 *
 * This module is imported only from server code ('use server' files) and
 * from the regression tests. It must never be imported by client components:
 * the access-token comparison and rate limiter belong on the server.
 */

export const MAX_GRADES_LENGTH = 200;
export const MAX_GRADE_COUNT = 50;
export const MAX_ACCESS_TOKEN_LENGTH = 256;
export const MAX_SUGGESTED_RANGE_LENGTH = 100;
export const MAX_REASONING_LENGTH = 1000;

/** One grade token: a letter grade (A, B+, C-) or a numeric score (8, 8.5). */
const GRADE_TOKEN = String.raw`(?:[A-Fa-f][+-]?|\d{1,2}(?:\.\d{1,2})?)`;

/**
 * A comma/semicolon/whitespace separated list of grade tokens and nothing
 * else. Free text (e.g. prompt-injection instructions) never matches.
 */
export const GRADES_PATTERN = new RegExp(
  String.raw`^\s*${GRADE_TOKEN}(?:\s*[,;]\s*${GRADE_TOKEN}|\s+${GRADE_TOKEN})*\s*$`
);

export function isValidGrades(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  if (value.length === 0 || value.length > MAX_GRADES_LENGTH) return false;
  if (!GRADES_PATTERN.test(value)) return false;
  const tokens = value.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length === 0 || tokens.length > MAX_GRADE_COUNT) return false;
  // Numeric scores use the 0-10 scale; reject values such as "99".
  return tokens.every((token) => {
    if (/^[A-Fa-f][+-]?$/.test(token)) return true;
    const score = Number(token);
    return Number.isFinite(score) && score >= 0 && score <= 10;
  });
}

/**
 * Fail-closed access check. The app has no user-auth system, so the GPA
 * assistant is gated by a server-side access token configured through the
 * GPA_ASSISTANT_ACCESS_TOKEN environment variable. When the variable is
 * unset/empty the feature is disabled for everyone; the token is never
 * embedded in client code and is compared in constant time.
 */
export function isAccessTokenValid(
  provided: unknown,
  expected: string | undefined
): boolean {
  if (!expected) return false;
  if (typeof provided !== 'string') return false;
  if (provided.length === 0 || provided.length > MAX_ACCESS_TOKEN_LENGTH) {
    return false;
  }
  let diff = provided.length ^ expected.length;
  const length = Math.max(provided.length, expected.length);
  for (let i = 0; i < length; i++) {
    const a = i < provided.length ? provided.charCodeAt(i) : 0;
    const b = i < expected.length ? expected.charCodeAt(i) : 0;
    diff |= a ^ b;
  }
  return diff === 0;
}

export type RateLimiter = {
  /** Returns true when the call is allowed, false when rate-limited. */
  tryAcquire: (key: string, now?: number) => boolean;
};

/** Fixed-window in-memory rate limiter (single-instance deployment). */
export function createRateLimiter(options: {
  limit: number;
  windowMs: number;
}): RateLimiter {
  const buckets = new Map<string, { count: number; windowStart: number }>();
  return {
    tryAcquire(key: string, now: number = Date.now()): boolean {
      // Opportunistically drop expired buckets so the map stays bounded.
      if (buckets.size > 10000) {
        for (const [bucketKey, bucket] of buckets) {
          if (now - bucket.windowStart >= options.windowMs) {
            buckets.delete(bucketKey);
          }
        }
      }
      const bucket = buckets.get(key);
      if (!bucket || now - bucket.windowStart >= options.windowMs) {
        buckets.set(key, { count: 1, windowStart: now });
        return true;
      }
      if (bucket.count >= options.limit) return false;
      bucket.count += 1;
      return true;
    },
  };
}

export const GENERIC_UPSTREAM_ERROR =
  'The GPA assistant is temporarily unavailable. Please try again later.';

/**
 * Map any upstream/internal failure to a generic message so provider error
 * details (quota, model, key hints, stack text) never reach the client.
 */
export function toSafeErrorMessage(_error: unknown): string {
  return GENERIC_UPSTREAM_ERROR;
}

export function capOutputText(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  return value.length > maxLength ? value.slice(0, maxLength) : value;
}
