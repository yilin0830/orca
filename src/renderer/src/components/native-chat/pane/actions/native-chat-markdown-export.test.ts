import { describe, expect, it } from 'vitest'
import type { Translate } from '@/i18n/use-translate'
import type { NativeChatMessage } from '../../../../../../shared/native-chat/native-chat-types'
import { nativeChatMarkdown, nativeChatMarkdownFileName } from './native-chat-markdown-export'

// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the export only asks for plain strings.
const t = ((_key: string, fallback: string) => fallback) as Translate
let id = 0
const said = (
  role: NativeChatMessage['role'],
  text: string,
  more: Partial<NativeChatMessage> = {}
): NativeChatMessage => ({
  id: `m${++id}`,
  role,
  blocks: [{ type: 'text', text }],
  timestamp: null,
  source: 'transcript',
  ...more
})
const markdown = (...messages: NativeChatMessage[]) =>
  nativeChatMarkdown({ title: 'Fix  the\nlogin', agent: 'claude', messages }, t)

describe('nativeChatMarkdown', () => {
  it('writes each speaker once per turn and keeps the text as it was', () => {
    expect(
      markdown(
        said('user', 'Fix it'),
        said('assistant', 'Looking.'),
        said('assistant', '```ts\nconst a = 1\n```'),
        said('user', 'Thanks')
      )
    ).toBe(
      '# Fix the login\n\n## You\n\nFix it\n\n## Claude\n\nLooking.\n\n```ts\nconst a = 1\n```\n\n## You\n\nThanks\n'
    )
  })

  it('leaves out reasoning, tool calls and messages that were never sent', () => {
    expect(
      markdown(
        said('user', 'Hi'),
        said('reasoning', 'secret thoughts'),
        said('assistant', '', {
          blocks: [{ type: 'tool-call', name: 'Bash', input: { command: 'cat .env' } }]
        }),
        said('user', 'not sent', { unsent: true }),
        said('user', 'still waiting', { queued: true })
      )
    ).toBe('# Fix the login\n\n## You\n\nHi\n')
  })

  it('marks images and shortened messages instead of dropping them silently', () => {
    const image = said('user', '', {
      blocks: [{ type: 'image-ref', url: 'data:image/png;base64,AA' }]
    })
    expect(markdown(image, said('assistant', 'Long', { shortened: true }))).toBe(
      '# Fix the login\n\n## You\n\n[image]\n\n## Claude\n\nLong\n\n[message shortened]\n'
    )
  })

  it('has nothing to export for a chat without messages', () => {
    expect(markdown()).toBeNull()
    expect(markdown(said('user', '  '))).toBeNull()
  })
})

it('names the file after the chat, short enough for any disk', () => {
  expect(nativeChatMarkdownFileName('Fix\nthe login')).toBe('Fix the login.md')
  expect(nativeChatMarkdownFileName('修'.repeat(300))).toBe(`${'修'.repeat(80)}.md`)
})
