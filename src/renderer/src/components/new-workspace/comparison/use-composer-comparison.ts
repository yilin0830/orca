import { useState } from 'react'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'
import {
  agentLaunchSetupState,
  agentLaunchSetupSummaryParts
} from '@/components/agent/agent-launch-setup-state'
import type { useAgentMenuObservation } from '@/components/agent/launch-menu/use-new-tab-agent-menu-rows'
import type { ComposerModalData } from '@/components/new-workspace/composer/composer-modal-data'
import type { QuickSubmitOptions } from '@/hooks/composer-state/submission/quick-creation-request'
import { quickWorkspacePickerInputs } from '@/lib/workspace/creation/quick-workspace-agent-selection'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { isChatOnlyAgent } from '#shared/agent-launch/catalog/tui-agent-config'
import { listedAgentIds } from '#shared/agent-launch/picker/agent-launch-picker-listing'
import { parseExecutionHostId } from '#shared/execution-host/execution-host'
import { WORKTREE_CREATE_COMPARISON_RUNTIME_CAPABILITY } from '#shared/remote-runtime/protocol/worktree-runtime-capabilities'
import {
  MAX_COMPARISON_RUNS,
  MIN_COMPARISON_RUNS
} from '#shared/worktree/comparison/worktree-comparison'

type AgentMenuObservation = ReturnType<typeof useAgentMenuObservation>
type ComparisonPick = Omit<NonNullable<ComposerModalData['recovery']>, 'note'>

type ComparisonTarget = {
  isGitWorktree: boolean
  projectId: string | null | undefined
  executionHostId: string | null | undefined
  isVm: boolean
}

/** Where each run can have its own worktree, and the host keeps which comparison it belongs to. */
function useComparisonAvailable(
  args: ComparisonTarget,
  hostCapabilities: AgentMenuObservation['hostCapabilities']
): boolean {
  // One workspace for several repositories has no single commit to start every run from.
  const hasSeveralRepos = useAppStoreKey(
    'projects',
    (projects) =>
      (projects
        .find((project) => project.id === args.projectId)
        ?.members?.filter((member) => member.kind === 'git').length ?? 0) > 1
  )
  const host = parseExecutionHostId(args.executionHostId)
  return (
    args.isGitWorktree &&
    !args.isVm &&
    !hasSeveralRepos &&
    host !== null &&
    (host.kind === 'local'
      ? !isWebClientLocation()
      : hostCapabilities?.includes(WORKTREE_CREATE_COMPARISON_RUNTIME_CAPABILITY) === true)
  )
}

function runModelLabel(
  entry: NonNullable<ComparisonPick['entry']>,
  draft: NonNullable<ComparisonPick['draft']>
): string {
  const { model, level, fast, speedLabel } = agentLaunchSetupSummaryParts(
    entry,
    agentLaunchSetupState(entry, draft)
  )
  return [model, level, fast ? speedLabel : undefined].filter(Boolean).join(' · ')
}

export function useComposerComparison(args: {
  target: ComparisonTarget
  /** A linked item owns the prompt, the branch and its review, which one worktree can use. */
  linkedItem: boolean
  observation: AgentMenuObservation
  quickPick: ComparisonPick
  detectedAgents: Parameters<typeof listedAgentIds>[0]['detected'] | null
}) {
  const { observation, quickPick } = args
  const available = useComparisonAvailable(args.target, observation.hostCapabilities)
  const offeredAgents = args.detectedAgents
    ? listedAgentIds({
        detected: args.detectedAgents,
        disabled: observation.preferences.disabledTuiAgents
      }).filter((agent) => !isChatOnlyAgent(agent))
    : []
  const [switchedOn, setSwitchedOn] = useState(false)
  const [picks, setPicks] = useState<readonly (ComparisonPick & { id: number })[]>([])
  const [prompt, setPrompt] = useState('')
  const enabled = available && !args.linkedItem && switchedOn

  const withPick = (current: typeof picks, pick?: ComparisonPick): typeof picks => {
    const agent =
      offeredAgents.find((offered) => !current.some((run) => run.agent === offered)) ??
      current.at(-1)?.agent ??
      null
    return [...current, { ...(pick ?? { agent }), id: (current.at(-1)?.id ?? 0) + 1 }]
  }

  const runs = picks.map((pick) => {
    // Another host has its own models, so only the agent carries over.
    const current: ComparisonPick =
      pick.contextKey === observation.contextKey ? pick : { agent: pick.agent }
    return {
      ...current,
      id: pick.id,
      selection: observation.selectionFor(pick.agent, current.surface)
    }
  })

  const submission = (): QuickSubmitOptions['comparison'] => ({
    prompt: prompt.trim(),
    runs: runs.flatMap(({ agent, draft, entry, selection }) =>
      agent
        ? [
            {
              agent,
              launchChoice: selection.choice,
              ...quickWorkspacePickerInputs(draft, entry, selection.choice?.executionHostId),
              modelLabel: entry && draft ? runModelLabel(entry, draft) : undefined
            }
          ]
        : []
    )
  })

  return {
    available,
    linkedItem: args.linkedItem,
    enabled,
    runs,
    prompt,
    setPrompt,
    ready: prompt.trim() !== '' && runs.every((run) => run.agent && run.selection.ready),
    setEnabled: (next: boolean) => {
      setSwitchedOn(next)
      if (next && picks.length < MIN_COMPARISON_RUNS) {
        const comparable = quickPick.agent && !isChatOnlyAgent(quickPick.agent)
        setPicks(withPick(withPick([], comparable ? quickPick : undefined)))
      }
    },
    addRun: runs.length < MAX_COMPARISON_RUNS ? () => setPicks(withPick(picks)) : undefined,
    removeRun:
      runs.length > MIN_COMPARISON_RUNS
        ? (id: number) => setPicks(picks.filter((pick) => pick.id !== id))
        : undefined,
    pickRun: (id: number, pick: ComparisonPick) =>
      setPicks(
        picks.map((run) =>
          run.id === id ? { ...pick, id, contextKey: observation.contextKey } : run
        )
      ),
    submission
  }
}

export type ComposerComparison = ReturnType<typeof useComposerComparison>
