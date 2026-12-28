import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { expect, test, type Page } from '@stablyai/playwright-test'
import {
  attachRepoAndOpenTerminal,
  createRestartSession
} from '../desktop/electron-fixtures/orca-restart'
import { waitForActiveWorktree, waitForSessionReady } from '../desktop/renderer-probes/store'
import { createSeededTestRepo } from '../workspaces/repository-fixtures/seeded-test-repo'
import { openSidebarWorkspaceComposer } from '../workspaces/sidebar/sidebar-project-dialog'
import { cleanupTestRepository } from '../global-teardown'

const WAIT = { timeout: 30_000 }

function createFakeAgents(): { dir: string; launchPath: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orca-compare-e2e-'))
  for (const agent of ['claude', 'codex']) {
    fs.writeFileSync(
      path.join(dir, agent),
      `#!/bin/sh
for prompt; do :; done
[ "$prompt" = "List three words" ] || exit 2
printf 'one\\ntwo\\nthree\\n' > ${agent}.txt
exec cat
`,
      { mode: 0o755 }
    )
  }
  // Only its presence matters: nothing may send it a prompt.
  fs.writeFileSync(path.join(dir, 'ollama'), '#!/bin/sh\nexit 1\n', { mode: 0o755 })
  // System tools only, so an agent installed on this machine can never be offered or launched.
  const launchPath = [dir, '/usr/bin', '/bin', '/usr/sbin', '/sbin'].join(path.delimiter)
  return { dir, launchPath }
}

/** The base moves as soon as the first run is checked out, and the third run cannot be created. */
function installCheckoutHook(repoPath: string): void {
  fs.writeFileSync(
    path.join(repoPath, '.git', 'hooks', 'post-checkout'),
    `#!/bin/sh
case "$PWD" in
  *trial-claude) unset GIT_DIR GIT_INDEX_FILE GIT_WORK_TREE
    git -C '${repoPath}' -c user.name=e2e -c user.email=e2e@example.com commit -q --allow-empty -m moved ;;
  *trial-codex-2) echo 'checkout refused' >&2; exit 1 ;;
esac
`,
    { mode: 0o755 }
  )
}

/** Worktree folder name to checked-out commit, as Git itself reports them. */
function trialWorktrees(repoPath: string): Map<string, string> {
  const listing = execFileSync('git', ['worktree', 'list', '--porcelain'], {
    cwd: repoPath,
    encoding: 'utf8'
  })
  return new Map(
    listing.split('\n\n').flatMap((entry) => {
      const worktree = /^worktree (.+)$/m.exec(entry)?.[1]
      const head = /^HEAD (.+)$/m.exec(entry)?.[1]
      return worktree && head && path.basename(worktree).startsWith('trial-')
        ? [[path.basename(worktree), head] as const]
        : []
    })
  )
}

const comparisonRun = (page: Page, name: string) =>
  page.getByRole('main').getByRole('listitem', { name, exact: true })

async function expectChangedFile(page: Page, name: string): Promise<void> {
  // The fakes report no status, so only a refresh says when they have written their file.
  await expect(async () => {
    await page.getByRole('button', { name: 'Refresh changes' }).click()
    await expect(comparisonRun(page, name)).toContainText('1 file changed', { timeout: 2_000 })
  }).toPass(WAIT)
}

test('compares agents from one commit, survives a restart, and keeps one @golden', async (// oxlint-disable-next-line no-empty-pattern -- Owns its app launches through a restart session.
{}, testInfo) => {
  test.skip(process.platform === 'win32', 'The fake agents and the checkout hook are POSIX scripts')
  // Two launches, with three worktrees created in the first and one removed in the second.
  test.setTimeout(240_000)
  const repoPath = createSeededTestRepo({ publishPath: false })
  installCheckoutHook(repoPath)
  const agents = createFakeAgents()
  const session = createRestartSession(testInfo, {
    PATH: agents.launchPath,
    OLLAMA_HOST: '127.0.0.1:1'
  })
  let app: Awaited<ReturnType<typeof session.launch>>['app'] | undefined
  try {
    const first = await session.launch()
    app = first.app
    await waitForSessionReady(first.page)
    await attachRepoAndOpenTerminal(first.page, repoPath)
    await waitForActiveWorktree(first.page)

    await openSidebarWorkspaceComposer(first.page)
    const composer = first.page.getByRole('dialog', { name: /Create/ })
    const picker = composer.locator('[data-agent-launch-picker-trigger]').first()
    const offered = (name: string) => first.page.getByRole('tab', { name, exact: true })
    await picker.click(WAIT)
    await expect(offered('Ollama')).toBeVisible(WAIT)
    await first.page.keyboard.press('Escape')
    await composer.getByRole('switch', { name: 'Compare' }).click(WAIT)
    await picker.click()
    await expect(offered('Codex')).toBeVisible(WAIT)
    await expect(offered('Ollama')).toHaveCount(0)
    await first.page.keyboard.press('Escape')
    await composer.getByRole('button', { name: 'Add agent' }).click()
    await composer.getByPlaceholder(/Type a name/i).fill('trial')
    await composer.getByLabel('Prompt').fill('List three words')
    await composer.getByRole('button', { name: 'Create 3 worktrees' }).click(WAIT)

    await expectChangedFile(first.page, 'Claude, trial (Claude)')
    await expectChangedFile(first.page, 'Codex, trial (Codex)')
    await expect(comparisonRun(first.page, 'Codex, trial (Codex 2)')).toContainText(
      'checkout refused',
      WAIT
    )
    const started = trialWorktrees(repoPath)
    expect([...started.keys()].sort()).toEqual(['trial-claude', 'trial-codex'])
    expect(new Set(started.values()).size).toBe(1)

    await session.close(app)
    app = undefined
    const second = await session.launch()
    app = second.app
    await waitForSessionReady(second.page)
    await second.page.getByRole('button', { name: 'Open comparison' }).first().click(WAIT)
    const kept = comparisonRun(second.page, 'Codex, trial (Codex)')
    await expectChangedFile(second.page, 'Codex, trial (Codex)')

    await kept.getByRole('button', { name: 'Keep only this' }).click()
    const removal = second.page.getByRole('dialog', { name: /Delete/ })
    await expect(removal).toContainText('claude.txt', WAIT)
    await removal.getByRole('button', { name: 'Cancel' }).click()
    await expect(removal).toBeHidden()
    expect(trialWorktrees(repoPath)).toEqual(started)

    await kept.getByRole('button', { name: 'Keep only this' }).click()
    await removal.getByRole('button', { name: 'Delete', exact: true }).click()
    await expect.poll(() => [...trialWorktrees(repoPath).keys()], WAIT).toEqual(['trial-codex'])
    await expect(second.page.getByRole('button', { name: 'Open comparison' })).toHaveCount(0, WAIT)
  } finally {
    await session.dispose(app)
    await cleanupTestRepository(repoPath)
    fs.rmSync(agents.dir, { recursive: true, force: true })
  }
})
