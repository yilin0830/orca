/** Its chats are chosen to keep messages on the user's own machine, so Orca never hands them to
 *  another agent on its own, as it does to name a chat or branch or to suggest a reply. */
export function chatMessagesStayWithAgent(agent: string): boolean {
  return agent === 'ollama'
}
