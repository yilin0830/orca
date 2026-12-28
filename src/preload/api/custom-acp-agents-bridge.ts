import { ipcRenderer } from 'electron'
import type { CustomAcpAgentsState } from '#shared/custom-acp-agents/custom-acp-agent-definition'
import type { PreloadApi } from '../api-types'
import { subscribeToIpc } from './subscribe-to-ipc'

export const customAcpAgentsApi = {
  list: () => ipcRenderer.invoke('customAcpAgents:list'),
  onChanged: (callback) =>
    subscribeToIpc(
      'customAcpAgents:changed',
      (_event: Electron.IpcRendererEvent, state: CustomAcpAgentsState) => callback(state)
    ),
  save: (draft) => ipcRenderer.invoke('customAcpAgents:save', draft),
  remove: (id) => ipcRenderer.invoke('customAcpAgents:remove', id)
} satisfies NonNullable<PreloadApi['customAcpAgents']>
