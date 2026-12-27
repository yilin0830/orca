import { describe, expect, it } from 'vitest'
import { resolveOllamaEndpoint } from './ollama-endpoint'
import { isOllamaCloudModel } from './ollama-models'

describe('which Ollama chats stay on this machine', () => {
  it.each([
    [undefined, 'http://127.0.0.1:11434'],
    ['', 'http://127.0.0.1:11434'],
    ['0.0.0.0', 'http://127.0.0.1:11434'],
    ['localhost:1234', 'http://127.0.0.1:1234'],
    ['127.0.0.2', 'http://127.0.0.2:11434'],
    ['[::1]:1234', 'http://[::1]:1234'],
    ['http://127.0.0.1', 'http://127.0.0.1']
  ])('%s is local', (value, url) => {
    expect(resolveOllamaEndpoint(value)).toMatchObject({ url, loopback: true })
  })

  it.each([
    'gpu-box',
    '192.168.1.20:11434',
    'ollama.com',
    'localhost.example.com',
    'gpu.localhost',
    '127.0.0.1.example.com',
    'http://127.0.0.1@example.com',
    'https://example.com/127.0.0.1'
  ])('%s is never taken for local', (value) => {
    let loopback = false
    try {
      loopback = resolveOllamaEndpoint(value).loopback
    } catch {
      // Refusing the address sends nothing either.
    }
    expect(loopback).toBe(false)
  })

  it('knows a model Ollama runs in its cloud by its name or its metadata', () => {
    expect(isOllamaCloudModel({ name: 'gpt-oss:120b-cloud' })).toBe(true)
    expect(isOllamaCloudModel({ name: 'kimi-k2:cloud' })).toBe(true)
    expect(isOllamaCloudModel({ name: 'mine', remote_host: 'https://ollama.com:443' })).toBe(true)
    expect(isOllamaCloudModel({ name: 'cloudy:7b' })).toBe(false)
  })
})
