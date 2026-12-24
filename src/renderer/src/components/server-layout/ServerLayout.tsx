import { faPlus, faRightToBracket } from '@fortawesome/free-solid-svg-icons'
import { startTransition, useEffect, useState, ViewTransition } from 'react'
import type { ReactNode } from 'react'
import type { Group, Picture, UpdateState, WorldRepo } from '../../../../shared/contract'
import { describeServerActivity, isActivePhase } from '../../../../shared/session-phases'
import { isSameRepo, repoKey } from '../../../../shared/world-repo'
import { hostApi } from '../../app/glub-glub-host'
import type { GroupStep } from '../../app/group-step'
import { useAsyncAction } from '../../hooks/use-async-action'
import { useSessionStatus } from '../../hooks/use-session-status'
import { useSyncStatus } from '../../hooks/use-sync-status'
import { canPreviewSession } from '../../screens/main/preview-states'
import { AppUpdate } from '../app-update/AppUpdate'
import { ServerMemberMenu, type MemberMenuTarget } from '../member-menu/ServerMemberMenu'
import { ProfileButton } from '../profile-button/ProfileButton'
import { ErrorMessage } from '../error-message/ErrorMessage'
import { Button } from '../button/Button'
import { CardColorTuning } from '../card-color-tuning/CardColorTuning'
import { ServerList } from '../server-list/ServerList'
import { ServerMenu, type ServerMenuTarget } from '../server-removal/ServerMenu'
import type { ServerRemoval } from '../server-removal/use-server-removal'
import { ToggleRow } from '../toggle-row/ToggleRow'
import './server-layout.css'

const NO_SERVER: WorldRepo = { owner: '', name: '' }

interface ServerLayoutProps {
  accountLogin: string
  playerName: string
  picture: Picture
  servers: Group[]
  /** None before the first one. */
  activeServer?: WorldRepo
  /** The stage holds a server that does not exist yet, and none of the list is the one open. */
  isDrafting?: boolean
  /** The new server is on its way, so nothing else can be opened. */
  isCreating?: boolean
  onLeaveDraft: () => void
  removal: ServerRemoval
  /** The list may hold servers of both accounts, each owned under its own login. */
  isOwnServer: (server: Group) => boolean
  update: UpdateState
  onChooseGroupStep: (step: GroupStep) => void
  onOpenSettings: () => void
  onOpenMember: (server: WorldRepo, login?: string) => void
  onProfileChanged: () => Promise<string | undefined>
  devMode?: { isOn: boolean; onChange: (enabled: boolean) => void }
  children: ReactNode
}

export function ServerLayout({ accountLogin, playerName, picture, servers, activeServer = NO_SERVER, isDrafting, isCreating, onLeaveDraft, removal, isOwnServer, update, onChooseGroupStep, onOpenSettings, onOpenMember, onProfileChanged, devMode, children }: ServerLayoutProps) {
  const [pendingServer, setPendingServer] = useState<WorldRepo>()
  const [serverMenu, setServerMenu] = useState<ServerMenuTarget>()
  const [memberMenu, setMemberMenu] = useState<MemberMenuTarget>()
  const { isBusy, errorMessage, run } = useAsyncAction()
  const status = useSessionStatus(activeServer)
  const sync = useSyncStatus(activeServer)
  const isLocked = isActivePhase(status.phase) || isBusy || Boolean(pendingServer) || Boolean(isCreating) || Boolean(removal.server)
  const canPreview = import.meta.env.DEV && !isLocked && canPreviewSession(status, sync)

  useEffect(() => {
    if (import.meta.env.DEV && devMode?.isOn && !canPreview) devMode.onChange(false)
  }, [canPreview, devMode])

  const switchServer = (server: WorldRepo) => {
    if (isSameRepo(server, activeServer)) return onLeaveDraft()
    setPendingServer(server)
    void run(async () => {
      let failure: string | undefined
      let isSwitched = false
      try {
        await hostApi.switchGroup(server)
        failure = await onProfileChanged()
        isSwitched = failure === undefined
      } finally {
        // With the new profile, so the highlight does not step back to the old server in between.
        startTransition(() => {
          setPendingServer(undefined)
          if (isSwitched) onLeaveDraft()
        })
      }
      if (failure) throw new Error(failure)
    })
  }

  const openMember = (server: WorldRepo, login?: string) => {
    onOpenMember(server, login)
    switchServer(server)
  }

  return (
    <ViewTransition update="none">
      <div className="server-layout">
        <aside className="server-sidebar">
          <header className="server-sidebar-header">
            <ProfileButton login={accountLogin} nick={playerName} picture={picture} onClick={onOpenSettings} />
            {import.meta.env.DEV && devMode && (
              <div className="server-dev-mode">
                <ToggleRow label="Modo dev" isOn={devMode.isOn && canPreview} isDisabled={!canPreview} onChange={devMode.onChange} />
              </div>
            )}
            {update.phase !== 'none' && <AppUpdate update={update} isBlocked={isActivePhase(status.phase)} />}
          </header>
          <ServerList
            accountLogin={accountLogin}
            pictureKey={JSON.stringify(picture)}
            servers={servers}
            selectedServer={isDrafting ? undefined : activeServer}
            pendingServer={pendingServer}
            selectedActivity={describeServerActivity(status, sync.phase)}
            isLocalSession={isActivePhase(status.phase)}
            loginsInGame={status.loginsInGame}
            isDisabled={isLocked}
            removingServer={removal.server}
            onServerMenu={(server, position) => setServerMenu({ server, position })}
            onSelect={switchServer}
            onOpenMember={openMember}
            onMemberMenu={(server, member, position) => setMemberMenu({ server, member, position })}
          />
          <footer className="server-sidebar-footer">
            <ErrorMessage message={errorMessage ?? removal.errorMessage} />
            {serverMenu && <ServerMenu key={`${repoKey(serverMenu.server)}/${serverMenu.position.x}/${serverMenu.position.y}`} target={serverMenu} isOwner={isOwnServer(serverMenu.server)} isLocked={isLocked} removal={removal} />}
            {memberMenu && (
              <ServerMemberMenu
                key={`${repoKey(memberMenu.server)}/${memberMenu.member.login}/${memberMenu.position.x}/${memberMenu.position.y}`}
                target={memberMenu}
                selfLogin={accountLogin}
                onOpen={() => openMember(memberMenu.server, memberMenu.member.login)}
              />
            )}
            {import.meta.env.DEV && <CardColorTuning />}
            <Button label="Entrar" hint="Entra em um servidor com convite" icon={faRightToBracket} variant="neutral-secondary" size="compact" isDisabled={isLocked} onClick={() => onChooseGroupStep('code')} />
            <Button label="Criar" hint="Cria um servidor novo" icon={faPlus} variant="neutral-secondary" size="compact" isDisabled={isLocked || isDrafting} onClick={() => onChooseGroupStep('create')} />
          </footer>
        </aside>
        <main className="server-stage" inert={Boolean(pendingServer ?? removal.server)}>{children}</main>
      </div>
    </ViewTransition>
  )
}
