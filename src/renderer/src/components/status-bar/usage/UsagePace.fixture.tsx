import { defineFixture } from '../../../component-fixtures/component-fixture'
import { CURSOR_MODELS_BUCKET_NAME } from '#shared/agent-usage/rate-limits/cursor-usage-buckets'
import type {
  ProviderRateLimits,
  RateLimitWindow
} from '#shared/agent-usage/rate-limits/rate-limit-types'
import type { UsagePercentageDisplay } from '#shared/agent-usage/display/usage-percentage-display'
import { AccountCard } from '@/components/settings/accounts/account-card'
import { AccountUsageDetails } from '@/components/settings/accounts/account-card-usage'
import { ProviderIdentityCard } from '../accounts/ProviderIdentityCard'
import { ProviderPanel } from './provider-usage-panel'

const NOW = Date.now()
const HOUR = 3_600_000
const DAY = 24 * HOUR
const SESSION = 300
const WEEK = 10_080

function win(
  usedPercent: number,
  windowMinutes: number,
  resetsInMs: number | null
): RateLimitWindow {
  return {
    usedPercent,
    windowMinutes,
    resetsAt: resetsInMs === null ? null : NOW + resetsInMs,
    resetDescription: null
  }
}

function claude(fields: Partial<ProviderRateLimits>): ProviderRateLimits {
  return {
    provider: 'claude',
    session: null,
    weekly: null,
    updatedAt: NOW - 30_000,
    error: null,
    status: 'ok',
    ...fields
  }
}

function panel(p: ProviderRateLimits, display: UsagePercentageDisplay = 'used', width = 420) {
  return defineFixture({
    width,
    render: () => (
      <div className="bg-popover p-4 text-popover-foreground">
        <ProviderPanel p={p} usagePercentageDisplay={display} />
      </div>
    )
  })
}

const FAST = claude({ session: win(62, SESSION, 3 * HOUR), weekly: win(71, WEEK, 4 * DAY) })
const SLOW = claude({ session: win(18, SESSION, 2 * HOUR), weekly: win(33, WEEK, 3 * DAY) })
const ALL_LIMITS = claude({
  session: win(62, SESSION, 3 * HOUR),
  weekly: win(33, WEEK, 3 * DAY),
  fableWeekly: win(88, WEEK, 3 * DAY)
})

export const fastPace = panel(FAST)
export const fastPaceLeft = panel(FAST, 'remaining')
export const slowPace = panel(SLOW)
export const justStarted = panel(
  claude({ session: win(9, SESSION, 4.8 * HOUR), weekly: win(6, WEEK, 6.5 * DAY) })
)
export const refreshFailed = panel({ ...FAST, status: 'error', error: 'Network error' })
export const oldReading = panel({ ...FAST, updatedAt: NOW - 2 * HOUR })
export const noResetTime = panel(
  claude({ session: win(62, SESSION, null), weekly: win(71, WEEK, null) })
)
export const atLimit = panel(
  claude({ session: win(40, SESSION, 3 * HOUR), weekly: win(100, WEEK, 4 * DAY) })
)
export const unusedWindow = panel(claude({ session: win(0, SESSION, 2 * HOUR) }))
export const severalNarrow = panel(ALL_LIMITS, 'used', 240)

// Cursor reports its billing cycle's start; a plain 30-day month is a stand-in, so it shows no pace.
export const billingCycle = panel({
  ...claude({}),
  provider: 'cursor',
  buckets: [
    {
      ...win(64, 44_640, 12 * DAY),
      startsAt: NOW - 19 * DAY,
      name: CURSOR_MODELS_BUCKET_NAME
    }
  ]
})
export const nominalMonth = panel({
  ...claude({}),
  provider: 'kimi',
  session: win(40, SESSION, 2 * HOUR),
  monthly: win(64, 43_200, 12 * DAY)
})

export const accountCard = defineFixture({
  width: 360,
  render: () => (
    <div className="bg-popover p-3 text-popover-foreground">
      <ProviderIdentityCard
        p={ALL_LIMITS}
        accountLabel="alpha@example.com"
        usagePercentageDisplay="used"
      />
    </div>
  )
})

export const settingsAccountDetails = defineFixture({
  width: 420,
  render: () => (
    <div className="min-h-80 bg-background p-3 text-foreground">
      <AccountCard
        title="alpha@example.com"
        active
        info={<AccountUsageDetails limits={ALL_LIMITS} />}
      />
    </div>
  ),
  interact: (frame) =>
    frame.querySelector<HTMLElement>('button[data-account-card-primary]')?.click()
})
