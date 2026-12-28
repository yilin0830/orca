import { runWorktreeBatchDelete } from '@/components/sidebar/workspace-actions/deletion/delete-worktree-flow'
import { toWorktreeDeleteIdentities } from '@/components/sidebar/workspace-actions/deletion/worktree-delete-request'
import type { ComparisonRun } from '@/lib/workspace/comparison/comparison-runs'
import { activateAndRevealWorktree } from '@/lib/workspace/activation/worktree-activation'
import { useAppStore } from '@/store/index'
import type { Worktree } from '#shared/worktree/types'

export function openComparisonWorktree({ id, hostId }: Worktree): void {
  activateAndRevealWorktree(id, hostId ? { executionHostId: hostId } : undefined)
}

export function openComparisonChanges(worktree: Worktree): void {
  openComparisonWorktree(worktree)
  const state = useAppStore.getState()
  state.setRightSidebarTab('source-control')
  state.setRightSidebarOpen(true)
}

/** Offers the other runs to the workspace removal dialog, which decides what is safe to delete. */
export function keepComparisonRun(kept: Worktree, runs: readonly ComparisonRun[]): void {
  const others = runs.flatMap((run) =>
    run.worktree && run.worktree !== kept ? [run.worktree] : []
  )
  const finish = (): void => {
    for (const { creation, worktree } of runs) {
      if (creation?.status === 'error' && !worktree) {
        useAppStore.getState().removePendingWorktreeCreation(creation.creationId)
      }
    }
    openComparisonWorktree(kept)
  }
  if (others.length === 0) {
    finish()
    return
  }
  const remaining = new Set(others.map((worktree) => worktree.id))
  runWorktreeBatchDelete(toWorktreeDeleteIdentities(others), {
    forceConfirm: true,
    onDeleted: (deleted) => {
      for (const { id } of deleted) {
        remaining.delete(id)
      }
      if (remaining.size === 0) {
        finish()
      }
    }
  })
}
