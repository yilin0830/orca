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
    thinking: { values: ['low', 'medium', 'high'], default: 'medium' }
  },
  plain: { capabilities: ['completion'] },
  unreadable: { capabilities: ['completion', 'thinking'], thinking: { values: [3] } }
}

let home: string
let server: Server
let input: PassThrough
let client: AcpJsonRpcPeer
let sent: { model: string; think?: unknown }[]

beforeEach(async () => {
  sent = []
  home = await mkdtemp(join(tmpdir(), 'ollama-agent-'))
  server = createServer((request, response) => {
    let body = ''
    request.on('data', (chunk) => (body += chunk))
    request.on('end', () => {
      const asked = body ? JSON.parse(body) : {}
      if (request.url === '/api/tags') {
        response.end(JSON.stringify({ models: Object.keys(MODELS).map((name) => ({ name })) }))
      } else if (request.url === '/api/show') {
        response.end(JSON.stringify(MODELS[asked.model]))
      } else if (request.url === '/api/chat') {
        sent.push(asked)
        response.end(`${JSON.stringify({ message: { content: 'ok' }, done: true })}\n`)
      } else {
        response.end(JSON.stringify({ models: [] }))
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
  client = new AcpJsonRpcPeer(output, input, { onRequest: () => null, onNotification: () => {} })
}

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
const ask = (sessionId: string): Promise<unknown> =>
  client.request('session/prompt', { sessionId, prompt: [{ type: 'text', text: 'hi' }] })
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
    const resumed = await client.request('session/resume', { sessionId, cwd: '/', mcpServers: [] })
    expect(thinking(parse(resumed))).toBe('high')
  })
})
