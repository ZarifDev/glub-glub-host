import { useState } from 'react'
import type { JoinRequest, JoinState, LocalProfile, UpdateState } from '../../../shared/contract'
import { CreateGroupScreen } from '../screens/create-group/CreateGroupScreen'
import { GroupCreatedScreen } from '../screens/group-created/GroupCreatedScreen'
import { GroupsScreen } from '../screens/groups/GroupsScreen'
import { JoinPendingScreen } from '../screens/join-pending/JoinPendingScreen'
import { JoinWithCodeScreen } from '../screens/join-with-code/JoinWithCodeScreen'
import { LoginScreen } from '../screens/login/LoginScreen'
import { MainScreen } from '../screens/main/MainScreen'
import { NicknameScreen } from '../screens/nickname/NicknameScreen'
import { WelcomeScreen } from '../screens/welcome/WelcomeScreen'

type GroupStep = 'groups' | 'code' | 'create'

interface ScreenRouterProps {
  profile: LocalProfile
  joinState: JoinState
  joinRequests: JoinRequest[]
  update: UpdateState
  onProfileChanged: () => void
}

export function ScreenRouter({ profile, joinState, joinRequests, update, onProfileChanged }: ScreenRouterProps) {
  const [groupStep, setGroupStep] = useState<GroupStep>('groups')
  const [createdInviteCode, setCreatedInviteCode] = useState<string>()
  const { account, group } = profile

  if (!profile.hasAcceptedEula) return <WelcomeScreen playerName={profile.playerName} onAccepted={onProfileChanged} />
  if (!account) return <LoginScreen onLoggedIn={onProfileChanged} />
  if (!profile.playerName) return <NicknameScreen suggestedNickname={account.login} onSaved={onProfileChanged} />
  if (createdInviteCode) {
    return <GroupCreatedScreen inviteCode={createdInviteCode} onContinue={() => setCreatedInviteCode(undefined)} />
  }
  if (group) {
    return <MainScreen group={group} account={account} joinRequests={joinRequests} update={update} onProfileChanged={onProfileChanged} />
  }
  if (joinState.phase === 'waiting' || joinState.phase === 'declined') return <JoinPendingScreen state={joinState} />
  if (groupStep === 'code') return <JoinWithCodeScreen onBack={() => setGroupStep('groups')} />
  if (groupStep === 'create') {
    return (
      <CreateGroupScreen
        onBack={() => setGroupStep('groups')}
        onCreated={(inviteCode) => {
          setGroupStep('groups')
          setCreatedInviteCode(inviteCode)
          onProfileChanged()
        }}
      />
    )
  }
  return <GroupsScreen onChooseCode={() => setGroupStep('code')} onChooseCreate={() => setGroupStep('create')} />
}
