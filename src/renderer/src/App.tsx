import { useCallback, useEffect, useState } from 'react'
import type { JoinRequest, JoinState, LocalProfile, UpdateState } from '../../shared/contract'
import { useSubscription } from './hooks/use-subscription'
import { ChooseGroupScreen } from './screens/ChooseGroupScreen'
import { CreateGroupScreen } from './screens/CreateGroupScreen'
import { InviteCodeScreen } from './screens/InviteCodeScreen'
import { JoinGroupScreen } from './screens/JoinGroupScreen'
import { JoinPendingScreen } from './screens/JoinPendingScreen'
import { LoginScreen } from './screens/LoginScreen'
import { MainScreen } from './screens/MainScreen'
import { WelcomeScreen } from './screens/WelcomeScreen'
import { mineServer } from './mine-server'

type GroupStep = 'choose' | 'code' | 'create'

const NO_JOIN_REQUESTS: JoinRequest[] = []
const IDLE_JOIN_STATE: JoinState = { phase: 'idle' }
const NO_UPDATE: UpdateState = { phase: 'none' }

export function App() {
  const [profile, setProfile] = useState<LocalProfile>()
  const [groupStep, setGroupStep] = useState<GroupStep>('choose')
  const [createdInviteCode, setCreatedInviteCode] = useState<string>()
  const joinRequests = useSubscription(mineServer.onJoinRequests, NO_JOIN_REQUESTS)
  const joinState = useSubscription(mineServer.onJoinState, IDLE_JOIN_STATE)
  const update = useSubscription(mineServer.onUpdate, NO_UPDATE)

  const reloadProfile = useCallback(() => {
    mineServer.getProfile().then(setProfile, console.error)
  }, [])
  useEffect(reloadProfile, [reloadProfile])
  useEffect(() => {
    if (joinState.phase === 'accepted') reloadProfile()
  }, [joinState.phase, reloadProfile])

  return (
    <>
      <div className="titlebar" />
      <div className="app">{profile && renderScreen(profile)}</div>
    </>
  )

  function renderScreen(current: LocalProfile) {
    if (!current.playerName || !current.hasAcceptedEula) return <WelcomeScreen onDone={reloadProfile} />
    if (!current.account) return <LoginScreen onDone={reloadProfile} />
    if (createdInviteCode) {
      return <InviteCodeScreen inviteCode={createdInviteCode} onContinue={() => setCreatedInviteCode(undefined)} />
    }
    if (current.invite) {
      return (
        <MainScreen
          account={current.account}
          invite={current.invite}
          joinRequests={joinRequests}
          update={update}
          onLeftGroup={() => {
            setGroupStep('choose')
            reloadProfile()
          }}
          onLoggedOut={reloadProfile}
        />
      )
    }
    if (joinState.phase !== 'idle' && joinState.phase !== 'accepted') return <JoinPendingScreen state={joinState} />
    if (groupStep === 'code') return <JoinGroupScreen onBack={() => setGroupStep('choose')} />
    if (groupStep === 'create') {
      return (
        <CreateGroupScreen
          onBack={() => setGroupStep('choose')}
          onCreated={(inviteCode) => {
            setCreatedInviteCode(inviteCode)
            reloadProfile()
          }}
        />
      )
    }
    return <ChooseGroupScreen onChooseCode={() => setGroupStep('code')} onChooseCreate={() => setGroupStep('create')} />
  }
}
