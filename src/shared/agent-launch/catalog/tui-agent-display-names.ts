import { agentTable, customAcpAgentName, isCustomAcpAgentId } from './custom-acp-agent'
import type { BuiltInTuiAgent } from './tui-agent'

/** English names for shared/nonlocalized keybinding surfaces; keep aligned with renderer agent-catalog.tsx labels. */
const BUILT_IN_DISPLAY_NAMES: Record<BuiltInTuiAgent, string> = {
  claude: 'Claude',
  'claude-agent-teams': 'Claude Agent Teams',
  codebuddy: 'CodeBuddy',
  openclaude: 'OpenClaude',
  codex: 'Codex',
  devin: 'Devin',
  ante: 'Ante',
  trae: 'Trae',
  muse: 'Muse',
  dsh: 'DeepSeek Harness',
  reasonix: 'Reasonix',
  zcode: 'ZCode',
  autohand: 'Autohand Code',
  opencode: 'OpenCode',
  opencode2: 'OpenCode 2',
  'mimo-code': 'MiMo Code',
  'minimax-code': 'MiniMax Code',
  pi: 'Pi',
  omp: 'OMP',
  'prime-agent': 'Prime Agent',
  qoder: 'Qoder CLI',
  'qoder-cn': 'Qoder CLI China',
  gemini: 'Gemini',
  antigravity: 'Antigravity',
  aider: 'Aider',
  goose: 'Goose',
  amp: 'Amp',
  kilo: 'Kilocode',
  kiro: 'Kiro',
  crush: 'Charm',
  aug: 'Auggie',
  cline: 'Cline',
  codebuff: 'Codebuff',
  freebuff: 'Freebuff',
  'command-code': 'Command Code',
  continue: 'Continue',
  cursor: 'Cursor',
  droid: 'Droid',
  kimi: 'Kimi',
  'mistral-vibe': 'Mistral Vibe',
  'qwen-code': 'Qwen Code',
  rovo: 'Rovo Dev',
  hermes: 'Hermes',
  openclaw: 'OpenClaw',
  copilot: 'GitHub Copilot',
  grok: 'Grok',
  jcode: 'Jcode',
  ollama: 'Ollama'
}

export const TUI_AGENT_DISPLAY_NAMES = agentTable(BUILT_IN_DISPLAY_NAMES, customAcpAgentName)

/** Derive the exhaustive list here so shared modules need no renderer import. */
// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: these are exactly the keys of the exhaustive table above.
export const ALL_TUI_AGENTS = Object.keys(BUILT_IN_DISPLAY_NAMES) as readonly BuiltInTuiAgent[]

/** The display name of `agent`, or null when it names no TUI agent. */
export function tuiAgentDisplayName(agent: string): string | null {
  return isCustomAcpAgentId(agent)
    ? customAcpAgentName(agent)
    : (Object.entries(BUILT_IN_DISPLAY_NAMES).find(([id]) => id === agent)?.[1] ?? null)
}
