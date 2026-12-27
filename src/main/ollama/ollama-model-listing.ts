import * as z from 'zod'
import { lazyZodSchema } from '#shared/schema/lazy-zod-schema'
import type { AgentSessionModelOption } from '#shared/agent-session/options/model-catalog/agent-session-model-option'
import type { InitializeResponse } from '../acp/generated/acp-protocol.generated'

/** Lists models before any chat exists; answered by `orca ollama acp`. */
export const OLLAMA_MODELS_METHOD = '_orca/ollama/models'

const listedSchema = lazyZodSchema(() =>
  z.object({
    models: z.array(
      z.object({ value: z.string(), name: z.string(), description: z.string().optional() })
    )
  })
)

export async function readOllamaModels(
  _initialized: InitializeResponse,
  connection: { requestSessionFreeExtension(method: string, params: unknown): Promise<unknown> }
): Promise<AgentSessionModelOption[]> {
  const { models } = listedSchema.parse(
    await connection.requestSessionFreeExtension(OLLAMA_MODELS_METHOD, {})
  )
  return models.map(({ value, name, description }, index) => ({
    id: value,
    label: name,
    ...(description ? { description } : {}),
    isDefault: index === 0,
    efforts: []
  }))
}
