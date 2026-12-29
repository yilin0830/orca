import { describe, expect, it } from 'vitest'
import { ollamaThink, ollamaThinkingLevels } from './ollama-thinking'

const leveled = { values: ['low', 'medium', 'high'], default: 'medium' }
const switched = { values: [true, false], default: true }

describe('how much an Ollama model thinks', () => {
  it("offers the model's own levels and starts at its default", () => {
    expect(ollamaThinkingLevels(leveled)).toEqual({
      choices: [
        { value: 'low', label: 'Low' },
        { value: 'medium', label: 'Medium' },
        { value: 'high', label: 'High' }
      ],
      defaultLevel: 'medium'
    })
    expect(ollamaThinkingLevels(switched)?.defaultLevel).toBe('on')
  })

  it.each([null, { values: [] }, { values: [false] }, { values: [true] }])(
    'offers nothing to pick for %j',
    (thinking) => expect(ollamaThinkingLevels(thinking)).toBeNull()
  )

  it.each([
    ['a named level', leveled, 'high', 'high'],
    ['a level only another model has', leveled, 'off', 'medium'],
    ['on', switched, 'on', true],
    ['off', switched, 'off', false],
    ['nothing picked', switched, null, true]
  ])('sends the right value for %s', (_name, thinking, picked, think) => {
    expect(ollamaThink({ thinking, capabilities: ['thinking'] }, picked)).toBe(think)
  })

  it('keeps thinking on for an older server, and never asks a model that cannot', () => {
    expect(ollamaThink({ thinking: null, capabilities: ['thinking'] }, 'low')).toBe(true)
    expect(ollamaThink({ thinking: null, capabilities: ['completion'] }, 'low')).toBeUndefined()
    expect(ollamaThink({ thinking: { values: [false] }, capabilities: ['thinking'] }, null)).toBe(
      undefined
    )
  })
})
