import type { WorktreeCreationRequest } from '@/lib/workspace/creation/pending-worktree-creation'
import { getAgentLabel } from '@/lib/agent-catalog/agent-catalog'
import type { TuiAgent } from '#shared/agent-launch/catalog/tui-agent'
import { createNonSecureContextUuid as createBrowserUuid } from '#shared/identifiers/non-secure-context-uuid'
import {
  MAX_COMPARISON_MODEL_LABEL_LENGTH,
  MAX_COMPARISON_TITLE_LENGTH
} from '#shared/worktree/comparison/worktree-comparison'

function boundedLabel(text: string | undefined, maxLength: number): string | undefined {
  // Code points, so a cut never leaves half of an emoji; each is at most two units.
  return [...(text ?? '').replace(/\s+/g, ' ').trim()].slice(0, maxLength / 2).join('') || undefined
}

/** Prepares every run before anything is created, and returns the first run holding the others. */
export async function prepareComparisonRequest<
  Run extends { agent: TuiAgent; modelLabel?: string }
>(
  { prompt, runs }: { prompt: string; runs: readonly Run[] },
  prepareRequest: (run: Run) => Promise<WorktreeCreationRequest>
): Promise<WorktreeCreationRequest> {
  const requests = await Promise.all(runs.map(prepareRequest))
  const id = createBrowserUuid()
  const title = boundedLabel(prompt, MAX_COMPARISON_TITLE_LENGTH) ?? getAgentLabel(runs[0].agent)
  const [first, ...rest] = runs.map(({ agent, modelLabel }, index) => {
    const request = requests[index]
    const repeat = runs.slice(0, index + 1).filter((run) => run.agent === agent).length
    const suffix = repeat > 1 ? `${agent}-${repeat}` : agent
    const label = repeat > 1 ? `${getAgentLabel(agent)} ${repeat}` : getAgentLabel(agent)
    return {
      ...request,
      name: `${request.name}-${suffix}`,
      // The suffixed name is no longer the generator's, and each run always gets a new branch of its own.
      nameWasGenerated: undefined,
      branchIntent: undefined,
      pushTarget: undefined,
      pendingFirstAgentMessageRename: false,
      ...(request.displayName ? { displayName: `${request.displayName} (${label})` } : {}),
      ...(request.branchNameOverride
        ? { branchNameOverride: `${request.branchNameOverride}-${suffix}` }
        : {}),
      comparison: {
        id,
        index,
        size: runs.length,
        title,
        modelLabel: boundedLabel(modelLabel, MAX_COMPARISON_MODEL_LABEL_LENGTH)
      }
    }
  })
  return { ...first, comparisonQueue: rest }
}
