import type { CustomAcpAgentId } from '#shared/agent-launch/catalog/tui-agent'
import {
  providerDiagnostic,
  withProviderDiagnostic
} from '#shared/agent-session/failures/agent-session-failure'
import { isLegacyAgentSessionAccountHome } from '#shared/agent-session/lifecycle/accounts/agent-session-account-home'
import { overlayEnvironmentVariables } from '#shared/shell/launch/environment-overlay'
import type { AcpAccountBinding } from '../acp/launch/acp-account-binding'
import type { AcpLaunchSpec } from '../acp/launch/acp-launch-contract'
import { AgentSessionPreSpawnError } from '../native-chat/agent-session-wire/providers/structured-agent-session-adapter-errors'
import {
  customAcpAgent,
  customAcpAgentEnvironment,
  customAcpAgentFingerprint
} from './custom-acp-agent-store'

const PIN = 'ORCA_CUSTOM_ACP_AGENT'
// Long enough for a package runner's first download.
const HANDSHAKE_TIMEOUT_MS = 60_000

export function customAcpAgentOffered(id: CustomAcpAgentId): boolean {
  return customAcpAgent(id)?.enabled === true
}

/** `why` completes "This agent's Command in Settings → Agents didn't start it: …". */
function refuse(why: string): never {
  throw withProviderDiagnostic(
    new AgentSessionPreSpawnError(why, { reason: 'agentCommandNotRunnable' }),
    providerDiagnostic(why, 'person')
  )
}

type ReadSavedAgent = () => ReturnType<typeof customAcpAgent>

function offeredAgent(read: ReadSavedAgent) {
  const agent = read()
  if (!agent) {
    return refuse('the agent was removed there')
  }
  return agent.enabled ? agent : refuse('the agent is turned off there')
}

function savedEnvironment(agent: ReturnType<typeof offeredAgent>): Record<string, string> {
  try {
    return customAcpAgentEnvironment(agent)
  } catch {
    return refuse('its saved environment values could not be read, so enter them again')
  }
}

/** A chat pins the program it started with where other agents pin their account. */
function programBinding(read: ReadSavedAgent): AcpAccountBinding {
  return {
    pin: { accountHomeVariable: PIN },
    resolve: async () => ({ variable: PIN, path: customAcpAgentFingerprint(offeredAgent(read)) }),
    environment: (home, env) => {
      const agent = offeredAgent(read)
      if (
        !isLegacyAgentSessionAccountHome(home) ||
        home.path !== customAcpAgentFingerprint(agent)
      ) {
        return refuse(
          'this chat started with a different command or arguments. Start a new chat, or change them back to continue this one'
        )
      }
      const { [PIN]: _pin, ...launchEnv } = env
      return overlayEnvironmentVariables(launchEnv, savedEnvironment(agent), process.platform)
    }
  }
}

/** Reads the saved agent at every launch, so one spec serves it through edits. */
export function customAcpLaunchSpec(
  id: CustomAcpAgentId,
  read: ReadSavedAgent = () => customAcpAgent(id)
): AcpLaunchSpec {
  return {
    agent: id,
    // An edit saved mid-launch must not run a program the chat's check never saw.
    forOneLaunch: () => {
      const agent = read()
      return customAcpLaunchSpec(id, () => agent)
    },
    get command() {
      return read()?.command ?? ''
    },
    ignoreAgentCommandSetting: true,
    args: () => [...(read()?.args ?? [])],
    userLaunchArgs: () => [],
    env: {},
    dialect: {},
    loginCommand: [],
    account: programBinding(read),
    installDirectories: () => [],
    absoluteMcpCommands: true,
    endsWithOrca: true,
    initializeTimeoutMs: HANDSHAKE_TIMEOUT_MS,
    modelDiscovery: {
      kind: 'unavailable',
      reason: 'A user-defined agent lists its models only inside a chat'
    },
    transcriptImport: null,
    sessionHistory: {
      rowAgents: [],
      rowSessionId: (link) => link.handle.nativeId,
      parseResumeArgs: () => null
    },
    keepsEverySession: true
  }
}
