import { isIPv6 } from 'node:net'
import { isLoopbackAddress } from '#shared/network/loopback-address'

const DEFAULT_PORT = '11434'

export type OllamaEndpoint = {
  /** Normalised base address without a trailing slash; reading it again gives the same endpoint. */
  url: string
  host: string
  /** False means messages leave this machine. */
  loopback: boolean
}

/** Reads `OLLAMA_HOST` as the Ollama CLI does, except that an address it could not dial is an error. */
export function resolveOllamaEndpoint(value: string | undefined): OllamaEndpoint {
  const text = (value ?? '').trim().replace(/^["']+|["']+$/g, '')
  const unusable = () => new Error(`OLLAMA_HOST is not an address Orca can use: ${text}`)
  const [, given, rest = ''] = /^(?:(.*?):\/\/)?(.*)$/s.exec(text) ?? []
  // The CLI's one shorthand for a server of its own.
  const scheme = given ?? (text === 'ollama.com' ? 'https' : 'http')
  if (scheme !== 'http' && scheme !== 'https') {
    throw unusable()
  }
  const defaultPort = scheme === 'https' ? '443' : given ? '80' : DEFAULT_PORT
  const slash = rest.indexOf('/')
  const address = slash === -1 ? rest : rest.slice(0, slash)
  const path = slash === -1 ? '' : rest.slice(slash)
  const withPort = /^(?:\[([^\]]*)\]|([^:]*)):([^:]*)$/.exec(address)
  const name = withPort ? (withPort[1] ?? withPort[2]) : address.replace(/^\[|\]$/g, '')
  const port = withPort && /^\d+$/.test(withPort[3]) && Number(withPort[3]) <= 65535
  const host = connectableHost(name)
  if (!isIPv6(host) && !/^[\w.-]+$/.test(host)) {
    throw unusable()
  }
  let url: URL
  try {
    url = new URL(
      `${scheme}://${isIPv6(host) ? `[${host}]` : host}:${port ? withPort[3] : defaultPort}`
    )
  } catch {
    throw unusable()
  }
  url.pathname = path
  return {
    url: url.href.replace(/\/+$/, ''),
    host: url.host,
    // A name under .localhost can resolve elsewhere; only the literal addresses count.
    loopback: !url.hostname.endsWith('localhost') && isLoopbackAddress(url.hostname)
  }
}

/** A server bound to every interface is reached here; `localhost` never waits on a resolver. */
function connectableHost(name: string): string {
  if (name === '' || name === '0.0.0.0' || name.toLowerCase() === 'localhost') {
    return '127.0.0.1'
  }
  return name === '::' ? '::1' : name
}
