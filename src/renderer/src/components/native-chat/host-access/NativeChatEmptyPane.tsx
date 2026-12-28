import { structuredAgentLabel } from '@/lib/agent-session/launch/structured-agent-session-launch-label'
import type { AgentType } from '../../../../../shared/agent-status/contracts/agent-status-types'
import { useBotChatPersona } from '../../bots/chats/bot-chat-persona'
import { useNewChatStartNotice } from '@/lib/agent-session/launch/inventory/use-new-chat-start-notice'
import { NativeChatHostStatusLine } from '../messages/notices/NativeChatHostStatusLine'
import { NativeChatEmptyState } from './NativeChatEmptyState'
import { NativeChatInstallHero } from './NativeChatInstallHero'
import type { NativeChatInstallSlotState } from './NativeChatInstallSlot'
import type { BotChatHome } from '@/lib/bots/workspaces/bot-workspace'

export function NativeChatEmptyPane(props: {
  slot: NativeChatInstallSlotState
  agent: AgentType
  home: BotChatHome | null
}): React.JSX.Element {
  const { slot, agent, home } = props
  const persona = useBotChatPersona(home)
  const startNotice = useNewChatStartNotice(agent, home?.worktreeId)
  return slot.kind === 'install' ? (
    <NativeChatInstallHero slot={slot} agentLabel={structuredAgentLabel(agent)} />
  ) : (
    <NativeChatEmptyState
      kind="empty"
      agent={agent}
      persona={persona}
      status={
        startNotice ? (
          <div className="max-w-sm text-left">
            <NativeChatHostStatusLine presentation={startNotice} tone="warning" />
          </div>
        ) : undefined
      }
    />
  )
}
