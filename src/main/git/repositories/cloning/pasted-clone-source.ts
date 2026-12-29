import { cloneUrlFromForgePage } from './repo-clone-path'

const COMMAND = /^(?:\$\s+)?(git\s+clone|gh\s+repo\s+clone)\s+(\S.*)$/i
const ADDRESS = /^(?:(?:https?|ssh|git):\/\/|[\w.-]+@[\w.-]+:)[^\s"'`&;|<>$]+$/i
const GITHUB_REPOSITORY = /^([a-z\d][\w-]*\/[\w.-]+?)(?:\.git)?$/i

/** What to clone for a pasted web page or `git clone` command; anything else stays as typed. */
export function pastedCloneSource<T extends { url: string; folderName?: string }>(asked: T): T {
  const text = asked.url.trim()
  const command = readCloneCommand(text)
  const folderName = asked.folderName?.trim() || command?.folderName
  return {
    ...asked,
    url: cloneUrlFromForgePage(command?.url ?? text),
    ...(folderName ? { folderName } : {})
  }
}

function readCloneCommand(text: string): { url: string; folderName?: string } | null {
  const [, program, rest] = COMMAND.exec(text) ?? []
  // What follows a `&&` or `;` is not a clone, so the whole line stays as typed.
  if (!program || !rest || /(?:^|\s)(?:&&?|\|\|?|;)|;(?:\s|$)/.test(rest)) {
    return null
  }
  const words = rest.split(/\s+/).map((word) => /^(["'])(.*)\1$/.exec(word)?.[2] ?? word)
  // Leaving an option out would clone something other than what was asked for.
  const option = words.find((word) => word.startsWith('-'))
  if (option) {
    throw new Error(
      `Orca can't use ${option.split('=')[0]} from a clone command. Enter only the repository's address.`
    )
  }
  const [source = '', folderName] = words
  const repository = /^gh/i.test(program) ? GITHUB_REPOSITORY.exec(source)?.[1] : undefined
  const url = repository ? `https://github.com/${repository}.git` : source
  return words.length <= 2 && ADDRESS.test(url)
    ? { url, ...(folderName ? { folderName } : {}) }
    : null
}
