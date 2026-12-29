// Ollama keeps no conversations, so each chat's messages live in one owner-only JSON Lines file.
import { appendFile, mkdir, readFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import * as z from 'zod'
import { lazyZodSchema } from '#shared/schema/lazy-zod-schema'
import type { OllamaMessage } from './ollama-client'
import { ollamaConversationFile } from './ollama-conversation-files'

const lineSchema = lazyZodSchema(() =>
  z.object({
    role: z.enum(['user', 'assistant']),
    content: z.string(),
    images: z.array(z.string()).optional(),
    /** The model that answered. */
    model: z.string().optional(),
    /** The thinking level picked for it. */
    thinking: z.string().optional()
  })
)
export type StoredOllamaMessage = OllamaMessage & { model?: string; thinking?: string }

export type OllamaConversationStore = {
  create(sessionId: string): Promise<void>
  /** Null when this store never held the conversation. */
  read(sessionId: string): Promise<StoredOllamaMessage[] | null>
  append(sessionId: string, messages: readonly StoredOllamaMessage[]): Promise<void>
}

export function ollamaConversationStore(home: string): OllamaConversationStore {
  const fileOf = (sessionId: string): string => {
    const file = ollamaConversationFile(home, sessionId)
    if (!file) {
      throw new Error('Not an Ollama conversation id')
    }
    return file
  }
  // Each line opens with its newline, so one a crash cut short never swallows the next.
  const append: OllamaConversationStore['append'] = (sessionId, messages) =>
    appendFile(
      fileOf(sessionId),
      messages.map((message) => `\n${JSON.stringify(message)}`).join(''),
      { mode: 0o600 }
    )
  return {
    create: async (sessionId) => {
      await mkdir(dirname(fileOf(sessionId)), { recursive: true, mode: 0o700 })
      await append(sessionId, [])
    },
    read: async (sessionId) => {
      const file = ollamaConversationFile(home, sessionId)
      const text = file && (await readFile(file, 'utf8').catch(missing))
      return typeof text === 'string' ? text.split('\n').flatMap(readLine) : null
    },
    append
  }
}

function missing(error: unknown): null {
  if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
    return null
  }
  throw error
}

function readLine(line: string): StoredOllamaMessage[] {
  try {
    const parsed = lineSchema.safeParse(JSON.parse(line))
    return parsed.success ? [parsed.data] : []
  } catch {
    return []
  }
}
