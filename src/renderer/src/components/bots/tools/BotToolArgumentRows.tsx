import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useTranslate } from '@/i18n/use-translate'
import { createNonSecureContextUuid as createBrowserUuid } from '#shared/identifiers/non-secure-context-uuid'
import type { BotToolDraft } from '#shared/bots/tools/bot-tool-draft'

/** A command's arguments, one exact argument per row. */
export function BotToolArgumentRows({
  rows,
  onChange
}: {
  rows: BotToolDraft['args']
  onChange: (rows: BotToolDraft['args']) => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <>
      {rows.map((arg, index) => (
        <div key={arg.id} className="flex gap-2">
          <Input
            variant="code"
            className="min-w-0 flex-1"
            aria-label={t('settings.bots.tools.details.argumentLabel', 'Argument {{index}}', {
              index: index + 1
            })}
            value={arg.value}
            onChange={(event) =>
              onChange(
                rows.map((row, i) => (i === index ? { ...row, value: event.target.value } : row))
              )
            }
          />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={t(
              'settings.bots.tools.details.removeArgumentLabel',
              'Remove argument {{index}}',
              { index: index + 1 }
            )}
            onClick={() => onChange(rows.filter((_, i) => i !== index))}
          >
            {t('settings.bots.tools.details.remove', 'Remove')}
          </Button>
        </div>
      ))}
      <Button
        type="button"
        variant="link"
        size="inlineText"
        onClick={() => onChange([...rows, { id: createBrowserUuid(), value: '' }])}
      >
        {t('settings.bots.tools.details.addArg', '+ Add argument')}
      </Button>
    </>
  )
}
