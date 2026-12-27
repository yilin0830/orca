import { useEffect, useState } from 'react'
import type { CustomAcpAgent } from '#shared/custom-acp-agents/custom-acp-agent-definition'

export function useCustomAgents(): readonly CustomAcpAgent[] | null {
  const [agents, setAgents] = useState<readonly CustomAcpAgent[] | null>(null)
  useEffect(() => {
    let live = true
    const stop = window.api.customAcpAgents?.onChanged((state) => setAgents(state.agents))
    void window.api.customAcpAgents
      ?.list()
      .then((state) => live && setAgents((current) => current ?? state.agents))
      .catch((error: unknown) => console.warn('[custom-acp-agents] not read', error))
    return () => {
      live = false
      stop?.()
    }
  }, [])
  return agents
}
