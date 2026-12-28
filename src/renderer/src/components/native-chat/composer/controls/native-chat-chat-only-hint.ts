import type { Translate } from '@/i18n/use-translate'

export function nativeChatChatOnlyHint(t: Translate): string {
  return t(
    'components.native-chat.composer.chatOnlyHint',
    "This model can't open files, run commands or use tools. It only sees what you send."
  )
}
