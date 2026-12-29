import type { AvailableCommand } from '../acp/generated/acp-protocol.generated'

const COMMAND = 'context'
const K = 1024
const M = K * K
const MIN_TOKENS = K
/** Above any model's window: a server that states more is not believed. */
export const MAX_CONTEXT_TOKENS = 16 * M

export const OLLAMA_CONTEXT_COMMAND: AvailableCommand = {
  name: COMMAND,
  description: 'Set how much of the chat the model can hold',
  input: { hint: '32k, max or default' }
}

const OWN = 'default'

/** What follows `/context`, or null when the message is for the model, as one of several lines is. */
export function contextCommandArgument(text: string): string | null {
  const [command, ...rest] = text.trim().split(/[ \t]+/)
  return command === `/${COMMAND}` && !/[\r\n]/.test(text.trim())
    ? rest.join(' ').toLowerCase()
    : null
}

export function setsContextSize(argument: string): boolean {
  return argument !== '' && argument !== OWN
}

export function formatTokens(tokens: number): string {
  return tokens % M === 0
    ? `${tokens / M}M`
    : tokens % K === 0
      ? `${tokens / K}K`
      : tokens.toLocaleString('en-US')
}

/** `k` and `m` count in 1024s, as Ollama's own sizes do. */
function parseTokens(argument: string): number | null {
  const [, digits, unit] = /^(\d{1,9}(?:\.\d{1,3})?) ?([km])?$/.exec(argument) ?? []
  return digits ? Math.round(Number(digits) * (unit === 'm' ? M : unit === 'k' ? K : 1)) : null
}

/** The request's `num_ctx`; undefined leaves it to Ollama. One picked for a larger model still fits. */
export function ollamaContextLength(
  picked: number | null,
  modelMax: number | null
): number | undefined {
  return picked === null ? undefined : Math.min(picked, modelMax ?? MAX_CONTEXT_TOKENS)
}

export type OllamaContextState = {
  model: string
  /** The most the model can hold, where Ollama says. */
  modelMax: number | null
  /** What the model is loaded with now. */
  loaded: number | null
  picked: number | null
}

/** `picked` is there only when the command changes it; null is Ollama's own. */
export function answerContextCommand(
  argument: string,
  state: OllamaContextState
): { reply: string; picked?: number | null } {
  const { model, modelMax } = state
  if (argument === '') {
    return { reply: describeContext(state) }
  }
  if (argument === OWN) {
    return {
      picked: null,
      reply: `${model} uses Ollama's own context window again, here and in your other Orca chats.`
    }
  }
  if (argument === 'max' && modelMax === null) {
    return {
      reply: `Ollama doesn't say how much ${model} can hold. Give a size, like /context 32k.`
    }
  }
  const tokens = argument === 'max' ? modelMax : parseTokens(argument)
  if (tokens === null) {
    return { reply: `"/context ${argument.slice(0, 40)}" isn't a size. ${howTo(modelMax)}` }
  }
  if (tokens < MIN_TOKENS) {
    return {
      reply: `The smallest context window is ${formatTokens(MIN_TOKENS)} tokens. ${howTo(modelMax)}`
    }
  }
  if (tokens > (modelMax ?? MAX_CONTEXT_TOKENS)) {
    return {
      reply: `${model} holds at most ${formatTokens(modelMax ?? MAX_CONTEXT_TOKENS)} tokens. Nothing changed.`
    }
  }
  return {
    picked: tokens,
    reply: `${model} now has a context window of ${formatTokens(tokens)} tokens, here and in your other Orca chats. Ollama loads it again for the next message, so that one starts slower. A larger window needs more memory; /context default goes back.`
  }
}

const EXAMPLE_TOKENS = 32 * K

/** Suggests only what the model can hold. */
function howTo(modelMax: number | null): string {
  const example = modelMax === null || modelMax >= EXAMPLE_TOKENS ? '/context 32k, ' : ''
  return `Try ${example}/context max or /context default.`
}

function describeContext({ model, modelMax, loaded, picked }: OllamaContextState): string {
  const inForce = ollamaContextLength(picked, modelMax)
  return [
    inForce === undefined
      ? `${model} uses Ollama's own context window.`
      : `${model} has a context window of ${formatTokens(inForce)} tokens.`,
    ...(loaded ? [`It is loaded with ${formatTokens(loaded)} now.`] : []),
    ...(modelMax ? [`It holds at most ${formatTokens(modelMax)}.`] : []),
    howTo(modelMax)
  ].join(' ')
}
