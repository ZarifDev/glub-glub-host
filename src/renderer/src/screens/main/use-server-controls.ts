import { useEffect, useState } from 'react'
import type { Group, HostingMode, HostLock, SessionStatus } from '../../../../shared/contract'
import { hostApi } from '../../app/glub-glub-host'
import { useAsyncAction } from '../../hooks/use-async-action'

interface ServerControlsOptions {
  group: Group
  status: SessionStatus
  /** Something besides these actions is using the group. */
  isGroupBusy: boolean
  onProfileChanged: () => void
}

/** What can be asked of the server and of its place on this PC, with the confirmations still open. */
export function useServerControls({ group, status, isGroupBusy, onProfileChanged }: ServerControlsOptions) {
  const { isBusy, errorMessage, run, clearError } = useAsyncAction()
  const isRemovalBlocked = isBusy || isGroupBusy
  const stopAction = useAsyncAction()
  const cancelAction = useAsyncAction()
  // Each of these shows in the same place, so an old failure must not outlive the next try.
  const clearActionErrors = () => [clearError, stopAction.clearError, cancelAction.clearError].forEach((clear) => clear())
  const play = (mode?: HostingMode) => {
    clearActionErrors()
    return run(() => hostApi.play(group, mode))
  }
  const stop = () => {
    clearActionErrors()
    return stopAction.run(() => hostApi.stop(group))
  }
  const cancelTransfer = () => {
    clearActionErrors()
    return cancelAction.run(() => hostApi.cancelTransfer())
  }
  // Hosting joins the network by itself; someone joining a friend's server needs it too.
  const joinNetwork = () => group.radminNetwork && run(() => hostApi.joinRadmin())
  const [isDeleting, setIsDeleting] = useState(false)
  const [closingHost, setClosingHost] = useState<HostLock>()
  // Otherwise the dialog, hidden while removal is blocked, would come back on its own.
  useEffect(() => {
    if (isRemovalBlocked) setIsDeleting(false)
  }, [isRemovalBlocked])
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

  const actionError = cancelAction.errorMessage ?? stopAction.errorMessage ?? errorMessage

  return {
    isBusy, isRemovalBlocked, actionError, play, stop, cancelTransfer, isStopBusy: stopAction.isBusy, isCancelBusy: cancelAction.isBusy,
    joinNetwork, rename, isDeleting, setIsDeleting, removeLocalGroup, closingHost, setClosingHost, closeRemoteServer
  }
}
