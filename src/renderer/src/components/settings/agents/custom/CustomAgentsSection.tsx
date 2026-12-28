import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { useTranslate } from '@/i18n/use-translate'
import { useConfirmationDialog } from '@/lib/confirmation/confirmation-dialog-context'
import { useHostStructuredAgentAvailability } from '@/runtime/native-chat/agent-catalogs/use-host-structured-agent-availability'
import type {
  CustomAcpAgent,
  CustomAcpAgentSaveResult
} from '#shared/custom-acp-agents/custom-acp-agent-definition'
import { LOCAL_EXECUTION_HOST_ID } from '#shared/execution-host/execution-host'
import { SettingsRow } from '../../form-controls/SettingsFormControls'
import { SearchableSetting } from '../../section-layout/SearchableSetting'
import { SettingsGroup, SettingsGroupScrollRows } from '../../section-layout/SettingsGroup'
import { CustomAgentDialog } from './CustomAgentDialog'
import {
  customAgentSaveError,
  getCustomAgentsDescription,
  getCustomAgentsSearchKeywords,
  getCustomAgentsTitle
} from './custom-agents-copy'
import { useCustomAgents } from './use-custom-agents'

/** This computer's Settings only: a definition is a command to run here. */
export function CustomAgentsSection(): React.JSX.Element {
  const t = useTranslate()
  const confirm = useConfirmationDialog()
  const agents = useCustomAgents()
  const [editing, setEditing] = useState<CustomAcpAgent | 'new' | null>(null)
  const availability = useHostStructuredAgentAvailability({
    executionHostId: LOCAL_EXECUTION_HOST_ID,
    runtimeId: null,
    pairingRevision: undefined,
    contact: '',
    hold: true
  })
  const commandMissing = ({ id }: CustomAcpAgent): boolean =>
    availability?.state === 'received' && availability.byAgent.get(id)?.chatProgram === 'missing'
  const title = getCustomAgentsTitle(t)
  const description = getCustomAgentsDescription(t)

  const report = async (saving: Promise<CustomAcpAgentSaveResult> | undefined): Promise<void> => {
    const result = await saving?.catch(() => null)
    if (!result?.ok) {
      toast.error(customAgentSaveError(result?.reason ?? 'failed', t))
    }
  }
  const setEnabled = ({ envNames, ...agent }: CustomAcpAgent, enabled: boolean): Promise<void> =>
    report(
      window.api.customAcpAgents?.save({
        ...agent,
        enabled,
        env: envNames.map((name) => ({ name }))
      })
    )
  const remove = async (agent: CustomAcpAgent): Promise<void> => {
    const confirmed = await confirm({
      title: t('agents.custom.removeTitle', 'Remove {{name}}?', { name: agent.name }),
      description: t(
        'agents.custom.removeDescription',
        'Its command and saved environment variables are deleted. You can still read its chats, but not continue them.'
      ),
      confirmLabel: t('agents.custom.remove', 'Remove'),
      confirmVariant: 'destructive'
    })
    if (confirmed) {
      await report(window.api.customAcpAgents?.remove(agent.id))
    }
  }

  return (
    <SearchableSetting
      title={title}
      description={description}
      keywords={[...getCustomAgentsSearchKeywords(), ...(agents ?? []).map(({ name }) => name)]}
    >
      <SettingsGroup
        title={title}
        description={description}
        wrapAction
        action={
          <Button type="button" variant="outline" size="sm" onClick={() => setEditing('new')}>
            {t('agents.custom.add', 'Add agent')}
          </Button>
        }
      >
        {agents && agents.length > 0 ? (
          <SettingsGroupScrollRows rowCount={agents.length} label={title}>
            {agents.map((agent) => (
              <SettingsRow
                key={agent.id}
                className="flex-nowrap"
                label={agent.name}
                description={
                  <span className="block truncate font-mono" title={commandLine(agent)}>
                    {commandLine(agent)}
                  </span>
                }
                note={
                  commandMissing(agent) ? (
                    <p className="text-xs text-destructive">
                      {t(
                        'agents.custom.commandMissing',
                        'Orca can’t find this command. Check its name or enter its full path.'
                      )}
                    </p>
                  ) : null
                }
                control={
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label={t('agents.custom.editNamed', 'Edit {{name}}', {
                        name: agent.name
                      })}
                      onClick={() => setEditing(agent)}
                    >
                      {t('agents.custom.edit', 'Edit')}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label={t('agents.custom.removeNamed', 'Remove {{name}}', {
                        name: agent.name
                      })}
                      onClick={() => void remove(agent)}
                    >
                      {t('agents.custom.remove', 'Remove')}
                    </Button>
                    <Switch
                      className="ml-2"
                      checked={agent.enabled}
                      onCheckedChange={(enabled) => void setEnabled(agent, enabled)}
                      aria-label={t('agents.custom.enableNamed', 'Offer {{name}} for new chats', {
                        name: agent.name
                      })}
                    />
                  </div>
                }
              />
            ))}
          </SettingsGroupScrollRows>
        ) : null}
      </SettingsGroup>
      {editing ? (
        <CustomAgentDialog
          agent={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </SearchableSetting>
  )
}

function commandLine({ command, args }: CustomAcpAgent): string {
  return [command, ...args].map((part) => (/^\S+$/.test(part) ? part : `"${part}"`)).join(' ')
}
