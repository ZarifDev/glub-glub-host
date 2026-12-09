import { faArrowUpRightFromSquare, faClockRotateLeft, faFolderOpen } from '@fortawesome/free-solid-svg-icons'
import type { GitHubAccount, Group, GroupFolder, JoinRequest, SessionPhase, UpdateState } from '../../../../shared/contract'
import { hostApi } from '../../app/glub-glub-host'
import { AccountRow } from '../../components/account-row/AccountRow'
import { CopyRow } from '../../components/copy-row/CopyRow'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { JoinRequestCard } from '../../components/join-request-card/JoinRequestCard'
import { LeaveGroupRow } from '../../components/leave-group-row/LeaveGroupRow'
import { ListGroup } from '../../components/list-group/ListGroup'
import { ListRow } from '../../components/list-row/ListRow'
import { PlayButton } from '../../components/play-button/PlayButton'
import { ProblemList } from '../../components/problem-list/ProblemList'
import { Screen } from '../../components/screen/Screen'
import { StatusCard } from '../../components/status-card/StatusCard'
import { TransferBar } from '../../components/transfer-bar/TransferBar'
import { UpdateRow } from '../../components/update-row/UpdateRow'
import { useAsyncAction } from '../../hooks/use-async-action'
import { useChecks } from '../../hooks/use-checks'
import { useSessionStatus } from '../../hooks/use-session-status'

const TRANSFER_PHASES: SessionPhase[] = ['downloading', 'saving']
const SESSION_ACTIVE_PHASES: SessionPhase[] = ['downloading', 'starting', 'hosting', 'saving', 'stopping', 'checking']
const HIDDEN_PASSWORD = '••••••'
const GITHUB_URL = 'https://github.com'

interface MainScreenProps {
  group: Group
  account: GitHubAccount
  joinRequests: JoinRequest[]
  update: UpdateState
  onProfileChanged: () => void
}

export function MainScreen({ group, account, joinRequests, update, onProfileChanged }: MainScreenProps) {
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
  const leaveGroup = () =>
    run(async () => {
      await hostApi.leaveGroup()
      onProfileChanged()
    })

  return (
    <Screen
      title={group.name}
      footer={
        <>
          {update.phase === 'ready' && <UpdateRow isBlocked={isSessionActive} onInstall={() => void installUpdate()} />}
          <ListGroup title="Mundo">
            <ListRow
              label="GitHub"
              value={`${group.owner}/${group.name}`}
              trailingIcon={faArrowUpRightFromSquare}
              onClick={() => void hostApi.openExternal(`${GITHUB_URL}/${group.owner}/${group.name}`)}
            />
            <ListRow label="Pasta do mundo" trailingIcon={faFolderOpen} onClick={() => void openFolder('world')} />
            <ListRow label="Backups" trailingIcon={faClockRotateLeft} onClick={() => void openFolder('backups')} />
          </ListGroup>
          <ListGroup title="Radmin">
            <CopyRow label="Rede" value={group.radminNetwork} />
            <CopyRow label="Senha" value={group.radminPassword} shownValue={HIDDEN_PASSWORD} />
          </ListGroup>
          <ListGroup>
            <AccountRow login={account.login} isDisabled={isSessionActive || isBusy} onSwitchAccount={() => void switchAccount()} />
            <LeaveGroupRow isDisabled={isSessionActive || isBusy} onLeave={() => void leaveGroup()} />
          </ListGroup>
        </>
      }
    >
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
    </Screen>
  )
}
