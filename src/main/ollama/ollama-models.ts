import * as z from 'zod'
import { mapWithConcurrency } from '#shared/concurrency/map-with-concurrency'
import { lazyZodSchema } from '#shared/schema/lazy-zod-schema'
import { OllamaStatusError, requestOllamaJson } from './ollama-client'
import type { OllamaEndpoint } from './ollama-endpoint'
import { ollamaThinkingSchema, type OllamaThinking } from './ollama-thinking'

const MAX_MODELS = 300
const DESCRIBE_CONCURRENCY = 4

/** Ollama fills these for a model it runs on its own servers. */
const remoteSchema = lazyZodSchema(() =>
  z.object({ remote_model: z.string().optional(), remote_host: z.string().optional() })
)

const tagsSchema = lazyZodSchema(() =>
  z.object({
    models: z.array(
      remoteSchema.extend({
        name: z.string().min(1),
        size: z.number().optional(),
        details: z
          .object({ parameter_size: z.string(), quantization_level: z.string() })
          .partial()
          .nullish()
      })
    )
  })
)

const showSchema = lazyZodSchema(() =>
  remoteSchema.extend({
    capabilities: z.array(z.string()).nullish(),
    // Levels Orca can't read cost the picker, not the chat.
    thinking: ollamaThinkingSchema.nullish().catch(null)
  })
)

export type OllamaModel = {
  name: string
  description?: string
  thinking: OllamaThinking | null
}
export type OllamaModelDetails = {
  remote: boolean
  capabilities: readonly string[] | null
  thinking: OllamaThinking | null
}

export class OllamaModelMissingError extends Error {
  constructor(model: string) {
    super(`${model} is no longer installed in Ollama. Pick another model.`)
    this.name = 'OllamaModelMissingError'
  }
}

/** Whether Ollama runs the model on its own servers, by what it reports or by the name it gives them. */
export function isOllamaCloudModel(model: {
  name: string
  remote_model?: string
  remote_host?: string
}): boolean {
  return Boolean(model.remote_model || model.remote_host) || /[:-]cloud$/i.test(model.name)
}

export async function describeOllamaModel(
  endpoint: OllamaEndpoint,
  name: string,
  signal?: AbortSignal
): Promise<OllamaModelDetails> {
  try {
    const shown = await requestOllamaJson(endpoint, '/api/show', showSchema, {
      body: { model: name },
      signal
    })
    return {
      remote: isOllamaCloudModel({ ...shown, name }),
      capabilities: shown.capabilities ?? null,
      thinking: shown.thinking ?? null
    }
  } catch (error) {
    throw error instanceof OllamaStatusError && error.status === 404
      ? new OllamaModelMissingError(name)
      : error
  }
}

/** Installed models that chat on the server itself, most recently changed first. */
export async function listOllamaChatModels(
  endpoint: OllamaEndpoint,
  signal?: AbortSignal
): Promise<OllamaModel[]> {
  const { models } = await requestOllamaJson(endpoint, '/api/tags', tagsSchema, { signal })
  const local = models.filter((model) => !isOllamaCloudModel(model)).slice(0, MAX_MODELS)
  const described = await mapWithConcurrency(local, DESCRIBE_CONCURRENCY, async (model) => {
    // A model that can't be described stays listed; the prompt checks it again.
    const details = await describeOllamaModel(endpoint, model.name, signal).catch(() => null)
    const chats = details?.capabilities?.includes('completion') ?? true
    return details?.remote || !chats
      ? null
      : { name: model.name, ...modelDescription(model), thinking: details?.thinking ?? null }
  })
  return described.filter((model) => model !== null)
}

function modelDescription({
  size,
  details
}: {
  size?: number
  details?: { parameter_size?: string; quantization_level?: string } | null
}): { description?: string } {
  const parts = [
    details?.parameter_size,
    details?.quantization_level,
    size ? `${(size / 1e9).toFixed(1)} GB` : undefined
  ].filter((part) => part)
  return parts.length > 0 ? { description: parts.join(' · ') } : {}
}
