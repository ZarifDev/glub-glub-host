import { faGear, faGlobe, faSliders, faUserGroup } from '@fortawesome/free-solid-svg-icons'
import { useEffect, useState } from 'react'
import type { CheckItem, GitHubAccount, Group, JoinRequest, LocalSettings, UpdateState } from '../../../../shared/contract'
import { isActivePhase } from '../../../../shared/session-phases'
import { isOwnedBy } from '../../../../shared/world-repo'
import { hostApi } from '../../app/glub-glub-host'
import { ActionRow } from '../../components/action-row/ActionRow'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { IconButton } from '../../components/icon-button/IconButton'
import { JoinRequestCard } from '../../components/join-request-card/JoinRequestCard'
import { ListGroup } from '../../components/list-group/ListGroup'
import { NetworkFields } from '../../components/network-fields/NetworkFields'
import { PlayButton } from '../../components/play-button/PlayButton'
import { ProblemList } from '../../components/problem-list/ProblemList'
import { Screen } from '../../components/screen/Screen'
import { ServerNotices } from '../../components/server-status/ServerNotices'
import { ServerStatus } from '../../components/server-status/ServerStatus'
import { SyncSelect } from '../../components/sync-select/SyncSelect'
import { UpdateRow } from '../../components/update-row/UpdateRow'
import { useAsyncAction } from '../../hooks/use-async-action'
import { useSessionStatus } from '../../hooks/use-session-status'
import { useSyncStatus } from '../../hooks/use-sync-status'
import { BackupsScreen } from '../backups/BackupsScreen'
import { ManageScreen } from '../manage/ManageScreen'
import { MembersScreen } from '../members/MembersScreen'
import { SettingsScreen } from '../settings/SettingsScreen'
import { WorldScreen } from '../world/WorldScreen'

type MainView = 'home' | 'world' | 'backups' | 'members' | 'manage' | 'settings'

interface MainScreenProps {
  group: Group
  account: GitHubAccount
  settings: LocalSettings
  joinRequests: JoinRequest[]
  update: UpdateState
  checks: CheckItem[]
  onRefreshChecks: () => void
  onProfileChanged: () => void
}

/** Keyed by group in the router, so every per-group screen starts fresh after a switch. */
export function MainScreen(props: MainScreenProps) {
  const { group, account, settings, joinRequests, update, checks, onRefreshChecks, onProfileChanged } = props
  const [view, setView] = useState<MainView>('home')
  const status = useSessionStatus()
  const sync = useSyncStatus()
  const { isBusy, errorMessage, run } = useAsyncAction()

  useEffect(onRefreshChecks, [status.phase, onRefreshChecks])

  const isOwner = isOwnedBy(group, account.login)
  const isSessionActive = isActivePhase(status.phase)
  const isRadminMissing = checks.some((check) => check.id === 'radmin' && check.state === 'missing')

  const play = () => run(() => hostApi.play())
  const stop = () => run(() => hostApi.stop())
  const installUpdate = () => run(() => hostApi.installUpdate())
  // Hosting joins the network by itself; someone joining a friend's server needs it too.
  const joinNetwork = () => group.radminNetwork && run(() => hostApi.joinRadmin())
  const goHome = () => setView('home')

  switch (view) {
    case 'world':
      return <WorldScreen group={group} isOwner={isOwner} isSessionActive={isSessionActive} onOpenBackups={() => setView('backups')} onBack={goHome} />
    case 'backups':
      return <BackupsScreen onBack={() => setView('world')} />
    case 'members':
      return <MembersScreen isOwner={isOwner} isSessionActive={isSessionActive} onLeftGroup={onProfileChanged} onBack={goHome} />
    case 'manage':
      return <ManageScreen group={group} isBlocked={isSessionActive} onChanged={onProfileChanged} onBack={goHome} />
    case 'settings':
      return (
        <SettingsScreen account={account} settings={settings} update={update} isSessionActive={isSessionActive} onAccountSwitched={onProfileChanged} onBack={goHome} />
      )
    case 'home':
      break
  }
  return (
    <Screen
      title={group.name}
      headerAction={<IconButton icon={faGear} label="Ajustes" onClick={() => setView('settings')} />}
      footer={update.phase === 'ready' && <UpdateRow isBlocked={isSessionActive} onInstall={() => void installUpdate()} />}
    >
      <ServerStatus status={status} sync={sync}>
        <NetworkFields group={group} isEditable={isOwner && !isSessionActive} onSaved={onProfileChanged} />
        <SyncSelect settings={settings} status={sync} />
      </ServerStatus>
      <PlayButton status={status} syncPhase={sync.phase} isPlayBlocked={isRadminMissing} isActionBusy={isBusy} onPlay={() => void play()} onStop={() => void stop()} onCopyAddress={() => void joinNetwork()} />
      <ListGroup>
        <ActionRow label="Mundo" icon={faGlobe} onClick={() => setView('world')} />
        <ActionRow label="Membros" icon={faUserGroup} onClick={() => setView('members')} />
        {isOwner && <ActionRow label="Gerenciar" icon={faSliders} onClick={() => setView('manage')} />}
      </ListGroup>
      {/* Whatever appears on its own goes last, so it never moves the controls above. */}
      {isOwner && joinRequests.map((request) => <JoinRequestCard key={request.login} request={request} />)}
      <ErrorMessage message={errorMessage} />
      <ProblemList checks={checks} onRetry={onRefreshChecks} />
      <ServerNotices status={status} sync={sync} onRetry={() => void play()} />
    </Screen>
  )
}
