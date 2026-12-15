import { faPlus, faRightToBracket } from '@fortawesome/free-solid-svg-icons'
import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import type { Group, Picture, UpdateState, WorldRepo } from '../../../../shared/contract'
import { describeServerActivity, isActivePhase } from '../../../../shared/session-phases'
import { isSameRepo } from '../../../../shared/world-repo'
import { hostApi } from '../../app/glub-glub-host'
import type { GroupStep } from '../../app/group-step'
import { useAsyncAction } from '../../hooks/use-async-action'
import { useSessionStatus } from '../../hooks/use-session-status'
import { useSyncStatus } from '../../hooks/use-sync-status'
import { AppUpdate } from '../app-update/AppUpdate'
import { Avatar } from '../avatar/Avatar'
import { skipMouseFocus } from '../button/skip-mouse-focus'
import { ErrorMessage } from '../error-message/ErrorMessage'
import { ActionPair } from '../action-pair/ActionPair'
import { ServerList } from '../server-list/ServerList'
import './server-layout.css'

interface ServerLayoutProps {
  accountLogin: string
  playerName: string
  picture: Picture
  servers: Group[]
  activeServer: WorldRepo
  update: UpdateState
  onChooseGroupStep: (step: GroupStep) => void
  onOpenSettings: () => void
  onProfileChanged: () => void
  children: ReactNode
}

export function ServerLayout({ accountLogin, playerName, picture, servers, activeServer, update, onChooseGroupStep, onOpenSettings, onProfileChanged, children }: ServerLayoutProps) {
  const [pendingServer, setPendingServer] = useState<WorldRepo>()
  const { isBusy, errorMessage, run } = useAsyncAction()
  const status = useSessionStatus(activeServer)
  const sync = useSyncStatus(activeServer)
  const isLocked = isActivePhase(status.phase) || isBusy || Boolean(pendingServer)

  useEffect(() => {
    if (pendingServer && isSameRepo(pendingServer, activeServer)) setPendingServer(undefined)
  }, [pendingServer, activeServer])

  const switchServer = (server: WorldRepo) => {
    setPendingServer(server)
    void run(async () => {
      try {
        await hostApi.switchGroup(server)
      } catch (error) {
        setPendingServer(undefined)
        throw error
      }
      onProfileChanged()
    })
  }

  return (
    <div className="server-layout">
      <aside className="server-sidebar">
        <header className="server-sidebar-header">
          <button className="server-profile" type="button" aria-label="Ajustes" title="Ajustes" onMouseDown={skipMouseFocus} onClick={onOpenSettings}>
            <Avatar login={accountLogin} nick={playerName} {...picture} />
          </button>
          <AppUpdate update={update} isBlocked={isActivePhase(status.phase)} />
        </header>
        <ServerList
          accountLogin={accountLogin}
          pictureKey={JSON.stringify(picture)}
          servers={servers}
          selectedServer={activeServer}
          selectedActivity={describeServerActivity(status, sync.phase)}
          isLocalSession={isActivePhase(status.phase)}
          loginsInGame={status.loginsInGame}
          isDisabled={isLocked}
          onSelect={switchServer}
        />
        <footer className="server-sidebar-footer">
          <ErrorMessage message={errorMessage} />
          <ActionPair
            isDisabled={isLocked}
            primary={{ label: 'Criar', icon: faPlus, hint: 'Criar um grupo novo', onClick: () => onChooseGroupStep('create') }}
            secondary={{ label: 'Entrar', icon: faRightToBracket, hint: 'Entrar no grupo de um amigo', onClick: () => onChooseGroupStep('groups') }}
          />
        </footer>
      </aside>
      <main className="server-stage" inert={Boolean(pendingServer)}>{children}</main>
    </div>
  )
}
