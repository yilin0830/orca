import { isCustomAcpAgentId } from './custom-acp-agent'
import { isTuiAgent } from './tui-agent-config'
import { TUI_AGENT_DISPLAY_NAMES } from './tui-agent-display-names'

/** The English name hosts write into agent words, so readers can match host text exactly. */
export function agentHostName(agent: string): string {
  return isTuiAgent(agent) || isCustomAcpAgentId(agent) ? TUI_AGENT_DISPLAY_NAMES[agent] : agent
}
