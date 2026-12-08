import { useCallback, useEffect, useState } from 'react'
import type { LocalProfile } from '../../shared/contract'
import { ChooseGroupScreen } from './screens/ChooseGroupScreen'
import { CreateGroupScreen } from './screens/CreateGroupScreen'
import { InviteCodeScreen } from './screens/InviteCodeScreen'
import { JoinGroupScreen } from './screens/JoinGroupScreen'
import { MainScreen } from './screens/MainScreen'
import { WelcomeScreen } from './screens/WelcomeScreen'
import { mineServer } from './mine-server'

type GroupStep = 'choose' | 'join' | 'create'

export function App() {
  const [profile, setProfile] = useState<LocalProfile>()
  const [groupStep, setGroupStep] = useState<GroupStep>('choose')
  const [createdInviteCode, setCreatedInviteCode] = useState<string>()

  const reloadProfile = useCallback(() => {
    mineServer.getProfile().then(setProfile, console.error)
  }, [])
  useEffect(reloadProfile, [reloadProfile])

  return (
    <>
      <div className="titlebar" />
      <div className="app">{profile && renderScreen()}</div>
    </>
  )

  function renderScreen() {
    if (!profile) return null
    if (!profile.playerName || !profile.hasAcceptedEula) return <WelcomeScreen onDone={reloadProfile} />
    if (createdInviteCode) {
      return <InviteCodeScreen inviteCode={createdInviteCode} onContinue={() => setCreatedInviteCode(undefined)} />
    }
    if (profile.invite) {
      return (
        <MainScreen
          invite={profile.invite}
          onLeftGroup={() => {
            setGroupStep('choose')
            reloadProfile()
          }}
        />
      )
    }
    if (groupStep === 'join') {
      return <JoinGroupScreen onBack={() => setGroupStep('choose')} onJoined={reloadProfile} />
    }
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
    return <ChooseGroupScreen onChooseJoin={() => setGroupStep('join')} onChooseCreate={() => setGroupStep('create')} />
  }
}
