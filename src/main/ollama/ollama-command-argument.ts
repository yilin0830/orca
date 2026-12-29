/** What follows `/name`, or null when the message is for the model, as one of several lines is. */
export function commandArgument(name: string, text: string): string | null {
  const [command, ...rest] = text.trim().split(/[ \t]+/)
  return command === `/${name}` && !/[\r\n]/.test(text.trim()) ? rest.join(' ').toLowerCase() : null
}
