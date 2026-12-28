import { useEffect, useEffectEvent, useState } from 'react'
import { resolveDeleteTargetGitContext } from '@/components/sidebar/workspace-actions/deletion/use-delete-worktree-status-hydration'
import { installWindowVisibilityInterval } from '@/lib/window-activity/window-visibility-interval'
import { getRuntimeGitBranchCompare } from '@/runtime/source-control/git/runtime-git-diff-client'
import { getRuntimeGitStatus } from '@/runtime/source-control/git/runtime-git-status-client'
import { useAppStore } from '@/store/index'
import type { WorktreeStatus } from '#shared/worktree/row-display/worktree-status-rollup'
import type { Worktree } from '#shared/worktree/types'

const REFRESH_INTERVAL_MS = 10_000
const PENDING_TOTAL_DELAY_MS = 2_000

export type ComparisonChanges = {
  files: number
  added?: number
  removed?: number
  /** Git was too slow for this read; the host has the total ready for the next one. */
  totalPending: boolean
}

/** Everything the run changed since its starting commit, committed or not; null when git cannot say. */
async function readComparisonChanges(worktree: Worktree): Promise<ComparisonChanges | null> {
  const context = resolveDeleteTargetGitContext(worktree, useAppStore.getState().repos)
  if (!context || !worktree.baseRef) {
    return null
  }
  const { summary, entries } = await getRuntimeGitBranchCompare(
    context,
    worktree.baseRef,
    'background'
  )
  if (!summary.mergeBase) {
    return null
  }
  const status = await getRuntimeGitStatus(context, {
    admissionTier: 'background',
    includeUpstreamStatus: false,
    branchLineTotalMergeBase: summary.mergeBase
  })
  if (status.readError) {
    return null
  }
  return {
    files: new Set([...entries, ...status.entries].map((entry) => entry.path)).size,
    added: status.branchLineTotal?.added,
    removed: status.branchLineTotal?.removed,
    totalPending: !status.branchLineTotal && !status.branchLineTotalUnavailable
  }
}

/** Undefined until the first read settles. */
export function useComparisonChanges(
  worktree: Worktree | undefined,
  /** An agent that just stopped or asked something has usually just written files. */
  status: WorktreeStatus | undefined,
  refreshRequest: number
): ComparisonChanges | null | undefined {
  const [changes, setChanges] = useState<ComparisonChanges | null>()
  const read = useEffectEvent(async () => (worktree ? readComparisonChanges(worktree) : null))
  // Rows are replaced on every activity bump; only these say the answer may differ.
  const target = worktree && JSON.stringify([worktree.id, worktree.hostId, worktree.baseRef])
  useEffect(() => {
    if (!target) {
      return
    }
    let current = true
    let followUp: ReturnType<typeof setTimeout> | undefined
    const load = async (followUpAllowed: boolean): Promise<void> => {
      const next = await read().catch(() => null)
      if (!current) {
        return
      }
      setChanges(next)
      if (followUpAllowed && next?.totalPending) {
        clearTimeout(followUp)
        followUp = setTimeout(() => void load(false), PENDING_TOTAL_DELAY_MS)
      }
    }
    const stop = installWindowVisibilityInterval({
      run: () => void load(true),
      intervalMs: REFRESH_INTERVAL_MS,
      slowWhileUnfocused: true
    })
    return () => {
      current = false
      clearTimeout(followUp)
      stop()
    }
  }, [target, status, refreshRequest])
  return changes
}
