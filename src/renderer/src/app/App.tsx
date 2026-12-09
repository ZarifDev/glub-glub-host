import { useEffect } from 'react'
import type { JoinRequest, JoinState, UpdateState } from '../../../shared/contract'
import { LoadingScreen } from '../screens/loading/LoadingScreen'
import { useProfile } from '../hooks/use-profile'
import { useSubscription } from '../hooks/use-subscription'
import { hostApi } from './glub-glub-host'
import { ScreenRouter } from './ScreenRouter'
import { Titlebar } from './Titlebar'
import './app.css'

const NO_JOIN_REQUESTS: JoinRequest[] = []
const IDLE_JOIN_STATE: JoinState = { phase: 'idle' }
const NO_UPDATE: UpdateState = { phase: 'none' }

export function App() {
  const { profile, errorMessage, reload } = useProfile()
  const joinRequests = useSubscription(hostApi.onJoinRequests, NO_JOIN_REQUESTS)
  const joinState = useSubscription(hostApi.onJoinState, IDLE_JOIN_STATE)
  const update = useSubscription(hostApi.onUpdate, NO_UPDATE)

  useEffect(() => {
    if (joinState.phase === 'accepted') reload()
  }, [joinState.phase, reload])

  return (
    <div className="app">
      <Titlebar />
      <div className="app-content">
        {profile ? (
          <ScreenRouter profile={profile} joinState={joinState} joinRequests={joinRequests} update={update} onProfileChanged={reload} />
        ) : (
          <LoadingScreen errorMessage={errorMessage} onRetry={reload} />
        )}
      </div>
    </div>
  )
}
