import { antigravityChatBillingSource } from '@/components/provider-accounts/antigravity-chat-billing-words'
import type {
  ProviderRateLimits,
  RateLimitWindow
} from '../../../../../shared/agent-usage/rate-limits/rate-limit-types'
import { formatCursorUsageBucketLabel } from '../../../../../shared/agent-usage/rate-limits/cursor-usage-buckets'
import {
  formatResetCreditsAvailableLabel,
  type ResetCreditUnsupportedRuntime
} from '../accounts/CodexResetCredits'
import { useIntlLocale, useTranslate, type Translate } from '@/i18n/use-translate'
import {
  getProviderDisplayName,
  hasUsageData
} from '../../../../../shared/agent-usage/display/usage-provider-windows'
import { usageAfterReset } from '../../../../../shared/agent-usage/display/usage-after-reset'
import { isCodexUsageSignInRequired } from '../../../../../shared/agent-accounts/codex/codex-auth-errors'
import { formatRateLimitUserFacingError } from '../../../../../shared/agent-usage/status-copy/rate-limit-user-facing-error'
import {
  getProviderUsageErrorMessage,
  getProviderUsageStatusLabel
} from '../../../../../shared/agent-usage/status-copy/usage-error-copy'
import { isMuseUsageNotReported } from '../../../../../shared/agent-usage/status-copy/usage-waiting-for-cli'
import {
  getDisplayedUsagePercentage,
  type UsagePercentageDisplay
} from '../../../../../shared/agent-usage/display/usage-percentage-display'
import { useResetCountdownClock } from '@/components/status-bar/usage/useResetCountdownClock'
import { recomputeOn } from '@/lib/recompute-on'
import { ProviderExtraUsageSection } from './provider-extra-usage-section'
import { PrepaidBalanceDetails } from './PrepaidBalanceDetails'
import { ProviderUsageErrorMessage } from './provider-usage-error-message'
import {
  formatResetCreditExpiry,
  formatTimeAgo,
  getWindowSections,
  ProviderIcon
} from './provider-usage-labels'
import { formatResetsInCaption } from './usage-reset-caption'
import { getEarlierReadingLabel } from '../../../../../shared/agent-usage/status-copy/earlier-reading-copy'
import { STRONG_USAGE_TRACK_CLASS } from './usage-health-tone'
import { UsageBar, UsageValue } from './usage-meter'
import { formatUsagePercentageLabel } from './usage-percentage-label'
import { formatBlockedUsageReason } from './usage-blocked-reason'
import { usageResetTimes } from '../../../../../shared/agent-usage/rate-limits/without-reset-windows'
import { getBlockedUsageWindows } from '../../../../../shared/agent-usage/rate-limits/rate-limit-spent-windows'
import { getUsageWindowPace, type UsagePace } from '#shared/agent-usage/display/usage-pace'
import { formatUsageLimitResetClock } from '#shared/agent-session/failures/agent-session-usage-limit'

function formatUsagePace(
  pace: UsagePace,
  windowMinutes: number,
  now: number,
  intlLocale: string,
  t: Translate
): string {
  if (pace.runsOutAt === null) {
    return t('statusBar.usage.paceLasts', 'On pace to last until the reset')
  }
  // Why: one percent of a week is over an hour, so a time to the minute would overclaim.
  const step = (windowMinutes >= 24 * 60 ? 60 : 5) * 60_000
  const rounded = Math.floor(pace.runsOutAt / step) * step
  const at = rounded > now ? rounded : pace.runsOutAt
  return t('statusBar.usage.paceRunsOut', 'At this pace, runs out around {{time}}', {
    time: formatUsageLimitResetClock(at, now, intlLocale, { short: true })
  })
}

// Tooltips invert the theme; use background text tokens for legible primary and secondary content.

function ProviderRateLimitWindowSection({
  window,
  label,
  textClass,
  mutedClass,
  emptyBarClass,
  usagePercentageDisplay,
  now,
  pace,
  blockedReason
}: {
  window: RateLimitWindow | null
  label: string
  textClass: string
  mutedClass: string
  emptyBarClass: string
  usagePercentageDisplay: UsagePercentageDisplay
  now: number
  pace: UsagePace | null
  /** Set while a spent window blocks this one; null once that window's known reset has passed. */
  blockedReason?: string | null
}): React.JSX.Element | null {
  const t = useTranslate()
  const intlLocale = useIntlLocale()
  if (!window) {
    return null
  }
  const caption = formatResetsInCaption(window.resetsAt, now, intlLocale, t)
  const evenUsePercent = pace && pace.elapsedShare * 100
  const evenUseLabel =
    evenUsePercent === null
      ? undefined
      : t('statusBar.usage.evenUse', 'Even use by now: {{usage}}', {
          usage: formatUsagePercentageLabel(evenUsePercent, usagePercentageDisplay, t)
        })

  return (
    <div
      className={`space-y-1.5 ${blockedReason !== undefined ? 'opacity-50' : ''}`}
      data-usage-window={label}
      title={blockedReason ?? undefined}
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="min-w-0 truncate">
          <span className={`font-semibold ${textClass}`}>
            {formatCursorUsageBucketLabel(label, t)}
          </span>
          {caption ? <span className={mutedClass}>{` · ${caption}`}</span> : null}
        </span>
        <UsageValue
          usedPercent={window.usedPercent}
          display={usagePercentageDisplay}
          className={`shrink-0 font-semibold ${textClass}`}
        />
      </div>
      {/* Why: fill follows the selected percentage; only this card colors it by consumption. */}
      <div className="relative" title={evenUseLabel}>
        <UsageBar
          usedPercent={window.usedPercent}
          display={usagePercentageDisplay}
          tone={blockedReason !== undefined ? 'plain' : 'health'}
          className="h-[6px] w-full"
          trackClassName={emptyBarClass}
        />
        {evenUsePercent === null ? null : (
          <span
            data-usage-even-use
            className={`absolute -inset-y-[3px] w-0.5 -translate-x-1/2 rounded-full bg-current ${textClass}`}
            style={{
              left: `${getDisplayedUsagePercentage(evenUsePercent, usagePercentageDisplay)}%`
            }}
          >
            <span className="sr-only">{evenUseLabel}</span>
          </span>
        )}
      </div>
      {pace ? (
        <div data-usage-pace className={pace.runsOutAt === null ? mutedClass : textClass}>
          {formatUsagePace(pace, window.windowMinutes, now, intlLocale, t)}
        </div>
      ) : null}
    </div>
  )
}

export function ProviderPanel({
  p: reading,
  inverted = false,
  className,
  showResetCredits = true,
  usagePercentageDisplay = 'used',
  embedded = false,
  headerAction,
  refreshButton,
  usageSignInHint
}: {
  p: ProviderRateLimits | null
  inverted?: boolean
  className?: string
  showResetCredits?: boolean
  usagePercentageDisplay?: UsagePercentageDisplay
  /** Inside an account card that already names the provider; tracks must contrast with the card. */
  embedded?: boolean
  /** Rendered at the right of the provider name line, e.g. the Used/Left column toggle. */
  headerAction?: React.ReactNode
  refreshButton?: React.ReactNode
  usageSignInHint?: string
}): React.JSX.Element {
  const t = useTranslate()
  const intlLocale = useIntlLocale()
  const now = useResetCountdownClock(reading ? usageResetTimes(reading) : [], true, !embedded)
  const p = reading && usageAfterReset(reading, now)
  const signInRequired = p?.status === 'error' && isCodexUsageSignInRequired(p)
  const windowSections = p && !signInRequired ? getWindowSections(p, t) : []
  const blocked = p ? getBlockedUsageWindows(p) : null
  const textClass = inverted ? 'text-background' : 'text-foreground'
  const mutedClass = inverted ? 'text-background/60' : 'text-muted-foreground'
  const faintClass = inverted ? 'text-background/50' : 'text-muted-foreground/80'
  const dividerClass = inverted ? 'border-background/15' : 'border-border/70'
  const emptyBarClass = inverted
    ? 'bg-background/20'
    : embedded
      ? STRONG_USAGE_TRACK_CLASS
      : 'bg-muted'

  if (!p) {
    return (
      <span className={`text-xs ${mutedClass}`}>
        {t('auto.components.status.bar.tooltip.6d6df77f41', 'No data available')}
      </span>
    )
  }

  const name = getProviderDisplayName(p.provider)

  if (p.status === 'unavailable') {
    return (
      <div className={`text-xs ${className ?? 'w-full'}`}>
        {embedded ? null : (
          <div className={`flex items-center gap-1.5 font-medium ${textClass}`}>
            <ProviderIcon provider={p.provider} />
            {name}
          </div>
        )}
        <div className={mutedClass}>
          {antigravityChatBillingSource(p.usageMetadata?.chatBilledMethod, t)?.detail ||
            formatRateLimitUserFacingError(p.error, t) ||
            t('auto.components.status.bar.tooltip.1292d4f2ee', 'Unavailable')}
        </div>
      </div>
    )
  }

  if (p.status === 'error' && (signInRequired || !hasUsageData(p))) {
    return (
      <div className={`text-xs ${className ?? 'w-full'}`}>
        {embedded ? null : (
          <div className="flex items-center justify-between gap-2">
            <div className={`flex items-center gap-1.5 font-medium ${textClass}`}>
              <ProviderIcon provider={p.provider} />
              {name}
            </div>
            {refreshButton}
          </div>
        )}
        <div className={embedded ? undefined : 'mt-2'}>
          <ProviderUsageErrorMessage
            label={getProviderUsageStatusLabel(p, t)}
            message={usageSignInHint ?? getProviderUsageErrorMessage(p, t)}
            detail={signInRequired ? (p.error ?? undefined) : undefined}
            inverted={inverted}
          />
        </div>
      </div>
    )
  }

  const hasOwnStatusCopy =
    p.usageMetadata?.refreshNeedsGhSetup ||
    isMuseUsageNotReported(p) ||
    (p.provider === 'deepseek' && p.usageMetadata?.failureKind === 'stale-token')
  const updatedAt = p.updatedAt
  // Why: both labels read Date.now(); recomputeOn ties React Compiler's cache to the clock tick.
  const updatedAgo = updatedAt
    ? t('auto.components.status.bar.tooltip.updatedAgo', 'Updated {{time}}', {
        time: recomputeOn([now], () => formatTimeAgo(updatedAt, t))
      })
    : t('auto.components.status.bar.tooltip.notYetUpdated', 'Not yet updated')
  // Older hosts still report Claude resets.
  const rawResetCount =
    showResetCredits && p.provider !== 'claude' ? (p.rateLimitResetCredits?.availableCount ?? 0) : 0
  const resetCreditCount = rawResetCount > 0 ? rawResetCount : null
  const resetCreditUnsupported: ResetCreditUnsupportedRuntime | undefined =
    p.provider === 'antigravity'
      ? 'antigravity'
      : p.usageMetadata?.readingAccount?.runtime === 'wsl'
        ? 'wsl'
        : undefined
  const resetCreditExpiry =
    resetCreditCount !== null
      ? recomputeOn([now], () =>
          formatResetCreditExpiry(p.rateLimitResetCredits?.nextExpiresAt, resetCreditCount, t)
        )
      : null

  return (
    <div className={`${className ?? 'w-full'} space-y-3 text-xs`}>
      {!embedded ? (
        <div>
          <div className="flex items-center justify-between gap-2">
            <div className={`flex items-center gap-1.5 text-[13px] font-medium ${textClass}`}>
              <ProviderIcon provider={p.provider} />
              {name}
            </div>
            {headerAction}
          </div>
          <div className={`flex items-center gap-1 ${faintClass}`}>
            {getEarlierReadingLabel(p, t, intlLocale) ?? updatedAgo}
            {refreshButton}
          </div>
          {resetCreditCount !== null ? (
            <div className={mutedClass}>
              {resetCreditUnsupported
                ? formatResetCreditsAvailableLabel(resetCreditCount, resetCreditUnsupported, t)
                : t(
                    'auto.components.status.bar.tooltip.rateLimitResetsAvailable',
                    '{{count}} resets available',
                    {
                      count: resetCreditCount,
                      defaultValue_one: '{{count}} reset available'
                    }
                  )}
            </div>
          ) : null}
          {resetCreditExpiry ? <div className={faintClass}>{resetCreditExpiry}</div> : null}
        </div>
      ) : null}

      {embedded ? null : <div className={`border-t ${dividerClass}`} />}

      {windowSections.map((s) => (
        <ProviderRateLimitWindowSection
          key={s.label}
          window={s.window}
          label={s.label}
          textClass={textClass}
          mutedClass={mutedClass}
          emptyBarClass={emptyBarClass}
          usagePercentageDisplay={usagePercentageDisplay}
          now={now}
          pace={s.window && !blocked?.has(s.window) ? getUsageWindowPace(p, s.window, now) : null}
          blockedReason={
            s.window && blocked?.has(s.window)
              ? formatBlockedUsageReason(p, blocked.get(s.window), now, t)
              : undefined
          }
        />
      ))}

      {p.extraUsage ? (
        <ProviderExtraUsageSection
          balance={p.extraUsage}
          provider={p.provider}
          textClass={textClass}
          mutedClass={mutedClass}
          faintClass={faintClass}
          emptyBarClass={emptyBarClass}
          usagePercentageDisplay={usagePercentageDisplay}
        />
      ) : null}

      {p.prepaidBalance ? (
        <PrepaidBalanceDetails
          balance={p.prepaidBalance}
          textClass={textClass}
          mutedClass={mutedClass}
          faintClass={faintClass}
        />
      ) : null}

      {p.error ? (
        <ProviderUsageErrorMessage
          label={hasOwnStatusCopy ? getProviderUsageStatusLabel(p, t) : undefined}
          message={
            hasOwnStatusCopy
              ? getProviderUsageErrorMessage(p, t)
              : formatRateLimitUserFacingError(p.error, t)
          }
          stale={hasUsageData(p)}
          inverted={inverted}
        />
      ) : null}
    </div>
  )
}
