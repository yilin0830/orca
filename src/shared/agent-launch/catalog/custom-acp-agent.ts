import type { BuiltInTuiAgent, CustomAcpAgentId, TuiAgent } from './tui-agent'

const CUSTOM_ACP_AGENT_ID = /^custom-acp-[a-z0-9]{8,32}$/

export function isCustomAcpAgentId(value: unknown): value is CustomAcpAgentId {
  return typeof value === 'string' && CUSTOM_ACP_AGENT_ID.test(value)
}

const names = new Map<string, string>()

export function rememberCustomAcpAgentNames(
  agents: readonly { id: string; name?: string }[]
): void {
  for (const { id, name } of agents) {
    if (name && isCustomAcpAgentId(id)) {
      names.set(id, name)
    }
  }
}

export function customAcpAgentName(id: CustomAcpAgentId): string {
  return names.get(id) ?? 'Custom agent'
}

/** A table of the built-in agents that also answers for user-defined ones, which its keys leave out. */
export function agentTable<T>(
  builtIn: Record<BuiltInTuiAgent, T>,
  custom: (id: CustomAcpAgentId) => T
): Record<TuiAgent, T> {
  return new Proxy<Record<TuiAgent, T>>(builtIn, {
    get: (table, key) => (isCustomAcpAgentId(key) ? custom(key) : Reflect.get(table, key))
  })
}
