import { useCallback, useMemo } from 'react'
import { workspaceKindForWorktreeId } from '#shared/agent-launch/contracts/workspace-launch-kind'
import type { AgentSessionHostStatusPresentation } from '#shared/agent-session/view/agent-session-host-status-rows'
import { readHostStructuredAgentAvailability } from '@/runtime/native-chat/agent-catalogs/host-structured-agent-availability'
import { useAppStore } from '@/store/index'
import { useAppViewExternalStore } from '@/store/retained-views/app-state-view'
import { resolveChatProgramContext, subscribeChatProgramFacts } from './host-chat-program'
import { useChatProgramFacts } from './host-chat-program-acquisition'

/** The warning the host opens this agent's new chats with, said before the first message goes out. */
export function useNewChatStartNotice(
  agent: string,
  worktreeId: string | undefined
): AgentSessionHostStatusPresentation | undefined {
  const workspace = useMemo(
    () =>
      worktreeId
        ? { kind: workspaceKindForWorktreeId(worktreeId), worktreeId }
        : { kind: 'floating' as const },
    [worktreeId]
  )
  // Rerenders when the workspace's host changes, and each render reads the notice again.
  useChatProgramFacts(workspace)
  const read = useCallback(() => {
    const host = resolveChatProgramContext(useAppStore.getState(), workspace)
    const availability = readHostStructuredAgentAvailability(
      host.executionHostId,
      host.runtimeId,
      host.pairingRevision
    )
    return availability.state === 'received'
      ? availability.byAgent.get(agent)?.startNotice
      : undefined
  }, [agent, workspace])
  return useAppViewExternalStore(subscribeChatProgramFacts, read, read)
}
