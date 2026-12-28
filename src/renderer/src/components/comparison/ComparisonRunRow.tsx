import React, { useSyncExternalStore } from 'react'
import { AlertTriangle, CircleDashed } from 'lucide-react'
import { AgentIcon } from '@/components/agent/icons/AgentIcon'
import { AgentWorkingSpinner } from '@/components/agent/status/AgentWorkingSpinner'
import { RAIL_PAGE_GUTTER_X } from '@/components/rail-page/RailPage'
import { DiffLineCounts } from '@/components/right-sidebar/source-control/listing/diff-line-counts'
import {
  selectWorktreeActivityStatus,
  subscribeWorktreeActivity
} from '@/components/sidebar/workspace-card/activity/use-worktree-activity-status'
import StatusIndicator from '@/components/sidebar/workspace-card/surface/StatusIndicator'
import { Button } from '@/components/ui/button'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { getAgentLabel } from '@/lib/agent-catalog/agent-catalog'
import { cn } from '@/lib/class-names'
import { getWorktreeStatusLabel } from '@/lib/workspace/activity/worktree-status'
import type { ComparisonRun } from '@/lib/workspace/comparison/comparison-runs'
import { getCreationProgressLabel } from '@/lib/workspace/creation/pending-worktree-creation'
import { useAppStore } from '@/store/index'
import type { WorktreeStatus } from '#shared/worktree/row-display/worktree-status-rollup'
import { openComparisonChanges, openComparisonWorktree } from './keep-comparison-run'
import { useComparisonChanges, type ComparisonChanges } from './use-comparison-changes'

function runState(
  { creation, worktree, waiting }: ComparisonRun,
  status: WorktreeStatus | undefined,
  t: Translate
): { icon: React.ReactNode; label: string } {
  if (creation?.status === 'error') {
    return {
      icon: <AlertTriangle className="size-3 text-destructive" aria-hidden />,
      label: creation.error
        ? t('components.comparison.failedToStartBecause', 'Failed to start: {{value0}}', {
            value0: creation.error
          })
        : t('components.comparison.failedToStart', 'Failed to start')
    }
  }
  if (worktree) {
    const shown = status ?? 'inactive'
    return {
      icon: <StatusIndicator status={shown} showTooltip={false} aria-hidden />,
      label: getWorktreeStatusLabel(shown)
    }
  }
  if (creation) {
    return { icon: <AgentWorkingSpinner size={8} />, label: getCreationProgressLabel(creation, t) }
  }
  return {
    icon: <CircleDashed className="size-3 text-muted-foreground" aria-hidden />,
    label: waiting
      ? t('components.comparison.waiting', 'Waiting for the first worktree')
      : t('components.comparison.missing', 'Never started, or its worktree was removed')
  }
}

function changesLabel(
  changes: ComparisonChanges | null | undefined,
  t: Translate
): React.ReactNode {
  if (changes === undefined) {
    return null
  }
  if (changes === null) {
    return t('components.comparison.changesUnavailable', 'Changes unavailable')
  }
  return changes.files === 0
    ? t('components.comparison.noChanges', 'No changes')
    : t('components.comparison.changedFiles', '{{count}} files changed', {
        count: changes.files,
        defaultValue_one: '{{count}} file changed'
      })
}

export function ComparisonRunRow({
  run,
  refreshRequest,
  onRetry,
  onKeep,
  keepDisabled
}: {
  run: ComparisonRun
  refreshRequest: number
  onRetry: (creationId: string) => void
  /** Absent once there is nothing left to choose between. */
  onKeep?: () => void
  keepDisabled: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const { worktree, creation } = run
  const status = useSyncExternalStore(subscribeWorktreeActivity, () =>
    worktree
      ? selectWorktreeActivityStatus(useAppStore.getState(), worktree.id, worktree.hostId)
      : undefined
  )
  const changes = useComparisonChanges(worktree, status, refreshRequest)
  const state = runState(run, status, t)
  const name = run.agent
    ? getAgentLabel(run.agent)
    : t('components.comparison.run', 'Run {{value0}}', { value0: run.index + 1 })
  const detail = [run.modelLabel, run.workspaceName].filter(Boolean).join(' · ')
  return (
    <li
      data-comparison-run={run.index}
      aria-label={detail ? `${name}, ${detail}` : name}
      className={cn(
        'flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border py-3',
        RAIL_PAGE_GUTTER_X
      )}
    >
      <div className="flex min-w-48 flex-1 items-center gap-2.5">
        <span className="shrink-0">
          <AgentIcon agent={run.agent} size={16} monochrome={!worktree && !creation} />
        </span>
        <div className="min-w-0">
          <p className="flex min-w-0 gap-1.5 text-sm">
            <span className="shrink-0 font-medium">{name}</span>
            <span className="truncate text-muted-foreground">{detail}</span>
          </p>
          <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
            <span className="flex size-3 shrink-0 items-center justify-center">{state.icon}</span>
            <span className="wrap-anywhere" data-comparison-status="">
              {state.label}
            </span>
          </p>
        </div>
      </div>
      {worktree ? (
        <div className="flex min-w-32 items-center gap-2 text-xs text-muted-foreground">
          <span>{changesLabel(changes, t)}</span>
          <DiffLineCounts added={changes?.added} removed={changes?.removed} size="sm" />
        </div>
      ) : null}
      <div className="flex shrink-0 items-center gap-1">
        {creation?.status === 'error' ? (
          <Button size="xs" variant="ghost" onClick={() => onRetry(creation.creationId)}>
            {t('components.comparison.retry', 'Retry')}
          </Button>
        ) : null}
        {worktree ? (
          <>
            <Button size="xs" variant="ghost" onClick={() => openComparisonWorktree(worktree)}>
              {t('components.comparison.open', 'Open')}
            </Button>
            <Button size="xs" variant="ghost" onClick={() => openComparisonChanges(worktree)}>
              {t('components.comparison.viewChanges', 'View changes')}
            </Button>
            {onKeep ? (
              <Button size="xs" variant="outline" disabled={keepDisabled} onClick={onKeep}>
                {t('components.comparison.keep', 'Keep only this')}
              </Button>
            ) : null}
          </>
        ) : null}
      </div>
    </li>
  )
}
