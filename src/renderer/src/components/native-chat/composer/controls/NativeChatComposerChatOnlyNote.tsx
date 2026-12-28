import { MessageCircle } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { nativeChatChatOnlyHint } from './native-chat-chat-only-hint'

/** Takes the permission pill's place for an agent with no tools to allow. */
export function NativeChatComposerChatOnlyNote(): React.JSX.Element {
  const t = useTranslate()
  const explanation = nativeChatChatOnlyHint(t)
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          role="img"
          aria-label={explanation}
          className="inline-flex h-7 items-center gap-1.5 px-1.5 text-xs whitespace-nowrap"
        >
          <MessageCircle className="size-3.5 shrink-0" />
          <span data-composer-label>
            {t('components.native-chat.composer.chatOnly', 'Chat only')}
          </span>
        </span>
      </TooltipTrigger>
      <TooltipContent side="top" sideOffset={4}>
        <span className="block max-w-72 break-words">{explanation}</span>
      </TooltipContent>
    </Tooltip>
  )
}
