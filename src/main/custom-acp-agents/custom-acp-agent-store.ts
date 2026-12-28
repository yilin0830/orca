import { createHash, randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import * as z from 'zod'
import {
  customAcpAgentFields,
  customAcpAgentIdSchema,
  MAX_CUSTOM_ACP_AGENTS,
  type CustomAcpAgentsState,
  type CustomAcpAgentDraft,
  type CustomAcpAgentSaveResult
} from '#shared/custom-acp-agents/custom-acp-agent-definition'
import { rememberCustomAcpAgentNames } from '#shared/agent-launch/catalog/custom-acp-agent'
import type { CustomAcpAgentId } from '#shared/agent-launch/catalog/tui-agent'
import { lazyZodSchema } from '#shared/schema/lazy-zod-schema'
import { hasErrorCode } from '#shared/errors/errno-code'
import {
  requireEncryptedSecretStore,
  sealProjectSecretString,
  unsealProjectSecretString,
  writePrivateSecretStoreFile
} from '../credentials/project-secrets/project-secret-sealing'
import { getProfileUserDataPath } from '../orca-profiles/profile-storage-paths'

const MAX_REMOVED_AGENTS = 100

const savedAgentSchema = lazyZodSchema(() =>
  z.object({
    id: customAcpAgentIdSchema,
    ...customAcpAgentFields,
    env: z.array(z.object({ name: z.string(), sealed: z.string() }))
  })
)
const savedFileSchema = lazyZodSchema(() =>
  z.object({
    version: z.literal(1),
    agents: z.array(savedAgentSchema),
    /** Chats of a removed agent stay readable under its name. */
    removed: z.array(z.object({ id: customAcpAgentIdSchema, name: customAcpAgentFields.name }))
  })
)
type SavedAgent = z.infer<typeof savedAgentSchema>
type SavedFile = z.infer<typeof savedFileSchema>

let saved: SavedFile = { version: 1, agents: [], removed: [] }
let unreadable = false
let writes: Promise<unknown> = Promise.resolve()
const listeners = new Set<() => void>()

const filePath = (): string => join(getProfileUserDataPath(), 'custom-acp-agents', 'agents.json')

function adopt(next: SavedFile): void {
  saved = next
  rememberCustomAcpAgentNames([...next.removed, ...next.agents])
  listeners.forEach((listener) => listener())
}

export async function loadCustomAcpAgents(): Promise<void> {
  try {
    adopt(savedFileSchema.parse(JSON.parse(await readFile(filePath(), 'utf8'))))
  } catch (error) {
    if (!hasErrorCode(error, 'ENOENT')) {
      unreadable = true
      console.warn('[custom-acp-agents] the saved agents could not be read', filePath())
    }
  }
}

export function onCustomAcpAgentsChanged(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function customAcpAgentsState(): CustomAcpAgentsState {
  return {
    agents: saved.agents.map(({ env, ...agent }) => ({
      ...agent,
      envNames: env.map(({ name }) => name)
    })),
    removed: saved.removed
  }
}

/** Every agent whose chats this host may hold, removed ones included. */
export function knownCustomAcpAgentIds(): CustomAcpAgentId[] {
  return [...saved.agents, ...saved.removed].map(({ id }) => id)
}

export function customAcpAgent(id: string): SavedAgent | null {
  return saved.agents.find((agent) => agent.id === id) ?? null
}

/** Names the program a chat started with, so an edit never reopens it with another one. */
export function customAcpAgentFingerprint({
  command,
  args
}: Pick<SavedAgent, 'command' | 'args'>): string {
  return `sha256-${createHash('sha256')
    .update(JSON.stringify([command, args]))
    .digest('hex')}`
}

export function customAcpAgentEnvironment(agent: SavedAgent): Record<string, string> {
  return Object.fromEntries(
    agent.env.map(({ name, sealed }) => [name, unsealProjectSecretString(sealed)])
  )
}

function change<T>(run: (current: SavedFile) => Promise<{ next?: SavedFile; result: T }>) {
  const done = writes.then(async () => {
    if (unreadable) {
      throw new Error(`${filePath()} could not be read`)
    }
    const { next, result } = await run(saved)
    if (next) {
      await writePrivateSecretStoreFile(filePath(), `${JSON.stringify(next, null, 2)}\n`)
      adopt(next)
    }
    return result
  })
  writes = done.catch(() => {})
  return done
}

export function saveCustomAcpAgent(draft: CustomAcpAgentDraft): Promise<CustomAcpAgentSaveResult> {
  return change<CustomAcpAgentSaveResult>(async (current) => {
    const before = current.agents.find((agent) => agent.id === draft.id)
    if (draft.id && !before) {
      return { result: { ok: false, reason: 'not-found' } }
    }
    if (!before && current.agents.length >= MAX_CUSTOM_ACP_AGENTS) {
      return { result: { ok: false, reason: 'too-many' } }
    }
    if (draft.env.some(({ value }) => value !== undefined)) {
      try {
        requireEncryptedSecretStore()
      } catch {
        return { result: { ok: false, reason: 'secrets-unavailable' } }
      }
    }
    const env = await Promise.all(
      draft.env.map(async ({ name, value }) => ({
        name,
        sealed:
          value === undefined
            ? before?.env.find((entry) => entry.name === name)?.sealed
            : await sealProjectSecretString(value)
      }))
    )
    const { name, command, args, enabled } = draft
    const agent = savedAgentSchema.parse({
      id: before?.id ?? `custom-acp-${randomBytes(6).toString('hex')}`,
      name,
      command,
      args,
      enabled,
      env
    })
    const agents = before
      ? current.agents.map((entry) => (entry === before ? agent : entry))
      : [...current.agents, agent]
    return { next: { ...current, agents }, result: { ok: true } }
  })
}

export function removeCustomAcpAgent(id: CustomAcpAgentId): Promise<CustomAcpAgentSaveResult> {
  return change<CustomAcpAgentSaveResult>(async (current) => {
    const agent = current.agents.find((entry) => entry.id === id)
    if (!agent) {
      return { result: { ok: true } }
    }
    const agents = current.agents.filter((entry) => entry !== agent)
    const removed = [...current.removed, { id, name: agent.name }].slice(-MAX_REMOVED_AGENTS)
    return { next: { ...current, agents, removed }, result: { ok: true } }
  })
}
