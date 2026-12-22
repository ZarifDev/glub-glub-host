import { useDeferredValue, useEffect } from 'react'
import type { JoinRequest } from '../../../shared/contract'
import { IDLE_JOIN_STATE, NO_UPDATE_STATE, RESTORED_WINDOW_STATE } from '../../../shared/initial-states'
import { WindowControls } from '../components/window-frame/WindowControls'
import { WindowResizeHandles } from '../components/window-frame/WindowResizeHandles'
import { LoadingScreen } from '../screens/loading/LoadingScreen'
import { useAnticipatedReads } from '../hooks/use-anticipated-reads'
import { useChecks } from '../hooks/use-checks'
import { useProfile } from '../hooks/use-profile'
import { useSubscription } from '../hooks/use-subscription'
import { hostApi } from './glub-glub-host'
import { ScreenRouter } from './ScreenRouter'
import { Titlebar } from './Titlebar'
import './app.css'

const NO_JOIN_REQUESTS: JoinRequest[] = []

export function App() {
  useAnticipatedReads()
  const { profile, errorMessage, reload } = useProfile()
  const { checks, refresh: refreshChecks } = useChecks()
  const joinRequests = useSubscription(hostApi.onJoinRequests, NO_JOIN_REQUESTS)
  // Deferred, so the screen it opens comes in as a transition.
  const joinState = useDeferredValue(useSubscription(hostApi.onJoinState, IDLE_JOIN_STATE))
  const update = useSubscription(hostApi.onUpdate, NO_UPDATE_STATE)
  const { isMaximized } = useSubscription(hostApi.onWindowState, RESTORED_WINDOW_STATE)

  useEffect(() => {
    if (joinState.phase === 'accepted') reload()
  }, [joinState.phase, reload])

  return (
    <div className="app" data-maximized={isMaximized || undefined}>
      <Titlebar />
      <WindowControls isMaximized={isMaximized} />
      <div className="app-content">
        {profile ? (
          <ScreenRouter profile={profile} joinState={joinState} joinRequests={joinRequests} update={update} checks={checks} onRefreshChecks={refreshChecks} onProfileChanged={reload} />
        ) : (
          <LoadingScreen errorMessage={errorMessage} onRetry={reload} />
        )}
      </div>
      {!isMaximized && <WindowResizeHandles />}
    </div>
  )
}
