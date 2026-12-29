import * as z from 'zod'
import { lazyZodSchema } from '#shared/schema/lazy-zod-schema'
import type { AgentSessionOptionChoice } from '#shared/agent-session/agent-session-wire'

const MAX_LEVELS = 16
const MAX_LEVEL_CHARS = 64
const ON = 'on'
const OFF = 'off'

const thinkSchema = lazyZodSchema(() =>
  z.union([z.boolean(), z.string().min(1).max(MAX_LEVEL_CHARS)])
)

/** What `/api/show` says a model's `think` can be; older servers leave it out. */
export const ollamaThinkingSchema = lazyZodSchema(() =>
  z.object({ values: z.array(thinkSchema), default: thinkSchema.nullish() })
)
export type OllamaThinking = z.infer<typeof ollamaThinkingSchema>

export type OllamaThinkingLevels = { choices: AgentSessionOptionChoice[]; defaultLevel: string }

const levelOf = (value: boolean | string): string =>
  typeof value === 'string' ? value : value ? ON : OFF

/** Null when the model leaves nothing to pick. */
export function ollamaThinkingLevels(
  thinking: OllamaThinking | null | undefined
): OllamaThinkingLevels | null {
  const levels = [...new Set(thinking?.values.map(levelOf))].slice(0, MAX_LEVELS)
  if (!thinking || levels.length < 2) {
    return null
  }
  const reported = thinking.default == null ? ON : levelOf(thinking.default)
  return {
    choices: levels.map((value) => ({
      value,
      label: value.charAt(0).toUpperCase() + value.slice(1)
    })),
    defaultLevel: levels.includes(reported) ? reported : levels[0]!
  }
}

/** The person's level while this model has it, so one picked for another model never fails a send. */
export function pickedThinkingLevel(levels: OllamaThinkingLevels, picked: string | null): string {
  return picked !== null && levels.choices.some(({ value }) => value === picked)
    ? picked
    : levels.defaultLevel
}

/** The request's `think`; undefined leaves it to the model. */
export function ollamaThink(
  model: { thinking: OllamaThinking | null; capabilities: readonly string[] | null },
  picked: string | null
): boolean | string | undefined {
  const levels = ollamaThinkingLevels(model.thinking)
  if (levels) {
    const level = pickedThinkingLevel(levels, picked)
    return level === ON ? true : level === OFF ? false : level
  }
  return model.capabilities?.includes('thinking') && model.thinking?.values[0] !== false
    ? true
    : undefined
}
