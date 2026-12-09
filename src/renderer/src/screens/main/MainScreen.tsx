import { faArrowUpRightFromSquare, faClockRotateLeft, faFolderOpen } from '@fortawesome/free-solid-svg-icons'
import { useState } from 'react'
import type { GitHubAccount, Group, GroupFolder, JoinRequest, SessionPhase, UpdateState, WorldRepo } from '../../../../shared/contract'
import type { GroupStep } from '../../app/ScreenRouter'
import { hostApi } from '../../app/glub-glub-host'
import { AccountRow } from '../../components/account-row/AccountRow'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { GroupSwitcherList } from '../../components/group-switcher/GroupSwitcherList'
import { GroupSwitcherTitle } from '../../components/group-switcher/GroupSwitcherTitle'
import { JoinRequestCard } from '../../components/join-request-card/JoinRequestCard'
import { LeaveGroupRow } from '../../components/leave-group-row/LeaveGroupRow'
import { ListGroup } from '../../components/list-group/ListGroup'
import { ListRow } from '../../components/list-row/ListRow'
import { MembersSection } from '../../components/members-section/MembersSection'
import { PlayButton } from '../../components/play-button/PlayButton'
import { ProblemList } from '../../components/problem-list/ProblemList'
import { RadminSection } from '../../components/radmin-section/RadminSection'
import { ReplaceWorldRow } from '../../components/replace-world-row/ReplaceWorldRow'
import { Screen } from '../../components/screen/Screen'
import { StatusCard } from '../../components/status-card/StatusCard'
import { TransferBar } from '../../components/transfer-bar/TransferBar'
import { UpdateRow } from '../../components/update-row/UpdateRow'
import { VersionRow } from '../../components/version-row/VersionRow'
import { useAsyncAction } from '../../hooks/use-async-action'
import { useChecks } from '../../hooks/use-checks'
import { useSessionStatus } from '../../hooks/use-session-status'

const TRANSFER_PHASES: SessionPhase[] = ['downloading', 'saving']
const SESSION_ACTIVE_PHASES: SessionPhase[] = ['downloading', 'starting', 'hosting', 'saving', 'stopping', 'checking']
const GITHUB_URL = 'https://github.com'

interface MainScreenProps {
  group: Group
  groups: Group[]
  account: GitHubAccount
  joinRequests: JoinRequest[]
  update: UpdateState
  onChooseGroupStep: (step: GroupStep) => void
  onProfileChanged: () => void
}

export function MainScreen({ group, groups, account, joinRequests, update, onChooseGroupStep, onProfileChanged }: MainScreenProps) {
  const [isSwitcherOpen, setIsSwitcherOpen] = useState(false)
  const status = useSessionStatus()
  const { checks, refresh } = useChecks(status.phase)
  const { isBusy, errorMessage, run } = useAsyncAction()

  const isOwner = account.login === group.owner
  const isSessionActive = SESSION_ACTIVE_PHASES.includes(status.phase)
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

  const groupKey = `${group.owner}/${group.name}`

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
      <ListGroup title="Mundo">
        <ListRow
          label="GitHub"
          value={`${group.owner}/${group.name}`}
          trailingIcon={faArrowUpRightFromSquare}
          onClick={() => void hostApi.openExternal(`${GITHUB_URL}/${group.owner}/${group.name}`)}
        />
        <ListRow label="Pasta do mundo" trailingIcon={faFolderOpen} onClick={() => void openFolder('world')} />
        <ListRow label="Backups" trailingIcon={faClockRotateLeft} onClick={() => void openFolder('backups')} />
        <VersionRow key={groupKey} />
        {isOwner && <ReplaceWorldRow isDisabled={isSessionActive || isBusy} onReplace={(folder) => void replaceWorld(folder)} />}
      </ListGroup>
      <MembersSection key={groupKey} />
      <RadminSection key={groupKey} group={group} isOwner={isOwner} isEditBlocked={isSessionActive} onSaved={onProfileChanged} />
      <ListGroup>
        <AccountRow login={account.login} isDisabled={isSessionActive || isBusy} onSwitchAccount={() => void switchAccount()} />
        <LeaveGroupRow isDisabled={isSessionActive || isBusy} onLeave={() => void leaveGroup()} />
      </ListGroup>
    </Screen>
  )
}
