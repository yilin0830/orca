import { setTimeout as delay } from 'node:timers/promises'
import * as z from 'zod'
import { lazyZodSchema } from '#shared/schema/lazy-zod-schema'
import type { AvailableCommand } from '../acp/generated/acp-protocol.generated'
import { requestOllamaJson } from './ollama-client'
import type { OllamaEndpoint } from './ollama-endpoint'

export const OLLAMA_UNLOAD_COMMAND: AvailableCommand = {
  name: 'unload',
  description: 'Free the memory the model is using'
}

// Ollama says yes at once and frees the memory a moment later.
const FREED_POLLS = 12
const FREED_POLL_MS = 250

const loadedSchema = lazyZodSchema(() =>
  z.object({ models: z.array(z.object({ name: z.string(), size: z.number().optional() })) })
)
const unloadedSchema = lazyZodSchema(() => z.object({ done: z.boolean() }))

/** Unloads this one model, never others the server holds, and says what came of it. */
export async function unloadOllamaModel(
  endpoint: OllamaEndpoint,
  model: string,
  signal: AbortSignal
): Promise<string> {
  const loaded = async () =>
    (await requestOllamaJson(endpoint, '/api/ps', loadedSchema, { signal })).models.find(
      ({ name }) => name === model
    )
  const before = await loaded()
  if (!before) {
    return `${model} isn't loaded, so it isn't using any memory.`
  }
  await requestOllamaJson(endpoint, '/api/generate', unloadedSchema, {
    body: { model, keep_alive: 0, stream: false },
    signal
  })
  for (let poll = 0; poll < FREED_POLLS; poll++) {
    if (!(await loaded())) {
      const freed = before.size ? `, which freed ${(before.size / 1e9).toFixed(1)} GB` : ''
      return `${model} is unloaded${freed}. Your next message loads it again, so that one starts slower.`
    }
    await delay(FREED_POLL_MS, undefined, { signal })
  }
  return `${model} is still in use. Ollama frees its memory once it is done.`
}
