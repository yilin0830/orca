import { isMainWindow } from '@/lib/workspace/ownership/window-ownership-client'
import type { PersistedUIState } from '../../../../shared/orca-profiles/persisted-ui-state-types'
import type { TopLevelView } from '../../../../shared/ui-chrome/ui-chrome-types'
import type { UISlice } from '@/store/slices/ui/ui-slice-contract'

type ActiveViewUnloadState = {
  appRailPreview?: { activeView: UISlice['activeView'] } | null
  activeView: UISlice['activeView']
  persistedUIReady: boolean
}

export function selectPersistedActiveView(
  state: Pick<ActiveViewUnloadState, 'activeView' | 'appRailPreview'>
): TopLevelView {
  const view = state.appRailPreview?.activeView ?? state.activeView
  // A comparison page is session only; saving it would open an empty page after a restart.
  return view === 'comparison' ? 'terminal' : view
}

export function buildActiveViewUnloadPatch(
  state: ActiveViewUnloadState
): Partial<PersistedUIState> {
  // Startup unload must not replace the saved view with defaults before hydration, and secondary windows never overwrite main's view.
  return state.persistedUIReady && isMainWindow()
    ? { activeView: selectPersistedActiveView(state) }
    : {}
}
