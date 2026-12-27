import * as z from 'zod'
import { isCustomAcpAgentId } from '../agent-launch/catalog/custom-acp-agent'
import type { CustomAcpAgentId } from '../agent-launch/catalog/tui-agent'
import { lazyZodSchema } from '../schema/lazy-zod-schema'

export const MAX_CUSTOM_ACP_AGENTS = 32
const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,127}$/
// oxlint-disable-next-line no-control-regex -- one line of visible text is the point.
const CONTROL_CHARACTER = /[\u0000-\u001f\u007f]/
const WINDOWS_DRIVE_OR_UNC = /^(?:[A-Za-z]:[\\/]|\\\\)/

/** A program found on PATH or by its full path: a relative path would run a file from the chat's folder. */
export function isCustomAcpAgentCommand(command: string): boolean {
  return (
    command.length > 0 &&
    command.length <= 1024 &&
    command === command.trim() &&
    !CONTROL_CHARACTER.test(command) &&
    (!/[\\/\s]/.test(command) || command.startsWith('/') || WINDOWS_DRIVE_OR_UNC.test(command))
  )
}

export function isCustomAcpAgentEnvName(name: string): boolean {
  return ENV_NAME.test(name)
}

export const customAcpAgentIdSchema = lazyZodSchema(() =>
  z.custom<CustomAcpAgentId>(isCustomAcpAgentId)
)

export const customAcpAgentFields = {
  name: lazyZodSchema(() =>
    z
      .string()
      .trim()
      .min(1)
      .max(60)
      .refine((name) => !CONTROL_CHARACTER.test(name))
  ),
  command: lazyZodSchema(() => z.string().refine(isCustomAcpAgentCommand)),
  args: lazyZodSchema(() =>
    z
      .array(
        z
          .string()
          .max(4096)
          .refine((arg) => !arg.includes('\0'))
      )
      .max(64)
  ),
  enabled: lazyZodSchema(() => z.boolean())
}

export const customAcpAgentDraftSchema = lazyZodSchema(() =>
  z.object({
    /** Absent adds an agent. */
    id: customAcpAgentIdSchema.optional(),
    ...customAcpAgentFields,
    env: z
      .array(
        z.object({
          name: z.string().regex(ENV_NAME),
          /** Absent keeps the saved value. */
          value: z
            .string()
            .max(16_384)
            .refine((value) => !value.includes('\0'))
            .optional()
        })
      )
      .max(64)
      .refine((env) => new Set(env.map(({ name }) => name)).size === env.length)
  })
)

export type CustomAcpAgentDraft = z.infer<typeof customAcpAgentDraftSchema>

/** Saved values stay in the main process; a window learns only their names. */
export type CustomAcpAgent = Omit<CustomAcpAgentDraft, 'id' | 'env'> & {
  id: CustomAcpAgentId
  envNames: string[]
}

export type CustomAcpAgentsState = {
  agents: CustomAcpAgent[]
  removed: { id: CustomAcpAgentId; name: string }[]
}

export type CustomAcpAgentSaveResult =
  | { ok: true }
  | { ok: false; reason: 'secrets-unavailable' | 'too-many' | 'not-found' | 'failed' }
