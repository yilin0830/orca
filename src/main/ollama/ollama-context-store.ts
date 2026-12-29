// The context window picked for each model. Kept per model, not per chat: chats that disagree would
// make Ollama load the model again at every switch, and a rewound chat starts a new conversation.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import * as z from 'zod'
import { lazyZodSchema } from '#shared/schema/lazy-zod-schema'
import { writeFileAtomically } from '../filesystem/atomic-file-publication'
import type { OllamaEndpoint } from './ollama-endpoint'

const CONTEXT_WINDOWS_FILE = 'context-windows.json'

const windowsSchema = lazyZodSchema(() => z.record(z.string(), z.number().int().positive()))

export type OllamaContextStore = {
  /** Null leaves the window to Ollama. */
  read(endpoint: OllamaEndpoint, model: string): Promise<number | null>
  write(endpoint: OllamaEndpoint, model: string, tokens: number | null): Promise<void>
}

export function ollamaContextStore(home: string): OllamaContextStore {
  const file = join(home, CONTEXT_WINDOWS_FILE)
  // The same model on another machine has other memory to fit in.
  const keyOf = ({ url }: OllamaEndpoint, model: string): string => `${url} ${model}`
  const readAll = async (): Promise<Map<string, number>> => {
    try {
      return new Map(Object.entries(windowsSchema.parse(JSON.parse(await readFile(file, 'utf8')))))
    } catch {
      // Missing or damaged costs only the picks, which `/context` sets again.
      return new Map()
    }
  }
  return {
    read: async (endpoint, model) => (await readAll()).get(keyOf(endpoint, model)) ?? null,
    write: async (endpoint, model, tokens) => {
      const windows = await readAll()
      if (tokens === null) {
        windows.delete(keyOf(endpoint, model))
      } else {
        windows.set(keyOf(endpoint, model), tokens)
      }
      writeFileAtomically(file, JSON.stringify(Object.fromEntries(windows)), { mode: 0o600 })
    }
  }
}
