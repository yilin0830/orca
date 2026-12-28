import type {
  PendingWorktreeCreation,
  WorktreeCreationRequest
} from '@/lib/workspace/creation/pending-worktree-creation'
import { getIndexedAllWorktrees } from '@/store/slices/worktrees/listing/worktree-catalog-index'
import type { AppState } from '@/store/types'
import type { TuiAgent } from '#shared/agent-launch/catalog/tui-agent'
import type { WorktreeComparison } from '#shared/worktree/comparison/worktree-comparison'
import type { Worktree } from '#shared/worktree/types'

/** With neither a worktree, a creation nor a wait, the run never started or its worktree is gone. */
export type ComparisonRun = {
  index: number
  agent: TuiAgent | null
  modelLabel?: string
  /** The name its sidebar row has, which tells two runs of one agent apart. */
  workspaceName?: string
  worktree?: Worktree
  creation?: PendingWorktreeCreation
  waiting?: true
}

export type ComparisonView = { title: string; runs: ComparisonRun[] }

/** Rebuilt from the worktrees themselves, so there is no group record to outlive them. */
export function readComparison(
  id: string,
  worktreesByRepo: AppState['worktreesByRepo'],
  creations: AppState['pendingWorktreeCreations']
): ComparisonView | null {
  let comparison: WorktreeComparison | undefined
  const runs = new Map<number, ComparisonRun>()
  const add = (
    source: Pick<ComparisonRun, 'workspaceName'> & {
      comparison?: WorktreeComparison
      agent?: TuiAgent | null
    },
    found: Pick<ComparisonRun, 'worktree' | 'creation' | 'waiting'>
  ): void => {
    if (source.comparison?.id !== id) {
      return
    }
    comparison ??= source.comparison
    const { index, modelLabel } = source.comparison
    const known = runs.get(index)
    runs.set(index, {
      index,
      modelLabel,
      workspaceName: source.workspaceName,
      ...found,
      ...known,
      agent: known?.agent ?? source.agent ?? null
    })
  }
  const addRequest = (
    request: WorktreeCreationRequest,
    found: Pick<ComparisonRun, 'creation' | 'waiting'>
  ): void => add({ ...request, workspaceName: request.displayName ?? request.name }, found)
  for (const worktree of getIndexedAllWorktrees(worktreesByRepo)) {
    add(
      {
        comparison: worktree.comparison,
        agent: worktree.createdWithAgent,
        workspaceName: worktree.displayName
      },
      { worktree }
    )
  }
  const queued: WorktreeCreationRequest[] = []
  for (const creation of Object.values(creations)) {
    addRequest(creation.request, { creation })
    queued.push(...(creation.request.comparisonQueue ?? []))
  }
  for (const request of queued) {
    if (request.comparison && !runs.has(request.comparison.index)) {
      addRequest(request, { waiting: true })
    }
  }
  return comparison
    ? {
        title: comparison.title,
        runs: Array.from(
          { length: comparison.size },
          (_, index) => runs.get(index) ?? { index, agent: null }
        )
      }
    : null
}
