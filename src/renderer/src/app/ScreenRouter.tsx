import { useEffect, useState } from 'react'
import type { CheckItem, JoinRequest, JoinState, LocalProfile, StorageKind, UpdateState } from '../../../shared/contract'
import { pictureOf } from '../../../shared/picture'
import { accountOf, accountOfKind, storageKindOf } from '../../../shared/storage-account'
import { findActiveGroup } from '../../../shared/world-repo'
import { hostApi } from './glub-glub-host'
import { ServerLayout } from '../components/server-layout/ServerLayout'
import { CreateGroupScreen } from '../screens/create-group/CreateGroupScreen'
import { GroupCreatedScreen } from '../screens/group-created/GroupCreatedScreen'
import { GroupsScreen } from '../screens/groups/GroupsScreen'
import { JoinPendingScreen } from '../screens/join-pending/JoinPendingScreen'
import { JoinWithCodeScreen } from '../screens/join-with-code/JoinWithCodeScreen'
import { LoginScreen } from '../screens/login/LoginScreen'
import { MainScreen, type MainView } from '../screens/main/MainScreen'
import { MinecraftSetupScreen } from '../screens/minecraft-setup/MinecraftSetupScreen'
import { NicknameScreen } from '../screens/nickname/NicknameScreen'
import { RadminSetupScreen } from '../screens/radmin-setup/RadminSetupScreen'
import { WelcomeScreen } from '../screens/welcome/WelcomeScreen'
import type { GroupStep } from './group-step'
import { useLoadedValue } from '../hooks/use-loaded-value'

const loadVersions = () => hostApi.listMinecraftVersions()

interface ScreenRouterProps {
  profile: LocalProfile
  joinState: JoinState
  joinRequests: JoinRequest[]
  update: UpdateState
  checks: CheckItem[]
  onRefreshChecks: () => void
  onProfileChanged: () => void
}

export function ScreenRouter({ profile, joinState, joinRequests, update, checks, onRefreshChecks, onProfileChanged }: ScreenRouterProps) {
  const [groupStep, setGroupStep] = useState<GroupStep>()
  const [isRadminSetupSkipped, setIsRadminSetupSkipped] = useState(false)
  const [isMinecraftSetupSkipped, setIsMinecraftSetupSkipped] = useState(false)
  const [createdInviteCode, setCreatedInviteCode] = useState<string>()
  const [requestedLogin, setRequestedLogin] = useState<StorageKind>()
  const group = findActiveGroup(profile)
  const account = accountOf(profile, group)
  const { value: minecraftVersions } = useLoadedValue(loadVersions, Boolean(account && group))
  const groupKey = group && `${group.owner}/${group.name}`
  // The view belongs to the group it was opened in, so switching servers goes back home.
  const [openedView, setOpenedView] = useState<{ groupKey?: string; view: MainView }>({ view: 'home' })
  const [devGroupKey, setDevGroupKey] = useState<string>()
  const view = openedView.groupKey === groupKey ? openedView.view : 'home'
  const setView = (next: MainView) => {
    setOpenedView({ groupKey, view: next })
    if (import.meta.env.DEV && next !== 'home') setDevGroupKey(undefined)
  }
  const isDevMode = import.meta.env.DEV && Boolean(groupKey && devGroupKey === groupKey)

  useEffect(() => setGroupStep(undefined), [groupKey])
  // Closing only hides the window, so opening the app again would otherwise show the screen it was left on.
  useEffect(
    () =>
      hostApi.onWindowHidden(() => {
        setGroupStep(undefined)
        setOpenedView({ view: 'home' })
        if (import.meta.env.DEV) setDevGroupKey(undefined)
      }),
    []
  )

  if (!profile.hasAcceptedEula) return <WelcomeScreen playerName={profile.playerName} onAccepted={onProfileChanged} />
  if (!account) {
    const reachableGroup = profile.groups.find((known) => accountOf(profile, known))
    const openReachableGroup = () => {
      hostApi.switchGroup(reachableGroup!).then(onProfileChanged, (error: unknown) => console.warn('Grupo não trocado', error))
    }
    return <LoginScreen kind={group && storageKindOf(group)} onLoggedIn={onProfileChanged} onBack={reachableGroup && openReachableGroup} />
  }
  if (requestedLogin) {
    const closeLogin = () => setRequestedLogin(undefined)
    const finishLogin = () => {
      closeLogin()
      onProfileChanged()
    }
    return <LoginScreen kind={requestedLogin} onLoggedIn={finishLogin} onBack={closeLogin} />
  }
  /** Asks for the sign-in the group needs first; false while it is missing. */
  const hasAccountFor = (kind: StorageKind): boolean => {
    if (accountOfKind(profile, kind)) return true
    setRequestedLogin(kind)
    return false
  }
  if (!profile.playerName) return <NicknameScreen onSaved={onProfileChanged} />
  const isRadminNotInstalled = checks.some((check) => check.id === 'radmin' && check.recovery === 'install-radmin')
  const isMinecraftNotFound = checks.some((check) => check.id === 'minecraft' && check.state === 'missing')
  const needsInitialSetup = !group && !groupStep
  if (needsInitialSetup && isRadminNotInstalled && !isRadminSetupSkipped) {
    return <RadminSetupScreen onRecheck={onRefreshChecks} onSkip={() => setIsRadminSetupSkipped(true)} />
  }
  if (needsInitialSetup && isMinecraftNotFound && !isMinecraftSetupSkipped) {
    return <MinecraftSetupScreen onChosen={onRefreshChecks} onSkip={() => setIsMinecraftSetupSkipped(true)} />
  }
  if (createdInviteCode) {
    return <GroupCreatedScreen inviteCode={createdInviteCode} onContinue={() => setCreatedInviteCode(undefined)} />
  }
  if (joinState.phase === 'waiting' || joinState.phase === 'declined') return <JoinPendingScreen state={joinState} login={account.login} />
  if (group && !groupStep) {
    return (
      <ServerLayout
        update={update}
        accountLogin={account.login}
        playerName={profile.playerName}
        picture={pictureOf(profile)}
        onOpenSettings={() => setView('settings')}
        servers={profile.groups}
        activeServer={group}
        onChooseGroupStep={setGroupStep}
        onProfileChanged={onProfileChanged}
        devMode={import.meta.env.DEV ? {
          isOn: isDevMode,
          onChange: (enabled) => {
            setDevGroupKey(enabled ? groupKey : undefined)
            if (enabled) setView('home')
          }
        } : undefined}
      >
        <MainScreen
          key={groupKey}
          group={group}
          account={account}
          profile={profile}
          update={update}
          minecraftVersions={minecraftVersions}
          view={view}
          onViewChange={setView}
          isDevMode={isDevMode}
          joinRequests={joinRequests}
          checks={checks}
          onRefreshChecks={onRefreshChecks}
          onProfileChanged={onProfileChanged}
          onRequestLogin={setRequestedLogin}
        />
      </ServerLayout>
    )
  }
  const backToGroups = () => setGroupStep(group ? undefined : 'groups')
  if (groupStep === 'code') return <JoinWithCodeScreen hasAccountFor={hasAccountFor} onBack={() => setGroupStep('groups')} />
  if (groupStep === 'create') {
    return (
      <CreateGroupScreen
        initialStorage={profile.account ? 'github' : 'google-drive'}
        hasAccountFor={hasAccountFor}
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
      hasAccountFor={hasAccountFor}
      onBack={group ? backToGroups : undefined}
      onChooseCode={() => setGroupStep('code')}
      onChooseCreate={() => setGroupStep('create')}
    />
  )
}
