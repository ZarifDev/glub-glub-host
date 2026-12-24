import { startTransition, useEffect, useState } from 'react'
import type { CheckItem, Group, JoinRequest, JoinState, LocalProfile, StorageKind, UpdateState } from '../../../shared/contract'
import { pictureOf } from '../../../shared/picture'
import { accountOf, accountOfKind, storageKindOf } from '../../../shared/storage-account'
import { findActiveGroup, isOwnedBy } from '../../../shared/world-repo'
import { hostApi } from './glub-glub-host'
import { AppUpdate } from '../components/app-update/AppUpdate'
import { ProfileButton } from '../components/profile-button/ProfileButton'
import { useServerRemoval } from '../components/server-removal/use-server-removal'
import { ServerLayout } from '../components/server-layout/ServerLayout'
import { HomeScreen } from '../screens/home/HomeScreen'
import { JoinPendingScreen } from '../screens/join-pending/JoinPendingScreen'
import { JoinWithCodeScreen } from '../screens/join-with-code/JoinWithCodeScreen'
import { LoginScreen } from '../screens/login/LoginScreen'
import { type MainView } from '../screens/main/GroupTabs'
import { MainScreen } from '../screens/main/MainScreen'
import { MinecraftSetupScreen } from '../screens/minecraft-setup/MinecraftSetupScreen'
import { NewServerScreen } from '../screens/new-server/NewServerScreen'
import { useServerDraft } from '../screens/new-server/use-server-draft'
import { RadminSetupScreen } from '../screens/radmin-setup/RadminSetupScreen'
import { SettingsScreen } from '../screens/settings/SettingsScreen'
import { stepIn, type GroupStep, type OpenedStep } from './group-step'
import { openView, type OpenedView } from './opened-view'
import { MINECRAFT_VERSIONS_KEY } from '../hooks/cache-keys'
import { ownAccounts } from '../hooks/use-known-players'
import { useLoadedValue } from '../hooks/use-loaded-value'

/** Longer than any fade of what comes in. */
const CONTINUING_MS = 1_000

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
  const [openedStep, setOpenedStep] = useState<OpenedStep>({})
  const [isRadminSetupSkipped, setIsRadminSetupSkipped] = useState(false)
  const [isMinecraftSetupSkipped, setIsMinecraftSetupSkipped] = useState(false)
  const [created, setCreated] = useState<{ groupKey?: string; uninvitedLogins: string[]; isContinuing: boolean }>()
  const [requestedLogin, setRequestedLogin] = useState<StorageKind>()
  const group = findActiveGroup(profile)
  const account = accountOf(profile, group)
  const { value: minecraftVersions } = useLoadedValue(loadVersions, { isEnabled: Boolean(account && group), cacheKey: MINECRAFT_VERSIONS_KEY })
  const groupKey = group && `${group.owner}/${group.name}`
  // The step and the view belong to the group they were opened in, so switching servers goes back home.
  const groupStep = stepIn(openedStep, groupKey)
  const isDrafting = groupStep === 'create'
  const draft = useServerDraft({
    isOpen: isDrafting,
    profile,
    activeGroup: group,
    // At once and not as a transition: what comes next looks the same.
    onFinished: (uninvitedLogins) => {
      setOpenedStep({})
      setCreated({ groupKey, uninvitedLogins, isContinuing: true })
    }
  })
  const [deletionToAllow, setDeletionToAllow] = useState<Group>()
  const askDeletionLogin = (server: Group | undefined) => startTransition(() => setDeletionToAllow(server))
  const removal = useServerRemoval({ onRemoved: onProfileChanged, onPermissionNeeded: askDeletionLogin })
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
    setOpenedStep((opened) => (stepIn(opened, groupKey) ? opened : {}))
    setOpenedViews((opened) => opened.filter((kept) => kept.groupKey === groupKey))
  }, [groupKey])
  useEffect(() => {
    if (!created?.isContinuing) return
    const timer = setTimeout(() => setCreated({ ...created, isContinuing: false }), CONTINUING_MS)
    return () => clearTimeout(timer)
  }, [created])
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

  if (deletionToAllow) {
    const finishDeletion = () => {
      askDeletionLogin(undefined)
      void onProfileChanged().then(() => removal.deleteServer(deletionToAllow, true))
    }
    return <LoginScreen key="deletion" kind="github" isRequested isRenewal onLoggedIn={finishDeletion} onBack={() => askDeletionLogin(undefined)} />
  }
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
  if (joinState.phase === 'waiting' || joinState.phase === 'declined') {
    return <JoinPendingScreen key={`${joinState.phase}/${joinState.waitReason}`} state={joinState} login={account.login} />
  }
  const closeStep = () => showGroupStep(undefined)
  const leaveDraft = () => {
    if (!isDrafting || draft.stage !== 'editing') return
    draft.discard()
    closeStep()
  }
  if (isDrafting || (group && !groupStep)) {
    const justCreated = created?.groupKey === groupKey ? created : undefined
    return (
      <ServerLayout
        update={update}
        accountLogin={account.login}
        playerName={profile.playerName}
        picture={pictureOf(profile)}
        onOpenSettings={() => {
          leaveDraft()
          showView('settings')
        }}
        onOpenMember={(server, login) => showView('members', login, `${server.owner}/${server.name}`)}
        servers={profile.groups}
        activeServer={group}
        isDrafting={isDrafting}
        isCreating={isDrafting && draft.stage !== 'editing'}
        onLeaveDraft={leaveDraft}
        removal={removal}
        isOwnServer={(server) => isOwnedBy(server, accountOf(profile, server)?.login ?? '')}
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
        {isDrafting || !group ? (
          <NewServerScreen draft={draft} activeGroup={group} servers={profile.groups} self={ownAccounts([profile.account?.login, profile.driveAccount?.login], profile.playerName)} serverMemoryMb={profile.settings.serverMemoryMb} hasAccountFor={hasAccountFor} onCancel={leaveDraft} />
        ) : (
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
            removal={removal}
            isContinuing={justCreated?.isContinuing}
            uninvitedLogins={justCreated?.uninvitedLogins}
          />
        )}
      </ServerLayout>
    )
  }
  if (groupStep === 'code') return <JoinWithCodeScreen hasAccountFor={hasAccountFor} onBack={closeStep} />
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
      errorMessage={removal.errorMessage}
      onChooseCode={() => showGroupStep('code')}
      onChooseCreate={() => showGroupStep('create')}
    />
  )
}
