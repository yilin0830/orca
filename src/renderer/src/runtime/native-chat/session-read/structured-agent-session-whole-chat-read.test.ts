import { beforeEach, expect, it, vi } from 'vitest'
import type { AgentJournalRenderItem } from '../../../../../shared/agent-session/journal/agent-session-journal-types'
import type { AgentSessionHistoryPage } from '../../../../../shared/agent-session/agent-session-wire'
import { readWholeStructuredAgentSessionChat } from './structured-agent-session-whole-chat-read'

const host = vi.hoisted(() => ({ call: vi.fn(), itemDetail: true }))
vi.mock('../../rpc/calls/runtime-rpc-call', () => ({
  callRuntimeRpc: (_target: unknown, method: string, params: unknown) => host.call(method, params)
}))
vi.mock('../host-capabilities/structured-agent-session-host-support', () => ({
  supportsStructuredAgentSessionItemDetail: () => Promise.resolve(host.itemDetail)
}))

const PAGE = 2
const message = (sequence: number, more: Partial<AgentJournalRenderItem> = {}) =>
  ({
    itemId: `i${sequence}`,
    revision: 1,
    sequence,
    observedAt: sequence,
    body: {
      kind: 'message',
      role: sequence % 2 ? 'user' : 'assistant',
      blocks: [{ type: 'text', text: `text ${sequence}` }]
    },
    ...more
  }) satisfies AgentJournalRenderItem

function page(items: AgentJournalRenderItem[], hasOlder: boolean): AgentSessionHistoryPage {
  const at = (item: AgentJournalRenderItem | undefined) => ({
    epoch: 'e',
    sequence: item?.sequence ?? 0
  })
  return {
    sessionId: 's',
    epoch: 'e',
    direction: 'before',
    items,
    removedItemIds: [],
    submissions: [],
    window: { oldest: at(items[0]), newest: at(items.at(-1)), nextCursor: at(items[0]) },
    hasOlder,
    hasNewer: false
  }
}

function serve(items: AgentJournalRenderItem[], failFrom = 0): void {
  host.call.mockImplementation(
    async (method: string, params: { cursor?: { sequence: number }; itemId?: string }) => {
      if (method === 'agentSession.item') {
        return { item: message(Number(params.itemId!.slice(1))) }
      }
      const before = items.filter(
        (item) => !params.cursor || item.sequence < params.cursor.sequence
      )
      if (failFrom && params.cursor && params.cursor.sequence <= failFrom) {
        throw new Error('host went away')
      }
      return { ok: true, page: page(before.slice(-PAGE), before.length > PAGE) }
    }
  )
}

const texts = async () =>
  (await readWholeStructuredAgentSessionChat({ kind: 'local' }, 's')).map(({ blocks }) =>
    blocks.map((block) => (block.type === 'text' ? block.text : block.type)).join()
  )

beforeEach(() => {
  host.call.mockReset()
  host.itemDetail = true
})

it('reads every page, oldest first', async () => {
  serve([1, 2, 3, 4, 5].map((sequence) => message(sequence)))
  expect(await texts()).toEqual(['text 1', 'text 2', 'text 3', 'text 4', 'text 5'])
})

it('rejects instead of returning a chat with its start missing', async () => {
  serve(
    [1, 2, 3, 4, 5].map((sequence) => message(sequence)),
    3
  )
  await expect(texts()).rejects.toThrow('could not be read')
})

it('leaves out what subagents said', async () => {
  serve([message(1), message(2, { agentId: 'child' }), message(3)])
  expect(await texts()).toEqual(['text 1', 'text 3'])
})

it('fetches a shortened message whole, and keeps its mark when the host cannot', async () => {
  const cut = message(2, {
    shortened: true,
    body: { kind: 'message', role: 'assistant', blocks: [{ type: 'text', text: 'te' }] }
  })
  serve([message(1), cut])
  expect(await texts()).toEqual(['text 1', 'text 2'])
  host.itemDetail = false
  const [, kept] = await readWholeStructuredAgentSessionChat({ kind: 'local' }, 's')
  expect(kept).toMatchObject({ shortened: true })
})
