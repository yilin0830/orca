import type { ProviderRateLimits, RateLimitWindow } from '../rate-limits/rate-limit-types'
import { validResetAt } from '../rate-limits/rate-limit-reset-format'
import { WEEKLY_WINDOW_MINUTES } from './usage-provider-windows'

/** Past this age, a kept reading no longer stands for current usage. */
export const STALE_USAGE_READING_MS = 30 * 60_000

// Why 15%: 45 minutes of a 5h window, and a full day of a week, so a night's rest is in the average.
const MIN_ELAPSED_SHARE = 0.15

// Why only these: other lengths (Gemini's hour, a 30-day "month") are stand-ins, not real periods.
const FIXED_WINDOW_MINUTES: ReadonlySet<number> = new Set([300, WEEKLY_WINDOW_MINUTES])

export type UsagePace = {
  /** Share of the window gone at the reading (0–1), which is where even use would be. */
  elapsedShare: number
  /** When the limit is spent at the average rate so far; null when the window resets first. */
  runsOutAt: number | null
}

/** Projects a window's average use since it began; null when the inputs can't support one. */
export function estimateUsagePace({
  usedPercent,
  windowMs,
  resetsAt,
  readingAt,
  now
}: {
  usedPercent: number
  windowMs: number
  resetsAt: number
  /** When the reading was taken: elapsed time counts to here, never to `now`. */
  readingAt: number
  now: number
}): UsagePace | null {
  const displayedPercent = Math.round(usedPercent)
  if (
    ![displayedPercent, windowMs, resetsAt, readingAt, now].every(Number.isFinite) ||
    displayedPercent <= 0 ||
    displayedPercent >= 100 ||
    windowMs <= 0 ||
    resetsAt <= now ||
    now - readingAt > STALE_USAGE_READING_MS
  ) {
    return null
  }
  const startedAt = resetsAt - windowMs
  const elapsedShare = (readingAt - startedAt) / windowMs
  if (elapsedShare < MIN_ELAPSED_SHARE || elapsedShare >= 1) {
    return null
  }
  const runsOutAt = startedAt + ((readingAt - startedAt) * 100) / usedPercent
  if (runsOutAt >= resetsAt) {
    return { elapsedShare, runsOutAt: null }
  }
  // An older reading can project a time that has passed without the limit being reported spent.
  return runsOutAt > now ? { elapsedShare, runsOutAt } : null
}

/** When the window began; null when only its reset is known. */
function windowStartedAt(
  limits: ProviderRateLimits,
  window: RateLimitWindow,
  resetsAt: number
): number | null {
  if (window.startsAt !== undefined) {
    return window.startsAt
  }
  // Why: OpenCode Go calls its 5h meter rolling, so its reset doesn't say when use began to count.
  if (limits.provider === 'opencode-go' && window === limits.session) {
    return null
  }
  return FIXED_WINDOW_MINUTES.has(window.windowMinutes)
    ? resetsAt - window.windowMinutes * 60_000
    : null
}

/** Pace for one of a reading's windows; null for a kept reading or an unknown window start. */
export function getUsageWindowPace(
  limits: ProviderRateLimits,
  window: RateLimitWindow,
  now: number
): UsagePace | null {
  const resetsAt = validResetAt(window.resetsAt)
  if (resetsAt === null || limits.status === 'error' || limits.error) {
    return null
  }
  const startedAt = windowStartedAt(limits, window, resetsAt)
  return startedAt === null
    ? null
    : estimateUsagePace({
        usedPercent: window.usedPercent,
        windowMs: resetsAt - startedAt,
        resetsAt,
        readingAt: limits.updatedAt,
        now
      })
}
