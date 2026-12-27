import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { readEnvironmentVariable } from '#shared/shell/launch/environment-overlay'
import { hostFolderAccountBinding } from '../acp/launch/acp-account-binding'
import { findHostProgram } from '../acp/launch/acp-launch-command'
import type { AcpLaunchSpec } from '../acp/launch/acp-launch-contract'
import { ollamaAnswers } from './ollama-client'
import { OLLAMA_CONVERSATIONS_FOLDER, OLLAMA_HOME_FOLDER } from './ollama-conversation-files'
import { resolveOllamaEndpoint } from './ollama-endpoint'
import { readOllamaModels } from './ollama-model-listing'

const HOME_VARIABLE = 'ORCA_OLLAMA_HOME'
const PRESENCE_TIMEOUT_MS = 1_500

const ollamaInstallDirectories: AcpLaunchSpec['installDirectories'] = ({ env, homePath }) => {
  const localAppData = readEnvironmentVariable(env, 'LOCALAPPDATA')
  return process.platform === 'win32'
    ? localAppData
      ? [join(localAppData, 'Programs', 'Ollama')]
      : []
    : [
        '/usr/local/bin',
        '/opt/homebrew/bin',
        '/Applications/Ollama.app/Contents/Resources',
        join(homePath, 'Applications', 'Ollama.app', 'Contents', 'Resources')
      ]
}

/** Availability, the warning and the chat server must all read this one address; empty means the default. */
function ollamaAddress(
  env: Readonly<Record<string, string>>,
  inherited: NodeJS.ProcessEnv = process.env
): string {
  return (
    readEnvironmentVariable(env, 'OLLAMA_HOST') ??
    readEnvironmentVariable(inherited, 'OLLAMA_HOST') ??
    ''
  )
}

/** A server can answer with no program here, as one in a container does, and a program can start one. */
async function ollamaOnHost(env: Readonly<Record<string, string>>): Promise<boolean> {
  const homePath = env.HOME ?? env.USERPROFILE ?? ''
  if (await findHostProgram('ollama', env, ollamaInstallDirectories({ env, homePath }))) {
    return true
  }
  try {
    return await ollamaAnswers(resolveOllamaEndpoint(ollamaAddress(env)), PRESENCE_TIMEOUT_MS)
  } catch {
    return false
  }
}

/** An address nothing can be sent to leaves this machine no more than a local one. */
function leavesThisMachine(address: string): boolean {
  try {
    return !resolveOllamaEndpoint(address).loopback
  } catch {
    return false
  }
}

export const OLLAMA_LAUNCH_SPEC: AcpLaunchSpec = {
  agent: 'ollama',
  command: 'ollama',
  orcaCliServer: { presentOnHost: ollamaOnHost },
  args: () => ['ollama', 'acp'],
  env: {},
  scrubEnvironment: (env, inherited) => {
    env.OLLAMA_HOST = ollamaAddress(env, inherited)
    return []
  },
  startNotice: (env) => (leavesThisMachine(ollamaAddress(env)) ? 'ollama-remote' : null),
  // Not the repository, whose files a runtime could read at start.
  processCwd: ({ env }) => dirname(env[HOME_VARIABLE] ?? homedir()),
  dialect: { clientCapabilities: {} },
  loginCommand: [],
  account: hostFolderAccountBinding(HOME_VARIABLE, OLLAMA_HOME_FOLDER, [
    OLLAMA_CONVERSATIONS_FOLDER
  ]),
  installDirectories: ollamaInstallDirectories,
  modelDiscovery: {
    kind: 'initialize',
    read: readOllamaModels,
    listingNamesConfiguredModel: true
  },
  keepsEverySession: true,
  transcriptImport: null,
  sessionHistory: {
    rowAgents: [],
    rowSessionId: (link) => link.handle.nativeId,
    parseResumeArgs: () => null
  }
}
