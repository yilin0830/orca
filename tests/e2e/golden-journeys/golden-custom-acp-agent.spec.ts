import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, test, type Page } from '@stablyai/playwright-test'
import {
  attachRepoAndOpenTerminal,
  createRestartSession
} from '../desktop/electron-fixtures/orca-restart'
import { waitForActiveWorktree, waitForSessionReady } from '../desktop/renderer-probes/store'
import { createSeededTestRepo } from '../workspaces/repository-fixtures/seeded-test-repo'
import { cleanupTestRepository } from '../global-teardown'

const STUB = path.join(process.cwd(), 'tests', 'e2e', 'fixtures', 'custom-acp-agent-stub.cjs')
const WAIT = { timeout: 30_000 }
// Hidden test windows stay layout-unstable, so actionability checks never settle.
const FORCE = { force: true }

const agentChat = (page: Page) => page.locator('[data-native-chat-root="true"]').last()

async function openAgentSettings(page: Page): Promise<void> {
  await page.evaluate(() => {
    const store = window.__store!.getState()
    store.openSettingsTarget({ pane: 'agents', repoId: null })
    store.openSettingsPage()
  })
}

async function send(page: Page, text: string): Promise<void> {
  await agentChat(page).getByRole('textbox').click(FORCE)
  await page.keyboard.insertText(text)
  await page.keyboard.press('Enter')
}

async function saveLastArgument(page: Page, value: string): Promise<void> {
  await openAgentSettings(page)
  await page.getByRole('button', { name: 'Edit Stub Agent' }).click(WAIT)
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Argument 3', { exact: true }).fill(value)
  await dialog.getByRole('button', { name: 'Save changes' }).click()
  await expect(dialog).toBeHidden(WAIT)
  await page.evaluate(() => window.__store!.getState().closeSettingsPage())
}

test('a user-defined ACP agent asks first, resumes after a restart and never changes program', async (// oxlint-disable-next-line no-empty-pattern -- Owns its app launches through a restart session.
{}, testInfo) => {
  // Two launches with a settings edit and a resumed chat in the second.
  test.setTimeout(240_000)
  const repoPath = createSeededTestRepo({ publishPath: false })
  const state = fs.mkdtempSync(path.join(os.tmpdir(), 'orca-custom-acp-e2e-'))
  const events = (name: string): Record<string, unknown>[] =>
    fs
      .readFileSync(path.join(state, 'agent.jsonl'), 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
      .filter(({ event }) => event === name)
  const session = createRestartSession(testInfo)
  let app: Awaited<ReturnType<typeof session.launch>>['app'] | undefined
  try {
    const first = await session.launch()
    app = first.app
    await waitForSessionReady(first.page)
    await attachRepoAndOpenTerminal(first.page, repoPath)
    await waitForActiveWorktree(first.page)

    await openAgentSettings(first.page)
    await first.page.getByRole('button', { name: 'Add agent', exact: true }).click(WAIT)
    const dialog = first.page.getByRole('dialog')
    await dialog.getByLabel('Name', { exact: true }).fill('Stub Agent')
    await dialog.getByLabel('Command', { exact: true }).fill(process.execPath)
    for (const [index, value] of [STUB, state, 'first'].entries()) {
      await dialog.getByRole('button', { name: 'Add argument' }).click()
      await dialog.getByLabel(`Argument ${index + 1}`, { exact: true }).fill(value)
    }
    await dialog.getByRole('button', { name: 'Add agent', exact: true }).click()
    await expect(dialog).toBeHidden(WAIT)
    await first.page.evaluate(() => window.__store!.getState().closeSettingsPage())

    await first.page.getByRole('button', { name: 'New tab', exact: true }).last().click(FORCE)
    const offered = first.page.getByRole('menuitem', { name: /Stub Agent/ }).first()
    await expect(offered).toBeVisible(WAIT)
    await offered.click(FORCE)
    await expect(agentChat(first.page).getByRole('textbox')).toBeVisible(WAIT)
    await send(first.page, 'write a file')
    await agentChat(first.page)
      .getByRole('button', { name: 'Reject' })
      .click({ ...FORCE, ...WAIT })
    await expect(agentChat(first.page)).toContainText('File not written.', WAIT)
    expect(events('permission')).toMatchObject([{ allowed: false }])

    await session.close(app)
    app = undefined
    const second = await session.launch()
    app = second.app
    await waitForSessionReady(second.page)
    await waitForActiveWorktree(second.page)
    await saveLastArgument(second.page, 'second')
    await second.page.locator('[data-tab-id]', { hasText: 'write a file' }).click(FORCE)
    await expect(agentChat(second.page)).toContainText('File not written.', WAIT)
    await send(second.page, 'after the edit')
    await expect(agentChat(second.page)).toContainText('different command or arguments', WAIT)
    expect(events('start')).toHaveLength(1)

    await saveLastArgument(second.page, 'first')
    await agentChat(second.page).getByRole('button', { name: 'Retry' }).click(FORCE)
    await expect(agentChat(second.page)).toContainText('You said: after the edit', WAIT)
    expect(events('load')).toHaveLength(1)
    expect(events('start')).toHaveLength(2)
  } finally {
    await session.dispose(app)
    cleanupTestRepository(repoPath)
    fs.rmSync(state, { recursive: true, force: true })
  }
})
