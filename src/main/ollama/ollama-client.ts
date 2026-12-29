// Direct HTTP to the user's Ollama server: no proxy, no redirect, bounded sizes and waits.
import { request as httpRequest, type IncomingMessage } from 'node:http'
import { request as httpsRequest } from 'node:https'
import * as z from 'zod'
import { createIncrementalNdjsonFramer } from '#shared/json-stream/main-process-ndjson-framer'
import { lazyZodSchema } from '#shared/schema/lazy-zod-schema'
import type { OllamaEndpoint } from './ollama-endpoint'

const JSON_TIMEOUT_MS = 10_000
const JSON_MAX_BYTES = 16 * 1024 * 1024
const ERROR_MAX_BYTES = 64 * 1024
const ERROR_MAX_CHARS = 500
// Loading a large model or reading a long prompt sends nothing for minutes.
const STREAM_IDLE_MS = 15 * 60_000
const STREAM_MAX_LINE_BYTES = 1024 * 1024
const STREAM_MAX_BYTES = 64 * 1024 * 1024

export class OllamaUnreachableError extends Error {
  constructor(readonly endpoint: OllamaEndpoint) {
    super(`Orca can't reach Ollama at ${endpoint.url}. Start Ollama, then try again.`)
    this.name = 'OllamaUnreachableError'
  }
}

export class OllamaStatusError extends Error {
  constructor(
    readonly status: number,
    detail: string
  ) {
    super(detail ? `Ollama: ${detail}` : `Ollama answered with status ${status}.`)
    this.name = 'OllamaStatusError'
  }
}

export type OllamaMessage = {
  role: 'user' | 'assistant'
  content: string
  /** Base64, as the API takes them. */
  images?: string[]
}

const errorSchema = lazyZodSchema(() => z.object({ error: z.string() }))

const chatChunkSchema = lazyZodSchema(() =>
  z.object({
    message: z.object({ content: z.string().nullish(), thinking: z.string().nullish() }).nullish(),
    done: z.boolean().optional(),
    prompt_eval_count: z.number().optional(),
    eval_count: z.number().optional(),
    error: z.string().optional()
  })
)
export type OllamaChatChunk = z.infer<typeof chatChunkSchema>

function openResponse(
  endpoint: OllamaEndpoint,
  path: string,
  body: unknown,
  signal: AbortSignal | undefined
): Promise<IncomingMessage> {
  return new Promise((resolve, reject) => {
    const url = new URL(`${endpoint.url}${path}`)
    const payload = body === undefined ? undefined : JSON.stringify(body)
    const request = (url.protocol === 'https:' ? httpsRequest : httpRequest)(
      url,
      {
        method: payload === undefined ? 'GET' : 'POST',
        // The shared agents follow NODE_USE_ENV_PROXY; an agent of its own always dials directly.
        agent: false,
        signal,
        headers:
          payload === undefined
            ? {}
            : { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) }
      },
      resolve
    )
    request.setTimeout(STREAM_IDLE_MS, () =>
      request.destroy(new Error('Ollama stopped answering.'))
    )
    request.on('error', (error) =>
      reject(signal?.aborted ? signal.reason : connectionFailure(endpoint, error))
    )
    request.end(payload)
  })
}

function connectionFailure(endpoint: OllamaEndpoint, error: Error): Error {
  return 'code' in error && typeof error.code === 'string'
    ? new OllamaUnreachableError(endpoint)
    : error
}

async function readText(response: IncomingMessage, maxBytes: number): Promise<string> {
  const chunks: Buffer[] = []
  let bytes = 0
  for await (const chunk of response) {
    bytes += chunk.length
    if (bytes > maxBytes) {
      response.destroy()
      throw new Error('Ollama sent an answer that is too large.')
    }
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

/** Redirects count as failures too: following one could carry the chat to another host. */
async function requireOk(response: IncomingMessage): Promise<IncomingMessage> {
  if (response.statusCode === 200) {
    return response
  }
  const text = await readText(response, ERROR_MAX_BYTES).catch(() => '')
  let detail = ''
  try {
    detail = errorSchema.parse(JSON.parse(text)).error.slice(0, ERROR_MAX_CHARS)
  } catch {
    // The status alone says enough.
  }
  throw new OllamaStatusError(response.statusCode ?? 0, detail)
}

/** One JSON answer; `body` makes it a POST. */
export async function requestOllamaJson<T>(
  endpoint: OllamaEndpoint,
  path: string,
  schema: z.ZodType<T>,
  options: { body?: unknown; signal?: AbortSignal; timeoutMs?: number } = {}
): Promise<T> {
  const deadline = AbortSignal.timeout(options.timeoutMs ?? JSON_TIMEOUT_MS)
  const signal = options.signal ? AbortSignal.any([options.signal, deadline]) : deadline
  let text: string
  try {
    const response = await requireOk(await openResponse(endpoint, path, options.body, signal))
    text = await readText(response, JSON_MAX_BYTES)
  } catch (error) {
    throw deadline.aborted && !options.signal?.aborted
      ? new OllamaUnreachableError(endpoint)
      : error
  }
  try {
    return schema.parse(JSON.parse(text))
  } catch {
    throw new Error(`The server at ${endpoint.url} doesn't answer like Ollama.`)
  }
}

const versionSchema = lazyZodSchema(() => z.object({ version: z.string() }))

export function ollamaAnswers(endpoint: OllamaEndpoint, timeoutMs: number): Promise<boolean> {
  return requestOllamaJson(endpoint, '/api/version', versionSchema, { timeoutMs }).then(
    () => true,
    () => false
  )
}

/** Streams one reply; resolves only once Ollama says it is done. */
export async function streamOllamaChat(
  endpoint: OllamaEndpoint,
  body: {
    model: string
    messages: readonly OllamaMessage[]
    think?: boolean | string
    options?: { num_ctx: number }
  },
  onChunk: (chunk: OllamaChatChunk) => Promise<void>,
  signal: AbortSignal
): Promise<void> {
  const response = await requireOk(
    await openResponse(endpoint, '/api/chat', { ...body, stream: true }, signal)
  )
  let failure: Error | null = null
  let ready: OllamaChatChunk[] = []
  const framer = createIncrementalNdjsonFramer(
    (record) => {
      const parsed = chatChunkSchema.safeParse(record)
      if (parsed.success) {
        ready.push(parsed.data)
      } else {
        failure ??= new Error('Ollama sent a reply Orca cannot read.')
      }
    },
    () => {
      failure ??= new Error('Ollama sent a reply Orca cannot read.')
    },
    { maxLineBytes: STREAM_MAX_LINE_BYTES }
  )
  let bytes = 0
  response.setEncoding('utf8')
  try {
    for await (const text of response) {
      bytes += Buffer.byteLength(text)
      if (bytes > STREAM_MAX_BYTES) {
        throw new Error('Ollama sent a reply that is too long, so Orca stopped it.')
      }
      framer.feed(text)
      const chunks = ready
      ready = []
      for (const chunk of chunks) {
        if (chunk.error !== undefined) {
          throw new Error(`Ollama: ${chunk.error.slice(0, ERROR_MAX_CHARS)}`)
        }
        await onChunk(chunk)
        if (chunk.done) {
          return
        }
      }
      if (failure) {
        throw failure
      }
    }
  } catch (error) {
    throw signal.aborted ? signal.reason : error
  } finally {
    response.destroy()
  }
  throw new Error('Ollama closed the connection before the reply was finished.')
}
