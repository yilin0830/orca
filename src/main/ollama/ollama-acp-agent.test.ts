import { mkdtemp, rm } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import * as z from 'zod'
import { AcpJsonRpcPeer } from '../acp/transport/acp-json-rpc-peer'
import { runOllamaAcpAgent } from './ollama-acp-agent'

const MODELS: Record<string, unknown> = {
  leveled: {
    capabilities: ['completion', 'thinking'],
    thinking: { values: ['low', 'medium', 'high'], default: 'medium' },
    model_info: { 'general.architecture': 'llama', 'llama.context_length': 131072 }
  },
  plain: {
    capabilities: ['completion'],
    model_info: { 'general.architecture': 'tiny', 'tiny.context_length': 8192 }
  },
  unreadable: {
    capabilities: ['completion', 'thinking'],
    thinking: { values: [3] },
    model_info: 'none'
  }
}

let home: string
let server: Server
let input: PassThrough
let client: AcpJsonRpcPeer
let sent: { model: string; think?: unknown; messages: unknown[]; options?: unknown }[]
let holdShow: boolean
let loaded: { name: string; size?: number }[]
/** How often Ollama still lists an unloaded model before it is gone. */
let lingers: number
let unloads: { model: string }[]
let updates: { sessionUpdate: string; content?: { text: string }; availableCommands?: unknown }[]

beforeEach(async () => {
  sent = []
  updates = []
  holdShow = false
  loaded = []
  lingers = 0
  unloads = []
  home = await mkdtemp(join(tmpdir(), 'ollama-agent-'))
  server = createServer((request, response) => {
    let body = ''
    request.on('data', (chunk) => (body += chunk))
    request.on('end', () => {
      const asked = body ? JSON.parse(body) : {}
      if (request.url === '/api/tags') {
        response.end(JSON.stringify({ models: Object.keys(MODELS).map((name) => ({ name })) }))
      } else if (request.url === '/api/show' && holdShow) {
        // Never answers, as a slow machine would seem to.
      } else if (request.url === '/api/show') {
        response.end(JSON.stringify(MODELS[asked.model]))
      } else if (request.url === '/api/chat') {
        sent.push(asked)
        response.end(`${JSON.stringify({ message: { content: 'ok' }, done: true })}\n`)
      } else if (request.url === '/api/generate') {
        unloads.push(asked)
        response.end(JSON.stringify({ model: asked.model, done: true, done_reason: 'unload' }))
      } else {
        if (unloads.length > 0 && lingers-- <= 0) {
          loaded = loaded.filter(({ name }) => !unloads.some(({ model }) => model === name))
        }
        response.end(JSON.stringify({ models: loaded }))
      }
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  connect()
})

afterEach(async () => {
  input.end()
  server.closeAllConnections()
  await new Promise((resolve) => server.close(resolve))
  await rm(home, { recursive: true, force: true })
})

function connect(): void {
  input = new PassThrough()
  const output = new PassThrough()
  const { port } = server.address() as AddressInfo
  void runOllamaAcpAgent(
    { ORCA_OLLAMA_HOME: home, OLLAMA_HOST: `127.0.0.1:${port}` },
    { input, output }
  )
  client = new AcpJsonRpcPeer(output, input, {
    onRequest: () => null,
    onNotification: (_method, params) => updates.push(updateSchema.parse(params).update)
  })
}

const updateSchema = z.object({
  update: z.object({
    sessionUpdate: z.string(),
    content: z.object({ text: z.string() }).optional(),
    availableCommands: z.unknown().optional()
  })
})
const answerSchema = z.object({
  sessionId: z.string().optional(),
  configOptions: z.array(z.object({ category: z.string(), currentValue: z.string() }))
})
const parse = (answer: unknown) => answerSchema.parse(answer)
const open = async () => {
  const answer = parse(await client.request('session/new', { cwd: '/', mcpServers: [] }))
  return { sessionId: answer.sessionId ?? '', level: thinking(answer) }
}
const set = async (sessionId: string, configId: string, value: string) =>
  thinking(parse(await client.request('session/set_config_option', { sessionId, configId, value })))
const ask = (sessionId: string, text = 'hi'): Promise<unknown> =>
  client.request('session/prompt', { sessionId, prompt: [{ type: 'text', text }] })
const resume = (sessionId: string): Promise<unknown> =>
  client.request('session/resume', { sessionId, cwd: '/', mcpServers: [] })
const thinking = ({ configOptions }: z.infer<typeof answerSchema>): string | undefined =>
  configOptions.find(({ category }) => category === 'thought_level')?.currentValue

describe('thinking level of an Ollama chat', () => {
  it('starts at the model default and sends the level picked', async () => {
    const { sessionId, level } = await open()
    expect(level).toBe('medium')
    await ask(sessionId)
    expect(await set(sessionId, 'thinking', 'high')).toBe('high')
    await ask(sessionId)
    expect(sent.map(({ think }) => think)).toEqual(['medium', 'high'])
  })

  it('leaves the level behind on a model without one, and takes it up again after', async () => {
    const { sessionId } = await open()
    await set(sessionId, 'thinking', 'low')
    expect(await set(sessionId, 'model', 'plain')).toBeUndefined()
    await ask(sessionId)
    await expect(set(sessionId, 'thinking', 'high')).rejects.toThrow('Invalid params')
    expect(await set(sessionId, 'model', 'leveled')).toBe('low')
    await ask(sessionId)
    expect(sent.map(({ model, think }) => [model, think])).toEqual([
      ['plain', undefined],
      ['leveled', 'low']
    ])
  })

  it('still chats with a model whose levels it cannot read', async () => {
    const { sessionId } = await open()
    expect(await set(sessionId, 'model', 'unreadable')).toBeUndefined()
    await ask(sessionId)
    expect(sent).toMatchObject([{ model: 'unreadable', think: true }])
  })

  it('refuses a level the model does not list', async () => {
    const { sessionId } = await open()
    await expect(set(sessionId, 'thinking', 'max')).rejects.toThrow('Invalid params')
  })

  it('keeps the level when the chat is reopened', async () => {
    const { sessionId } = await open()
    await set(sessionId, 'thinking', 'high')
    await ask(sessionId)
    input.end()
    connect()
    expect(thinking(parse(await resume(sessionId)))).toBe('high')
  })
})

describe('context window of an Ollama chat', () => {
  const windows = () => sent.map(({ options }) => options)

  it('is offered as a command and left to Ollama until picked', async () => {
    const { sessionId } = await open()
    expect(updates).toMatchObject([
      { availableCommands: [{ name: 'context' }, { name: 'unload' }] }
    ])
    await ask(sessionId)
    await ask(sessionId, '/context 32k')
    await ask(sessionId)
    await ask(sessionId, '/context default')
    await ask(sessionId)
    expect(windows()).toEqual([undefined, { num_ctx: 32768 }, undefined])
  })

  it('keeps the command and its answer out of what the model reads', async () => {
    const { sessionId } = await open()
    await ask(sessionId, '/context 32k')
    expect(updates.at(-1)?.content?.text).toContain('32K tokens')
    await ask(sessionId)
    expect(sent.map(({ messages }) => messages)).toEqual([[{ role: 'user', content: 'hi' }]])
  })

  it('changes nothing for more than the model holds', async () => {
    const { sessionId } = await open()
    await ask(sessionId, '/context 1m')
    expect(updates.at(-1)?.content?.text).toBe(
      'leveled holds at most 128K tokens. Nothing changed.'
    )
    await ask(sessionId)
    expect(windows()).toEqual([undefined])
  })

  it('belongs to the model, so another model keeps its own', async () => {
    const { sessionId } = await open()
    await ask(sessionId, '/context max')
    await set(sessionId, 'model', 'plain')
    await ask(sessionId)
    await ask(sessionId, '/context max')
    await ask(sessionId)
    await set(sessionId, 'model', 'leveled')
    await ask(sessionId)
    expect(windows()).toEqual([undefined, { num_ctx: 8192 }, { num_ctx: 131072 }])
  })

  it('stays for a reopened chat and for a new one, as after a rewind', async () => {
    const { sessionId } = await open()
    await ask(sessionId, '/context 16k')
    input.end()
    connect()
    await resume(sessionId)
    await ask(sessionId)
    await ask((await open()).sessionId)
    expect(windows()).toEqual([{ num_ctx: 16384 }, { num_ctx: 16384 }])
  })

  it('still chats with a model that states no size', async () => {
    const { sessionId } = await open()
    await set(sessionId, 'model', 'unreadable')
    await ask(sessionId, '/context max')
    await ask(sessionId, '/context 4k')
    await ask(sessionId)
    expect(windows()).toEqual([{ num_ctx: 4096 }])
  })

  it('leaves a message of several lines to the model', async () => {
    const { sessionId } = await open()
    await ask(sessionId, '/context 32k\nSummarize this')
    expect(windows()).toEqual([undefined])
  })

  it('can be seen and undone while Ollama is stopped', async () => {
    const { sessionId } = await open()
    await ask(sessionId, '/context 32k')
    const { port } = server.address() as AddressInfo
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
    await ask(sessionId, '/context')
    expect(updates.at(-1)?.content?.text).toContain('32K tokens')
    await expect(ask(sessionId, '/context 8k')).rejects.toThrow("can't reach Ollama")
    await ask(sessionId, '/context default')
    await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve))
    await ask(sessionId)
    expect(windows()).toEqual([undefined])
  })

  it('stops without an error', async () => {
    const { sessionId } = await open()
    holdShow = true
    const answer = ask(sessionId, '/context 32k')
    await client.notify('session/cancel', { sessionId })
    expect(await answer).toEqual({ stopReason: 'cancelled' })
    holdShow = false
    await ask(sessionId)
    expect(windows()).toEqual([undefined])
  })
})

describe('unloading the model of an Ollama chat', () => {
  const said = () => updates.flatMap(({ content }) => content?.text ?? []).at(-1)

  it('unloads only the model of this chat, and says so once Ollama has', async () => {
    loaded = [{ name: 'leveled', size: 5_137_025_024 }, { name: 'plain' }]
    lingers = 1
    const { sessionId } = await open()
    await ask(sessionId, '/unload')
    expect(unloads).toEqual([{ model: 'leveled', keep_alive: 0, stream: false }])
    expect(loaded).toEqual([{ name: 'plain' }])
    expect(said()).toContain('leveled is unloaded, which freed 5.1 GB')
    await ask(sessionId)
    expect(sent).toMatchObject([{ messages: [{ content: 'hi' }] }])
  })

  it('unloads nothing when the model is not loaded or more was typed', async () => {
    loaded = [{ name: 'plain' }]
    const { sessionId } = await open()
    await ask(sessionId, '/unload')
    expect(said()).toContain("leveled isn't loaded")
    await ask(sessionId, '/unload plain')
    expect(said()).toContain('takes nothing after it')
    expect(unloads).toEqual([])
  })

  it('claims no memory that another answer still holds', async () => {
    loaded = [{ name: 'leveled' }]
    lingers = Infinity
    const { sessionId } = await open()
    await ask(sessionId, '/unload')
    expect(said()).toContain('still in use')
  })

  it('can be stopped while it waits for Ollama', async () => {
    loaded = [{ name: 'leveled' }]
    lingers = Infinity
    const { sessionId } = await open()
    const waiting = ask(sessionId, '/unload')
    await expect.poll(() => unloads.length).toBe(1)
    client.notify('session/cancel', { sessionId })
    expect(await waiting).toEqual({ stopReason: 'cancelled' })
  })

  it('names an Ollama that is not running', async () => {
    const { sessionId } = await open()
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
    await expect(ask(sessionId, '/unload')).rejects.toThrow("can't reach Ollama")
  })
})
