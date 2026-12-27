import React from 'react'
import { Columns3 } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { readComparison } from '@/lib/workspace/comparison/comparison-runs'
import { appStoreActions } from '@/store/actions'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import type { WorktreeComparison } from '#shared/worktree/comparison/worktree-comparison'

type BadgeProps<T> = {
  comparison: T
  onPointerDown: React.PointerEventHandler<HTMLButtonElement>
}

/** Marks one run of a comparison and opens its page. */
export function WorktreeCardComparisonBadge({
  comparison,
  onPointerDown
}: BadgeProps<WorktreeComparison | undefined>): React.JSX.Element | null {
  return comparison ? (
    <ComparisonBadge comparison={comparison} onPointerDown={onPointerDown} />
  ) : null
}

function ComparisonBadge({
  comparison: { id },
  onPointerDown
}: BadgeProps<WorktreeComparison>): React.JSX.Element | null {
  const t = useTranslate()
  // Once one run is left there is nothing to compare it with.
  const open = useAppStoreFields(
    ['worktreesByRepo', 'pendingWorktreeCreations'],
    ({ worktreesByRepo, pendingWorktreeCreations }) =>
      (readComparison(id, worktreesByRepo, pendingWorktreeCreations)?.runs.filter(
        (run) => run.worktree || run.creation
      ).length ?? 0) > 1
  )
  if (!open) {
    return null
  }
  const label = t('components.comparison.openBadge', 'Open comparison')
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onPointerDown={onPointerDown}
      onClick={(event) => {
        event.stopPropagation()
        appStoreActions.openComparisonPage(id)
      }}
      onDoubleClick={(event) => event.stopPropagation()}
      className="inline-flex size-4 shrink-0 items-center justify-center rounded text-muted-foreground/70 outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Columns3 className="size-3" aria-hidden />
    </button>
  )
}
