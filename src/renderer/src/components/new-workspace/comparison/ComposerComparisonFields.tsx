import React, { useId, useMemo } from 'react'
import { Plus, X } from 'lucide-react'
import { ComposerAgentPicker } from '@/components/new-workspace/composer/ComposerAgentPicker'
import type { NewWorkspaceComposerCardProps } from '@/components/new-workspace/composer/new-workspace-composer-card-props'
import { Button } from '@/components/ui/button'
import { SwitchIndicator } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { useTranslate } from '@/i18n/use-translate'
import { isChatOnlyAgent } from '#shared/agent-launch/catalog/tui-agent-config'
import type { ComposerComparison } from './use-composer-comparison'

export function ComposerComparisonSwitch({
  comparison
}: {
  comparison: ComposerComparison
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <button
      type="button"
      role="switch"
      aria-checked={comparison.enabled}
      disabled={comparison.linkedItem}
      title={
        comparison.linkedItem
          ? t('components.newWorkspace.comparison.linkedItem', 'Remove the linked item to compare')
          : t(
              'components.newWorkspace.comparison.switchHint',
              'Send one prompt to several agents, each in its own worktree'
            )
      }
      onClick={() => comparison.setEnabled(!comparison.enabled)}
      className="group flex w-fit cursor-pointer items-center gap-1.5 rounded-md text-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50"
    >
      <span className="text-muted-foreground transition-colors group-enabled:group-hover:text-foreground">
        {t('components.newWorkspace.comparison.switch', 'Compare')}
      </span>
      <SwitchIndicator checked={comparison.enabled} size="compact" />
    </button>
  )
}

export function ComposerComparisonFields({
  comparison,
  agentSurfaceRows,
  ...picker
}: Pick<
  NewWorkspaceComposerCardProps,
  | 'agentSurfaceRows'
  | 'detectedAgentIds'
  | 'disabledTuiAgents'
  | 'agentSetupDisabled'
  | 'createDisabled'
  | 'onCreate'
  | 'defaultTuiAgent'
  | 'onSetDefaultAgent'
> & {
  comparison: ComposerComparison
}): React.JSX.Element {
  const t = useTranslate()
  const promptId = useId()
  const { addRun, removeRun } = comparison
  // A chat-only agent changes no files, and the prompt would leave before its chat could warn where.
  const comparableRows = useMemo(
    () =>
      agentSurfaceRows?.model.state === 'settled'
        ? {
            ...agentSurfaceRows,
            model: {
              ...agentSurfaceRows.model,
              rows: agentSurfaceRows.model.rows.filter((row) => !isChatOnlyAgent(row.agent))
            }
          }
        : agentSurfaceRows,
    [agentSurfaceRows]
  )
  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        {comparison.runs.map((run) => (
          <div key={run.id} className="flex items-center gap-1" data-comparison-run="">
            <div className="min-w-0 flex-1">
              <ComposerAgentPicker
                {...picker}
                agentSurfaceRows={comparableRows && { ...comparableRows, selection: run.selection }}
                quickAgent={run.agent}
                agentPickerDraft={run.draft}
                requiredLabel={t(
                  'components.newWorkspace.comparison.chooseAgent',
                  'Choose an agent'
                )}
                onQuickAgentChange={(agent, surface, draft, entry) =>
                  comparison.pickRun(run.id, { agent, surface, draft, entry })
                }
              />
            </div>
            {removeRun ? (
              <Button
                type="button"
                variant="ghost-muted"
                size="icon-xs"
                aria-label={t('components.newWorkspace.comparison.removeAgent', 'Remove agent')}
                onClick={() => removeRun(run.id)}
              >
                <X className="size-3.5" />
              </Button>
            ) : null}
          </div>
        ))}
        {addRun ? (
          <Button type="button" variant="ghost" size="xs" className="-ml-2" onClick={addRun}>
            <Plus className="size-3.5" />
            {t('components.newWorkspace.comparison.addAgent', 'Add agent')}
          </Button>
        ) : null}
      </div>
      <div className="space-y-1">
        <label htmlFor={promptId} className="text-xs font-medium text-muted-foreground">
          {t('components.newWorkspace.comparison.prompt', 'Prompt')}
        </label>
        <Textarea
          id={promptId}
          value={comparison.prompt}
          onChange={(event) => comparison.setPrompt(event.target.value)}
          placeholder={t(
            'components.newWorkspace.comparison.promptPlaceholder',
            'What should every agent do?'
          )}
          className="max-h-48 min-h-20"
        />
        <p className="text-xs text-muted-foreground">
          {t(
            'components.newWorkspace.comparison.hint',
            'Sent to every agent as soon as its worktree is ready. All worktrees start from the same commit.'
          )}
        </p>
      </div>
    </div>
  )
}
