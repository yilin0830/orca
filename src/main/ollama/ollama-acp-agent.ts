// `orca ollama acp`: the chat server Orca starts for Ollama. It speaks ACP on stdio and only talks
// to the Ollama address its environment names. The model gets no tools and no access to files.
import { randomUUID } from 'node:crypto'
import type { Readable, Writable } from 'node:stream'
import * as z from 'zod'
import { lazyZodSchema } from '#shared/schema/lazy-zod-schema'
import {
  NewSessionRequestSchema,
  PromptRequestSchema,
  ResumeSessionRequestSchema,
  SetSessionConfigOptionRequestSchema,
  type InitializeResponse,
  type PromptRequest,
  type PromptResponse,
  type SessionConfigOption,
  type SessionConfigSelectOption,
  type SessionUpdate
} from '../acp/generated/acp-protocol.generated'
import { AcpRpcError } from '../acp/transport/acp-errors'
import { AcpJsonRpcPeer, type AcpRequestContext } from '../acp/transport/acp-json-rpc-peer'
import { requestOllamaJson, streamOllamaChat, type OllamaMessage } from './ollama-client'
import { resolveOllamaEndpoint, type OllamaEndpoint } from './ollama-endpoint'
import { describeOllamaModel, listOllamaChatModels } from './ollama-models'
import { OLLAMA_MODELS_METHOD } from './ollama-model-listing'
import {
  ollamaThink,
  ollamaThinkingLevels,
  pickedThinkingLevel,
  type OllamaThinkingLevels
} from './ollama-thinking'
import {
  ollamaConversationStore,
  type OllamaConversationStore,
  type StoredOllamaMessage
} from './ollama-conversation-store'

const RUNNING_TIMEOUT_MS = 2_000
const MODEL_OPTION = 'model'
const THINKING_OPTION = 'thinking'

const runningSchema = lazyZodSchema(() =>
  z.object({
    models: z.array(z.object({ name: z.string(), context_length: z.number().optional() }))
  })
)
const cancelSchema = lazyZodSchema(() => z.object({ sessionId: z.string() }))

type OllamaModelChoice = SessionConfigSelectOption & { levels: OllamaThinkingLevels | null }

type OllamaSession = {
  id: string
  messages: StoredOllamaMessage[]
  model: string | null
  choices: OllamaModelChoice[]
  /** The level the person picked; a model without it runs at its own default. */
  thinking: string | null
  prompt: AbortController | null
}

export async function runOllamaAcpAgent(
  env: NodeJS.ProcessEnv,
  io: { input: Readable; output: Writable }
): Promise<void> {
  const home = env.ORCA_OLLAMA_HOME
  if (!home) {
    throw new Error('ORCA_OLLAMA_HOME is not set')
  }
  const agent = new OllamaAcpAgent(
    env.OLLAMA_HOST,
    ollamaConversationStore(home),
    (sessionId, update) => peer.notify('session/update', { sessionId, update })
  )
  const closed = Promise.withResolvers<void>()
  const peer = new AcpJsonRpcPeer(io.input, io.output, {
    onRequest: agent.request,
    onNotification: agent.notification,
    onClose: () => {
      agent.stop()
      closed.resolve()
    }
  })
  await closed.promise
}

class OllamaAcpAgent {
  private readonly sessions = new Map<string, OllamaSession>()

  constructor(
    private readonly address: string | undefined,
    private readonly store: OllamaConversationStore,
    private readonly update: (sessionId: string, update: SessionUpdate) => Promise<void>
  ) {}

  request = (method: string, params: unknown, context: AcpRequestContext): unknown => {
    switch (method) {
      case 'initialize':
        return INITIALIZED
      case OLLAMA_MODELS_METHOD:
        return this.choices(context.signal).then((models) => ({ models }))
      case 'session/new':
        parse(NewSessionRequestSchema, params)
        return this.open(context.signal)
      case 'session/resume':
        return this.resume(parse(ResumeSessionRequestSchema, params).sessionId, context.signal)
      case 'session/set_config_option':
        return this.setOption(params)
      case 'session/prompt':
        return this.prompt(parse(PromptRequestSchema, params), context.signal)
      default:
        throw new AcpRpcError(-32601, `Unknown method ${method}`)
    }
  }

  notification = (method: string, params: unknown): void => {
    if (method === 'session/cancel') {
      this.sessions.get(cancelSchema.parse(params).sessionId)?.prompt?.abort()
    }
  }

  /** Read per request, so an unusable address is an error the person sees, not a dead process. */
  private get endpoint(): OllamaEndpoint {
    return resolveOllamaEndpoint(this.address)
  }

  stop(): void {
    for (const { prompt } of this.sessions.values()) {
      prompt?.abort()
    }
  }

  private session(id: string): OllamaSession {
    const session = this.sessions.get(id)
    if (!session) {
      throw new AcpRpcError(-32002, 'This Ollama chat is not open.')
    }
    return session
  }

  /** Another machine is named beside every model, where it shows before anything is sent there. */
  private async choices(signal: AbortSignal): Promise<OllamaModelChoice[]> {
    const { loopback, host } = this.endpoint
    return (await listOllamaChatModels(this.endpoint, signal)).map(
      ({ name, description, thinking }) => ({
        value: name,
        name: loopback ? name : `${name} on ${host}`,
        ...(description ? { description } : {}),
        levels: ollamaThinkingLevels(thinking)
      })
    )
  }

  private async open(signal: AbortSignal) {
    const id = randomUUID()
    await this.store.create(id)
    return { sessionId: id, ...(await this.start(id, [], signal)) }
  }

  private async resume(id: string, signal: AbortSignal) {
    const messages = await this.store.read(id)
    if (!messages) {
      throw new AcpRpcError(-32002, 'Orca has no record of this Ollama chat.')
    }
    return this.start(id, messages, signal)
  }

  /** A chat opens without Ollama running; its next message says what is missing. */
  private async start(id: string, messages: StoredOllamaMessage[], signal: AbortSignal) {
    const choices = await this.choices(signal).catch(() => [])
    const last = messages.findLast((message) => message.model)
    const model = last?.model ?? choices[0]?.value ?? null
    const thinking = last?.thinking ?? null
    const session: OllamaSession = { id, messages, model, choices, thinking, prompt: null }
    this.sessions.set(id, session)
    return { configOptions: sessionOptions(session) }
  }

  private setOption(params: unknown) {
    const { sessionId, configId, value } = parse(SetSessionConfigOptionRequestSchema, params)
    const session = this.session(sessionId)
    if (configId === MODEL_OPTION && typeof value === 'string') {
      session.model = value
    } else if (
      configId === THINKING_OPTION &&
      sessionLevels(session)?.choices.some((choice) => choice.value === value)
    ) {
      session.thinking = String(value)
    } else {
      throw new AcpRpcError(-32602, 'Invalid params')
    }
    return { configOptions: sessionOptions(session) }
  }

  private async prompt(request: PromptRequest, signal: AbortSignal): Promise<PromptResponse> {
    const session = this.session(request.sessionId)
    if (session.prompt) {
      throw new AcpRpcError(-32600, 'This Ollama chat is still answering.')
    }
    const controller = new AbortController()
    session.prompt = controller
    try {
      return await this.answer(
        session,
        promptMessage(request.prompt),
        AbortSignal.any([signal, controller.signal])
      )
    } finally {
      session.prompt = null
    }
  }

  private async answer(
    session: OllamaSession,
    asked: OllamaMessage,
    signal: AbortSignal
  ): Promise<PromptResponse> {
    let { model } = session
    const { thinking } = session
    let reply = ''
    let used: number | null = null
    const keep = async (): Promise<void> => {
      const exchange: StoredOllamaMessage[] = [
        asked,
        ...(reply && model
          ? [
              {
                role: 'assistant' as const,
                content: reply,
                model,
                ...(thinking ? { thinking } : {})
              }
            ]
          : [])
      ]
      session.messages.push(...exchange)
      await this.store.append(session.id, exchange)
    }
    try {
      model ??= await this.pickFirstModel(session, signal)
      const described = await describeOllamaModel(this.endpoint, model, signal)
      const { remote, capabilities } = described
      if (remote) {
        throw new AcpRpcError(
          -32603,
          `${model} runs on Ollama's cloud, not on your own machine. Pick an installed model.`
        )
      }
      if (capabilities && !capabilities.includes('completion')) {
        throw new AcpRpcError(-32603, `${model} can't chat. Pick another model.`)
      }
      const seesImages = capabilities?.includes('vision') ?? true
      if (asked.images && !seesImages) {
        throw new AcpRpcError(
          -32603,
          `${model} can't see images. Remove the image or pick a model with vision.`
        )
      }
      const messages = [...session.messages, asked].map(({ role, content, images }) => ({
        role,
        content,
        ...(images && seesImages ? { images } : {})
      }))
      const think = ollamaThink(described, thinking)
      await streamOllamaChat(
        this.endpoint,
        { model, messages, ...(think === undefined ? {} : { think }) },
        async ({ message, prompt_eval_count, eval_count }) => {
          if (message?.thinking) {
            await this.update(session.id, textChunk('agent_thought_chunk', message.thinking))
          }
          if (message?.content) {
            reply += message.content
            await this.update(session.id, textChunk('agent_message_chunk', message.content))
          }
          if (prompt_eval_count !== undefined) {
            used = prompt_eval_count + (eval_count ?? 0)
          }
        },
        signal
      )
    } catch (error) {
      // The chat still shows a message that failed, so the model sees it too.
      await keep()
      if (signal.aborted) {
        return { stopReason: 'cancelled' }
      }
      throw error
    }
    await keep()
    if (used !== null) {
      await this.reportUsage(session.id, model, used)
    }
    return { stopReason: 'end_turn' }
  }

  /** Ollama had no model to offer when the chat opened. */
  private async pickFirstModel(session: OllamaSession, signal: AbortSignal): Promise<string> {
    session.choices = await this.choices(signal)
    const first = session.choices[0]?.value
    if (!first) {
      throw new AcpRpcError(
        -32603,
        'Ollama has no model installed that can chat. Install one with "ollama pull", then try again.'
      )
    }
    session.model = first
    await this.update(session.id, {
      sessionUpdate: 'config_option_update',
      configOptions: sessionOptions(session)
    })
    return first
  }

  /** Only a loaded model's real window is known; without it no share of it can be shown. */
  private async reportUsage(sessionId: string, model: string, used: number): Promise<void> {
    const running = await requestOllamaJson(this.endpoint, '/api/ps', runningSchema, {
      timeoutMs: RUNNING_TIMEOUT_MS
    }).catch(() => null)
    const size = running?.models.find(({ name }) => name === model)?.context_length
    if (size) {
      await this.update(sessionId, { sessionUpdate: 'usage_update', used, size })
    }
  }
}

const INITIALIZED: InitializeResponse = {
  protocolVersion: 1,
  agentCapabilities: {
    loadSession: false,
    promptCapabilities: { image: true },
    sessionCapabilities: { resume: {} }
  },
  agentInfo: { name: 'orca-ollama', title: 'Ollama', version: '1' },
  authMethods: []
}

function sessionLevels({ model, choices }: OllamaSession): OllamaThinkingLevels | null {
  return choices.find(({ value }) => value === model)?.levels ?? null
}

function sessionOptions(session: OllamaSession): SessionConfigOption[] {
  const levels = sessionLevels(session)
  return [
    modelOption(session),
    ...(levels
      ? [
          {
            type: 'select' as const,
            id: THINKING_OPTION,
            name: 'Thinking',
            category: 'thought_level',
            currentValue: pickedThinkingLevel(levels, session.thinking),
            options: levels.choices.map(({ value, label }) => ({ value, name: label }))
          }
        ]
      : [])
  ]
}

function modelOption({ model, choices }: OllamaSession): SessionConfigOption {
  const listed = !model || choices.some(({ value }) => value === model)
  return {
    type: 'select',
    id: MODEL_OPTION,
    name: 'Model',
    category: 'model',
    currentValue: model ?? '',
    options: [
      ...choices.map(({ levels: _levels, ...choice }) => choice),
      ...(listed ? [] : [{ value: model, name: model }])
    ]
  }
}

function parse<T>(schema: z.ZodType<T>, params: unknown): T {
  const parsed = schema.safeParse(params)
  if (!parsed.success) {
    throw new AcpRpcError(-32602, 'Invalid params')
  }
  return parsed.data
}

function textChunk(
  sessionUpdate: 'agent_message_chunk' | 'agent_thought_chunk',
  text: string
): SessionUpdate {
  return { sessionUpdate, content: { type: 'text', text } }
}

function promptMessage(blocks: PromptRequest['prompt']): OllamaMessage {
  const text: string[] = []
  const images: string[] = []
  for (const block of blocks) {
    if (block.type === 'text') {
      text.push(block.text)
    } else if (block.type === 'image') {
      images.push(block.data)
    } else {
      throw new AcpRpcError(
        -32602,
        "This chat can't open files. Paste the text you want the model to see."
      )
    }
  }
  return { role: 'user', content: text.join('\n\n'), ...(images.length > 0 ? { images } : {}) }
}
