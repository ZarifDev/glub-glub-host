import { faFlask, faTrashCan } from '@fortawesome/free-solid-svg-icons'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CheckItem, GitHubAccount, Group, HostLock, HostingMode, JoinRequest, LocalProfile, RecoveryAction, UpdateState } from '../../../../shared/contract'
import { isActivePhase, isHostStatusPending } from '../../../../shared/session-phases'
import { canManage, isOwnedBy } from '../../../../shared/world-repo'
import { hostApi } from '../../app/glub-glub-host'
import { ActionRow } from '../../components/action-row/ActionRow'
import { BackupLimitSelect } from '../../components/backup-limit-select/BackupLimitSelect'
import { Button } from '../../components/button/Button'
import { ConfirmDialog } from '../../components/confirm-action/ConfirmDialog'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { GroupTitle } from '../../components/group-title/GroupTitle'
import { InviteButton } from '../../components/invite-button/InviteButton'
import { IconButton } from '../../components/icon-button/IconButton'
import { JoinRequestCard } from '../../components/join-request-card/JoinRequestCard'
import { ListGroup } from '../../components/list-group/ListGroup'
import { NetworkFields } from '../../components/network-fields/NetworkFields'
import { ServerActions } from '../../components/server-actions/ServerActions'
import { describeCheckProblem, ProblemList } from '../../components/problem-list/ProblemList'
import { performRecovery } from '../../components/recovery-row/recovery-actions'
import { Screen } from '../../components/screen/Screen'
import { SelectRow } from '../../components/select-row/SelectRow'
import { ServerNotices } from '../../components/server-status/ServerNotices'
import { ServerStatus } from '../../components/server-status/ServerStatus'
import { describeLocalTransfer } from '../../components/server-status/local-transfer'
import { SyncSelect } from '../../components/sync-select/SyncSelect'
import { VersionSelect } from '../../components/version-select/VersionSelect'
import { useAsyncAction } from '../../hooks/use-async-action'
import { useGroupInfo } from '../../hooks/use-group-info'
import { useSessionStatus } from '../../hooks/use-session-status'
import { useSyncStatus } from '../../hooks/use-sync-status'
import { BackupsScreen } from '../backups/BackupsScreen'
import { MembersScreen } from '../members/MembersScreen'
import { ModsScreen } from '../mods/ModsScreen'
import { ServerOptionsFields } from '../server/ServerOptionsFields'
import { SettingsScreen } from '../settings/SettingsScreen'
import { WorldScreen } from '../world/WorldScreen'
import { PREVIEW_STATES } from './preview-states'
import { useServerPreview } from './use-server-preview'
import './main-screen.css'

export type MainView = 'home' | 'mods' | 'world' | 'backups' | 'members' | 'settings'

interface MainScreenProps {
  group: Group
  account: GitHubAccount
  profile: LocalProfile
  update: UpdateState
  minecraftVersions?: string[]
  view: MainView
  onViewChange: (view: MainView) => void
  joinRequests: JoinRequest[]
  checks: CheckItem[]
  onRefreshChecks: () => void
  onProfileChanged: () => void
}

const GROUP_TABS = [
  { view: 'home', label: 'Servidor' },
  { view: 'world', label: 'Mundo' },
  { view: 'mods', label: 'Mods' },
  { view: 'members', label: 'Membros' }
] as const

export function MainScreen(props: MainScreenProps) {
  const activeTab = props.view === 'backups' ? 'world' : props.view
  const hasGroupNavigation = props.view !== 'settings'
  const scrollArea = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (scrollArea.current) scrollArea.current.scrollTop = 0
  }, [props.view])

  return (
    <div className="main-screen" data-home={props.view === 'home' || undefined}>
      {hasGroupNavigation && (
        <nav className="group-navigation" aria-label="Seções do servidor">
          {GROUP_TABS.map(({ view, label }) => (
            <button key={view} type="button" aria-current={view === activeTab ? 'page' : undefined} onClick={() => props.onViewChange(view)}>
              {label}
            </button>
          ))}
        </nav>
      )}
      <div className="main-screen-scroll" data-with-tabs={hasGroupNavigation || undefined} ref={scrollArea}>
        <MainContent {...props} revealHero={() => scrollArea.current?.scrollTo({ top: 0 })} />
      </div>
    </div>
  )
}

function MainContent(props: MainScreenProps & { revealHero: () => void }) {
  const { group, account, profile, update, minecraftVersions, view, onViewChange: setView, joinRequests, checks, onRefreshChecks, onProfileChanged } = props
  const { settings } = profile
  const status = useSessionStatus(group)
  const sync = useSyncStatus(group)
  const groupInfo = useGroupInfo(group, account.login)
  const { isBusy, errorMessage, run } = useAsyncAction()

  useEffect(onRefreshChecks, [status.phase, onRefreshChecks])

  const isOwner = isOwnedBy(group, account.login)
  const isManager = canManage(group, account.login)
  const isSessionActive = isActivePhase(status.phase)
  const isHostPending = isHostStatusPending(status)
  const isRemovalBlocked = isBusy || isSessionActive || status.phase === 'remote-host' ||
    (isHostPending && status.lastKnownAvailability !== 'closed')
  const canPreview = view === 'home' && !isRemovalBlocked && !describeLocalTransfer(status, sync)
  const preview = useServerPreview(profile.playerName, canPreview)
  const demo = preview.snapshot
  const isRadminMissing = checks.some((check) => check.id === 'radmin' && check.state === 'missing')

  const play = (mode?: HostingMode) => run(() => hostApi.play(group, mode))
  const stopAction = useAsyncAction()
  const stop = () => stopAction.run(() => hostApi.stop(group))
  const cancelAction = useAsyncAction()
  const cancelTransfer = () => cancelAction.run(() => hostApi.cancelTransfer())
  const recoveryAction = useAsyncAction()
  const missingChecks = checks.filter((check) => check.state === 'missing')
  const heroCheck = status.phase === 'idle' && !isHostPending && !describeLocalTransfer(status, sync)
    ? missingChecks.find((check) => check.id === 'minecraft') ?? missingChecks[0]
    : undefined
  const recovery = isHostPending ? undefined : status.recovery ?? heroCheck?.recovery
  const recover = (action: RecoveryAction) => recoveryAction.run(async () => {
    await performRecovery(action, heroCheck ? onRefreshChecks : () => play())
    if (action !== 'retry') onRefreshChecks()
  })
  const remainingChecks = missingChecks.filter((check) =>
    check !== heroCheck && !(recovery && recovery !== 'retry' && check.recovery === recovery)
  )
  const actionError = cancelAction.errorMessage ?? stopAction.errorMessage ?? errorMessage
  const heroMessage = recoveryAction.errorMessage ?? (heroCheck ? describeCheckProblem(heroCheck) : recovery ? status.message : actionError)
  const heroRecovery = demo
    ? demo.status.recovery && {
      action: demo.status.recovery,
      onClick: () => demo.status.recovery === 'retry' ? preview.play('server') : preview.choose('idle')
    }
    : recovery && { action: recovery, isBusy: recoveryAction.isBusy, onClick: () => void recover(recovery) }
  // Hosting joins the network by itself; someone joining a friend's server needs it too.
  const joinNetwork = () => group.radminNetwork && run(() => hostApi.joinRadmin())
  const goHome = () => setView('home')
  // Looked up before the Mods screen is asked for, since opening every jar takes a while.
  useEffect(() => {
    if (isManager) hostApi.listPcMods().catch((error: unknown) => console.warn('Mods do PC não lidos', error))
  }, [isManager])
  const [isDeleting, setIsDeleting] = useState(false)
  const [closingHost, setClosingHost] = useState<HostLock>()
  useEffect(() => {
    if (closingHost && (status.host?.login !== closingHost.login || status.host.startedAt !== closingHost.startedAt)) setClosingHost(undefined)
  }, [closingHost, status.host])
  const closeRemoteServer = () => {
    if (!closingHost) return
    setClosingHost(undefined)
    void run(() => hostApi.closeRemoteServer(group, closingHost))
  }
  const rename = (name: string) =>
    run(async () => {
      await hostApi.renameGroup(group, name)
      onProfileChanged()
    })
  const removeLocalGroup = () => {
    setIsDeleting(false)
    void run(async () => {
      await hostApi.leaveGroup({ owner: group.owner, name: group.name })
      onProfileChanged()
    })
  }

  switch (view) {
    case 'mods':
      return <ModsScreen groupInfo={groupInfo} canEdit={isManager} isSessionActive={isSessionActive} onBack={goHome} />
    case 'world':
      return <WorldScreen group={group} groupInfo={groupInfo} canEdit={isManager} isSessionActive={isRemovalBlocked} onOpenBackups={() => setView('backups')} onBack={goHome} />
    case 'backups':
      return <BackupsScreen group={group} onBack={() => setView('world')} />
    case 'members':
      return <MembersScreen group={group} isOwner={isOwner} isSessionActive={isRemovalBlocked} onLeftGroup={onProfileChanged} onBack={goHome} />
    case 'settings':
      return (
        <SettingsScreen update={update} account={account} profile={profile} isSessionActive={isSessionActive} onAccountSwitched={onProfileChanged} onBack={goHome} />
      )
    case 'home':
      break
  }
  return (
    <Screen>
      {!demo && isDeleting && !isRemovalBlocked && (
        <ConfirmDialog
          title="Remover deste PC?"
          warning={`${group.owner}/${group.name} sai da lista. O mundo e a rede ficam intactos.`}
          confirmLabel="Remover"
          onConfirm={removeLocalGroup}
          onCancel={() => setIsDeleting(false)}
        />
      )}
      {!demo && closingHost && (
        <ConfirmDialog
          title="Fechar servidor"
          warning={`Todos saem do jogo. ${closingHost.playerName} salva e envia o mundo.`}
          confirmLabel="Fechar servidor"
          onConfirm={closeRemoteServer}
          onCancel={() => setClosingHost(undefined)}
        />
      )}
      {demo && preview.isConfirming && (
        <ConfirmDialog
          title="Fechar servidor simulado?"
          warning="A prévia vai passar pelos estados de encerramento e envio."
          confirmLabel="Fechar"
          onConfirm={preview.stop}
          onCancel={() => preview.setIsConfirming(false)}
        />
      )}
      <ServerStatus
        status={demo?.status ?? status}
        sync={demo?.sync ?? sync}
        actionError={demo ? undefined : heroMessage}
        recovery={heroRecovery}
        title={<GroupTitle name={group.name} isEditable={!demo && isOwner && !isRemovalBlocked} isBusy={isBusy || isHostPending} onRename={rename} />}
      />
      <ServerActions
        status={demo?.status ?? status}
        sync={demo?.sync ?? sync}
        isPlayBlocked={!demo && isRadminMissing}
        isPlayBusy={!demo && isBusy}
        isStopBusy={!demo && stopAction.isBusy}
        isCancelBusy={!demo && cancelAction.isBusy}
        onPlay={demo ? preview.play : (mode) => void play(mode)}
        onStop={demo ? preview.stop : () => void stop()}
        onCancelTransfer={demo ? () => preview.choose('idle') : () => void cancelTransfer()}
        canClose={Boolean(demo) || isManager}
        onClose={demo ? () => preview.setIsConfirming(true) : () => setClosingHost(status.host)}
      />
      {demo && (
        <ListGroup title="Simulação" hasFields>
          <SelectRow label="Estado simulado" options={[...PREVIEW_STATES]} value={preview.state} onChange={preview.choose} />
          <Button label="Sair da simulação" variant="danger-secondary" size="compact" onClick={preview.exit} />
        </ListGroup>
      )}
      <fieldset className="server-settings" disabled={Boolean(demo)}>
        <div className="host-settings">
          <ListGroup hasFields>
            <VersionSelect groupInfo={groupInfo} versions={minecraftVersions} isEditable={isManager && !isRemovalBlocked && !isHostPending} />
            <BackupLimitSelect limit={settings.backupLimit} />
            <SyncSelect settings={settings} />
          </ListGroup>
        </div>
        <details className="server-options">
          <summary>Desempenho</summary>
          <div className="server-options-content">
            <ServerOptionsFields groupInfo={groupInfo} canEdit={isManager} isSessionActive={isRemovalBlocked} />
            <ListGroup title="Rede" hasFields>
              <NetworkFields group={group} isEditable={isOwner && !isRemovalBlocked} isEditDisabled={isHostPending} onSaved={onProfileChanged} />
            </ListGroup>
          </div>
        </details>
      </fieldset>
      {canPreview && !demo && <ActionRow label="Simular servidor" icon={faFlask} onClick={() => {
        preview.enter()
        props.revealHero()
      }} />}
      {!demo && <ServerNotices status={status} sync={sync} onCopyAddress={() => void joinNetwork()} />}
      {!demo && recovery && <ErrorMessage message={actionError} />}
      {!demo && isOwner && joinRequests.map((request) => <JoinRequestCard key={request.login} request={request} />)}
      {!demo && <ProblemList checks={remainingChecks} onRetry={onRefreshChecks} />}
      {!demo && isOwner && !isRemovalBlocked && (
        <div className="local-group-removal">
          <IconButton icon={faTrashCan} label="Remover deste PC" isDestructive isDisabled={isHostPending} onClick={() => setIsDeleting(true)} />
        </div>
      )}
      {!demo && isOwner && (
        <div className="server-invite">
          <InviteButton />
        </div>
      )}
    </Screen>
  )
}
