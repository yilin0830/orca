import type { CUSTOM_ACP_AGENT_IPC_CHANNELS } from '#shared/backend/backend-local-tools-ipc-channels'
import {
  customAcpAgentDraftSchema,
  customAcpAgentIdSchema,
  type CustomAcpAgentSaveResult
} from '#shared/custom-acp-agents/custom-acp-agent-definition'
import { errorMessage } from '#shared/errors/error-message'
import {
  customAcpAgentsState,
  onCustomAcpAgentsChanged,
  removeCustomAcpAgent,
  saveCustomAcpAgent
} from '../../custom-acp-agents/custom-acp-agent-store'
import { broadcastToAllWindows } from '../../host/full-window-broadcast-port'
import { registerIpcHandlers, type IpcHandleRegistrar } from '../lazy-ipc-group'

function failed(error: unknown): CustomAcpAgentSaveResult {
  console.error('[custom-acp-agents] save failed:', errorMessage(error))
  return { ok: false, reason: 'failed' }
}

/** The only way in: no RPC method, CLI command or paired client may define a command to run here. */
export function registerCustomAcpAgentHandlers(
  ipc: IpcHandleRegistrar<(typeof CUSTOM_ACP_AGENT_IPC_CHANNELS)[number]>
): void {
  onCustomAcpAgentsChanged(() =>
    broadcastToAllWindows('customAcpAgents:changed', customAcpAgentsState())
  )
  registerIpcHandlers(ipc, {
    'customAcpAgents:list': () => customAcpAgentsState(),
    'customAcpAgents:save': (_event, draft: unknown) =>
      saveCustomAcpAgent(customAcpAgentDraftSchema.parse(draft)).catch(failed),
    'customAcpAgents:remove': (_event, id: unknown) =>
      removeCustomAcpAgent(customAcpAgentIdSchema.parse(id)).catch(failed)
  })
}
