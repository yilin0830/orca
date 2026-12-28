// @protected-copy: says what a user-defined agent's command may do.
import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'
import type { CustomAcpAgentSaveResult } from '#shared/custom-acp-agents/custom-acp-agent-definition'
import { searchKeywords } from '../../search/settings-search-keywords'

export function getCustomAgentsTitle(t: Translate = translate): string {
  return t('agents.custom.title', 'Custom agents')
}

export function getCustomAgentsDescription(t: Translate = translate): string {
  return t(
    'agents.custom.description',
    'Chat with any agent that speaks the Agent Client Protocol (ACP) on this computer.'
  )
}

export function getCustomAgentsSearchKeywords(): string[] {
  return [
    'ACP',
    ...searchKeywords([
      ['auto.components.settings.agents.search.96ba2373b6', 'agent'],
      ['auto.components.settings.agents.search.167daeb5e9', 'command'],
      ['agents.custom.searchCustom', 'custom'],
      ['agents.custom.searchAdd', 'add agent']
    ])
  ]
}

export function customAgentSaveError(
  reason: Extract<CustomAcpAgentSaveResult, { ok: false }>['reason'],
  t: Translate
): string {
  switch (reason) {
    case 'secrets-unavailable':
      return t(
        'agents.custom.secretsUnavailable',
        'This computer can’t encrypt saved values right now, so the agent was not saved. Remove its environment variables or unlock the system keychain.'
      )
    case 'too-many':
      return t('agents.custom.tooMany', 'Remove an agent before adding another.')
    case 'not-found':
      return t('agents.custom.notFound', 'This agent was already removed.')
    case 'failed':
      return t('agents.custom.saveFailed', 'Could not save this agent.')
  }
}
