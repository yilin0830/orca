import { join } from 'node:path'
import type { AgentSessionRecord } from '#shared/agent-session/lifecycle/agent-session-record'

const CONVERSATION_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/

export const OLLAMA_HOME_FOLDER = 'ollama'
export const OLLAMA_CONVERSATIONS_FOLDER = 'sessions'

/** Null for an id this store never gives out, so none can name a file outside it. */
export function ollamaConversationFile(home: string, conversationId: string): string | null {
  return CONVERSATION_ID.test(conversationId)
    ? join(home, OLLAMA_CONVERSATIONS_FOLDER, `${conversationId}.jsonl`)
    : null
}

/** Every file a chat's messages were kept in, one per conversation it held. */
export function ollamaChatFiles(
  stateDirectory: string,
  record: Pick<AgentSessionRecord, 'provider'> &
    Partial<Pick<AgentSessionRecord, 'providerHandleChain'>>
): string[] {
  return record.provider === 'ollama'
    ? (record.providerHandleChain ?? []).flatMap(
        ({ handle }) =>
          ollamaConversationFile(join(stateDirectory, OLLAMA_HOME_FOLDER), handle.nativeId) ?? []
      )
    : []
}
