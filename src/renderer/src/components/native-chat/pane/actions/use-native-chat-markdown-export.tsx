import { useRef, useState } from 'react'
import { FileDown } from 'lucide-react'
import { toast } from 'sonner'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { structuredChatTabById } from '@/lib/agent-session/tab-identity/structured-chat-tab-index'
import { runWithFinally } from '@/lib/run-with-finally'
import { useStructuredChatTabNaming } from '@/runtime/native-chat/naming/structured-conversation-name'
import { readWholeStructuredAgentSessionChat } from '@/runtime/native-chat/session-read/structured-agent-session-whole-chat-read'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { formatAgentTypeLabel } from '../../../../../../shared/agent-status/presentation/agent-type-label'
import { structuredChatDisplayName } from '../../../../../../shared/agent-session/view/structured-chat-row-name'
import { saveNativeChatAttachment } from '../../media/files/native-chat-attachment-save'
import { nativeChatMarkdown, nativeChatMarkdownFileName } from './native-chat-markdown-export'
import type { NativeChatSessionMenuSource } from './use-native-chat-session-context-actions'

// Module level: React Compiler can't lower try/catch inside a component.
async function exportChat(
  source: NativeChatSessionMenuSource,
  title: string,
  t: Translate
): Promise<void> {
  try {
    // Read first: a chat that can't be read whole never reaches the save dialog.
    const messages = await readWholeStructuredAgentSessionChat(source.target, source.sessionId)
    const markdown = nativeChatMarkdown({ title, agent: source.agent, messages }, t)
    if (!markdown) {
      toast.error(
        t('components.native-chat.exportMarkdown.empty', 'This chat has no messages to export.')
      )
      return
    }
    await saveNativeChatAttachment(nativeChatMarkdownFileName(title), utf8Chunks(markdown))
  } catch (error) {
    console.warn('[native-chat] export failed', error)
    toast.error(t('components.native-chat.exportMarkdown.failed', "Couldn't export this chat."))
  }
}

const CHUNK_BYTES = 64 * 1024

function* utf8Chunks(text: string): Generator<Uint8Array> {
  const bytes = new TextEncoder().encode(text)
  for (let start = 0; start < bytes.length; start += CHUNK_BYTES) {
    yield bytes.subarray(start, start + CHUNK_BYTES)
  }
}

/** The menu row that saves the whole chat as a Markdown file. */
export function useNativeChatMarkdownExport(
  pane: { tabId: string; worktreeId: string } | undefined,
  source: NativeChatSessionMenuSource | undefined
): React.JSX.Element | null {
  const t = useTranslate()
  const [pending, setPending] = useState(false)
  const busy = useRef(false)
  const tab = useAppStoreKey('unifiedTabsByWorktree', (tabs) =>
    pane ? structuredChatTabById(tabs, pane.worktreeId, pane.tabId) : undefined
  )
  const naming = useStructuredChatTabNaming(tab)
  if (!source?.epoch) {
    return null
  }
  const onSelect = (): void => {
    if (busy.current) {
      return
    }
    busy.current = true
    setPending(true)
    const title =
      structuredChatDisplayName(
        tab?.customLabel,
        naming.name,
        tab?.label ?? '',
        naming.userNamed ? 'user' : undefined
      ) || formatAgentTypeLabel(source.agent)
    void runWithFinally(
      () => exportChat(source, title, t),
      () => {
        busy.current = false
        setPending(false)
      }
    )
  }
  return (
    <DropdownMenuItem onSelect={onSelect} disabled={pending}>
      <FileDown />
      {t('components.native-chat.exportMarkdown.label', 'Export as Markdown…')}
    </DropdownMenuItem>
  )
}
