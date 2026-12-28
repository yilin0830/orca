import { useId, useState } from 'react'
import { BotToolArgumentRows } from '@/components/bots/tools/BotToolArgumentRows'
import { BotToolSecretRows } from '@/components/bots/tools/BotToolSecretRows'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useTranslate } from '@/i18n/use-translate'
import {
  hasSavedValue,
  type BotToolDraft,
  type SecretDraft
} from '#shared/bots/tools/bot-tool-draft'
import {
  isCustomAcpAgentCommand,
  isCustomAcpAgentEnvName,
  type CustomAcpAgent
} from '#shared/custom-acp-agents/custom-acp-agent-definition'
import { createNonSecureContextUuid as createBrowserUuid } from '#shared/identifiers/non-secure-context-uuid'
import { customAgentSaveError } from './custom-agents-copy'

const keepsSavedValue = (row: SecretDraft): boolean => row.value === '' && hasSavedValue(row, 'env')

function environmentReady(rows: readonly SecretDraft[]): boolean {
  return (
    rows.every(
      (row) => isCustomAcpAgentEnvName(row.key) && (row.value !== '' || hasSavedValue(row, 'env'))
    ) && new Set(rows.map(({ key }) => key)).size === rows.length
  )
}

/** Mounted per opening, so each one starts from what is saved. */
export function CustomAgentDialog({
  agent,
  onClose
}: {
  agent: CustomAcpAgent | null
  onClose: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const nameId = useId()
  const commandId = useId()
  const commandHintId = useId()
  const [name, setName] = useState(agent?.name ?? '')
  const [command, setCommand] = useState(agent?.command ?? '')
  const [args, setArgs] = useState<BotToolDraft['args']>(() =>
    (agent?.args ?? []).map((value) => ({ id: createBrowserUuid(), value }))
  )
  const [env, setEnv] = useState<SecretDraft[]>(() =>
    (agent?.envNames ?? []).map((key) => ({
      id: createBrowserUuid(),
      key,
      value: '',
      savedKey: key
    }))
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const commandInvalid = command !== '' && !isCustomAcpAgentCommand(command)
  const environment = env.filter((row) => row.key !== '' || row.value !== '')
  const ready =
    name.trim() !== '' && isCustomAcpAgentCommand(command) && environmentReady(environment)
  const programChanged =
    agent !== null &&
    (command !== agent.command ||
      JSON.stringify(args.map(({ value }) => value)) !== JSON.stringify(agent.args))

  const save = async (): Promise<void> => {
    setSaving(true)
    setError(null)
    const result = await window.api.customAcpAgents
      ?.save({
        ...(agent ? { id: agent.id } : {}),
        name,
        command,
        args: args.map(({ value }) => value),
        enabled: agent?.enabled ?? true,
        env: environment.map((row) => ({
          name: row.key,
          ...(keepsSavedValue(row) ? {} : { value: row.value })
        }))
      })
      .catch(() => null)
    if (result?.ok) {
      onClose()
      return
    }
    setSaving(false)
    setError(customAgentSaveError(result?.reason ?? 'failed', t))
  }

  return (
    <Dialog open onOpenChange={(open) => (open || saving ? undefined : onClose())}>
      <DialogContent surface="security" scrollable className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {agent
              ? t('agents.custom.editTitle', 'Edit agent')
              : t('agents.custom.addTitle', 'Add an agent')}
          </DialogTitle>
          <DialogDescription>
            {t(
              'agents.custom.trust',
              'Orca runs this command with your account’s access to this computer. Only add an agent you trust.'
            )}
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            if (ready && !saving) {
              void save()
            }
          }}
        >
          <div className="space-y-1">
            <Label htmlFor={nameId}>{t('agents.custom.name', 'Name')}</Label>
            <Input
              id={nameId}
              autoFocus
              autoComplete="off"
              maxLength={60}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor={commandId}>{t('agents.custom.command', 'Command')}</Label>
            <Input
              id={commandId}
              variant="code"
              autoComplete="off"
              maxLength={1024}
              aria-invalid={commandInvalid}
              aria-describedby={commandHintId}
              value={command}
              onChange={(event) => setCommand(event.target.value)}
            />
            <p id={commandHintId} className="text-xs text-muted-foreground">
              {t(
                'agents.custom.commandHint',
                'A program on your PATH or its full path. Put each argument in its own row.'
              )}
            </p>
          </div>
          <div className="space-y-2">
            <Label>{t('agents.custom.arguments', 'Arguments')}</Label>
            <BotToolArgumentRows rows={args} onChange={setArgs} />
          </div>
          <div className="space-y-2">
            <Label>{t('agents.custom.environment', 'Environment variables')}</Label>
            <BotToolSecretRows kind="variable" locked rows={env} onChange={setEnv} />
          </div>
          <p className="text-xs text-muted-foreground">
            {t(
              'agents.custom.permissions',
              'New chats start in Ask, where Orca shows each permission the agent requests. An agent that doesn’t request permission acts without asking.'
            )}
          </p>
          {programChanged ? (
            <p role="status" className="text-xs text-foreground">
              {t(
                'agents.custom.programChanged',
                'Chats started with the previous command or arguments won’t continue with these. Start a new chat after saving.'
              )}
            </p>
          ) : null}
          {error ? (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="ghost" disabled={saving} onClick={onClose}>
              {t('agents.custom.cancel', 'Cancel')}
            </Button>
            <Button type="submit" disabled={!ready || saving}>
              {agent
                ? t('agents.custom.save', 'Save changes')
                : t('agents.custom.add', 'Add agent')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
