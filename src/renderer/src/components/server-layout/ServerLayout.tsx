import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import type { Group, WorldRepo } from '../../../../shared/contract'
import { describeServerActivity, isActivePhase } from '../../../../shared/session-phases'
import { isSameRepo } from '../../../../shared/world-repo'
import { hostApi } from '../../app/glub-glub-host'
import type { GroupStep } from '../../app/group-step'
import { useAsyncAction } from '../../hooks/use-async-action'
import { useSessionStatus } from '../../hooks/use-session-status'
import { useSyncStatus } from '../../hooks/use-sync-status'
import { Avatar } from '../avatar/Avatar'
import { ErrorMessage } from '../error-message/ErrorMessage'
import { ServerActionBar } from '../server-action-bar/ServerActionBar'
import { ServerList } from '../server-list/ServerList'
import './server-layout.css'

interface ServerLayoutProps {
  accountLogin: string
  servers: Group[]
  activeServer: WorldRepo
  onChooseGroupStep: (step: GroupStep) => void
  onProfileChanged: () => void
  children: ReactNode
}

export function ServerLayout({ accountLogin, servers, activeServer, onChooseGroupStep, onProfileChanged, children }: ServerLayoutProps) {
  const [pendingServer, setPendingServer] = useState<WorldRepo>()
  const { isBusy, errorMessage, run } = useAsyncAction()
  const status = useSessionStatus()
  const sync = useSyncStatus()
  const isLocked = isActivePhase(status.phase) || isBusy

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
          <Avatar login={accountLogin} />
        </header>
        <ServerList
          servers={servers}
          selectedServer={pendingServer ?? activeServer}
          selectedActivity={describeServerActivity(status.phase, sync.phase)}
          loginsInGame={status.loginsInGame}
          isDisabled={isLocked}
          onSelect={switchServer}
        />
        <footer className="server-sidebar-footer">
          <ErrorMessage message={errorMessage} />
          <ServerActionBar isDisabled={isLocked} onCreate={() => onChooseGroupStep('create')} onJoin={() => onChooseGroupStep('groups')} />
        </footer>
      </aside>
      <main className="server-stage">{children}</main>
    </div>
  )
}
