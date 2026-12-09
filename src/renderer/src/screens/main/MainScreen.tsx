import { faArrowUpRightFromSquare, faClockRotateLeft, faFolderOpen, faGear, faRightFromBracket } from '@fortawesome/free-solid-svg-icons'
import { useState } from 'react'
import type { GitHubAccount, Group, GroupFolder, JoinRequest, LocalSettings, SessionPhase, UpdateState, WorldRepo } from '../../../../shared/contract'
import { isActivePhase } from '../../../../shared/session-phases'
import { isOwnedBy, repoUrl } from '../../../../shared/world-repo'
import type { GroupStep } from '../../app/ScreenRouter'
import { hostApi } from '../../app/glub-glub-host'
import { AccountRow } from '../../components/account-row/AccountRow'
import { ConfirmRow } from '../../components/confirm-row/ConfirmRow'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { GroupSwitcherList } from '../../components/group-switcher/GroupSwitcherList'
import { GroupSwitcherTitle } from '../../components/group-switcher/GroupSwitcherTitle'
import { JoinRequestCard } from '../../components/join-request-card/JoinRequestCard'
import { ListGroup } from '../../components/list-group/ListGroup'
import { ListRow } from '../../components/list-row/ListRow'
import { ManageGroupSection } from '../../components/manage-group-section/ManageGroupSection'
import { MembersSection } from '../../components/members-section/MembersSection'
import { PlayButton } from '../../components/play-button/PlayButton'
import { ProblemList } from '../../components/problem-list/ProblemList'
import { RadminSection } from '../../components/radmin-section/RadminSection'
import { ReplaceWorldRow } from '../../components/replace-world-row/ReplaceWorldRow'
import { Screen } from '../../components/screen/Screen'
import { BackupsSection } from '../../components/backups-section/BackupsSection'
import { StatusCard } from '../../components/status-card/StatusCard'
import { SyncSection } from '../../components/sync-section/SyncSection'
import { TransferBar } from '../../components/transfer-bar/TransferBar'
import { UpdateRow } from '../../components/update-row/UpdateRow'
import { VersionRow } from '../../components/version-row/VersionRow'
import { useAsyncAction } from '../../hooks/use-async-action'
import { useChecks } from '../../hooks/use-checks'
import { useSessionStatus } from '../../hooks/use-session-status'
import { SettingsScreen } from '../settings/SettingsScreen'

const TRANSFER_PHASES: SessionPhase[] = ['downloading', 'saving']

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

/** Keyed by group in the router, so every per-group section starts fresh after a switch. */
export function MainScreen(props: MainScreenProps) {
  const { group, groups, account, settings, joinRequests, update, onChooseGroupStep, onProfileChanged } = props
  const [isSwitcherOpen, setIsSwitcherOpen] = useState(false)
  const [isSettingsOpen, setIsSettingsOpen] = useState(false)
  const status = useSessionStatus()
  const { checks, refresh } = useChecks(status.phase)
  const { isBusy, errorMessage, run } = useAsyncAction()

  const isOwner = isOwnedBy(group, account.login)
  const isSessionActive = isActivePhase(status.phase)
  const isRadminMissing = checks.some((check) => check.id === 'radmin' && check.state === 'missing')

  const play = () => run(() => hostApi.play())
  const stop = () => run(() => hostApi.stop())
  const installUpdate = () => run(() => hostApi.installUpdate())
  const openFolder = (folder: GroupFolder) => run(() => hostApi.openGroupFolder(folder))
  const switchAccount = () =>
    run(async () => {
      await hostApi.logout()
      onProfileChanged()
    })
  const switchGroup = (repo: WorldRepo) =>
    run(async () => {
      await hostApi.switchGroup(repo)
      setIsSwitcherOpen(false)
      onProfileChanged()
    })
  const replaceWorld = (folder: string) => run(() => hostApi.replaceWorld(folder))
  const leaveGroup = () =>
    run(async () => {
      await hostApi.leaveGroup()
      onProfileChanged()
    })

  if (isSettingsOpen) {
    return <SettingsScreen settings={settings} isSessionActive={isSessionActive} onBack={() => setIsSettingsOpen(false)} />
  }
  return (
    <Screen
      title={<GroupSwitcherTitle name={group.name} isOpen={isSwitcherOpen} onToggle={() => setIsSwitcherOpen(!isSwitcherOpen)} />}
      footer={update.phase === 'ready' && <UpdateRow isBlocked={isSessionActive} onInstall={() => void installUpdate()} />}
    >
      {isSwitcherOpen && (
        <GroupSwitcherList
          groups={groups}
          activeGroup={group}
          isDisabled={isSessionActive || isBusy}
          onSwitch={(repo) => void switchGroup(repo)}
          onCreate={() => onChooseGroupStep('create')}
          onJoinAnother={() => onChooseGroupStep('groups')}
        />
      )}
      {isOwner && joinRequests.map((request) => <JoinRequestCard key={request.login} request={request} />)}
      <StatusCard status={status} onRetry={() => void play()} />
      {TRANSFER_PHASES.includes(status.phase) && <TransferBar progress={status.progress} />}
      <PlayButton
        status={status}
        isPlayBlocked={isRadminMissing}
        isActionBusy={isBusy}
        onPlay={() => void play()}
        onStop={() => void stop()}
      />
      <ErrorMessage message={errorMessage} />
      <ProblemList checks={checks} onRetry={refresh} />
      <SyncSection sessionPhase={status.phase} />
      <ListGroup title="Mundo">
        <ListRow
          label="GitHub"
          value={`${group.owner}/${group.name}`}
          trailingIcon={faArrowUpRightFromSquare}
          onClick={() => void hostApi.openExternal(repoUrl(group))}
        />
        <ListRow label="Pasta do mundo" trailingIcon={faFolderOpen} onClick={() => void openFolder('world')} />
        <ListRow label="Backups" trailingIcon={faClockRotateLeft} onClick={() => void openFolder('backups')} />
        <VersionRow isOwner={isOwner} isEditBlocked={isSessionActive} />
        {isOwner && <ReplaceWorldRow isDisabled={isSessionActive || isBusy} onReplace={(folder) => void replaceWorld(folder)} />}
      </ListGroup>
      <BackupsSection />
      <MembersSection isOwner={isOwner} isRemoveBlocked={isSessionActive} />
      <RadminSection group={group} isOwner={isOwner} isEditBlocked={isSessionActive} onSaved={onProfileChanged} />
      {isOwner && <ManageGroupSection group={group} isBlocked={isSessionActive} onChanged={onProfileChanged} />}
      <ListGroup>
        <ListRow label="Ajustes" icon={faGear} onClick={() => setIsSettingsOpen(true)} />
        <AccountRow login={account.login} isDisabled={isSessionActive || isBusy} onSwitchAccount={() => void switchAccount()} />
        {!isOwner && (
          <ConfirmRow
            label="Sair do grupo"
            confirmLabel="Confirmar saída"
            icon={faRightFromBracket}
            isDisabled={isSessionActive || isBusy}
            onConfirm={() => void leaveGroup()}
          />
        )}
      </ListGroup>
    </Screen>
  )
}
