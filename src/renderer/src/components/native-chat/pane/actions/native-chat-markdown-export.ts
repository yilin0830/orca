import type { Translate } from '@/i18n/use-translate'
import type { AgentType } from '../../../../../../shared/agent-status/contracts/agent-status-types'
import { formatAgentTypeLabel } from '../../../../../../shared/agent-status/presentation/agent-type-label'
import { agentMessageShownName } from '../../../../../../shared/agent-session/view/messages/agent-message-presentation'
import { isNativeChatOrcaCard } from '../../../../../../shared/native-chat/native-chat-orca-card'
import type { NativeChatMessage } from '../../../../../../shared/native-chat/native-chat-types'
import { nativeChatRowCopyText } from '../../messages/actions/native-chat-message-copy-text'

const MAX_FILE_NAME_CHARS = 80

/** The conversation as Markdown: who said what, without tool calls, reasoning or unsent messages.
 *  Null when nothing was said. */
export function nativeChatMarkdown(
  chat: { title: string; agent: AgentType; messages: readonly NativeChatMessage[] },
  t: Translate
): string | null {
  const parts: string[] = []
  let speaker: string | null = null
  for (const message of chat.messages) {
    const text = spokenText(message, t)
    if (!text) {
      continue
    }
    const from = speakerName(message, chat.agent, t)
    if (from !== speaker) {
      parts.push(`## ${oneLine(from)}`)
      speaker = from
    }
    parts.push(text)
  }
  return parts.length > 0 ? `${[`# ${oneLine(chat.title)}`, ...parts].join('\n\n')}\n` : null
}

/** The main process swaps out characters a file name can't hold. */
export function nativeChatMarkdownFileName(title: string): string {
  return `${Array.from(oneLine(title)).slice(0, MAX_FILE_NAME_CHARS).join('').trim()}.md`
}

function spokenText(message: NativeChatMessage, t: Translate): string {
  const spoken = message.role === 'user' || message.role === 'assistant'
  if (!spoken || message.unsent || message.queued || isNativeChatOrcaCard(message)) {
    return ''
  }
  const images = message.blocks.filter((block) => block.type === 'image-ref').length
  return [
    nativeChatRowCopyText(message).trim(),
    ...Array<string>(images).fill(t('components.native-chat.exportMarkdown.image', '[image]')),
    ...(message.shortened
      ? [t('components.native-chat.exportMarkdown.shortened', '[message shortened]')]
      : [])
  ]
    .filter(Boolean)
    .join('\n\n')
}

function speakerName(message: NativeChatMessage, agent: AgentType, t: Translate): string {
  if (message.role === 'assistant') {
    return formatAgentTypeLabel(agent)
  }
  if (message.from) {
    return agentMessageShownName(message.from.senders[0]) ?? formatAgentTypeLabel(agent)
  }
  return (
    message.asker?.name ||
    (message.typist && !message.typist.own ? message.typist.name : '') ||
    t('components.native-chat.connectorAsker.you', 'You')
  )
}

function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}
