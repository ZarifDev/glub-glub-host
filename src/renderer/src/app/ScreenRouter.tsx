import { useEffect, useState } from 'react'
import type { JoinRequest, JoinState, LocalProfile, UpdateState } from '../../../shared/contract'
import { findActiveGroup } from '../../../shared/world-repo'
import { ServerLayout } from '../components/server-layout/ServerLayout'
import { CreateGroupScreen } from '../screens/create-group/CreateGroupScreen'
import { GroupCreatedScreen } from '../screens/group-created/GroupCreatedScreen'
import { GroupsScreen } from '../screens/groups/GroupsScreen'
import { JoinPendingScreen } from '../screens/join-pending/JoinPendingScreen'
import { JoinWithCodeScreen } from '../screens/join-with-code/JoinWithCodeScreen'
import { LoginScreen } from '../screens/login/LoginScreen'
import { MainScreen } from '../screens/main/MainScreen'
import { NicknameScreen } from '../screens/nickname/NicknameScreen'
import { WelcomeScreen } from '../screens/welcome/WelcomeScreen'
import type { GroupStep } from './group-step'

interface ScreenRouterProps {
  profile: LocalProfile
  joinState: JoinState
  joinRequests: JoinRequest[]
  update: UpdateState
  onProfileChanged: () => void
}

export function ScreenRouter({ profile, joinState, joinRequests, update, onProfileChanged }: ScreenRouterProps) {
  const [groupStep, setGroupStep] = useState<GroupStep>()
  const [createdInviteCode, setCreatedInviteCode] = useState<string>()
  const { account } = profile
  const group = findActiveGroup(profile)
  const groupKey = group && `${group.owner}/${group.name}`

  useEffect(() => setGroupStep(undefined), [groupKey])

  if (!profile.hasAcceptedEula) return <WelcomeScreen playerName={profile.playerName} onAccepted={onProfileChanged} />
  if (!account) return <LoginScreen onLoggedIn={onProfileChanged} />
  if (!profile.playerName) return <NicknameScreen suggestedNickname={account.login} onSaved={onProfileChanged} />
  if (createdInviteCode) {
    return <GroupCreatedScreen inviteCode={createdInviteCode} onContinue={() => setCreatedInviteCode(undefined)} />
  }
  if (joinState.phase === 'waiting' || joinState.phase === 'declined') return <JoinPendingScreen state={joinState} />
  if (group && !groupStep) {
    return (
      <ServerLayout
        accountLogin={account.login}
        servers={profile.groups}
        activeServer={group}
        onChooseGroupStep={setGroupStep}
        onProfileChanged={onProfileChanged}
      >
        <MainScreen
          key={groupKey}
          group={group}
          account={account}
          settings={profile.settings}
          joinRequests={joinRequests}
          update={update}
          onProfileChanged={onProfileChanged}
        />
      </ServerLayout>
    )
  }
  const backToGroups = () => setGroupStep(group ? undefined : 'groups')
  if (groupStep === 'code') return <JoinWithCodeScreen onBack={() => setGroupStep('groups')} />
  if (groupStep === 'create') {
    return (
      <CreateGroupScreen
        onBack={backToGroups}
        onCreated={(inviteCode) => {
          setGroupStep(undefined)
          setCreatedInviteCode(inviteCode)
          onProfileChanged()
        }}
      />
    )
  }
  return (
    <GroupsScreen
      onBack={group ? backToGroups : undefined}
      onChooseCode={() => setGroupStep('code')}
      onChooseCreate={() => setGroupStep('create')}
    />
  )
}
