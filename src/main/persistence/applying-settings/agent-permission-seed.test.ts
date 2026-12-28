import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { installFakeAppEnvironment } from '../../../../config/scripts/test-runtime/environment/vitest-host-ports-setup'
import { getDefaultPersistedState } from '#shared/orca-profiles/constants'
import { seedPermissionUpdates } from '#shared/agent-launch/choices/agent-launch-permission-seed'
import type { AgentPermissionChoice } from '#shared/agent-launch/permissions/tui-agent-permission-choice'
import {
  closeTestStores,
  createSqliteTestStore,
  testState,
  writePersistedStateJson
} from '../persistence-test-harness'
import { Store } from '../loading-store/store'

beforeEach(() => {
  testState.dir = mkdtempSync(join(tmpdir(), 'orca-permission-seed-'))
  installFakeAppEnvironment({ getPath: () => testState.dir })
})

afterEach(async () => {
  await closeTestStores()
  rmSync(testState.dir, { recursive: true, force: true })
})

const dataFile = (): string => join(testState.dir, 'orca-data.json')
const open = (): Store => createSqliteTestStore(Store, { dataFile: dataFile() })
const raise = (store: Store) =>
  seedPermissionUpdates(store.getSettings(), { choice: 'full-access', overrides: {} })

function saveLegacyProfile(agentPermissionDefault: AgentPermissionChoice): void {
  const state = getDefaultPersistedState(testState.dir)
  const { agentPermissionUntouched: _unmarked, ...settings } = state.settings
  writePersistedStateJson(
    dataFile(),
    JSON.stringify({ ...state, settings: { ...settings, agentPermissionDefault } })
  )
}

it('never lets a desktop seed raise a host where someone chose Ask', async () => {
  const fresh = open()
  expect(fresh.getSettings().agentPermissionDefault).toBe('ask')
  expect(raise(fresh)).toMatchObject({ agentPermissionDefault: 'full-access' })

  fresh.updateSettings({ agentPermissionDefault: 'ask' })
  await fresh.flushAsync()
  await closeTestStores()
  expect(raise(open())).toEqual({})
})

it('never lets a desktop seed raise a host set to Ask by an old client', () => {
  const store = open()
  store.updateSettings({ nativeChatPermissionMode: 'ask' })
  expect(raise(store)).toEqual({})
})

it('keeps the permission of profiles saved before Ask was the default', () => {
  saveLegacyProfile('ask')
  expect(raise(open())).toEqual({})
})

it('still lowers an untouched host saved when full access was the default', () => {
  saveLegacyProfile('full-access')
  const settings = open().getSettings()
  expect(settings.agentPermissionDefault).toBe('full-access')
  expect(seedPermissionUpdates(settings, { choice: 'ask', overrides: {} })).toMatchObject({
    agentPermissionDefault: 'ask'
  })
})
