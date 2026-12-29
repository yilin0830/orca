import { describe, expect, it } from 'vitest'
import { pastedCloneSource } from './pasted-clone-source'

const URL = 'https://github.com/octocat/Hello-World.git'
const read = (url: string, folderName?: string) => pastedCloneSource({ url, folderName })

describe('pastedCloneSource', () => {
  it.each([
    [`git clone ${URL}`, URL],
    [`  $ git  clone "${URL}" `, URL],
    ['git clone git@gitlab.com:group/sub/app.git', 'git@gitlab.com:group/sub/app.git'],
    ['git clone ssh://git@host:22/app.git', 'ssh://git@host:22/app.git'],
    ['git clone https://github.com/octocat/Hello-World/tree/main', URL.slice(0, -4)],
    ['gh repo clone octocat/Hello-World', URL],
    ['gh repo clone octocat/Hello-World.git', URL],
    [`gh repo clone ${URL}`, URL]
  ])('reads the address out of %s', (pasted, url) => {
    expect(read(pasted).url).toBe(url)
    expect(read(pasted).folderName).toBeUndefined()
  })

  it('uses the folder the command names, unless another was typed', () => {
    expect(read(`git clone ${URL} my-app`)).toEqual({ url: URL, folderName: 'my-app' })
    expect(read(`git clone ${URL} my-app`, 'mine')).toEqual({ url: URL, folderName: 'mine' })
  })

  it('says which option it cannot follow, without the value', () => {
    expect(() => read(`git clone -b dev ${URL}`)).toThrow("can't use -b from")
    expect(() => read(`git clone ${URL} --depth=1`)).toThrow("can't use --depth from")
    expect(() => read(`git clone --config=http.extraHeader=secret ${URL}`)).toThrow(
      /^(?!.*secret).*--config/
    )
  })

  it.each([
    URL,
    '/Users/me/git clone',
    'git clone',
    'git clone ../local',
    'git clone ext::id',
    `git clone ${URL} && cd Hello-World && npm i --force`,
    `git clone ${URL}; npm i -g x`,
    `git clone ${URL};id`,
    'git clone https://$(id)/a.git',
    'gh repo clone Hello-World',
    'gh repo clone ../Hello-World'
  ])('leaves %s as typed', (typed) => {
    expect(read(typed).url).toBe(typed)
  })
})
