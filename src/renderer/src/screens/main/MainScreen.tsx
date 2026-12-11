import { faGear, faGlobe, faNetworkWired, faSliders, faUserGroup } from '@fortawesome/free-solid-svg-icons'
import { useState } from 'react'
import type { GitHubAccount, Group, JoinRequest, LocalSettings, UpdateState, WorldRepo } from '../../../../shared/contract'
import { isActivePhase } from '../../../../shared/session-phases'
import { isOwnedBy } from '../../../../shared/world-repo'
import type { GroupStep } from '../../app/ScreenRouter'
import { hostApi } from '../../app/glub-glub-host'
import { ActionRow } from '../../components/action-row/ActionRow'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { GroupSwitcherList } from '../../components/group-switcher/GroupSwitcherList'
import { GroupSwitcherTitle } from '../../components/group-switcher/GroupSwitcherTitle'
import { IconButton } from '../../components/icon-button/IconButton'
import { JoinRequestCard } from '../../components/join-request-card/JoinRequestCard'
import { ListGroup } from '../../components/list-group/ListGroup'
import { PlayButton } from '../../components/play-button/PlayButton'
import { ProblemList } from '../../components/problem-list/ProblemList'
import { Screen } from '../../components/screen/Screen'
import { StatusCard } from '../../components/status-card/StatusCard'
import { UpdateRow } from '../../components/update-row/UpdateRow'
import { useAsyncAction } from '../../hooks/use-async-action'
import { useChecks } from '../../hooks/use-checks'
import { useSessionStatus } from '../../hooks/use-session-status'
import { useSyncStatus } from '../../hooks/use-sync-status'
import { BackupsScreen } from '../backups/BackupsScreen'
import { ManageScreen } from '../manage/ManageScreen'
import { MembersScreen } from '../members/MembersScreen'
import { RadminScreen } from '../radmin/RadminScreen'
import { SettingsScreen } from '../settings/SettingsScreen'
import { WorldScreen } from '../world/WorldScreen'

type MainView = 'home' | 'world' | 'backups' | 'members' | 'radmin' | 'manage' | 'settings'

interface MainScreenProps {
  group: Group
  groups: Group[]
  account: GitHubAccount
  settings: LocalSettings
  joinRequests: JoinRequest[]
  update: UpdateState
  onChooseGroupStep: (step: GroupStep) => void
  onProfileChanged: () => void
}

/** Keyed by group in the router, so every per-group screen starts fresh after a switch. */
export function MainScreen(props: MainScreenProps) {
  const { group, groups, account, settings, joinRequests, update, onChooseGroupStep, onProfileChanged } = props
  const [view, setView] = useState<MainView>('home')
  const [isSwitcherOpen, setIsSwitcherOpen] = useState(false)
  const status = useSessionStatus()
  const sync = useSyncStatus()
  const { checks, refresh } = useChecks(status.phase)
  const { isBusy, errorMessage, run } = useAsyncAction()

  const isOwner = isOwnedBy(group, account.login)
  const isSessionActive = isActivePhase(status.phase)
  const isRadminMissing = checks.some((check) => check.id === 'radmin' && check.state === 'missing')

  const play = () => run(() => hostApi.play())
  const stop = () => run(() => hostApi.stop())
  const installUpdate = () => run(() => hostApi.installUpdate())
  const switchGroup = (repo: WorldRepo) =>
    run(async () => {
      await hostApi.switchGroup(repo)
      setIsSwitcherOpen(false)
      onProfileChanged()
    })
  const goHome = () => setView('home')

  switch (view) {
    case 'world':
      return <WorldScreen group={group} isOwner={isOwner} isSessionActive={isSessionActive} onOpenBackups={() => setView('backups')} onBack={goHome} />
    case 'backups':
      return <BackupsScreen onBack={() => setView('world')} />
    case 'members':
      return <MembersScreen isOwner={isOwner} isSessionActive={isSessionActive} onLeftGroup={onProfileChanged} onBack={goHome} />
    case 'radmin':
      return <RadminScreen group={group} isOwner={isOwner} isEditBlocked={isSessionActive} onSaved={onProfileChanged} onBack={goHome} />
    case 'manage':
      return <ManageScreen group={group} isBlocked={isSessionActive} onChanged={onProfileChanged} onBack={goHome} />
    case 'settings':
      return (
        <SettingsScreen account={account} settings={settings} isSessionActive={isSessionActive} onAccountSwitched={onProfileChanged} onBack={goHome} />
      )
    case 'home':
      break
  }
  return (
    <Screen
      title={<GroupSwitcherTitle name={group.name} isOpen={isSwitcherOpen} onToggle={() => setIsSwitcherOpen(!isSwitcherOpen)} />}
      headerAction={<IconButton icon={faGear} label="Ajustes" onClick={() => setView('settings')} />}
      footer={update.phase === 'ready' && <UpdateRow isBlocked={isSessionActive} onInstall={() => void installUpdate()} />}
    >
      {isSwitcherOpen && (
        <GroupSwitcherList
          groups={groups}
          activeGroup={group}
          isDisabled={isSessionActive || isBusy}
          onSwitch={(repo) => void switchGroup(repo)}
          onClose={() => setIsSwitcherOpen(false)}
          onCreate={() => onChooseGroupStep('create')}
          onJoinAnother={() => onChooseGroupStep('groups')}
        />
      )}
      {isOwner && joinRequests.map((request) => <JoinRequestCard key={request.login} request={request} />)}
      <StatusCard status={status} sync={sync} onRetry={() => void play()} />
      <PlayButton status={status} syncPhase={sync.phase} isPlayBlocked={isRadminMissing} isActionBusy={isBusy} onPlay={() => void play()} onStop={() => void stop()} />
      <ErrorMessage message={errorMessage} />
      <ProblemList checks={checks} onRetry={refresh} />
      <ListGroup>
        <ActionRow label="Mundo" icon={faGlobe} onClick={() => setView('world')} />
        <ActionRow label="Membros" icon={faUserGroup} onClick={() => setView('members')} />
        <ActionRow label="Radmin" icon={faNetworkWired} tone={isRadminMissing ? 'warning' : 'accent'} onClick={() => setView('radmin')} />
        {isOwner && <ActionRow label="Gerenciar" icon={faSliders} onClick={() => setView('manage')} />}
      </ListGroup>
    </Screen>
  )
}
