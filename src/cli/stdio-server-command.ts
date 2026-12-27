/** Commands another program starts to talk over stdio; they skip the general CLI and no help lists them. */
export function isStdioServerCommand(argv: readonly string[]): boolean {
  return (argv[0] === 'mcp' && argv[1] === 'stdio-bridge') || isOllamaChatServerCommand(argv)
}

/** Started by Orca as an Ollama chat's agent. */
export function isOllamaChatServerCommand(argv: readonly string[]): boolean {
  return argv[0] === 'ollama' && argv[1] === 'acp'
}
