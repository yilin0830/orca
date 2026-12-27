import type {
  CustomAcpAgentDraft,
  CustomAcpAgentSaveResult,
  CustomAcpAgentsState
} from '#shared/custom-acp-agents/custom-acp-agent-definition'

export type CustomAcpAgentsApi = {
  list: () => Promise<CustomAcpAgentsState>
  onChanged: (callback: (state: CustomAcpAgentsState) => void) => () => void
  save: (draft: CustomAcpAgentDraft) => Promise<CustomAcpAgentSaveResult>
  remove: (id: string) => Promise<CustomAcpAgentSaveResult>
}
