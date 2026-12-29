import { describe, expect, it } from 'vitest'
import {
  answerContextCommand,
  contextCommandArgument,
  formatTokens,
  ollamaContextLength
} from './ollama-context-length'

const state = { model: 'llama', modelMax: 131072, loaded: null, picked: null }
const pick = (argument: string, modelMax: number | null = 131072) =>
  answerContextCommand(argument, { ...state, modelMax }).picked

describe('/context', () => {
  it('is only the command itself, not a message that mentions it', () => {
    expect(contextCommandArgument(' /context  32K ')).toBe('32k')
    expect(contextCommandArgument('/context')).toBe('')
    expect(contextCommandArgument('/contextual')).toBeNull()
    expect(contextCommandArgument('what does /context do?')).toBeNull()
    expect(contextCommandArgument('/context 32k\nSummarize this file')).toBeNull()
  })

  it('reads sizes the way Ollama counts them', () => {
    expect(['32k', '32 k', '0.125m', '40000', 'max', 'default'].map((size) => pick(size))).toEqual([
      32768,
      32768,
      131072,
      40000,
      131072,
      null
    ])
  })

  it('changes nothing for a size it cannot use', () => {
    for (const size of ['', '32', '0', '-4k', '256k', '1e9', 'lots', '32kb', '99999999999999']) {
      expect(pick(size)).toBeUndefined()
    }
  })

  it('needs a size when the model does not state its own', () => {
    expect(pick('max', null)).toBeUndefined()
    expect(pick('64k', null)).toBe(65536)
    expect(pick('17m', null)).toBeUndefined()
  })

  it('says what is in force', () => {
    expect(answerContextCommand('', { ...state, loaded: 4096 }).reply).toBe(
      "llama uses Ollama's own context window. It is loaded with 4K now. It holds at most 128K. Try /context 32k, /context max or /context default."
    )
    expect(answerContextCommand('', { ...state, modelMax: 8192, picked: 32768 }).reply).toBe(
      'llama has a context window of 8K tokens. It holds at most 8K. Try /context max or /context default.'
    )
    expect([1048576, 32768, 40000].map(formatTokens)).toEqual(['1M', '32K', '40,000'])
  })

  it('fits a size picked for a larger model to this one', () => {
    expect(ollamaContextLength(131072, 8192)).toBe(8192)
    expect(ollamaContextLength(4096, 8192)).toBe(4096)
    expect(ollamaContextLength(null, 8192)).toBeUndefined()
  })
})
