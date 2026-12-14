'use server';

import { headers } from 'next/headers';

import {
  suggestGpaRange,
  type GpaCalculationAssistantOutput,
} from '@/ai/flows/gpa-calculation-assistant';
import {
  MAX_REASONING_LENGTH,
  MAX_SUGGESTED_RANGE_LENGTH,
  capOutputText,
  createRateLimiter,
  isAccessTokenValid,
  isValidGrades,
  toSafeErrorMessage,
} from '@/lib/gpa-assistant-guard';

type ActionResult<T> = {
  output: T | null;
  error: { message: string } | null;
};

export type GpaSuggestionRequest = {
  grades: string;
  accessToken: string;
};

// Per-IP and global caps protect the AI quota/cost even if callers rotate
// IPs. The deployment runs a single instance (apphosting.yaml), so an
// in-memory limiter is effective; move to a shared store if scaled out.
const perIpLimiter = createRateLimiter({ limit: 5, windowMs: 60_000 });
const globalLimiter = createRateLimiter({ limit: 60, windowMs: 60_000 });

async function clientKey(): Promise<string> {
  const headerList = await headers();
  const forwardedFor = headerList.get('x-forwarded-for');
  if (forwardedFor) return forwardedFor.split(',')[0].trim() || 'unknown';
  return headerList.get('x-real-ip')?.trim() || 'unknown';
}

export async function getGpaSuggestion(
  input: GpaSuggestionRequest
): Promise<ActionResult<GpaCalculationAssistantOutput>> {
  // Fail-closed authentication: the app has no user-auth system, so the
  // assistant requires the server-configured access token. When
  // GPA_ASSISTANT_ACCESS_TOKEN is not configured, every call is rejected.
  if (
    !isAccessTokenValid(
      input?.accessToken,
      process.env.GPA_ASSISTANT_ACCESS_TOKEN
    )
  ) {
    return {
      output: null,
      error: { message: 'The GPA assistant is not available.' },
    };
  }

  if (!isValidGrades(input?.grades)) {
    return {
      output: null,
      error: {
        message:
          'Please enter a comma-separated list of grades (e.g. A, B+, C-), at most 200 characters.',
      },
    };
  }

  const key = await clientKey();
  if (!perIpLimiter.tryAcquire(key) || !globalLimiter.tryAcquire('global')) {
    return {
      output: null,
      error: {
        message: 'Too many requests. Please wait a minute and try again.',
      },
    };
  }

  try {
    const result = await suggestGpaRange({ grades: input.grades.trim() });
    return {
      output: {
        suggestedGpaRange: capOutputText(
          result.suggestedGpaRange,
          MAX_SUGGESTED_RANGE_LENGTH
        ),
        reasoning: capOutputText(result.reasoning, MAX_REASONING_LENGTH),
      },
      error: null,
    };
  } catch (error) {
    // Log server-side only; never leak provider/internal error details.
    console.error('Error in getGpaSuggestion:', error);
    return { output: null, error: { message: toSafeErrorMessage(error) } };
  }
}
