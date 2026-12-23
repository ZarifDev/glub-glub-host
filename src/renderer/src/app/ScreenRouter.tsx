import { startTransition, useEffect, useState } from 'react'
import type { CheckItem, JoinRequest, JoinState, LocalProfile, StorageKind, UpdateState } from '../../../shared/contract'
import { pictureOf } from '../../../shared/picture'
import { accountOf, accountOfKind, storageKindOf } from '../../../shared/storage-account'
import { findActiveGroup } from '../../../shared/world-repo'
import { hostApi } from './glub-glub-host'
import { AppUpdate } from '../components/app-update/AppUpdate'
import { ProfileButton } from '../components/profile-button/ProfileButton'
import { ServerLayout } from '../components/server-layout/ServerLayout'
import { CreateGroupScreen } from '../screens/create-group/CreateGroupScreen'
import { GroupCreatedScreen } from '../screens/group-created/GroupCreatedScreen'
import { HomeScreen } from '../screens/home/HomeScreen'
import { JoinPendingScreen } from '../screens/join-pending/JoinPendingScreen'
import { JoinWithCodeScreen } from '../screens/join-with-code/JoinWithCodeScreen'
import { LoginScreen } from '../screens/login/LoginScreen'
import { MainScreen, type MainView } from '../screens/main/MainScreen'
import { MinecraftSetupScreen } from '../screens/minecraft-setup/MinecraftSetupScreen'
import { RadminSetupScreen } from '../screens/radmin-setup/RadminSetupScreen'
import { SettingsScreen } from '../screens/settings/SettingsScreen'
import type { GroupStep } from './group-step'
import { openView, type OpenedView } from './opened-view'
import { MINECRAFT_VERSIONS_KEY } from '../hooks/cache-keys'
import { useLoadedValue } from '../hooks/use-loaded-value'

const loadVersions = () => hostApi.listMinecraftVersions()

interface ScreenRouterProps {
  profile: LocalProfile
  joinState: JoinState
  joinRequests: JoinRequest[]
  update: UpdateState
  checks: CheckItem[]
  onRefreshChecks: () => void
  onProfileChanged: () => Promise<string | undefined>
}

export function ScreenRouter({ profile, joinState, joinRequests, update, checks, onRefreshChecks, onProfileChanged }: ScreenRouterProps) {
  const [openedStep, setOpenedStep] = useState<{ groupKey?: string; step?: GroupStep }>({})
  const [isRadminSetupSkipped, setIsRadminSetupSkipped] = useState(false)
  const [isMinecraftSetupSkipped, setIsMinecraftSetupSkipped] = useState(false)
  const [createdInviteCode, setCreatedInviteCode] = useState<string>()
  const [requestedLogin, setRequestedLogin] = useState<StorageKind>()
  const group = findActiveGroup(profile)
  const account = accountOf(profile, group)
  const { value: minecraftVersions } = useLoadedValue(loadVersions, { isEnabled: Boolean(account && group), cacheKey: MINECRAFT_VERSIONS_KEY })
  const groupKey = group && `${group.owner}/${group.name}`
  // The step and the view belong to the group they were opened in, so switching servers goes back home.
  const groupStep = openedStep.groupKey === groupKey ? openedStep.step : undefined
  const [openedViews, setOpenedViews] = useState<OpenedView[]>([])
  const [devGroupKey, setDevGroupKey] = useState<string>()
  const openedView = openedViews.find((opened) => opened.groupKey === groupKey)
  const view = openedView?.view ?? 'home'
  const showLogin = (kind: StorageKind | undefined) => startTransition(() => setRequestedLogin(kind))
  const showGroupStep = (step: GroupStep | undefined) => startTransition(() => setOpenedStep({ groupKey, step }))
  const showView = (next: MainView, memberLogin?: string, viewGroupKey = groupKey) =>
    startTransition(() => {
      setOpenedViews((opened) => openView(opened, groupKey, { groupKey: viewGroupKey, view: next, memberLogin }))
      if (import.meta.env.DEV && next !== 'home') setDevGroupKey(undefined)
    })
  const isDevMode = import.meta.env.DEV && Boolean(groupKey && devGroupKey === groupKey)

  // Coming back to a group later must not open the step or the view it was left on.
  useEffect(() => {
    setOpenedStep({})
    setOpenedViews((opened) => opened.filter((kept) => kept.groupKey === groupKey))
  }, [groupKey])
  // Closing only hides the window, so opening the app again would otherwise show the screen it was left on.
  useEffect(
    () =>
      hostApi.onWindowHidden(() => {
        setOpenedStep({})
        setOpenedViews([])
        if (import.meta.env.DEV) setDevGroupKey(undefined)
      }),
    []
  )

  if (requestedLogin) {
    const closeLogin = () => showLogin(undefined)
    const finishLogin = () => {
      closeLogin()
      onProfileChanged()
    }
    return <LoginScreen kind={requestedLogin} isRequested onLoggedIn={finishLogin} onBack={closeLogin} />
  }
  if (!account) {
    const reachableGroup = profile.groups.find((known) => accountOf(profile, known))
    const openReachableGroup = () => {
      hostApi.switchGroup(reachableGroup!).then(onProfileChanged, (error: unknown) => console.warn('Servidor não trocado', error))
    }
    return <LoginScreen kind={group && storageKindOf(group)} onLoggedIn={onProfileChanged} onBack={reachableGroup && openReachableGroup} />
  }
  /** Asks for the sign-in the group needs first; false while it is missing. */
  const hasAccountFor = (kind: StorageKind): boolean => {
    if (accountOfKind(profile, kind)) return true
    showLogin(kind)
    return false
  }
  const isRadminNotInstalled = checks.some((check) => check.id === 'radmin' && check.recovery === 'install-radmin')
  const isMinecraftNotFound = checks.some((check) => check.id === 'minecraft' && check.state === 'missing')
  const needsInitialSetup = !group && !groupStep
  if (needsInitialSetup && isRadminNotInstalled && !isRadminSetupSkipped) {
    return <RadminSetupScreen onRecheck={onRefreshChecks} onSkip={() => startTransition(() => setIsRadminSetupSkipped(true))} />
  }
  if (needsInitialSetup && isMinecraftNotFound && !isMinecraftSetupSkipped) {
    return <MinecraftSetupScreen onChosen={onRefreshChecks} onSkip={() => startTransition(() => setIsMinecraftSetupSkipped(true))} />
  }
  if (createdInviteCode) {
    return <GroupCreatedScreen inviteCode={createdInviteCode} onContinue={() => startTransition(() => setCreatedInviteCode(undefined))} />
  }
  if (joinState.phase === 'waiting' || joinState.phase === 'declined') {
    return <JoinPendingScreen key={`${joinState.phase}/${joinState.waitReason}`} state={joinState} login={account.login} />
  }
  if (group && !groupStep) {
    return (
      <ServerLayout
        update={update}
        accountLogin={account.login}
        playerName={profile.playerName}
        picture={pictureOf(profile)}
        onOpenSettings={() => showView('settings')}
        onOpenMember={(server, login) => showView('members', login, `${server.owner}/${server.name}`)}
        servers={profile.groups}
        activeServer={group}
        onChooseGroupStep={showGroupStep}
        onProfileChanged={onProfileChanged}
        devMode={import.meta.env.DEV ? {
          isOn: isDevMode,
          onChange: (enabled) => {
            startTransition(() => setDevGroupKey(enabled ? groupKey : undefined))
            if (enabled) showView('home')
          }
        } : undefined}
      >
        <MainScreen
          group={group}
          account={account}
          profile={profile}
          update={update}
          minecraftVersions={minecraftVersions}
          view={view}
          onViewChange={showView}
          memberLogin={openedView?.memberLogin}
          onOpenMember={(login) => showView('members', login)}
          isDevMode={isDevMode}
          joinRequests={joinRequests}
          checks={checks}
          onRefreshChecks={onRefreshChecks}
          onProfileChanged={onProfileChanged}
          onRequestLogin={showLogin}
        />
      </ServerLayout>
    )
  }
  const closeStep = () => showGroupStep(undefined)
  if (groupStep === 'code') return <JoinWithCodeScreen hasAccountFor={hasAccountFor} onBack={closeStep} />
  if (groupStep === 'create') {
    return (
      <CreateGroupScreen
        initialStorage={profile.account ? 'github' : 'google-drive'}
        hasAccountFor={hasAccountFor}
        onBack={closeStep}
        onCreated={(inviteCode) => {
          startTransition(() => {
            setOpenedStep({})
            setCreatedInviteCode(inviteCode)
          })
          onProfileChanged()
        }}
      />
    )
  }
  if (view === 'settings') {
    return (
      <SettingsScreen
        update={update}
        account={account}
        profile={profile}
        isSessionActive={false}
        onRequestLogin={showLogin}
        onBack={() => showView('home')}
      />
    )
  }
  return (
    <HomeScreen
      header={
        <>
          <ProfileButton login={account.login} nick={profile.playerName} picture={pictureOf(profile)} onClick={() => showView('settings')} />
          {update.phase !== 'none' && <AppUpdate update={update} isBlocked={false} />}
        </>
      }
      hasAccountFor={hasAccountFor}
      onChooseCode={() => showGroupStep('code')}
      onChooseCreate={() => showGroupStep('create')}
    />
  )
}
