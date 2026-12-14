import { faEarthAmericas, faPuzzlePiece, faServer, faTrashCan, faUserGroup } from '@fortawesome/free-solid-svg-icons'
import { useEffect, useState } from 'react'
import type { CheckItem, GitHubAccount, Group, HostingMode, JoinRequest, LocalProfile } from '../../../../shared/contract'
import { isActivePhase } from '../../../../shared/session-phases'
import { canManage, isOwnedBy, repoUrl } from '../../../../shared/world-repo'
import { hostApi } from '../../app/glub-glub-host'
import { ActionRow } from '../../components/action-row/ActionRow'
import { ConfirmDialog } from '../../components/confirm-action/ConfirmDialog'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { GroupTitle } from '../../components/group-title/GroupTitle'
import { InviteButton } from '../../components/invite-button/InviteButton'
import { IconButton } from '../../components/icon-button/IconButton'
import { JoinRequestCard } from '../../components/join-request-card/JoinRequestCard'
import { ListGroup } from '../../components/list-group/ListGroup'
import { NetworkFields } from '../../components/network-fields/NetworkFields'
import { PlayButton } from '../../components/play-button/PlayButton'
import { ProblemList } from '../../components/problem-list/ProblemList'
import { Screen } from '../../components/screen/Screen'
import { ServerNotices } from '../../components/server-status/ServerNotices'
import { ServerStatus, ServerStatusTitle } from '../../components/server-status/ServerStatus'
import { SyncSelect } from '../../components/sync-select/SyncSelect'
import { VersionSelect } from '../../components/version-select/VersionSelect'
import { useAsyncAction } from '../../hooks/use-async-action'
import { useGroupInfo } from '../../hooks/use-group-info'
import { useSessionStatus } from '../../hooks/use-session-status'
import { useSyncStatus } from '../../hooks/use-sync-status'
import { BackupsScreen } from '../backups/BackupsScreen'
import { MembersScreen } from '../members/MembersScreen'
import { ModsScreen } from '../mods/ModsScreen'
import { ServerScreen } from '../server/ServerScreen'
import { SettingsScreen } from '../settings/SettingsScreen'
import { WorldScreen } from '../world/WorldScreen'

export type MainView = 'home' | 'server' | 'mods' | 'world' | 'backups' | 'members' | 'settings'

interface MainScreenProps {
  group: Group
  account: GitHubAccount
  profile: LocalProfile
  view: MainView
  onViewChange: (view: MainView) => void
  joinRequests: JoinRequest[]
  checks: CheckItem[]
  onRefreshChecks: () => void
  onProfileChanged: () => void
}

/** Keyed by group in the router, so every per-group screen starts fresh after a switch. */
export function MainScreen(props: MainScreenProps) {
  const { group, account, profile, view, onViewChange: setView, joinRequests, checks, onRefreshChecks, onProfileChanged } = props
  const { settings } = profile
  const status = useSessionStatus()
  const sync = useSyncStatus()
  const groupInfo = useGroupInfo()
  const { isBusy, errorMessage, run } = useAsyncAction()

  useEffect(onRefreshChecks, [status.phase, onRefreshChecks])

  const isOwner = isOwnedBy(group, account.login)
  const isManager = canManage(group, account.login)
  const isSessionActive = isActivePhase(status.phase)
  const isRadminMissing = checks.some((check) => check.id === 'radmin' && check.state === 'missing')

  const play = (mode?: HostingMode) => run(() => hostApi.play(mode))
  const stop = () => run(() => hostApi.stop())
  // Hosting joins the network by itself; someone joining a friend's server needs it too.
  const joinNetwork = () => group.radminNetwork && run(() => hostApi.joinRadmin())
  const goHome = () => setView('home')
  // Looked up before the Mods screen is asked for, since opening every jar takes a while.
  useEffect(() => {
    if (isManager) hostApi.listPcMods().catch((error: unknown) => console.warn('Mods do PC não lidos', error))
  }, [isManager])
  const [isDeleting, setIsDeleting] = useState(false)
  const [isClosing, setIsClosing] = useState(false)
  const closeRemoteServer = () => {
    setIsClosing(false)
    void run(() => hostApi.closeRemoteServer())
  }
  const rename = (name: string) =>
    run(async () => {
      await hostApi.renameGroup(name)
      onProfileChanged()
    })
  // The app token cannot delete repositories, so the owner finishes on GitHub's settings page.
  const deleteGroup = () => {
    setIsDeleting(false)
    void run(async () => {
      await hostApi.leaveGroup()
      await hostApi.openExternal(`${repoUrl(group)}/settings`)
      onProfileChanged()
    })
  }

  switch (view) {
    case 'server':
      return <ServerScreen groupInfo={groupInfo} canEdit={isManager} isSessionActive={isSessionActive} onBack={goHome} />
    case 'mods':
      return <ModsScreen groupInfo={groupInfo} canEdit={isManager} isSessionActive={isSessionActive} onBack={goHome} />
    case 'world':
      return <WorldScreen group={group} groupInfo={groupInfo} canEdit={isManager} isSessionActive={isSessionActive} onOpenBackups={() => setView('backups')} onBack={goHome} />
    case 'backups':
      return <BackupsScreen onBack={() => setView('world')} />
    case 'members':
      return <MembersScreen isOwner={isOwner} isSessionActive={isSessionActive} onLeftGroup={onProfileChanged} onBack={goHome} />
    case 'settings':
      return (
        <SettingsScreen account={account} profile={profile} isSessionActive={isSessionActive} onAccountSwitched={onProfileChanged} onBack={goHome} />
      )
    case 'home':
      break
  }
  return (
    <Screen
      title={<GroupTitle name={group.name} isEditable={isOwner && !isSessionActive} isBusy={isBusy} onRename={rename} />}
      subtitle={<ServerStatusTitle status={status} />}
      headerAction={isOwner && !isSessionActive && <IconButton icon={faTrashCan} label="Excluir grupo" isDestructive onClick={() => setIsDeleting(true)} />}
      footer={
        <>
          {isOwner && <InviteButton />}
        </>
      }
    >
      {isDeleting && (
        <ConfirmDialog
          title="Excluir grupo"
          warning="O grupo e a rede do Radmin somem para todos. Termine no GitHub."
          confirmLabel="Excluir grupo"
          onConfirm={deleteGroup}
          onCancel={() => setIsDeleting(false)}
        />
      )}
      {isClosing && (
        <ConfirmDialog
          title="Fechar servidor"
          warning={`Todos saem do jogo. ${status.host?.playerName ?? 'Quem hospeda'} salva e envia o mundo.`}
          confirmLabel="Fechar servidor"
          onConfirm={closeRemoteServer}
          onCancel={() => setIsClosing(false)}
        />
      )}
      <ServerStatus status={status} sync={sync}>
        <NetworkFields group={group} isEditable={isOwner && !isSessionActive} onSaved={onProfileChanged} />
        <div className="server-status-pair">
          <SyncSelect settings={settings} status={sync} />
          <VersionSelect groupInfo={groupInfo} isEditable={isManager && !isSessionActive} />
        </div>
      </ServerStatus>
      <PlayButton status={status} syncPhase={sync.phase} isPlayBlocked={isRadminMissing} isActionBusy={isBusy} onPlay={(mode) => void play(mode)} onStop={() => void stop()} canClose={isManager} onClose={() => setIsClosing(true)} />
      <ListGroup>
        <ActionRow label="Servidor" hint="Dificuldade, PvP, distâncias e quem pode entrar" icon={faServer} onClick={() => setView('server')} />
        <ActionRow label="Mundo" hint="Pasta, backups e troca do mundo" icon={faEarthAmericas} onClick={() => setView('world')} />
        <ActionRow label="Mods" hint="Mods que o grupo usa" icon={faPuzzlePiece} onClick={() => setView('mods')} />
        <ActionRow label="Membros" hint="Quem está no grupo" icon={faUserGroup} onClick={() => setView('members')} />
      </ListGroup>
      {/* Whatever appears on its own goes last, so it never moves the controls above. */}
      {isOwner && joinRequests.map((request) => <JoinRequestCard key={request.login} request={request} />)}
      <ErrorMessage message={errorMessage} />
      <ProblemList checks={checks} onRetry={onRefreshChecks} />
      <ServerNotices status={status} sync={sync} onRetry={() => void play()} onCopyAddress={() => void joinNetwork()} />
    </Screen>
  )
}
