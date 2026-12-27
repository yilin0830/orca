import type { WorktreeCreationRequest } from '@/lib/workspace/creation/pending-worktree-creation'
import { useAppStore } from '@/store/index'

export function openStartedComparison(request: WorktreeCreationRequest): void {
  const id = request.comparison?.id
  const state = useAppStore.getState()
  const started = Object.values(state.pendingWorktreeCreations).some(
    (entry) => id && entry.request.comparison?.id === id
  )
  if (id && started) {
    state.openComparisonPage(id)
  }
}
