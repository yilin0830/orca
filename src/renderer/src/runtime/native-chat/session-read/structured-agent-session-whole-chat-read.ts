import {
  AGENT_SESSION_HISTORY_MAX_LIMIT,
  type AgentSessionHistoryResult
} from '../../../../../shared/agent-session/agent-session-wire'
import {
  EMPTY_STRUCTURED_AGENT_SESSION,
  reduceStructuredAgentSession,
  type StructuredAgentSessionAction
} from '../../../../../shared/agent-session/view/live-read/structured-agent-session-reducer'
import { isRootAgentJournalItem } from '../../../../../shared/agent-session/journal/agent-session-journal-producer'
import type { AgentJournalRenderItem } from '../../../../../shared/agent-session/journal/agent-session-journal-types'
import type { NativeChatMessage } from '../../../../../shared/native-chat/native-chat-types'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { callStructuredAgentSession } from '../requests/structured-agent-session-call'
import { supportsStructuredAgentSessionItemDetail } from '../host-capabilities/structured-agent-session-host-support'
import { readStructuredAgentSessionItem } from '../journal/structured-agent-session-journal-reads'
import { readStructuredAgentSessionOlderPage } from './structured-agent-session-older-page-read'
import { projectStructuredAgentSessionMessages } from './structured-agent-session-message-projection'

/** Every message of the chat's own agent, oldest first, without touching what its pane has loaded.
 *  Rejects rather than return part of the chat. */
export async function readWholeStructuredAgentSessionChat(
  target: RuntimeClientTarget,
  sessionId: string
): Promise<NativeChatMessage[]> {
  let state = EMPTY_STRUCTURED_AGENT_SESSION
  const apply = (action: StructuredAgentSessionAction): void => {
    state = reduceStructuredAgentSession(state, action)
  }
  const tail = await callStructuredAgentSession<AgentSessionHistoryResult>(
    target,
    'agentSession.history',
    { sessionId, direction: 'tail', limit: AGENT_SESSION_HISTORY_MAX_LIMIT }
  )
  if (!tail.ok) {
    throw new Error('The chat could not be read')
  }
  apply({ type: 'history-page', page: tail.page })
  while (state.hasOlder) {
    const read = await readStructuredAgentSessionOlderPage({
      target,
      sessionId,
      getState: () => state,
      apply,
      shouldStop: () => false
    })
    if (read !== 'applied' && read !== 'exhausted') {
      throw new Error('The start of the chat could not be read')
    }
  }
  const items = await withWholeMessages(
    target,
    sessionId,
    state.items.filter(isRootAgentJournalItem)
  )
  return projectStructuredAgentSessionMessages(items, [], state.submissions)
}

/** History pages shorten very long messages; the host still has them whole. */
async function withWholeMessages(
  target: RuntimeClientTarget,
  sessionId: string,
  items: AgentJournalRenderItem[]
): Promise<AgentJournalRenderItem[]> {
  const isShortened = (item: AgentJournalRenderItem): boolean =>
    item.shortened === true && item.body.kind === 'message'
  if (!items.some(isShortened) || !(await supportsStructuredAgentSessionItemDetail(target))) {
    return items
  }
  const whole: AgentJournalRenderItem[] = []
  for (const item of items) {
    whole.push(
      isShortened(item)
        ? ((await readStructuredAgentSessionItem(target, sessionId, item.itemId)) ?? item)
        : item
    )
  }
  return whole
}
