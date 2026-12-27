import React from 'react'
import { AgentLaunchPicker } from '@/components/agent/AgentLaunchPicker'
import { getAgentLabel } from '@/lib/agent-catalog/agent-catalog'
import { agentPickerEntriesFromRows } from '#shared/agent-launch/picker/agent-launch-picker'
import { listedAgentIds } from '#shared/agent-launch/picker/agent-launch-picker-listing'
import type { NewWorkspaceComposerCardProps } from './new-workspace-composer-card-props'

export type ComposerAgentPickerProps = Pick<
  NewWorkspaceComposerCardProps,
  | 'agentSurfaceRows'
  | 'agentSetupDisabled'
  | 'detectedAgentIds'
  | 'disabledTuiAgents'
  | 'defaultTuiAgent'
> &
  Pick<
    React.ComponentProps<typeof AgentLaunchPicker>,
    | 'agent'
    | 'value'
    | 'cli'
    | 'emptyLabel'
    | 'onSetDefault'
    | 'onSelectBlankTerminal'
    | 'onTriggerEnter'
    | 'onPick'
  >

/** The composer's agent field, usable by agent name while its host still resolves launch options. */
export function ComposerAgentPicker({
  agentSurfaceRows,
  agentSetupDisabled,
  detectedAgentIds,
  disabledTuiAgents,
  defaultTuiAgent,
  agent,
  ...picker
}: ComposerAgentPickerProps): React.JSX.Element {
  const pendingAgents = React.useMemo(
    () => listedAgentIds({ detected: detectedAgentIds, disabled: disabledTuiAgents, kept: agent }),
    [detectedAgentIds, disabledTuiAgents, agent]
  )
  // A recipe's host does not exist before Create, so it has no rows and stays pending.
  const pending =
    (agentSurfaceRows?.model.state ?? 'loading') === 'loading' && pendingAgents.length > 0
  const getPendingEntries = React.useCallback(
    () =>
      agentPickerEntriesFromRows(
        pendingAgents.map((pendingAgent) => ({ kind: 'terminal', agent: pendingAgent })),
        pendingAgents,
        () => ({ terminal: {}, structured: {} }),
        getAgentLabel,
        defaultTuiAgent
      ),
    [pendingAgents, defaultTuiAgent]
  )
  return (
    <AgentLaunchPicker
      {...picker}
      model={agentSurfaceRows?.model ?? { state: 'loading', placeholderCount: 2 }}
      agent={agent}
      getPendingEntries={pending ? getPendingEntries : undefined}
      setupDisabled={agentSetupDisabled}
      defaultAgent={defaultTuiAgent}
    />
  )
}
