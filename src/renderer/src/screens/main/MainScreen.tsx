import { useEffect, ViewTransition } from 'react'
import type { CheckItem, StorageAccount, Group, JoinRequest, LocalProfile, RecoveryAction, StorageKind, UpdateState } from '../../../../shared/contract'
import { isActivePhase, isHostStatusPending } from '../../../../shared/session-phases'
import { canManage, isOwnedBy } from '../../../../shared/world-repo'
import { hostApi } from '../../app/glub-glub-host'
import { ConfirmDialog } from '../../components/confirm-action/ConfirmDialog'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { GroupTitle } from '../../components/group-title/GroupTitle'
import { InviteButton } from '../../components/invite-button/InviteButton'
import { JoinRequestCard } from '../../components/join-request-card/JoinRequestCard'
import { ListGroup } from '../../components/list-group/ListGroup'
import { NetworkFields } from '../../components/network-fields/NetworkFields'
import { ServerActions } from '../../components/server-actions/ServerActions'
import { describeCheckProblem, ProblemList } from '../../components/problem-list/ProblemList'
import { performRecovery } from '../../components/recovery-row/recovery-actions'
import { Screen } from '../../components/screen/Screen'
import { ScreenArea } from '../../components/screen-frame/ScreenFrame'
import { SelectRow } from '../../components/select-row/SelectRow'
import { ServerNotices } from '../../components/server-status/ServerNotices'
import { ServerStatus } from '../../components/server-status/ServerStatus'
import { describeServerHero, offeredRecovery } from '../../components/server-status/describe-server-hero'
import { describeLocalTransfer } from '../../components/server-status/local-transfer'
import { resolveServerGlow, resolveServerGlowTuning } from '../../components/server-status/server-glow-states'
import { StorageSection } from '../../components/storage-select/StorageSection'
import { useChunkDiagnosis } from '../../hooks/use-chunk-diagnosis'
import { useAsyncAction } from '../../hooks/use-async-action'
import { backupsKey } from '../../hooks/cache-keys'
import { prefetch } from '../../hooks/loaded-cache'
import { useGroupInfo } from '../../hooks/use-group-info'
import { useSessionStatus } from '../../hooks/use-session-status'
import { useSubscription } from '../../hooks/use-subscription'
import { useSyncStatus } from '../../hooks/use-sync-status'
import { MembersScreen } from '../members/MembersScreen'
import { ModsScreen } from '../mods/ModsScreen'
import { AutoSwitchRow } from '../server/AutoSwitchRow'
import { LeaveServerAction } from '../server/LeaveServerAction'
import { ServerOptionsFields } from '../server/ServerOptionsFields'
import { SettingsScreen } from '../settings/SettingsScreen'
import { WorldScreen } from '../world/WorldScreen'
import { GlowTuningPanel } from './GlowTuningPanel'
import { GlowStateSelection } from './GlowStateSelection'
import { canPreviewSession, PREVIEW_STATES } from './preview-states'
import { useGlowProfiles } from './use-glow-profiles'
import { useServerControls } from './use-server-controls'
import { useServerPreview } from './use-server-preview'
import './main-screen.css'

if (import.meta.env.DEV) void import('./server-preview.css')

export type MainView = 'home' | 'mods' | 'world' | 'members' | 'settings'
const usePreview = import.meta.env.DEV ? useServerPreview : () => undefined

interface MainScreenProps {
  group: Group
  account: StorageAccount
  profile: LocalProfile
  update: UpdateState
  minecraftVersions?: string[]
  view: MainView
  isDevMode?: boolean
  onViewChange: (view: MainView) => void
  /** Whose page is open in the members view. */
  memberLogin?: string
  onOpenMember: (login?: string) => void
  joinRequests: JoinRequest[]
  checks: CheckItem[]
  onRefreshChecks: () => void
  onProfileChanged: () => void
  onRequestLogin: (kind: StorageKind) => void
}

const GROUP_TABS = [
  { view: 'home', label: 'Servidor' },
  { view: 'world', label: 'Mundo' },
  { view: 'mods', label: 'Mods' },
  { view: 'members', label: 'Membros' }
] as const

export function MainScreen(props: MainScreenProps) {
  return (
    <div className="main-screen" data-home={props.view === 'home' || undefined}>
      <ViewTransition update="none">
        <nav className="group-navigation" aria-label="Seções do servidor">
          {GROUP_TABS.map(({ view, label }) => (
            <button key={view} type="button" aria-current={view === props.view ? 'page' : undefined} onClick={() => props.onViewChange(view)}>
              {label}
            </button>
          ))}
        </nav>
      </ViewTransition>
      <div className="main-screen-content">
        <ScreenArea value="group-screen">
          <MainContent key={`${props.group.owner}/${props.group.name}`} {...props} />
        </ScreenArea>
      </div>
    </div>
  )
}

function MainContent(props: MainScreenProps) {
  const { group, account, profile, update, minecraftVersions, view, joinRequests, checks, onRefreshChecks, onProfileChanged } = props
  const status = useSessionStatus(group)
  const diagnosis = useChunkDiagnosis(status.phase === 'hosting' ? group : undefined)
  const sync = useSyncStatus(group)
  const groupInfo = useGroupInfo(group, account.login)
  // Listing backups reaches the cloud, so it is read before the screen is opened.
  useEffect(() => prefetch(backupsKey(group), () => hostApi.listBackups()), [group.owner, group.name])
  useEffect(onRefreshChecks, [status.phase, onRefreshChecks])

  const isOwner = isOwnedBy(group, account.login)
  const isManager = canManage(group, account.login)
  const isSessionActive = isActivePhase(status.phase)
  const isHostPending = isHostStatusPending(status)
  const moveProgress = useSubscription(hostApi.onGroupMoveProgress, undefined)
  const isMoving = moveProgress !== undefined
  const isGroupBusy = isMoving || isSessionActive || status.phase === 'remote-host' ||
    (isHostPending && status.lastKnownAvailability !== 'closed')
  const {
    isBusy, isRemovalBlocked, actionError, play, stop, cancelTransfer, isStopBusy, isCancelBusy,
    joinNetwork, rename, closingHost, setClosingHost, closeRemoteServer
  } = useServerControls({ group, status, isGroupBusy, onProfileChanged })
  const canPreview = import.meta.env.DEV && Boolean(props.isDevMode) && view === 'home' && !isBusy && canPreviewSession(status, sync)
  const demo = usePreview(profile.playerName, canPreview)
  const snapshot = demo?.snapshot
  const { profiles: glowProfiles, stateProfiles, enabledStates, setGlowEnabled, setStateProfile, saveError: glowSaveError } = useGlowProfiles()
  const demoState = import.meta.env.DEV && snapshot ? describeServerHero(snapshot.status, snapshot.sync).glowState : undefined
  const glowAppearance = demoState && resolveServerGlow(demoState, enabledStates)
  const glowTuning = glowAppearance && demoState ? resolveServerGlowTuning(demoState, glowProfiles, stateProfiles) : undefined

  const recoveryAction = useAsyncAction()
  const missingChecks = checks.filter((check) => check.state === 'missing')
  const blockingCheck = missingChecks.find((check) => check.id === 'minecraft') ?? missingChecks.find((check) => check.id === 'radmin')
  const isKnownStopped = !isHostPending || (!status.isHostStatusUnavailable && status.lastKnownAvailability === 'closed')
  const heroCheck = status.phase === 'idle' && isKnownStopped && !describeLocalTransfer(status, sync)
    ? blockingCheck ?? missingChecks[0]
    : undefined
  const recovery = (isHostPending ? undefined : offeredRecovery(status)) ?? heroCheck?.recovery
  const recover = (action: RecoveryAction) => recoveryAction.run(async () => {
    await performRecovery(action, heroCheck ? onRefreshChecks : () => play())
    if (action !== 'retry') onRefreshChecks()
  })
  // The hero is the one place that reports the Minecraft folder.
  const remainingChecks = missingChecks.filter((check) =>
    check !== heroCheck && check.id !== 'minecraft' && !(recovery && recovery !== 'retry' && check.recovery === recovery)
  )
  const heroMessage = recoveryAction.errorMessage ?? (heroCheck ? describeCheckProblem(heroCheck) : recovery ? status.message : actionError)
  const demoRecovery = demo && offeredRecovery(demo.snapshot.status)
  const heroRecovery = demo
    ? demoRecovery && { action: demoRecovery, onClick: () => demo.choose('idle') }
    : recovery && { action: recovery, isBusy: recoveryAction.isBusy, onClick: () => void recover(recovery) }
  const requiredRecovery = demo
    ? heroRecovery
    : blockingCheck?.recovery && { action: blockingCheck.recovery, isBusy: recoveryAction.isBusy, onClick: () => void recover(blockingCheck.recovery!) }
  const isRecoveryOnMainButton = !isActivePhase((snapshot?.status ?? status).phase) && heroRecovery?.action === requiredRecovery?.action
  // Looked up before the Mods screen is asked for, since opening every jar takes a while.
  useEffect(() => {
    if (isManager) hostApi.listPcMods().catch((error: unknown) => console.warn('Mods do PC não lidos', error))
  }, [isManager])

  switch (view) {
    case 'mods':
      return <ModsScreen groupInfo={groupInfo} canEdit={isManager} isSessionActive={isSessionActive} />
    case 'world': {
      const storageSection = (
        <StorageSection group={group} profile={profile} isEditable={isOwner && !isRemovalBlocked && !isHostPending} moveProgress={moveProgress} onRequestLogin={props.onRequestLogin} onMoved={onProfileChanged} />
      )
      return <WorldScreen group={group} groupInfo={groupInfo} settings={profile.settings} canEdit={isManager} isSessionActive={isRemovalBlocked} storageSection={storageSection} />
    }
    case 'members':
      return <MembersScreen group={group} openLogin={props.memberLogin} onOpenMember={props.onOpenMember} selfLogin={account.login} isOwner={isOwner} isSessionActive={isRemovalBlocked} />
    case 'settings':
      return <SettingsScreen diagnosis={diagnosis} update={update} account={account} profile={profile} isSessionActive={isSessionActive} onRequestLogin={props.onRequestLogin} />
    case 'home':
      break
  }
  return (
    <Screen key={props.isDevMode ? 'simulated' : 'real'}>
      {!demo && closingHost && (
        <ConfirmDialog
          title="Fechar servidor"
          warning="Todos saem do jogo."
          confirmLabel="Fechar servidor"
          onConfirm={closeRemoteServer}
          onCancel={() => setClosingHost(undefined)}
        />
      )}
      {import.meta.env.DEV && demo?.isConfirming && (
        <ConfirmDialog
          title="Fechar servidor simulado?"
          warning="A prévia vai passar pelos estados de encerramento e envio."
          confirmLabel="Fechar"
          onConfirm={demo.stop}
          onCancel={() => demo.setIsConfirming(false)}
        />
      )}
      <ServerStatus
        status={snapshot?.status ?? status}
        sync={snapshot?.sync ?? sync}
        actionError={demo ? undefined : heroMessage}
        recovery={heroRecovery}
        isRecoveryOnMainButton={isRecoveryOnMainButton}
        glowProfiles={glowProfiles}
        glowStateProfiles={stateProfiles}
        glowSelection={enabledStates}
        title={<GroupTitle name={group.name} isEditable={!demo && isOwner && !isRemovalBlocked} isBusy={isBusy || isHostPending} onRename={rename} />}
      />
      <ServerActions
        status={snapshot?.status ?? status}
        sync={snapshot?.sync ?? sync}
        isPlayBlocked={!demo && isMoving}
        requiredRecovery={requiredRecovery}
        isPlayBusy={!demo && isBusy}
        isStopBusy={!demo && isStopBusy}
        isCancelBusy={!demo && isCancelBusy}
        isSimulating={Boolean(demo)}
        onPlay={demo ? demo.play : (mode) => void play(mode)}
        onStop={demo ? demo.stop : () => void stop()}
        onCancelTransfer={demo ? () => demo.choose('idle') : () => void cancelTransfer()}
        canClose={Boolean(demo) || isManager}
        onClose={demo ? () => demo.setIsConfirming(true) : () => setClosingHost(status.host)}
      />
      {import.meta.env.DEV && demo && (
        <ListGroup title="Simulação">
          <SelectRow label="Estado simulado" options={[...PREVIEW_STATES]} value={demo.state} onChange={demo.choose} />
          <GlowStateSelection enabledStates={enabledStates} onChange={setGlowEnabled} />
          {!glowAppearance && <ErrorMessage message={glowSaveError} />}
        </ListGroup>
      )}
      {import.meta.env.DEV && demoState && glowAppearance && glowTuning && (
        <GlowTuningPanel
          key={demoState}
          appearance={glowAppearance}
          tuning={glowTuning}
          saveError={glowSaveError}
          onChange={(tuning) => setStateProfile(demoState, tuning)}
          onReset={() => setStateProfile(demoState, resolveServerGlowTuning(demoState))}
        />
      )}
      <fieldset className="server-settings" disabled={Boolean(demo)}>
        <ServerOptionsFields groupInfo={groupInfo} chosenMemoryMb={profile.settings.serverMemoryMb} canEdit={isManager} isSessionActive={isRemovalBlocked} versions={minecraftVersions} isVersionEditable={isManager && !isRemovalBlocked && !isHostPending}>
          <ListGroup title="Rede">
            <NetworkFields group={group} isEditable={isOwner && !isRemovalBlocked} isEditDisabled={isHostPending} onSaved={onProfileChanged} />
            <AutoSwitchRow groupInfo={groupInfo} canEdit={isManager} isSessionActive={isRemovalBlocked} />
          </ListGroup>
        </ServerOptionsFields>
        <LeaveServerAction group={group} isOwner={isOwner} isDisabled={isRemovalBlocked} onLeft={onProfileChanged} />
      </fieldset>
      {!demo && <ServerNotices status={status} sync={sync} onCopyAddress={() => void joinNetwork()} />}
      {!demo && recovery && <ErrorMessage message={actionError} />}
      {!demo && isOwner && joinRequests.map((request) => <JoinRequestCard key={request.login} request={request} />)}
      {!demo && <ProblemList checks={remainingChecks} onRetry={onRefreshChecks} />}
      {!demo && isOwner && <InviteButton />}
    </Screen>
  )
}
