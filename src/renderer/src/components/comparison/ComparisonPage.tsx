import React, { useEffect, useMemo, useState } from 'react'
import { useMobilePageEscape } from '@/components/mobile/use-mobile-page-escape'
import {
  RailPage,
  RailPageBody,
  RailPageNotice,
  RailPageScroll
} from '@/components/rail-page/RailPage'
import { RailPageHeader, RailPageRefreshButton } from '@/components/rail-page/RailPageHeader'
import { useTranslate } from '@/i18n/use-translate'
import { readComparison } from '@/lib/workspace/comparison/comparison-runs'
import { retryBackgroundWorktreeCreation } from '@/lib/workspace/creation/worktree-creation-flow'
import { appStoreActions } from '@/store/actions'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { ComparisonRunRow } from './ComparisonRunRow'
import { keepComparisonRun } from './keep-comparison-run'

const close = appStoreActions.closeComparisonPage

export default function ComparisonPage(): React.JSX.Element | null {
  const t = useTranslate()
  const id = useAppStoreKey('comparisonPageId')
  const worktreesByRepo = useAppStoreKey('worktreesByRepo')
  const creations = useAppStoreKey('pendingWorktreeCreations')
  const [refreshRequest, setRefreshRequest] = useState(0)
  const comparison = useMemo(
    () => (id ? readComparison(id, worktreesByRepo, creations) : null),
    [id, worktreesByRepo, creations]
  )
  const runs = comparison?.runs ?? []
  useMobilePageEscape(close)

  const ended = !comparison
  useEffect(() => {
    // Its last worktree was removed elsewhere, so nothing is left to show.
    if (ended) {
      close()
    }
  }, [ended])
  if (!id || !comparison) {
    return null
  }

  const starting = runs.some((run) => run.waiting || run.creation?.status === 'creating')
  const choosable = runs.filter((run) => run.worktree || run.creation).length > 1
  return (
    <RailPage as="main" data-comparison-page="">
      <RailPageHeader
        title={comparison.title}
        close={{
          label: t('components.comparison.close', 'Close comparison'),
          tooltip: t('components.comparison.close', 'Close comparison'),
          onClose: close
        }}
        actions={
          <RailPageRefreshButton
            label={t('components.comparison.refresh', 'Refresh changes')}
            busy={false}
            onRefresh={() => setRefreshRequest((request) => request + 1)}
          />
        }
      />
      {choosable ? (
        <RailPageNotice className="text-xs text-muted-foreground">
          {t(
            'components.comparison.keepHint',
            'Keeping one asks before removing the other worktrees. Nothing is merged or pushed.'
          )}
        </RailPageNotice>
      ) : null}
      <RailPageBody>
        <RailPageScroll className="min-h-0 flex-1 overflow-y-auto scrollbar-sleek">
          <ul>
            {runs.map((run) => {
              const { worktree } = run
              return (
                <ComparisonRunRow
                  key={run.index}
                  run={run}
                  refreshRequest={refreshRequest}
                  onRetry={(creationId) => {
                    retryBackgroundWorktreeCreation(creationId)
                    // Retry shows the creation; this page already does.
                    appStoreActions.openComparisonPage(id)
                  }}
                  onKeep={
                    choosable && worktree ? () => keepComparisonRun(worktree, runs) : undefined
                  }
                  keepDisabled={starting}
                />
              )
            })}
          </ul>
        </RailPageScroll>
      </RailPageBody>
    </RailPage>
  )
}
