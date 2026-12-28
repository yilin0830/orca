import { expect, it } from 'vitest'
import { acpLaunchSpecForAccount } from '../acp/launch/acp-launch-command'
import { customAcpLaunchSpec } from './custom-acp-agent-launch-spec'

const ID = 'custom-acp-0123456789ab' as const
const savedAgent = (args: string[]) => ({
  id: ID,
  name: 'Stub Agent',
  command: 'stub-agent',
  args,
  enabled: true,
  env: []
})
const launchArgs = { fullAccess: false, pluginDirs: [] }

it('runs the program a chat was checked against when an edit is saved during its launch', async () => {
  let saved = savedAgent(['first'])
  const spec = customAcpLaunchSpec(ID, () => saved)
  const home = await spec.account.resolve({ launchEnv: {}, stateDirectory: '' })
  const launch = acpLaunchSpecForAccount(spec, home)

  saved = savedAgent(['second'])

  expect(launch.account.environment(home, {})).toEqual({})
  expect(launch.args(launchArgs)).toEqual(['first'])
  expect(() => acpLaunchSpecForAccount(spec, home).account.environment(home, {})).toThrow(
    'this chat started with a different command or arguments'
  )
})
